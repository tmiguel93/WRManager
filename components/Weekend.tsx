"use client";
// Treinos livres, sessão adaptativa e classificação (Q1/Q2/Q3 e a hora de classificação do endurance).
import { useEffect, useMemo, useRef, useState } from "react";
import { cat } from "@/game/data";
import { canonicalClone } from "@/game/hash";
import { COMPOUND, fmtLap, forecast, type Compound, type RaceState } from "@/game/sim";
import {
  cutSizes,
  defaultEnduPlan,
  enduranceQuali,
  neutralSetup,
  PRACTICE_LAPS,
  radioLines,
  runQualifying,
  sessionName,
  SETUP_ENDS,
  SETUP_KEYS,
  SETUP_LABEL,
  SETUP_MAX,
  SETUP_MIN,
  weekendFor,
  maxQLaps,
  practiceSessions,
  runsPerSession,
  DRIFT_CHANCE,
  type EnduQPlan,
  type QChoices,
  type QPlan,
  type QualiOutcome,
} from "@/game/weekend";
import type { Driver, PracticeRun, Setup, World } from "@/game/types";
import RaceCanvas, { type RaceView } from "./RaceCanvas";
import { useGame } from "./ctx";
import { Seg, TeamLogo } from "./ui";

export function TyreChip({ c, wear }: { c: Compound; wear?: number }) {
  return (
    <span className="tyrechip" title={`Pneu ${c}${wear != null ? `, ${wear} volta${wear === 1 ? "" : "s"} de uso` : ""}`}>
      <i style={{ background: COMPOUND[c].color }}>{COMPOUND[c].short}</i>
      {wear != null && <small>{wear}v</small>}
    </span>
  );
}

// ——— painel de acerto ———
export function SetupPanel({ value, onChange, disabled }: { value: Setup; onChange: (s: Setup) => void; disabled?: boolean }) {
  return (
    <div className="setup">
      {SETUP_KEYS.map((k) => (
        <label key={k} className="setup-row">
          <span className="setup-name">{SETUP_LABEL[k]}</span>
          <span className="setup-end">{SETUP_ENDS[k][0]}</span>
          <input
            type="range"
            min={SETUP_MIN}
            max={SETUP_MAX}
            step={1}
            value={value[k]}
            disabled={disabled}
            aria-label={`${SETUP_LABEL[k]}: ${value[k]}`}
            onChange={(e) => onChange({ ...value, [k]: Number(e.target.value) })}
          />
          <span className="setup-end r">{SETUP_ENDS[k][1]}</span>
          <b className="num setup-val">{value[k] > 0 ? `+${value[k]}` : value[k]}</b>
        </label>
      ))}
    </div>
  );
}

// ——— pista animada de uma sessão (só visual: os tempos vêm do jogo) ———
export function SessionTrack({
  world,
  eventIndex,
  laps,
  lapMs = 900,
  onLap,
  onDone,
  label,
  runKey,
}: {
  world: World;
  eventIndex: number;
  laps: number;
  lapMs?: number;
  onLap?: (lap: number) => void;
  onDone?: () => void;
  label: string;
  runKey: number; // muda a cada nova saída
}) {
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const team = world.teams[world.player.teamId];
  const wet = forecast(world, eventIndex).wet;
  const trackMemo = useMemo(() => ({ id: track.id, kind: track.kind, seed: track.seed }), [track.id, track.kind, track.seed]);
  const view = useRef<RaceView>({ st: null, lapMs, paused: false, lapStart: 0, follow: null, lights: false, celebrate: null, night: 0 });
  const [, setTick] = useState(0);
  const cbs = useRef({ onLap, onDone });
  cbs.current = { onLap, onDone };

  useEffect(() => {
    const classes = [team.tier, ...(cat(team.tier).companions || [])];
    const teams = Object.values(world.teams).filter((t) => classes.includes(t.tier));
    const ids = teams.flatMap((t) => (cat(t.tier).family === "endurance" ? t.driverIds.slice(0, 1) : t.driverIds)).filter((id) => world.drivers[id]);
    const base = track.baseLap;
    const n = ids.length;
    const st: RaceState = {
      eventIndex,
      trackId: track.id,
      tier: team.tier,
      laps,
      lap: 0,
      wet,
      baseLap: base,
      pitLoss: 20,
      cars: ids.map((id, i) => {
        const t = world.teams[world.drivers[id].teamId!];
        return {
          driverId: id, teamId: t.id, player: t.isPlayer, perf: 60, total: (i / n) * base * 0.92, lastLap: 0, best: 0,
          tyre: wet ? "chuva" : "macio", tyreAge: 0, stops: 0, plan: [], pitLaps: [], mode: "normal", pitRequest: null, dnf: null,
          grid: i + 1, pos: i + 1, relFactor: 90, cls: t.tier,
        };
      }),
      log: [],
      rngState: 1,
      fastest: null,
      finished: false,
      quali: [],
      rc: { flag: "green", until: 0, since: 0 },
      fx: [],
      wetness: wet ? 0.6 : 0,
    };
    view.current.st = st;
    view.current.lapMs = lapMs;
    view.current.lights = false;
    view.current.lapStart = performance.now();
    let lap = 0;
    const timer = setInterval(() => {
      lap += 1;
      st.lap = lap;
      for (const c of st.cars) c.total += base + (Math.random() - 0.5) * 0.6;
      view.current.lapStart = performance.now();
      setTick((x) => x + 1);
      cbs.current.onLap?.(lap);
      if (lap >= laps) {
        clearInterval(timer);
        st.finished = true;
        cbs.current.onDone?.();
      }
    }, lapMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey]);

  return (
    <section className="trackbox live">
      <RaceCanvas track={trackMemo} wet={wet} world={world} view={view} label={label} />
    </section>
  );
}

// ═══════════ Treinos livres / sessão adaptativa ═══════════
export function PracticeStage({ eventIndex, endu, mine, onQuali }: { eventIndex: number; endu: boolean; mine: Driver[]; onQuali: () => void }) {
  const { world, act, toast } = useGame();
  const wk = weekendFor(world, eventIndex);
  const session = wk?.session ?? 0;
  const sessions = wk?.sessions ?? practiceSessions(world);
  const keys = endu ? ["car"] : mine.map((d) => d.id);
  const [setups, setSetups] = useState<Record<string, Setup>>(() => {
    const o: Record<string, Setup> = {};
    for (const k of keys) o[k] = wk?.setup[k] ? { ...wk.setup[k] } : neutralSetup();
    return o;
  });
  const [laps, setLaps] = useState<Record<string, number>>(() => Object.fromEntries(mine.map((d) => [d.id, 5])));
  const [going, setGoing] = useState<Record<string, boolean>>(() => Object.fromEntries(mine.map((d, i) => [d.id, endu ? i === 0 : true])));
  const [run, setRun] = useState<{ runs: PracticeRun[]; lap: number; done: boolean; key: number } | null>(null);
  const runsLeft = (id: string) => wk?.runsLeft[id] ?? runsPerSession(world);
  const locked = (k: string) => !!wk?.locked?.[k];
  function lock(k: string) {
    const err = act("lockSetup", { eventIndex, key: k });
    if (err === true) toast("Acerto travado: não muda mais e não corre risco de cair.", "good");
  }
  const busy = !!run && !run.done;

  function go() {
    const who = mine.filter((d) => going[d.id] && runsLeft(d.id) > 0);
    if (!who.length) {
      toast("Escolha um piloto com saídas sobrando.", "bad");
      return;
    }
    const res = act<PracticeRun[] | undefined>("practiceRun", {
      eventIndex,
      setup: endu ? setups.car : who.map((d) => setups[d.id]),
      runs: who.map((d) => ({ driverId: d.id, laps: laps[d.id] })),
    });
    if (!res) return;
    setRun({ runs: res, lap: 0, done: false, key: Date.now() });
  }
  function next(toQuali: boolean) {
    act("practiceNext", { eventIndex, toQuali });
    setRun(null);
    if (toQuali || session + 1 >= sessions) onQuali();
  }
  const maxLaps = run ? Math.max(...run.runs.map((r) => r.laps)) : 0;
  const history = (wk?.runs ?? []).slice().reverse();

  return (
    <div className="race-body">
      <div className="stack" style={{ gap: 16 }}>
        {run ? (
          <SessionTrack world={world} eventIndex={eventIndex} laps={maxLaps} runKey={run.key} label={`${sessionName(endu, session)} ao vivo`} onLap={(l) => setRun((r) => (r ? { ...r, lap: l } : r))} onDone={() => setRun((r) => (r ? { ...r, done: true } : r))} />
        ) : (
          <SessionTrack world={world} eventIndex={eventIndex} laps={9999} lapMs={1600} runKey={-1 - session} label="Pista aberta" />
        )}
        {run && (
          <section className="panel">
            <h3>
              {run.done ? "Rádio depois da saída" : `Na pista: volta ${Math.min(run.lap, maxLaps)} de ${maxLaps}`}
              <span className="muted">{sessionName(endu, session)}</span>
            </h3>
            <div className="stack" style={{ gap: 12 }}>
              {run.runs.map((r) => {
                const d = world.drivers[r.driverId];
                const shown = r.times.slice(0, run.done ? r.times.length : run.lap);
                const best = shown.length ? Math.min(...shown) : 0;
                return (
                  <div key={r.driverId} className="radio-run">
                    <div className="row between">
                      <b>{d.first} {d.last}</b>
                      <span className="dim">melhor volta <b className="num">{best ? fmtLap(best) : "—"}</b></span>
                    </div>
                    <div className="laptimes">
                      {shown.map((t, i) => (
                        <span key={i} className={"num" + (t === best ? " fast" : "")}>{fmtLap(t)}</span>
                      ))}
                    </div>
                    {run.done && (
                      <>
                        {r.shift && <p className="warn" style={{ fontSize: 13, margin: "4px 0" }}>A pista mudou nesta saída e o acerto caiu.</p>}
                        <ul className="radio">
                          {radioLines(r).map((l, i) => (
                            <li key={i}>“{l}”</li>
                          ))}
                        </ul>
                        <div className="dim" style={{ fontSize: 13 }}>
                          Leitura do piloto: o carro está uns <b className="num">{r.read}%</b> acertado. {d.skills.feedback < 55 ? "Ele tem pouco feedback: a leitura pode estar errada." : d.skills.feedback > 78 ? "Ótimo feedback: dá pra confiar no que ele diz." : ""}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {history.length > 0 && (
          <section className="panel">
            <h3>Saídas no fim de semana</h3>
            <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead>
                <tr>
                  <th>Sessão</th>
                  <th>Piloto</th>
                  <th className="r">Voltas</th>
                  <th className="r">Melhor</th>
                  <th className="r" data-tip="O que o piloto achou do acerto (pode estar errado se ele tem pouco feedback)">Leitura</th>
                  <th>Acerto usado</th>
                </tr>
              </thead>
              <tbody>
                {history.map((r, i) => (
                  <tr key={i}>
                    <td>{endu ? "Adaptativa" : `TL${r.session + 1}`}</td>
                    <td>{world.drivers[r.driverId]?.last}</td>
                    <td className="r num">{r.laps}</td>
                    <td className="r num">{fmtLap(Math.min(...r.times))}</td>
                    <td className="r num">{r.read}%</td>
                    <td className="dim num" style={{ fontSize: 12 }}>{SETUP_KEYS.map((k) => `${SETUP_LABEL[k][0]}${r.setup[k] > 0 ? "+" : ""}${r.setup[k]}`).join(" ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </section>
        )}
      </div>

      <section className="orders">
        <div className="order-card">
          <h3>{sessionName(endu, session)} {!endu && <span className="muted">de {sessions}</span>}</h3>
          <p className="muted" style={{ fontSize: 14 }}>
            {endu
              ? "30 minutos para adaptar o carro. Os pilotos dividem o mesmo acerto, e cada um sente o carro do seu jeito: quem tem mais feedback lê melhor o que falta."
              : "Ninguém diz como é a pista: o piloto sai, sente o carro e pede no rádio o que mudar. Mais voltas deixam a leitura mais confiável. Cada piloto tem seu próprio acerto."}
          </p>
          <p className="dim" style={{ fontSize: 13, marginTop: 6 }}>
            A pista muda durante o fim de semana: com o acerto destravado, ele pode cair do nada a cada saída (~{Math.round(DRIFT_CHANCE * 100)}%) e também da última saída até a classificação. Trave quando estiver bom.
          </p>
        </div>
        {keys.map((k) => {
          const owners = endu ? mine : mine.filter((d) => d.id === k);
          return (
            <div key={k} className="order-card">
              <h3>
                {endu ? "Acerto do carro" : `${owners[0].first} ${owners[0].last}`} <span className="muted">{!endu && `feedback ${Math.round(owners[0].skills.feedback)}`}</span>
                {locked(k) && <span className="chip good" style={{ marginLeft: 8 }}>Travado</span>}
              </h3>
              <SetupPanel value={locked(k) && wk?.setup[k] ? wk.setup[k] : setups[k]} onChange={(s) => setSetups({ ...setups, [k]: s })} disabled={busy || locked(k)} />
              {!locked(k) && (
                <button className="btn small" style={{ marginTop: 8 }} disabled={busy || !wk?.setup[k]} title={wk?.setup[k] ? "" : "Leve o carro para a pista primeiro"} onClick={() => lock(k)}>
                  Travar acerto{wk?.setup[k] ? "" : " (depois da 1ª saída)"}
                </button>
              )}
              {owners.map((d) => (
                <div key={d.id} className="row between wrap" style={{ marginTop: 8, gap: 8 }}>
                  {endu ? (
                    <label className="row" style={{ gap: 6 }}>
                      <input type="checkbox" checked={!!going[d.id]} disabled={busy || runsLeft(d.id) <= 0} onChange={(e) => setGoing({ ...going, [d.id]: e.target.checked })} />
                      <span>{d.last} <span className="dim">feedback {Math.round(d.skills.feedback)}</span></span>
                    </label>
                  ) : (
                    <span className="muted">Voltas nesta saída</span>
                  )}
                  <span className="row" style={{ gap: 8 }}>
                    <input type="range" min={PRACTICE_LAPS.min} max={PRACTICE_LAPS.max} value={laps[d.id]} disabled={busy} aria-label={`Voltas de ${d.last}`} onChange={(e) => setLaps({ ...laps, [d.id]: Number(e.target.value) })} />
                    <b className="num">{laps[d.id]}</b>
                    <span className="dim">{runsLeft(d.id)} saída{runsLeft(d.id) === 1 ? "" : "s"}</span>
                  </span>
                </div>
              ))}
            </div>
          );
        })}
        <button className="btn primary big" disabled={busy || mine.every((d) => runsLeft(d.id) <= 0)} onClick={go}>
          Mandar para a pista
        </button>
        <div className="row wrap" style={{ gap: 8 }}>
          {session + 1 < sessions ? (
            <button className="btn" disabled={busy} onClick={() => next(false)}>Encerrar {sessionName(endu, session)}</button>
          ) : (
            <button className="btn" disabled={busy} onClick={() => next(true)}>Fechar o acerto e ir para a classificação</button>
          )}
          {session + 1 < sessions && (
            <button className="btn ghost" disabled={busy} onClick={() => next(true)}>Pular para a classificação</button>
          )}
        </div>
      </section>
    </div>
  );
}

// ═══════════ Classificação da fórmula ═══════════
export function QualiFormula({ eventIndex, mine, onDone }: { eventIndex: number; mine: Driver[]; onDone: (q: QualiOutcome, qc: QChoices) => void }) {
  const { world } = useGame();
  const [qc, setQc] = useState<QChoices>({});
  const n = Object.keys(qc).length;
  const base = useMemo(() => canonicalClone(world), [world]);
  const out = useMemo(() => runQualifying(base, eventIndex, qc, n), [base, eventIndex, qc, n]);
  const wet = forecast(world, eventIndex).wet;
  const nextS = n + 1;
  const mineIn = mine.filter((d) => out.next.includes(d.id));
  const [plans, setPlans] = useState<Record<string, QPlan>>(() => Object.fromEntries(mine.map((d) => [d.id, { tyre: "macio", laps: 2, risk: 0 } as QPlan])));
  const [running, setRunning] = useState<number | null>(null);
  const sizes = cutSizes(out.sessions[0]?.length ?? Object.values(world.teams).filter((t) => t.tier === world.teams[world.player.teamId].tier).reduce((a, t) => a + t.driverIds.length, 0));
  const shown = out.sessions[n - 1];

  function go() {
    setRunning(Date.now());
  }
  function landed() {
    const p: Record<string, QPlan> = {};
    for (const d of mineIn) p[d.id] = { ...plans[d.id], laps: Math.min(plans[d.id].laps, maxQLaps(world)) };
    setQc({ ...qc, [String(nextS)]: p });
    setRunning(null);
  }

  return (
    <div className="race-body">
      <div className="stack" style={{ gap: 16 }}>
        {running ? (
          <SessionTrack world={world} eventIndex={eventIndex} laps={Math.max(2, ...mineIn.map((d) => plans[d.id].laps + 1))} lapMs={800} runKey={running} label={`Q${nextS} ao vivo`} onDone={landed} />
        ) : (
          <SessionTrack world={world} eventIndex={eventIndex} laps={9999} lapMs={1600} runKey={-10 - n} label="Pista" />
        )}
        {shown && (
          <section className="panel scroll">
            <h3>Resultado do Q{n} <span className="muted">{n < 3 ? `os ${n === 1 ? sizes.q2 : sizes.q3} primeiros seguem` : "grid definido"}</span></h3>
            <QSessionTable world={world} rows={shown} />
          </section>
        )}
      </div>
      <section className="orders">
        {!out.done ? (
          <>
            <div className="order-card">
              <h3>Q{nextS} <span className="muted">{nextS === 1 ? `${out.next.length} carros, ${out.next.length - sizes.q2} eliminados` : nextS === 2 ? `${out.next.length} carros, ${out.next.length - sizes.q3} eliminados` : "disputa da pole"}</span></h3>
              <p className="muted" style={{ fontSize: 14 }}>
                Parc fermé: o acerto está fechado, e quem chegar mais longe larga com o pneu da última sessão que disputou, já gasto pelas voltas que deu nele.
              </p>
            </div>
            {mineIn.map((d) => {
              const p = plans[d.id];
              return (
                <div key={d.id} className="order-card">
                  <h3>{d.first} {d.last}</h3>
                  {!wet && (
                    <div className="row between" style={{ marginTop: 6 }}>
                      <span className="muted">Pneu</span>
                      <Seg label={`Pneu de ${d.last}`} value={p.tyre} onChange={(v) => setPlans({ ...plans, [d.id]: { ...p, tyre: v } })} options={[{ v: "macio", l: "Macio" }, { v: "médio", l: "Médio" }, { v: "duro", l: "Duro" }]} />
                    </div>
                  )}
                  <div className="row between" style={{ marginTop: 6 }}>
                    <span className="muted">Voltas lançadas</span>
                    <Seg label={`Voltas de ${d.last}`} value={String(Math.min(p.laps, maxQLaps(world))) as "1" | "2" | "3" | "4"} onChange={(v) => setPlans({ ...plans, [d.id]: { ...p, laps: Number(v) } })} options={(["1", "2", "3", "4"] as const).slice(0, maxQLaps(world)).map((v) => ({ v, l: v }))} />
                  </div>
                  <div className="row between" style={{ marginTop: 6 }}>
                    <span className="muted">Abordagem</span>
                    <Seg label={`Abordagem de ${d.last}`} value={p.risk === 1 ? "ataque" : p.risk < 0 ? "seguro" : "normal"} onChange={(v) => setPlans({ ...plans, [d.id]: { ...p, risk: v === "ataque" ? 1 : v === "seguro" ? -0.6 : 0 } })} options={[{ v: "seguro", l: "Seguro" }, { v: "normal", l: "Normal" }, { v: "ataque", l: "Ataque" }]} />
                  </div>
                  <p className="dim" style={{ fontSize: 12, marginTop: 6 }}>Mais voltas dão mais chances de uma volta limpa, mas o pneu vai para a corrida com {p.laps} volta{p.laps > 1 ? "s" : ""} de uso se esta for a sua última sessão.</p>
                </div>
              );
            })}
            {!mineIn.length && <p className="muted">Nenhum piloto seu está no Q{nextS}.</p>}
            <button className="btn primary big" disabled={!!running} onClick={go}>{mineIn.length ? `Ir para a pista no Q${nextS}` : `Ver o Q${nextS}`}</button>
          </>
        ) : (
          <>
            <div className="order-card">
              <h3>Parc fermé</h3>
              {mine.map((d) => {
                const t = out.tyres[d.id];
                const pos = out.grid.findIndex((g) => g.driverId === d.id) + 1;
                return (
                  <div key={d.id} className="row between" style={{ marginTop: 8 }}>
                    <span>{d.first} <b>{d.last}</b> larga em <b>{pos}º</b></span>
                    {t && <span className="row" style={{ gap: 6 }}><TyreChip c={t.tyre} wear={t.wear} /> {t.tyre}</span>}
                  </div>
                );
              })}
              {!wet && <p className="dim" style={{ fontSize: 13, marginTop: 10 }}>Na corrida é obrigatório usar pelo menos dois compostos de pneu seco. Quem não trocar é desclassificado (com chuva a regra não vale).</p>}
            </div>
            <button className="btn primary big" onClick={() => onDone(out, qc)}>Definir estratégia</button>
          </>
        )}
      </section>
    </div>
  );
}

function QSessionTable({ world, rows }: { world: World; rows: QualiOutcome["sessions"][number] }) {
  const best = rows[0]?.time ?? 0;
  return (
    <table className="t qgrid">
      <thead>
        <tr>
          <th>Pos</th>
          <th>Piloto</th>
          <th>Pneu</th>
          <th className="r">Tempo</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const d = world.drivers[r.driverId];
          const t = world.teams[d.teamId!];
          return (
            <tr key={r.driverId} className={(t.isPlayer ? "me " : "") + (r.out ? "elim" : "")}>
              <td className="num">{i + 1}</td>
              <td><div className="row" style={{ gap: 6 }}><TeamLogo team={t} size={18} />{d.first} <b>{d.last}</b>{r.out && <span className="dim"> eliminado</span>}</div></td>
              <td><TyreChip c={r.tyre} wear={r.laps} /></td>
              <td className={"r num" + (i === 0 ? " fast" : "")}>{i === 0 ? fmtLap(r.time) : `+${(r.time - best).toFixed(3)}`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ═══════════ Classificação do endurance ═══════════
export function QualiEndurance({ eventIndex, mine, onDone }: { eventIndex: number; mine: Driver[]; onDone: (q: QualiOutcome, eq: EnduQPlan) => void }) {
  const { world } = useGame();
  const [plan, setPlan] = useState<EnduQPlan>(() => defaultEnduPlan(world));
  const [running, setRunning] = useState<number | null>(null);
  const base = useMemo(() => canonicalClone(world), [world]);
  const laps = plan.runs * plan.fuel;
  function landed() {
    setRunning(null);
    onDone(enduranceQuali(base, eventIndex, plan), plan);
  }
  return (
    <div className="race-body">
      <div className="stack" style={{ gap: 16 }}>
        {running ? (
          <SessionTrack world={world} eventIndex={eventIndex} laps={Math.min(12, laps)} lapMs={650} runKey={running} label="Classificação ao vivo" onDone={landed} />
        ) : (
          <SessionTrack world={world} eventIndex={eventIndex} laps={9999} lapMs={1600} runKey={-20} label="Pista" />
        )}
      </div>
      <section className="orders">
        <div className="order-card">
          <h3>Classificação <span className="muted">1 hora, todos os carros na pista</span></h3>
          <p className="muted" style={{ fontSize: 14 }}>
            A primeira volta de cada saída é de aquecimento; as outras valem tempo. Menos combustível deixa o carro mais leve, mas sobram menos voltas para achar pista livre no tráfego. O pneu da classificação não vai para a corrida.
          </p>
          <div className="row between" style={{ marginTop: 10 }}>
            <span className="muted">Quem classifica</span>
            <Seg label="Piloto da classificação" value={plan.driverId} onChange={(v) => setPlan({ ...plan, driverId: v })} options={mine.map((d) => ({ v: d.id, l: d.last }))} />
          </div>
          <div className="row between" style={{ marginTop: 8 }}>
            <span className="muted">Saídas</span>
            <Seg label="Saídas" value={String(plan.runs) as "1" | "2" | "3"} onChange={(v) => setPlan({ ...plan, runs: Number(v) })} options={["1", "2", "3"].map((v) => ({ v: v as "1" | "2" | "3", l: v }))} />
          </div>
          <div className="row between wrap" style={{ marginTop: 8, gap: 8 }}>
            <span className="muted">Combustível por saída</span>
            <span className="row" style={{ gap: 8 }}>
              <input type="range" min={2} max={8} value={plan.fuel} aria-label="Voltas de combustível" onChange={(e) => setPlan({ ...plan, fuel: Number(e.target.value) })} />
              <b className="num">{plan.fuel} voltas</b>
            </span>
          </div>
          <p className="dim" style={{ fontSize: 12, marginTop: 6 }}>{plan.runs} × ({plan.fuel - 1} lançada{plan.fuel - 1 > 1 ? "s" : ""} + 1 de aquecimento)</p>
        </div>
        <button className="btn primary big" disabled={!!running} onClick={() => setRunning(Date.now())}>Começar a classificação</button>
      </section>
    </div>
  );
}
