"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { cat, weekLabel } from "@/game/data";
import { lapsFor } from "@/game/generate";
import { money } from "@/game/market";
import { applyRace, playerTeam } from "@/game/season";
import { COMPOUND, forecast, fmtLap, qualify, simulateWhole, startRace, stepLap, tyreLife, type Compound, type RaceState } from "@/game/sim";
import type { Strategy } from "@/game/types";
import { useGame } from "./ctx";
import RaceCanvas, { type RaceView } from "./RaceCanvas";
import TrackCanvas from "./TrackCanvas";
import { Nat, Seg, TeamLogo } from "./ui";

type Stage = "briefing" | "quali" | "strategy" | "race" | "done";
const SPEEDS = { "1": 1500, "3": 520, "8": 190 } as const;

function TyreDot({ c }: { c: Compound }) {
  return (
    <span className="tyre" style={{ borderColor: COMPOUND[c].color, color: COMPOUND[c].color }} title={`Pneu ${c}`}>
      {COMPOUND[c].short[0]}
    </span>
  );
}

function StartLights({ on, out }: { on: number; out: boolean }) {
  return (
    <div className={"lights" + (out ? " out" : "")} aria-live="assertive" aria-label={out ? "Luzes apagadas, largada!" : `${on} de 5 luzes acesas`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="light-col">
          <span className={i < on && !out ? "lit" : ""} />
          <span className={i < on && !out ? "lit" : ""} />
        </div>
      ))}
      {out && <div className="lights-go">Luzes apagadas!</div>}
    </div>
  );
}

export default function RaceWeekend({ eventIndex, onClose }: { eventIndex: number; onClose: () => void }) {
  const { world, act } = useGame();
  const team = playerTeam(world);
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const fc = useMemo(() => forecast(world, eventIndex), [world, eventIndex]);
  const laps = lapsFor(track, team.tier);
  const mine = team.driverIds.map((id) => world.drivers[id]);
  const [stage, setStage] = useState<Stage>("briefing");
  const [risk, setRisk] = useState<Record<string, "seguro" | "normal" | "ataque">>({});
  const [quali, setQuali] = useState<{ driverId: string; time: number }[]>([]);
  const [strat, setStrat] = useState<Record<string, Strategy>>(() => {
    const o: Record<string, Strategy> = {};
    for (const d of mine) o[d.id] = { startTyre: "médio", stops: 1, pace: "normal" };
    return o;
  });
  const [st, setSt] = useState<RaceState | null>(null);
  const [speed, setSpeed] = useState<keyof typeof SPEEDS>("3");
  const [paused, setPaused] = useState(false);
  const [lightsOn, setLightsOn] = useState(0);
  const [lightsOut, setLightsOut] = useState(false);
  const [racing, setRacing] = useState(false);
  const [follow, setFollow] = useState<string>("all");
  const [summary, setSummary] = useState<{ moneyBefore: number; moneyAfter: number } | null>(null);
  const stRef = useRef<RaceState | null>(null);
  const worldRef = useRef(world);
  worldRef.current = world;
  const view = useRef<RaceView>({ st: null, lapMs: SPEEDS["3"], paused: false, lapStart: 0, follow: null, lights: true, celebrate: null });
  view.current.lapMs = SPEEDS[speed];
  view.current.paused = paused;
  view.current.follow = follow === "all" ? null : follow;
  const trackMemo = useMemo(() => ({ id: track.id, kind: track.kind, seed: track.seed }), [track.id, track.kind, track.seed]);

  // laço da corrida
  useEffect(() => {
    if (stage !== "race" || paused || !racing) return;
    const id = setInterval(() => {
      const cur = stRef.current;
      if (!cur || cur.finished) return;
      stepLap(worldRef.current, cur);
      view.current.lapStart = performance.now();
      view.current.st = cur;
      setSt({ ...cur });
    }, SPEEDS[speed]);
    return () => clearInterval(id);
  }, [stage, paused, speed, racing]);

  // semáforo
  useEffect(() => {
    if (stage !== "race" || racing) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timers: any[] = [];
    if (reduce) {
      setLightsOut(true);
      view.current.lights = false;
      view.current.lapStart = performance.now();
      setRacing(true);
      return;
    }
    for (let i = 1; i <= 5; i++) timers.push(setTimeout(() => setLightsOn(i), i * 620));
    timers.push(
      setTimeout(() => {
        setLightsOut(true);
        view.current.lights = false;
        view.current.lapStart = performance.now();
        setRacing(true);
      }, 5 * 620 + 500 + Math.random() * 900),
    );
    timers.push(setTimeout(() => setLightsOut(false), 5 * 620 + 2600));
    return () => timers.forEach(clearTimeout);
  }, [stage, racing]);

  function runQuali() {
    const r: Record<string, number> = {};
    for (const dd of mine) r[dd.id] = risk[dd.id] === "seguro" ? -0.6 : risk[dd.id] === "ataque" ? 1 : 0;
    setQuali(qualify(world, eventIndex, r));
    setStage("quali");
  }

  function go() {
    const s = startRace(world, eventIndex, quali, strat);
    stRef.current = s;
    view.current.st = s;
    view.current.lights = true;
    setSt({ ...s });
    setStage("race");
  }

  function finish(state: RaceState) {
    const before = world.player.money;
    const after = act((w) => {
      applyRace(w, state);
      return w.player.money;
    });
    const podium = state.cars.some((c) => c.player && !c.dnf && c.pos <= 3);
    view.current.celebrate = podium ? [team.colors.primary, team.colors.secondary, team.colors.accent, "#ffffff"] : null;
    setSummary({ moneyBefore: before, moneyAfter: after });
    setStage("done");
  }

  function simulateAll() {
    const s = simulateWhole(world, eventIndex, {});
    stRef.current = s;
    view.current.st = s;
    view.current.lights = false;
    setRacing(true);
    setSt({ ...s });
    finish(s);
  }

  function order(driverId: string, patch: Partial<RaceState["cars"][number]>) {
    const cur = stRef.current;
    if (!cur) return;
    const c = cur.cars.find((x) => x.driverId === driverId);
    if (!c) return;
    Object.assign(c, patch);
    setSt({ ...cur });
  }

  const name = (id: string) => {
    const dd = world.drivers[id];
    return dd ? `${dd.first[0]}. ${dd.last}` : "?";
  };

  const sorted = st ? st.cars.slice().sort((a, b) => a.pos - b.pos) : [];
  const leader = sorted[0];

  return (
    <div className="race" role="dialog" aria-modal="true" aria-label={`Fim de semana em ${track.country}`}>
      <div className="livery" />
      <header className="race-head">
        <div>
          <div className="muted" style={{ fontSize: 13 }}>Etapa {ev.round} · {weekLabel(ev.week)} · {cat(team.tier).name}</div>
          <h2><Nat code={track.nat} /> GP de {track.country}</h2>
        </div>
        <div className="muted" style={{ fontSize: 14 }}>{track.name} · {track.kind} · {laps} voltas</div>
        <div className="chip" style={{ borderColor: fc.wet ? "var(--blue)" : "var(--line)" }}>{fc.wet ? "Chuva" : "Seco"} · previsão {fc.chance}%</div>
        <span style={{ flex: 1 }} />
        {stage !== "race" && stage !== "done" && <button className="btn" onClick={simulateAll}>Simular sem assistir</button>}
        {stage === "done" && <button className="btn primary" onClick={onClose}>Voltar ao paddock</button>}
        {stage !== "done" && stage !== "race" && <button className="btn ghost" onClick={onClose}>Fechar</button>}
      </header>

      {(stage === "briefing" || stage === "quali" || stage === "strategy") && (
        <div className="race-body">
          <section className="trackbox">
            <TrackCanvas track={trackMemo} wet={fc.wet} label={`Traçado de ${track.name}`} />
            <div className="trackfacts">
              <span>{track.kind === "rápida" ? "Motor pesa mais" : track.kind === "travada" ? "Chassi e suspensão decidem" : track.kind === "rua" ? "Muros perto; ultrapassar é raro" : "Pista equilibrada"}</span>
              <span>Ultrapassagem {track.overtaking > 0.6 ? "fácil" : track.overtaking > 0.35 ? "média" : "difícil"}</span>
              <span>Desgaste {track.deg > 1.15 ? "alto" : track.deg < 0.9 ? "baixo" : "médio"}</span>
            </div>
          </section>

          {stage === "briefing" && (
            <section className="orders">
              <div className="order-card">
                <h3>Classificação</h3>
                <p className="muted" style={{ fontSize: 14 }}>Ataque rende décimos, mas aumenta a chance de errar a volta rápida.</p>
                {mine.map((dd) => (
                  <div key={dd.id} className="row between" style={{ marginTop: 10 }}>
                    <span>{dd.first} <b>{dd.last}</b></span>
                    <Seg label={`Abordagem de ${dd.last}`} value={risk[dd.id] || "normal"} onChange={(v) => setRisk({ ...risk, [dd.id]: v })} options={[{ v: "seguro", l: "Seguro" }, { v: "normal", l: "Normal" }, { v: "ataque", l: "Ataque" }]} />
                  </div>
                ))}
                <button className="btn primary big" style={{ width: "100%", marginTop: 16 }} onClick={runQuali}>Disputar a classificação</button>
              </div>
            </section>
          )}

          {stage === "quali" && (
            <section className="panel scroll">
              <h3>Grid de largada</h3>
              <table className="t">
                <tbody>
                  {quali.map((q, i) => {
                    const dd = world.drivers[q.driverId];
                    const t = world.teams[dd.teamId!];
                    return (
                      <tr key={q.driverId} className={t.isPlayer ? "me" : ""}>
                        <td className="num">{i + 1}</td>
                        <td><div className="row" style={{ gap: 6 }}><TeamLogo team={t} size={18} />{dd.first} <b>{dd.last}</b></div></td>
                        <td className={"r num" + (i === 0 ? " fast" : "")}>{i === 0 ? fmtLap(q.time) : `+${(q.time - quali[0].time).toFixed(3)}`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <button className="btn primary big" style={{ width: "100%", marginTop: 12 }} onClick={() => setStage("strategy")}>Definir estratégia</button>
            </section>
          )}

          {stage === "strategy" && (
            <section className="orders">
              {mine.map((dd) => {
                const s = strat[dd.id];
                const lives = (["macio", "médio", "duro"] as Compound[]).map((c) => ({ c, l: Math.round(tyreLife(c, track, world, dd, true)) }));
                return (
                  <div key={dd.id} className="order-card">
                    <h3>{dd.first} {dd.last} <span className="muted">larga em {quali.findIndex((q) => q.driverId === dd.id) + 1}º</span></h3>
                    {fc.wet ? (
                      <p className="muted">Pista molhada: todos largam de pneus de chuva.</p>
                    ) : (
                      <>
                        <div className="row between" style={{ marginTop: 8 }}>
                          <span className="muted">Pneu de largada</span>
                          <Seg label="Pneu de largada" value={s.startTyre} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, startTyre: v } })} options={[{ v: "macio", l: "Macio" }, { v: "médio", l: "Médio" }, { v: "duro", l: "Duro" }]} />
                        </div>
                        <div className="row between" style={{ marginTop: 8 }}>
                          <span className="muted">Paradas planejadas</span>
                          <Seg label="Paradas" value={String(s.stops) as "0" | "1" | "2"} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, stops: Number(v) } })} options={[{ v: "0", l: "Nenhuma" }, { v: "1", l: "Uma" }, { v: "2", l: "Duas" }]} />
                        </div>
                      </>
                    )}
                    <div className="row between" style={{ marginTop: 8 }}>
                      <span className="muted">Ritmo inicial</span>
                      <Seg label="Ritmo" value={s.pace} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, pace: v } })} options={[{ v: "poupar", l: "Poupar" }, { v: "normal", l: "Normal" }, { v: "atacar", l: "Atacar" }]} />
                    </div>
                    {!fc.wet && (
                      <div className="tyrelife">
                        {lives.map((x) => (
                          <div key={x.c}>
                            <TyreDot c={x.c} />
                            <span className="num">{x.l}</span>
                            <span className="dim">voltas</span>
                          </div>
                        ))}
                        <div className="dim" style={{ alignSelf: "center" }}>corrida de {laps}</div>
                      </div>
                    )}
                  </div>
                );
              })}
              <button className="btn primary big" onClick={go}>Ir para o grid</button>
            </section>
          )}
        </div>
      )}

      {(stage === "race" || stage === "done") && st && (
        <div className="race-body">
          <div className="stack" style={{ gap: 16 }}>
            <section className="trackbox live">
              <RaceCanvas track={trackMemo} wet={st.wet} world={world} view={view} label="Pista ao vivo" />
              <div className="lapcount">{Math.min(st.lap, st.laps)}<small>/{st.laps}</small></div>
              <div className="camsel">
                <Seg label="Câmera" value={follow} onChange={setFollow} options={[{ v: "all", l: "Pista inteira" }, ...mine.map((d) => ({ v: d.id, l: d.last }))]} />
              </div>
              {stage === "race" && !racing && <StartLights on={lightsOn} out={lightsOut} />}
              {stage === "race" && racing && lightsOut && <StartLights on={0} out />}
              {st.finished && <div className="flag" aria-hidden="true" />}
            </section>
            {stage === "race" && (
              <section className="orders">
                <div className="row between wrap">
                  <Seg label="Velocidade" value={speed} onChange={setSpeed} options={[{ v: "1", l: "1×" }, { v: "3", l: "3×" }, { v: "8", l: "8×" }]} />
                  <div className="row">
                    <button className="btn" onClick={() => setPaused(!paused)} disabled={st.finished || !racing}>{paused ? "Continuar" : "Pausar"}</button>
                    {st.finished ? (
                      <button className="btn primary" onClick={() => finish(st)}>Ver resultado</button>
                    ) : (
                      <button className="btn" disabled={!racing} onClick={() => { const cur = stRef.current!; while (!cur.finished) stepLap(world, cur); view.current.st = cur; setSt({ ...cur }); }}>Pular para o fim</button>
                    )}
                  </div>
                </div>
                {st.cars.filter((c) => c.player).map((c) => {
                  const dd = world.drivers[c.driverId];
                  const life = tyreLife(c.tyre, track, world, dd, true);
                  const wear = Math.min(100, Math.round((c.tyreAge / life) * 100));
                  return (
                    <div key={c.driverId} className="order-card">
                      <div className="row between">
                        <b>{dd.first} {dd.last}</b>
                        <span className="pos-badge">{c.dnf ? "Fora" : `P${c.pos}`}</span>
                      </div>
                      {c.dnf ? (
                        <p className="bad" style={{ fontSize: 14 }}>Abandono: {c.dnf}.</p>
                      ) : (
                        <>
                          <div className="row between" style={{ fontSize: 14, margin: "6px 0" }}>
                            <span className="row" style={{ gap: 6 }}><TyreDot c={c.tyre} /> {c.tyre} · {Math.round(c.tyreAge)} voltas</span>
                            <span className={wear > 90 ? "bad" : wear > 70 ? "warn" : "muted"}>desgaste {wear}%</span>
                          </div>
                          <div className="wear"><i style={{ width: `${wear}%`, background: wear > 90 ? "var(--red)" : wear > 70 ? "var(--amber)" : "var(--green)" }} /></div>
                          <div className="row between wrap" style={{ gap: 8, marginTop: 8 }}>
                            <Seg label="Ritmo" value={c.mode} onChange={(v) => order(c.driverId, { mode: v })} options={[{ v: "poupar", l: "Poupar" }, { v: "normal", l: "Normal" }, { v: "atacar", l: "Atacar" }]} />
                            <div className="row" style={{ gap: 4 }}>
                              {c.pitRequest ? (
                                <button className="btn small" onClick={() => order(c.driverId, { pitRequest: null })}>Cancelar box ({c.pitRequest})</button>
                              ) : (
                                (st.wet ? (["chuva"] as Compound[]) : (["macio", "médio", "duro"] as Compound[])).map((cp) => (
                                  <button key={cp} className="btn small" disabled={!racing} onClick={() => order(c.driverId, { pitRequest: cp })} title={`Chamar para o box e colocar ${cp}`}>
                                    Box: {cp}
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                          {c.plan.length > 0 && !c.pitRequest && <div className="dim" style={{ fontSize: 12, marginTop: 6 }}>Plano: próxima parada para {c.plan.join(", depois ")}.</div>}
                        </>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
            {stage === "done" && summary && (
              <section className="podium-wrap">
                <div className="podium">
                  {[1, 0, 2].map((i) => {
                    const c = sorted[i];
                    if (!c) return <div key={i} />;
                    const d = world.drivers[c.driverId];
                    const t = world.teams[c.teamId];
                    return (
                      <div key={i} className={"step s" + (i + 1)} style={{ ["--c1" as any]: t.colors.primary, ["--c2" as any]: t.colors.secondary }}>
                        <TeamLogo team={t} size={40} />
                        <div className="pn">{d.first} <b>{d.last}</b></div>
                        <div className="block"><span>{i + 1}</span></div>
                      </div>
                    );
                  })}
                </div>
                <p className="muted" style={{ textAlign: "center", marginTop: 12 }}>
                  {st.cars.filter((c) => c.player).map((c) => `${name(c.driverId)}: ${c.dnf ? "abandono" : c.pos + "º"}`).join(" · ")}. Saldo do fim de semana: <b className={summary.moneyAfter - summary.moneyBefore >= 0 ? "good" : "bad"}>{money(summary.moneyAfter - summary.moneyBefore)}</b>.
                </p>
              </section>
            )}
            <section className="panel">
              <h3>Rádio e direção de prova</h3>
              <div className="log" aria-live="polite">
                {st.log.slice().reverse().slice(0, 60).map((l, i) => (
                  <div key={i} className={l.tone === "good" ? "good" : l.tone === "bad" ? "bad" : l.tone === "fast" ? "fast" : ""}>
                    <span className="lap">V{l.lap}</span>{l.text}
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="panel tower" aria-label="Torre de tempos">
            <div className="tower-head">
              <span>Volta {Math.min(st.lap, st.laps)} de {st.laps}</span>
              {st.fastest && <span className="fast">{name(st.fastest.driverId)} {fmtLap(st.fastest.time)}</span>}
            </div>
            {sorted.map((c) => {
              const t = world.teams[c.teamId];
              const fastest = st.fastest?.driverId === c.driverId;
              const moved = c.grid - c.pos;
              return (
                <div key={c.driverId} className={"tr" + (c.player ? " me" : "") + (c.dnf ? " out" : "")} style={c.player ? { ["--c1" as any]: t.colors.primary } : undefined}>
                  <span className="num">{c.dnf ? "Ab" : c.pos}</span>
                  <span className="stripe" style={{ background: t.colors.primary }} />
                  <span style={{ overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                    {name(c.driverId)} {c.pitLaps.includes(st.lap) && <span className="pitflag">PIT</span>}
                    {!c.dnf && st.lap > 0 && moved !== 0 && <span className={"mv " + (moved > 0 ? "up" : "down")}>{moved > 0 ? "▲" : "▼"}{Math.abs(moved)}</span>}
                  </span>
                  <span className="num" style={{ textAlign: "right", color: "var(--muted)" }}>{c.dnf ? c.dnf.slice(0, 7) : c === leader ? "Líder" : `+${(c.total - leader.total).toFixed(1)}`}</span>
                  <span className={"num" + (fastest ? " fast" : "")} style={{ textAlign: "right" }}>{c.lastLap ? fmtLap(c.lastLap) : "—"}</span>
                  <TyreDot c={c.tyre} />
                </div>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}
