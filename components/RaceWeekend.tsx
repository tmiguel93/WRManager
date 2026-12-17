"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { cat, isEndurance, weekLabel } from "@/game/data";
import { lapsFor, ovr } from "@/game/generate";
import { payReserves } from "@/game/paydrivers";
import { money } from "@/game/market";
import { playerTeam } from "@/game/season";
import type { Decision, RaceInput } from "@/game/racereplay";
import { canonicalClone } from "@/game/hash";
import { FUEL_FRACTIONS, sessionName, weekendFor, type EnduQPlan, type QChoices, type QualiOutcome } from "@/game/weekend";
import { PracticeStage, QualiEndurance, QualiFormula, TyreChip } from "./Weekend";
import { mandatoryDone, radioTalk, bestCompound, classPos, COMPOUND, FLAG_LABEL, flagNow, forecast, fmtLap, gripFactor, isNeutral, isSlick, nextDriver, qualify, raceClock, relationOf, simulateWhole, startRace, stepLap, teamOrder, teamOrderBlock, trackState, tyreLife, type CarState, type Compound, type Flag, type RaceState, type TeamOrder } from "@/game/sim";
import type { Strategy, World } from "@/game/types";
import { useGame } from "./ctx";
import RaceCanvas, { type RaceView } from "./RaceCanvas";
import TrackCanvas from "./TrackCanvas";
import { Nat, Seg, TeamLogo } from "./ui";

type Stage = "briefing" | "practice" | "quali" | "grid" | "strategy" | "race" | "done";
// 1× = 1,5× o tempo real (fórmula); no endurance 1× cabe em 45 min a 2 h, conforme a categoria
const SPEED_MULT = { "1": 1.5, "2": 3, "4": 6 } as const;
type Speed = keyof typeof SPEED_MULT;
function lapMsFor(st: RaceState | null, speed: Speed) {
  if (!st) return 1500;
  if (st.endurance) return (((st.minutes1x || 60) * 60000) / st.laps) * (1.5 / SPEED_MULT[speed]);
  return (st.baseLap * 1000) / SPEED_MULT[speed];
}
/** Número de paradas no box (pneus/combustível). */
function StopsPill({ n }: { n: number }) {
  return (
    <span className={"stops" + (n === 0 ? " zero" : "")} title={`${n} parada${n === 1 ? "" : "s"} no box`} aria-label={`${n} paradas`}>
      {n}
    </span>
  );
}

const TYRE_NAME: Record<Compound, string> = { macio: "Macio", médio: "Médio", duro: "Duro", inter: "Inter", chuva: "Chuva" };
function PitButtons({ w, disabled, onPick }: { w: number; disabled: boolean; onPick: (c: Compound) => void }) {
  const best = bestCompound(w);
  return (
    <div className="pitbtns" role="group" aria-label="Chamar para o box">
      <span className="dim">Box:</span>
      {(["macio", "médio", "duro", "inter", "chuva"] as Compound[]).map((cp) => {
        const ideal = isSlick(best) ? isSlick(cp) : cp === best;
        return (
          <button key={cp} className={"btn small" + (ideal ? "" : " off")} disabled={disabled} onClick={() => onPick(cp)} title={`Chamar para o box e colocar ${TYRE_NAME[cp].toLowerCase()}${ideal ? "" : " (não é o ideal para a pista agora)"}`}>
            <i className="tdot" style={{ background: COMPOUND[cp].color }} />
            {TYRE_NAME[cp]}
          </button>
        );
      })}
    </div>
  );
}

function rainLabel(r: number) {
  return r <= 0 ? "sem chuva" : r < 0.35 ? "garoa" : r < 0.65 ? "chuva moderada" : "chuva forte";
}

function WeatherCard({ st }: { st: RaceState }) {
  const w = st.wetness ?? 0;
  const r = st.rain ?? 0;
  const best = bestCompound(w);
  const mine = st.cars.filter((c) => c.player && !c.dnf);
  const wrong = mine.filter((c) => (isSlick(best) ? !isSlick(c.tyre) : c.tyre !== best));
  return (
    <div className="wxcard">
      <div className="wxsky" data-rain={r > 0.6 ? "forte" : r > 0 ? "fraca" : "seco"} aria-hidden="true" />
      <div>
        <b>Pista {trackState(w)}</b> <span className="dim">· {rainLabel(r)} · umidade {Math.round(w * 100)}%</span>
        <div className="dim" style={{ fontSize: 13 }}>
          Pneu ideal agora: <b style={{ color: COMPOUND[best === "médio" ? "médio" : best].color }}>{isSlick(best) ? "slick" : best === "inter" ? "intermediário" : "chuva"}</b>
          {wrong.length > 0 && (
            <span className="bad">
              {" "}· {wrong.length === mine.length && mine.length > 1 ? "seus carros estão" : `${wrong.length === 1 ? "um carro está" : "carros estão"}`} com pneu errado (~{((gripFactor(wrong[0].tyre, w) - gripFactor(best, w)) * st.baseLap).toFixed(1)} s por volta)
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Sob SC/VSC/FCY o pelotão anda devagar: a volta dura mais na tela. */
function flagMult(st: RaceState | null) {
  const f = st ? flagNow(st) : "green";
  return f === "sc" || f === "vsc" || f === "fcy" ? 1.35 : 1;
}

function FlagBanner({ st }: { st: RaceState }) {
  const f: Flag = flagNow(st);
  const rc = st.rc;
  const restart = rc?.restart === st.lap && f === "green";
  if (f === "green" && !restart) return null;
  const tone = f === "red" ? "red" : restart ? "green" : f === "slow" ? "orange" : "yellow";
  let sub = "";
  if (f === "sc") sub = rc && st.lap === rc.until ? (st.endurance ? "sai nesta volta" : "entra nesta volta") : "proibido ultrapassar";
  else if (f === "vsc") sub = "ritmo controlado";
  else if (f === "fcy") sub = "80 km/h · box fechado";
  else if (f === "slow") sub = `80 km/h no trecho ${Math.floor((rc?.at ?? 0) * 3) + 1}`;
  else if (f === "yellow" || f === "dyellow") sub = `trecho ${Math.floor((rc?.at ?? 0) * 3) + 1}`;
  else if (f === "red") sub = "corrida suspensa";
  return (
    <div className={"flagbar " + tone} role="status" aria-live="polite">
      <b>{restart ? (rc?.standing ? "Relargada" : "Bandeira verde") : FLAG_LABEL[f]}</b>
      {sub && <span>{sub}</span>}
    </div>
  );
}

/** Hora do dia e escuridão (0..1) durante uma prova longa. */
function dayClock(st: RaceState) {
  const { now, total } = raceClock(st);
  const startH = total >= 12 ? 15 : total >= 6 ? 16 : 17;
  const h = (startH + now) % 24;
  const dark = h >= 20 || h < 5 ? 1 : h >= 18.5 ? (h - 18.5) / 1.5 : h < 6.5 ? 1 - (h - 5) / 1.5 : 0;
  return { now, total, h, dark };
}
const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;

function Bar({ v, label, tone }: { v: number; label: string; tone?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(v * 100)));
  return (
    <div className="ebar" title={`${label}: ${pct}%`}>
      <span className="dim">{label}</span>
      <div className="wear"><i style={{ width: `${pct}%`, background: tone || (pct > 85 ? "var(--red)" : pct > 65 ? "var(--amber)" : "var(--green)") }} /></div>
    </div>
  );
}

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
  const mine = team.driverIds.map((id) => world.drivers[id]).filter(Boolean);
  const endu = isEndurance(team.tier);
  const ccat = cat(team.tier);
  // no endurance um carro, identificado pelo primeiro piloto da tripulação
  const units = endu ? mine.slice(0, 1) : mine;
  const wk = weekendFor(world, eventIndex);
  const [stage, setStage] = useState<Stage>(() => (wk?.phase === "quali" ? "quali" : "briefing"));
  const [qOut, setQOut] = useState<QualiOutcome | null>(null);
  const qcUsed = useRef<QChoices>({});
  const eqUsed = useRef<EnduQPlan | undefined>(undefined);
  const [quali, setQuali] = useState<{ driverId: string; time: number }[]>([]);
  const [strat, setStrat] = useState<Record<string, Strategy>>(() => {
    const o: Record<string, Strategy> = {};
    for (const d of mine) o[d.id] = { startTyre: "médio", stops: 1, pace: "normal", startDriver: 0, doubleStint: false };
    return o;
  });
  const [st, setSt] = useState<RaceState | null>(null);
  const [speed, setSpeed] = useState<Speed>("1");
  const [orderMsg, setOrderMsg] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [lightsOn, setLightsOn] = useState(0);
  const [lightsOut, setLightsOut] = useState(false);
  const [racing, setRacing] = useState(false);
  const [follow, setFollow] = useState<string>("all");
  const [summary, setSummary] = useState<{ moneyBefore: number; moneyAfter: number } | null>(null);
  const stRef = useRef<RaceState | null>(null);
  // A corrida na tela roda numa cópia do mundo (o rádio e as ordens mexem na moral dela).
  // Cada decisão do jogador fica anotada com a volta; no fim o servidor refaz a prova com elas
  // e o resultado oficial é o dele.
  const raceWorld = useRef<World | null>(null);
  const decisions = useRef<Decision[]>([]);
  const stratUsed = useRef<Record<string, Strategy>>({});
  const rworld = raceWorld.current ?? world;
  const note = (d: Decision) => decisions.current.push(d);
  const view = useRef<RaceView>({ st: null, lapMs: 1500, paused: false, lapStart: 0, follow: null, lights: true, celebrate: null, night: 0 });
  const lapMs = lapMsFor(st, speed) * flagMult(st);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  view.current.lapMs = lapMs;
  const clock = st?.endurance ? dayClock(st) : null;
  view.current.night = clock ? clock.dark : 0;
  view.current.paused = paused;
  view.current.follow = follow === "all" ? null : follow;
  const trackMemo = useMemo(() => ({ id: track.id, kind: track.kind, seed: track.seed }), [track.id, track.kind, track.seed]);

  // laço da corrida: cada volta é calculada no início e animada durante lapMs.
  // A última volta também é animada antes da bandeirada aparecer.
  const pendingFinish = useRef(false);
  function tick() {
    const cur = stRef.current;
    if (!cur) return;
    if (pendingFinish.current) {
      pendingFinish.current = false;
      cur.finished = true;
    } else {
      if (cur.finished) return;
      stepLap(raceWorld.current!, cur);
      if (cur.finished && cur.lap >= cur.laps) {
        cur.finished = false;
        pendingFinish.current = true;
      }
      view.current.lapStart = performance.now();
    }
    view.current.st = cur;
    setSt({ ...cur });
  }
  function skipToEnd() {
    const cur = stRef.current!;
    pendingFinish.current = false;
    if (cur.lap >= cur.laps) cur.finished = true;
    while (!cur.finished) stepLap(raceWorld.current!, cur);
    view.current.st = cur;
    setSt({ ...cur });
  }
  useEffect(() => {
    if (stage !== "race" || paused || !racing) return;
    // cada volta dura o seu próprio tempo (mais longa sob neutralização)
    const dur = () => lapMsFor(stRef.current, speedRef.current) * flagMult(stRef.current);
    let timer: ReturnType<typeof setTimeout>;
    const loop = () => {
      tick();
      timer = setTimeout(loop, dur());
    };
    // largada: a primeira volta começa a andar na hora
    if (stRef.current && stRef.current.lap === 0) tick();
    timer = setTimeout(loop, dur());
    return () => clearTimeout(timer);
  }, [stage, paused, speed, racing]);

  // o aviso "Luzes apagadas!" some sozinho
  useEffect(() => {
    if (!lightsOut) return;
    const t = setTimeout(() => setLightsOut(false), 2000);
    return () => clearTimeout(t);
  }, [lightsOut]);

  // atalho de teste (só em desenvolvimento): window.__race.step(n) avança n voltas
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as any).__race = {
      step: (n: number) => {
        const cur = stRef.current;
        if (!cur) return;
        for (let i = 0; i < n && !cur.finished; i++) stepLap(raceWorld.current!, cur);
        view.current.lapStart = performance.now();
        view.current.st = cur;
        setSt({ ...cur });
      },
      // muda a chuva (0..1) e a umidade da pista
      rain: (r: number, wet?: number) => {
        const cur = stRef.current;
        if (!cur) return;
        cur.rain = r;
        if (wet != null) cur.wetness = wet;
        setSt({ ...cur });
      },
      // punição de teste no primeiro carro do jogador
      pen: () => {
        const cur = stRef.current;
        if (!cur) return;
        const c = cur.cars.find((x) => x.player && !x.dnf)!;
        c.penSec = (c.penSec ?? 0) + 5;
        c.tl = 3;
        cur.log.push({ lap: cur.lap, text: "[teste] Comissários: 5 s de punição (limites de pista).", tone: "bad", kind: "pen" });
        setSt({ ...cur });
      },
      // força um acidente de um carro da IA com a bandeira pedida (sc, vsc, red, fcy, slow, dyellow)
      crash: (flag: Flag, laps = 3) => {
        const cur = stRef.current;
        if (!cur) return;
        const c = cur.cars.filter((x) => !x.dnf && !x.player).sort((a, b) => a.pos - b.pos)[2];
        c.dnf = flag === "dyellow" || flag === "slow" ? "Motor" : "Acidente";
        c.dnfLap = cur.lap;
        c.dnfAt = 0.3;
        cur.rc = { flag, until: cur.lap + laps, since: cur.lap + 1, at: 0.3, restart: ["sc", "vsc", "fcy", "red"].includes(flag) ? cur.lap + laps + 1 : undefined, standing: flag === "red" };
        cur.log.push({ lap: cur.lap, text: `[teste] ${FLAG_LABEL[flag]}`, tone: "flag", kind: "flag" });
        view.current.st = cur;
        setSt({ ...cur });
      },
    };
  }, []);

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
    return () => timers.forEach(clearTimeout);
  }, [stage, racing]);

  // fim da classificação: grid, pneus do parc fermé e plano de paradas padrão
  function qualiDone(q: QualiOutcome) {
    setQOut(q);
    setQuali(q.grid);
    if (!endu) {
      const o = { ...strat };
      for (const d of mine) {
        const t = q.tyres[d.id]?.tyre;
        const start = t === "macio" || t === "médio" || t === "duro" ? t : "médio";
        o[d.id] = { ...o[d.id], startTyre: start, stops: 1, plan: [start === "duro" ? "médio" : "duro"] };
      }
      setStrat(o);
      setStage("strategy");
    } else setStage("grid");
  }

  function go() {
    raceWorld.current = canonicalClone(world);
    decisions.current = [];
    stratUsed.current = structuredClone(strat);
    const s = startRace(raceWorld.current, eventIndex, quali, strat, qOut?.tyres ?? {});
    stRef.current = s;
    view.current.st = s;
    view.current.lights = true;
    setSt({ ...s });
    setStage("race");
  }

  function finish(state: RaceState, sim = false) {
    const before = world.player.money;
    const input: RaceInput = sim ? { eventIndex, sim: true } : { eventIndex, qc: qcUsed.current, eq: eqUsed.current, strat: stratUsed.current, decisions: decisions.current };
    const res = act<{ moneyBefore: number; moneyAfter: number } | undefined>("finishRace", input as unknown as Record<string, unknown>);
    const after = res ? res.moneyAfter : before;
    const podium = state.cars.some((c) => c.player && !c.dnf && (state.endurance ? classPos(state, c) : c.pos) <= 3);
    view.current.celebrate = podium ? [team.colors.primary, team.colors.secondary, team.colors.accent, "#ffffff"] : null;
    setSummary({ moneyBefore: before, moneyAfter: after });
    setStage("done");
  }

  function simulateAll() {
    const s = simulateWhole(canonicalClone(world), eventIndex, {});
    stRef.current = s;
    view.current.st = s;
    view.current.lights = false;
    setRacing(true);
    setSt({ ...s });
    finish(s, true);
  }

  const [talkMsg, setTalkMsg] = useState<Record<string, string>>({});
  const [pressDone, setPressDone] = useState<Record<string, string>>({});
  function RadioTalk({ c }: { c: CarState }) {
    const said = c.talk || {};
    const say = (kind: "praise" | "push") => {
      const cur = stRef.current!;
      note({ lap: cur.lap, kind: "radio", carKey: c.driverId, talk: kind });
      const msg = radioTalk(raceWorld.current!, cur, c.driverId, kind);
      view.current.st = stRef.current;
      setSt({ ...stRef.current! });
      setTalkMsg((m) => ({ ...m, [c.driverId]: msg }));
    };
    return (
      <div className="radiotalk" role="group" aria-label="Rádio com o piloto">
        <button className="btn small" disabled={!racing || !!said.praise} title="Elogiar pelo rádio: sobe a moral; se ele estiver indo bem, erra menos no resto da corrida" onClick={() => say("praise")}>
          👏 Elogiar
        </button>
        <button className="btn small" disabled={!racing || !!said.push} title="Cobrar pelo rádio: anda ~0,15 s mais rápido por volta, mas erra mais e a moral cai" onClick={() => say("push")}>
          📣 Cobrar
        </button>
        {talkMsg[c.driverId] && <span className="dim" style={{ fontSize: 12, flexBasis: "100%" }}>{talkMsg[c.driverId]}</span>}
      </div>
    );
  }

  function order(driverId: string, patch: Partial<CarState>) {
    const cur = stRef.current;
    if (!cur) return;
    const c = cur.cars.find((x) => x.driverId === driverId);
    if (!c) return;
    const clean: { mode?: CarState["mode"]; pitRequest?: Compound | null; swapRequest?: boolean; refuel?: number } = {};
    if ("mode" in patch) clean.mode = patch.mode;
    if ("pitRequest" in patch) clean.pitRequest = patch.pitRequest ?? null;
    if ("swapRequest" in patch) clean.swapRequest = !!patch.swapRequest;
    if ("refuel" in patch && typeof patch.refuel === "number") clean.refuel = patch.refuel;
    note({ lap: cur.lap, kind: "order", driverId, patch: clean });
    Object.assign(c, clean);
    setSt({ ...cur });
  }

  const name = (id: string) => {
    const dd = world.drivers[id];
    return dd ? `${dd.first[0]}. ${dd.last}` : "?";
  };

  const clsOrder = (c: CarState) => (st?.classes ? (cat(c.cls!).classFactor || 1) : 0);
  // endurance: torre agrupada por classe (mais rápida primeiro), abandonos no fim de cada classe
  const sorted = st ? st.cars.slice().sort((a, b) => clsOrder(a) - clsOrder(b) || Number(!!a.dnf) - Number(!!b.dnf) || a.pos - b.pos) : [];
  const leader = st ? st.cars.reduce((a, c) => (c.pos < a.pos ? c : a), st.cars[0]) : undefined!;
  // pódio: no endurance, da classe do jogador
  const podiumCars = st?.endurance ? st.cars.filter((c) => c.cls === st.tier && !c.dnf).sort((a, b) => a.total - b.total) : sorted;
  const crewNames = (c: CarState) => (c.crew || [c.driverId]).map((id) => world.drivers[id]?.last || "?").join(" / ");
  const carNo = (c: CarState) => `#${c.grid}`;
  const clsLeader = (c: CarState) => st!.cars.filter((x) => x.cls === c.cls && !x.dnf).reduce((a, x) => (x.total < a.total ? x : a), c);

  return (
    <div className="race" role="dialog" aria-modal="true" aria-label={`Fim de semana em ${track.country}`}>
      <div className="livery" />
      <header className="race-head">
        <div>
          <div className="muted" style={{ fontSize: 13 }}>Etapa {ev.round} · {weekLabel(ev.week)} · {ccat.name}</div>
          <h2><Nat code={track.nat} /> {endu ? `${ccat.hours} Horas de ${track.country}` : `GP de ${track.country}`}</h2>
        </div>
        <div className="muted" style={{ fontSize: 14 }}>{track.name} · {endu ? `${track.km ?? ""} km · ${laps} voltas · 3 pilotos por carro` : `${track.kind} · ${laps} voltas`}</div>
        {st && stage === "race" ? (
          <div className="chip" style={{ borderColor: (st.wetness ?? 0) > 0.18 ? "var(--blue)" : "var(--line)" }}>{(st.rain ?? 0) > 0 ? rainLabel(st.rain!) : "Sem chuva"} · pista {trackState(st.wetness ?? 0)}</div>
        ) : (
          <div className="chip" style={{ borderColor: fc.wet ? "var(--blue)" : "var(--line)" }}>{fc.wet ? "Chuva" : "Seco"} · previsão {fc.chance}%</div>
        )}
        <span style={{ flex: 1 }} />
        {stage !== "race" && stage !== "done" && <button className="btn" onClick={simulateAll}>Simular sem assistir</button>}
        {stage === "done" && <button className="btn primary" onClick={onClose}>Voltar ao paddock</button>}
        {stage !== "done" && stage !== "race" && <button className="btn ghost" onClick={onClose}>Fechar</button>}
      </header>

      {stage === "practice" && <PracticeStage eventIndex={eventIndex} endu={endu} mine={mine} onQuali={() => setStage("quali")} />}
      {stage === "quali" && !endu && <QualiFormula eventIndex={eventIndex} mine={mine} onDone={(q, qc) => { qcUsed.current = qc; qualiDone(q); }} />}
      {stage === "quali" && endu && <QualiEndurance eventIndex={eventIndex} mine={mine} onDone={(q, eq) => { eqUsed.current = eq; qualiDone(q); }} />}

      {(stage === "briefing" || stage === "grid" || stage === "strategy") && (
        <div className="race-body">
          <section className="trackbox">
            <TrackCanvas track={trackMemo} wet={fc.wet} label={`Traçado de ${track.name}`} />
            <div className="trackfacts">
              <span>{endu ? `Classes na pista: ${[team.tier, ...(ccat.companions || [])].map((t) => cat(t).short).join(", ")}` : track.kind === "rápida" ? "Motor pesa mais" : track.kind === "travada" ? "Chassi e suspensão decidem" : track.kind === "rua" ? "Muros perto; ultrapassar é raro" : "Pista equilibrada"}</span>
              <span>Ultrapassagem {track.overtaking > 0.6 ? "fácil" : track.overtaking > 0.35 ? "média" : "difícil"}</span>
              <span>Desgaste {track.deg > 1.15 ? "alto" : track.deg < 0.9 ? "baixo" : "médio"}</span>
            </div>
          </section>

          {stage === "briefing" && (
            <section className="orders">
              <LineupCard eventIndex={eventIndex} />
              <div className="order-card">
                <h3>Fim de semana</h3>
                <p className="muted" style={{ fontSize: 14 }}>
                  {endu
                    ? "Sessão adaptativa de 30 minutos para acertar o carro, classificação de 1 hora com todos na pista e depois a corrida. Combustível e pneus são escolhas suas."
                    : "Três treinos livres para acertar o carro pelo que o piloto sente, classificação em Q1, Q2 e Q3, e corrida com parada obrigatória usando dois compostos."}
                </p>
                {wk && wk.runs.length > 0 && <p className="dim" style={{ fontSize: 13 }}>{wk.runs.length} saída{wk.runs.length > 1 ? "s" : ""} feita{wk.runs.length > 1 ? "s" : ""} até agora.</p>}
                <button className="btn primary big" style={{ width: "100%", marginTop: 12 }} onClick={() => setStage("practice")}>
                  {wk && (wk.session > 0 || wk.runs.length) ? `Continuar: ${sessionName(endu, wk.session)}` : `Começar: ${sessionName(endu, 0)}`}
                </button>
                <button className="btn ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => { act("practiceNext", { eventIndex, toQuali: true }); setStage("quali"); }}>
                  Pular os treinos (o engenheiro acerta o carro)
                </button>
              </div>
            </section>
          )}

          {stage === "grid" && (
            <section className="panel scroll">
              <QualiReport world={world} quali={quali} endu={endu} />
              <h3 style={{ marginTop: 14 }}>Grid de largada</h3>
              <table className="t qgrid">
                <thead>
                  <tr>
                    <th data-tip="Posição no grid geral, com todas as classes">Geral</th>
                    {endu && <th data-tip="Posição dentro da sua classe (é ela que vale pontos)">Classe</th>}
                    <th>{endu ? "Carro" : "Piloto"}</th>
                    <th className="r" data-tip="Diferença para a pole geral">Para a pole</th>
                    {endu && <th className="r" data-tip="Diferença para o mais rápido da mesma classe">Para a pole da classe</th>}
                  </tr>
                </thead>
                <tbody>
                  {quali.map((q, i) => {
                    const dd = world.drivers[q.driverId];
                    const t = world.teams[dd.teamId!];
                    const cp = qClassPos(world, quali, i);
                    return (
                      <tr key={q.driverId} className={(t.isPlayer ? "me" : "") + (endu && cp.pos === 1 ? " clspole" : "")}>
                        <td className="num">{i + 1}</td>
                        {endu && <td className="num"><span className={"cls" + (t.tier === team.tier ? " mine" : "")}>{cat(t.tier).short}</span>{cp.pos}º</td>}
                        <td><div className="row" style={{ gap: 6 }}><TeamLogo team={t} size={18} />{endu ? <>{t.short} <span className="dim">{t.driverIds.map((id) => world.drivers[id]?.last).join(" / ")}</span></> : <>{dd.first} <b>{dd.last}</b></>}</div></td>
                        <td className={"r num" + (i === 0 ? " fast" : "")}>{i === 0 ? fmtLap(q.time) : `+${(q.time - quali[0].time).toFixed(3)}`}</td>
                        {endu && <td className={"r num" + (cp.pos === 1 ? " fast" : "")}>{cp.pos === 1 ? fmtLap(q.time) : `+${cp.gap.toFixed(3)}`}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <button className="btn primary big" style={{ width: "100%", marginTop: 12 }} onClick={() => setStage("strategy")}>Definir estratégia</button>
            </section>
          )}

          {stage === "strategy" && endu && (
            <section className="orders">
              {(() => {
                const dd = mine[0];
                const s = strat[dd.id];
                const stint = Math.max(6, Math.round(2900 / (track.baseLap * (ccat.classFactor || 1))));
                return (
                  <div className="order-card">
                    <h3>Carro de {team.short} <span className="muted">larga em {quali.findIndex((q) => q.driverId === dd.id) + 1}º no geral · {qClassPos(world, quali, quali.findIndex((q) => q.driverId === dd.id)).pos}º na classe {cat(team.tier).short}</span></h3>
                    <div className="row between" style={{ marginTop: 8 }}>
                      <span className="muted">Quem larga</span>
                      <Seg label="Piloto da largada" value={String(s.startDriver ?? 0)} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, startDriver: Number(v) } })} options={mine.map((m, i) => ({ v: String(i), l: m.last }))} />
                    </div>
                    {!fc.wet && (
                      <div className="row between" style={{ marginTop: 8 }}>
                        <span className="muted">Pneu de largada</span>
                        <Seg label="Pneu de largada" value={s.startTyre} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, startTyre: v } })} options={[{ v: "macio", l: "Macio" }, { v: "médio", l: "Médio" }, { v: "duro", l: "Duro" }]} />
                      </div>
                    )}
                    <div className="row between" style={{ marginTop: 8 }}>
                      <span className="muted">Combustível na largada</span>
                      <Seg label="Combustível na largada" value={String(s.startFuel ?? 1)} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, startFuel: Number(v) } })} options={FUEL_FRACTIONS.map((f) => ({ v: String(f), l: f === 1 ? "Cheio" : f === 0.75 ? "3/4" : "Meio" }))} />
                    </div>
                    <div className="row between" style={{ marginTop: 8 }}>
                      <span className="muted">Cada reabastecimento</span>
                      <Seg label="Reabastecimento" value={String(s.refuel ?? 1)} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, refuel: Number(v) } })} options={FUEL_FRACTIONS.map((f) => ({ v: String(f), l: f === 1 ? "Tanque cheio" : f === 0.75 ? "3/4" : "Meio" }))} />
                    </div>
                    <div className="row between" style={{ marginTop: 8 }}>
                      <span className="muted">Pneus</span>
                      <Seg label="Uso de pneus" value={s.doubleStint ? "2" : "1"} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, doubleStint: v === "2" } })} options={[{ v: "1", l: "Troca a cada parada" }, { v: "2", l: "Duplo stint" }]} />
                    </div>
                    <div className="row between" style={{ marginTop: 8 }}>
                      <span className="muted">Ritmo inicial</span>
                      <Seg label="Ritmo" value={s.pace} onChange={(v) => setStrat({ ...strat, [dd.id]: { ...s, pace: v } })} options={[{ v: "poupar", l: "Poupar" }, { v: "normal", l: "Normal" }, { v: "atacar", l: "Atacar" }]} />
                    </div>
                    <p className="dim" style={{ fontSize: 13, marginTop: 10 }}>
                      O tanque cheio dura cerca de {stint} voltas e pesa: carro leve anda mais rápido, mas para mais vezes. Cada piloto faz até dois stints seguidos; o cansaço aumenta erros e tempo de volta. Duplo stint economiza uns 12 s por parada, mas o pneu cai mais no fim.
                    </p>
                  </div>
                );
              })()}
              <button className="btn primary big" onClick={go}>Ir para o grid</button>
            </section>
          )}

          {stage === "strategy" && !endu && (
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
                          <span className="muted">Pneu de largada (parc fermé)</span>
                          <span className="row" style={{ gap: 6 }}><TyreChip c={s.startTyre} wear={qOut?.tyres[dd.id]?.wear ?? 0} /> {s.startTyre}</span>
                        </div>
                        <div className="row between" style={{ marginTop: 8 }}>
                          <span className="muted">Paradas</span>
                          <Seg
                            label="Paradas"
                            value={String(s.plan?.length ?? 1) as "1" | "2" | "3"}
                            onChange={(v) => {
                              const n = Number(v);
                              const cur = s.plan ?? [];
                              const plan = Array.from({ length: n }, (_, i) => cur[i] ?? (i % 2 ? "macio" : s.startTyre === "duro" ? "médio" : "duro"));
                              setStrat({ ...strat, [dd.id]: { ...s, stops: n, plan } });
                            }}
                            options={[{ v: "1", l: "Uma" }, { v: "2", l: "Duas" }, { v: "3", l: "Três" }]}
                          />
                        </div>
                        {(s.plan ?? []).map((cp, i) => (
                          <div key={i} className="row between" style={{ marginTop: 6 }}>
                            <span className="muted">{i + 1}ª parada</span>
                            <Seg label={`Pneu da ${i + 1}ª parada`} value={cp} onChange={(v) => { const plan = (s.plan ?? []).slice(); plan[i] = v; setStrat({ ...strat, [dd.id]: { ...s, plan } }); }} options={[{ v: "macio", l: "Macio" }, { v: "médio", l: "Médio" }, { v: "duro", l: "Duro" }]} />
                          </div>
                        ))}
                        {new Set([s.startTyre, ...(s.plan ?? [])]).size < 2 && <p className="bad" style={{ fontSize: 13, marginTop: 6 }}>Use pelo menos dois compostos diferentes, ou ele será desclassificado.</p>}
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
              <RaceCanvas track={trackMemo} wet={false} world={world} view={view} label="Pista ao vivo" />
              {clock ? (
                <div className="lapcount clock" title={`Hora local ${hhmm(clock.h)}`}>
                  Hora {Math.min(Math.floor(clock.now) + 1, clock.total)}<small> de {clock.total}</small>
                  <span className="dim">{hhmm(clock.h)} · volta {Math.min(st.lap, st.laps)}/{st.laps}</span>
                </div>
              ) : (
                <div className="lapcount">{Math.min(st.lap, st.laps)}<small>/{st.laps}</small></div>
              )}
              <div className="camsel">
                <Seg label="Câmera" value={follow} onChange={setFollow} options={[{ v: "all", l: "Pista inteira" }, ...units.map((d) => ({ v: d.id, l: endu ? "Nosso carro" : d.last }))]} />
              </div>
              {stage === "race" && !racing && <StartLights on={lightsOn} out={lightsOut} />}
              {stage === "race" && racing && lightsOut && <StartLights on={0} out />}
              {stage === "race" && racing && !lightsOut && !st.finished && <FlagBanner st={st} />}
              {st.finished && <div className="flag" aria-hidden="true" />}
            </section>
            {stage === "race" && (
              <section className="orders">
                <div className="row between wrap">
                  <Seg label="Velocidade" value={speed} onChange={setSpeed} options={[{ v: "1", l: "1×" }, { v: "2", l: "2×" }, { v: "4", l: "4×" }]} />
                  <div className="row">
                    <button className="btn" onClick={() => setPaused(!paused)} disabled={st.finished || !racing}>{paused ? "Continuar" : "Pausar"}</button>
                    {st.finished ? (
                      <button className="btn primary" onClick={() => finish(st)}>Ver resultado</button>
                    ) : (
                      <button className="btn" disabled={!racing} onClick={skipToEnd}>Pular para o fim</button>
                    )}
                  </div>
                </div>
                {!st.finished && <WeatherCard st={st} />}
                {!st.finished && !st.endurance && st.cars.filter((c) => c.player && !c.dnf).length === 2 && (() => {
                  const [a, b] = st.cars.filter((c) => c.player && !c.dnf).sort((x, y) => x.pos - y.pos);
                  const da = rworld.drivers[a.driverId],
                    db = rworld.drivers[b.driverId];
                  const rel = relationOf(rworld, da.id, db.id);
                  const holding = b.holdBehind === a.driverId;
                  const give = (k: TeamOrder) => {
                    note({ lap: stRef.current!.lap, kind: "team", order: k });
                    const msg = teamOrder(raceWorld.current!, stRef.current!, k);
                    view.current.st = stRef.current;
                    setSt({ ...stRef.current! });
                    setOrderMsg(msg);
                  };
                  const blk = (k: TeamOrder) => teamOrderBlock(rworld, st, k);
                  return (
                    <div className="order-card orders-team">
                      <div className="row between wrap" style={{ gap: 8 }}>
                        <div>
                          <b>Ordens de equipe</b>
                          <div className="dim" style={{ fontSize: 13 }}>
                            {da.last} (P{a.pos}, {da.contract?.status === "num1" ? "1º piloto" : da.contract?.status === "num2" ? "2º piloto" : "status igual"}) à frente de {db.last} (P{b.pos}) · relação entre eles:{" "}
                            <b className={rel < 35 ? "bad" : rel > 70 ? "good" : ""}>{rel < 35 ? "ruim" : rel < 55 ? "tensa" : rel < 75 ? "boa" : "ótima"} ({rel})</b>
                          </div>
                        </div>
                        <div className="row wrap" style={{ gap: 4 }}>
                          <button className="btn small" disabled={!racing || !!blk("swap") || !!a.swapWith} title={blk("swap") || `Pedir para ${da.last} abrir passagem para ${db.last}. Mexe na moral e na relação; ${da.last} pode se recusar.`} onClick={() => give("swap")}>
                            {a.swapWith ? "Troca em andamento" : `${da.last} deixa ${db.last} passar`}
                          </button>
                          {holding ? (
                            <button className="btn small primary" disabled={!racing} onClick={() => give("race")} title="Liberar os dois para disputar posição">Liberar disputa</button>
                          ) : (
                            <button className="btn small" disabled={!racing || !!blk("hold")} title={blk("hold") || `${db.last} não ataca ${da.last}. Evita toque entre os dois.`} onClick={() => give("hold")}>Manter posições</button>
                          )}
                        </div>
                      </div>
                      {(blk("swap") || orderMsg) && <div className="dim" style={{ fontSize: 13, marginTop: 6 }}>{orderMsg || blk("swap")}</div>}
                    </div>
                  );
                })()}
                {!st.finished && (() => {
                  const f = flagNow(st);
                  if (!st.endurance && (f === "sc" || f === "vsc" || f === "red")) {
                    const lane = st.pitLoss * (f === "vsc" ? 0.6 : 0.45);
                    return (
                      <p className="flaghint">
                        {f === "red" ? "Bandeira vermelha: todos trocam pneus no pit lane sem perder tempo." : `${f === "sc" ? "Safety car" : "VSC"}: parar agora custa ~${(lane + (st.stationary ?? 3)).toFixed(0)} s, em vez de ~${(st.pitLoss + (st.stationary ?? 3)).toFixed(0)} s.`}
                      </p>
                    );
                  }
                  if (st.endurance && f === "fcy") return <p className="flaghint">Full course yellow: box fechado. Pedidos de parada ficam na fila até abrir.</p>;
                  if (st.endurance && f === "sc") return <p className="flaghint">Safety car: o pit lane custa metade. Boa hora para combustível e troca de piloto.</p>;
                  return null;
                })()}
                {st.endurance && st.cars.filter((c) => c.player).map((c) => {
                  const atw = world.drivers[c.drv!];
                  const life = c.stintLaps! * (c.doubleStint ? 2.15 : 1.2) * (COMPOUND[c.tyre].life / 21);
                  const wear = Math.min(1, c.tyreAge / life);
                  const nx = world.drivers[nextDriver(c)];
                  return (
                    <div key={c.driverId} className="order-card">
                      <div className="row between">
                        <b>Carro {carNo(c)} · ao volante: {atw.first} {atw.last}</b>
                        <span className="pos-badge">{c.dnf ? "Fora" : `P${classPos(st, c)} ${cat(c.cls!).short}`}</span>
                      </div>
                      {c.dnf ? (
                        <p className="bad" style={{ fontSize: 14 }}>Abandono: {c.dnf}.</p>
                      ) : (
                        <>
                          <div className="egrid">
                            <Bar v={c.fuel! / c.stintLaps!} label="Combustível" tone={c.fuel! < 3 ? "var(--red)" : "var(--blue)"} />
                            <Bar v={wear} label={`Pneu ${c.tyre}`} />
                            {c.crew!.map((id) => (
                              <Bar key={id} v={c.fatigue![id] ?? 0} label={`${world.drivers[id]?.last}${id === c.drv ? " (volante)" : ""}`} />
                            ))}
                          </div>
                          <div className="dim" style={{ fontSize: 12, margin: "6px 0" }}>
                            Stint de {c.stint} voltas · <StopsPill n={c.stops} /> {c.stops === 1 ? "parada" : "paradas"} · moral de {atw.last} {atw.morale}{c.repairs ? ` · ${c.repairs} reparo${c.repairs > 1 ? "s" : ""}` : ""} · próximo piloto: {nx.last}
                          </div>
                          <div className="row between wrap" style={{ gap: 8 }}>
                            <Seg label="Ritmo" value={c.mode} onChange={(v) => order(c.driverId, { mode: v })} options={[{ v: "poupar", l: "Poupar" }, { v: "normal", l: "Normal" }, { v: "atacar", l: "Atacar" }]} />
                            <Seg label="Reabastecer até" value={String(c.refuel ?? 1)} onChange={(v) => order(c.driverId, { refuel: Number(v) })} options={FUEL_FRACTIONS.map((f) => ({ v: String(f), l: f === 1 ? "Cheio" : f === 0.75 ? "3/4" : "Meio" }))} />
                            <RadioTalk c={c} />
                            <div className="row wrap" style={{ gap: 4 }}>
                              <button className={"btn small" + (c.swapRequest ? " primary" : "")} disabled={!racing || c.crew!.length < 2} onClick={() => order(c.driverId, { swapRequest: !c.swapRequest })}>
                                {c.swapRequest ? `Cancelar troca` : `Trocar para ${nx.last}`}
                              </button>
                              {c.pitRequest ? (
                                <button className="btn small" onClick={() => order(c.driverId, { pitRequest: null })}>Cancelar box ({c.pitRequest})</button>
                              ) : (
                                <PitButtons w={st.wetness ?? 0} disabled={!racing} onPick={(cp) => order(c.driverId, { pitRequest: cp })} />
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
                {!st.endurance && st.cars.filter((c) => c.player).map((c) => {
                  const dd = world.drivers[c.driverId];
                  const life = tyreLife(c.tyre, track, world, dd, true);
                  const wear = Math.min(100, Math.round((c.tyreAge / life) * 100));
                  return (
                    <div key={c.driverId} className="order-card">
                      <div className="row between">
                        <b>{dd.first} {dd.last} <span className={"moral " + (dd.morale < 40 ? "bad" : dd.morale > 75 ? "good" : "muted")} title="Moral baixa aumenta erros e batidas">moral {dd.morale}</span></b>
                        <span className="pos-badge">{c.dnf ? "Fora" : `P${c.pos}`}</span>
                      </div>
                      {c.dnf ? (
                        <p className="bad" style={{ fontSize: 14 }}>Abandono: {c.dnf}.</p>
                      ) : (
                        <>
                          <div className="row between" style={{ fontSize: 14, margin: "6px 0" }}>
                            <span className="row" style={{ gap: 6 }}><TyreDot c={c.tyre} /> {c.tyre} · {Math.round(c.tyreAge)} voltas · <StopsPill n={c.stops} /> {c.stops === 1 ? "parada" : "paradas"} · {mandatoryDone(c) ? <span className="good">obrigatória feita</span> : <span className="warn">obrigatória pendente</span>}</span>
                            <span className={wear > 90 ? "bad" : wear > 70 ? "warn" : "muted"}>desgaste {wear}%</span>
                          </div>
                          <div className="wear"><i style={{ width: `${wear}%`, background: wear > 90 ? "var(--red)" : wear > 70 ? "var(--amber)" : "var(--green)" }} /></div>
                          <div className="row between wrap" style={{ gap: 8, marginTop: 8 }}>
                            <Seg label="Ritmo" value={c.mode} onChange={(v) => order(c.driverId, { mode: v })} options={[{ v: "poupar", l: "Poupar" }, { v: "normal", l: "Normal" }, { v: "atacar", l: "Atacar" }]} />
                            <RadioTalk c={c} />
                            <div className="row" style={{ gap: 4 }}>
                              {c.pitRequest ? (
                                <button className="btn small" onClick={() => order(c.driverId, { pitRequest: null })}>Cancelar box ({c.pitRequest})</button>
                              ) : (
                                <PitButtons w={st.wetness ?? 0} disabled={!racing} onPick={(cp) => order(c.driverId, { pitRequest: cp })} />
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
                    const c = podiumCars[i];
                    if (!c) return <div key={i} />;
                    const d = world.drivers[c.driverId];
                    const t = world.teams[c.teamId];
                    return (
                      <div key={i} className={"step s" + (i + 1)} style={{ ["--c1" as any]: t.colors.primary, ["--c2" as any]: t.colors.secondary }}>
                        <TeamLogo team={t} size={40} />
                        <div className="pn">{st.endurance ? <b>{crewNames(c)}</b> : <>{d.first} <b>{d.last}</b></>}</div>
                        <div className="block"><span>{i + 1}</span></div>
                      </div>
                    );
                  })}
                </div>
                <p className="muted" style={{ textAlign: "center", marginTop: 12 }}>
                  {st.cars.filter((c) => c.player).map((c) => (st.endurance ? `${crewNames(c)}: ${c.dnf ? "abandono" : classPos(st, c) + "º na classe " + cat(c.cls!).short.replace(/\.$/, "")}` : `${name(c.driverId)}: ${c.dnf ? "abandono" : c.pos + "º"}`)).join(" · ")}. Saldo do fim de semana: <b className={summary.moneyAfter - summary.moneyBefore >= 0 ? "good" : "bad"}>{money(summary.moneyAfter - summary.moneyBefore)}</b>.
                </p>
              </section>
            )}
            {stage === "done" && summary && (
              <section className="panel press">
                <h3>Zona mista <span className="muted">o que você diz à imprensa sobre seus pilotos</span></h3>
                <div className="stack" style={{ gap: 8 }}>
                  {Array.from(new Set(st.cars.filter((c) => c.player).flatMap((c) => c.crew || [c.driverId]))).map((id) => {
                    const c = st.cars.find((x) => x.player && (x.crew || [x.driverId]).includes(id))!;
                    const d = world.drivers[id];
                    if (!d) return null;
                    const pos = st.endurance ? classPos(st, c) : c.pos;
                    const res = { pos: c.dnf ? 0 : pos, dnf: c.dnf || undefined, gained: c.dnf ? -5 : c.grid - pos };
                    const talk = (k: "praise" | "criticize") => {
                      const msg = act<string>("pressTalk", { driverId: id, kind: k });
                      setPressDone((m) => ({ ...m, [id]: msg }));
                    };
                    return (
                      <div key={id} className="row between wrap" style={{ gap: 8 }}>
                        <span>
                          <b>{d.first} {d.last}</b> <span className="dim">· {c.dnf ? `abandono (${c.dnf})` : `${pos}º, largou em ${c.grid}º`} · moral {d.morale} · reputação {d.reputation}</span>
                        </span>
                        {pressDone[id] ? (
                          <span className="dim" style={{ fontSize: 13 }}>{pressDone[id]}</span>
                        ) : (
                          <span className="row" style={{ gap: 4 }}>
                            <button className="btn small" onClick={() => talk("praise")} title="Sobe moral e reputação; vale mais depois de um bom resultado">Elogiar em público</button>
                            <button className="btn small" onClick={() => talk("criticize")} title="Derruba moral e reputação. Moral baixa aumenta erros e batidas">Criticar em público</button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            <section className="panel">
              <h3>Rádio e direção de prova</h3>
              <div className="log" aria-live="polite">
                {st.log.slice().reverse().slice(0, 60).map((l, i) => (
                  <div key={i} className={l.tone === "good" ? "good" : l.tone === "bad" ? "bad" : l.tone === "fast" ? "fast" : l.tone === "flag" ? "flaglog" : l.tone === "pen" ? "penlog" : ""}>
                    <span className="lap">V{l.lap}</span>{l.text}
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="panel tower" aria-label="Torre de tempos">
            <div className="tower-head">
              <span>{clock ? `Hora ${Math.min(Math.floor(clock.now) + 1, clock.total)} de ${clock.total}` : `Volta ${Math.min(st.lap, st.laps)} de ${st.laps}`}</span>
              {!st.finished && flagNow(st) !== "green" && <span className={"flagchip " + (flagNow(st) === "red" ? "red" : flagNow(st) === "slow" ? "orange" : "yellow")}>{FLAG_LABEL[flagNow(st)]}</span>}
              {st.fastest && <span className="fast">{name(st.fastest.driverId)} {fmtLap(st.fastest.time)}</span>}
              <span className="dim" title="Paradas no box">Paradas</span>
            </div>
            {sorted.map((c) => {
              const t = world.teams[c.teamId];
              const fastest = st.endurance ? !!st.fastest && (c.crew || []).includes(st.fastest.driverId) && c.best === st.fastest.time : st.fastest?.driverId === c.driverId;
              const moved = c.grid - c.pos;
              return (
                <div key={c.driverId} className={"tr" + (c.player ? " me" : "") + (c.dnf ? " out" : "")} style={c.player ? { ["--c1" as any]: t.colors.primary } : undefined}>
                  <span className="num">{c.dnf ? "Ab" : st.endurance ? classPos(st, c) : c.pos}</span>
                  <span className="stripe" style={{ background: t.colors.primary }} />
                  <span style={{ overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                    {st.endurance && <span className={"cls" + (c.cls === st.tier ? " mine" : "")}>{cat(c.cls!).short}</span>}
                    {st.endurance ? `${carNo(c)} ${name(c.drv!)}` : name(c.driverId)} {c.pitLaps.includes(st.lap) && <span className="pitflag">PIT</span>}
                    {(c.penSec || c.penTotal) ? <span className="penflag" title="Punição de tempo">+{(c.penSec ?? 0) + (c.penTotal ?? 0)} s</span> : null}
                    {c.penDT ? <span className="penflag" title="Drive-through a cumprir">DT</span> : null}
                    {c.penSG ? <span className="penflag" title="Stop &amp; go a cumprir">S&amp;G</span> : null}
                    {c.tl && ((c.tl - 1) % 6) + 1 === 3 ? <span className="bwflag" title="Bandeira preta e branca: próximo limite de pista vira punição" /> : null}
                    {!c.dnf && st.lap > 0 && moved !== 0 && <span className={"mv " + (moved > 0 ? "up" : "down")}>{moved > 0 ? "▲" : "▼"}{Math.abs(moved)}</span>}
                  </span>
                  <span className="num" style={{ textAlign: "right", color: "var(--muted)" }}>
                    {(() => {
                      if (c.dnf) return c.dnf.slice(0, 7);
                      if (!st.endurance) return c === leader ? "Líder" : `+${(c.total - leader.total).toFixed(1)}`;
                      const cl = clsLeader(c);
                      if (cl === c) return "Líder";
                      const d = c.total - cl.total;
                      const lp = Math.floor(d / c.base!);
                      return lp >= 1 ? `+${lp} v` : `+${d.toFixed(1)}`;
                    })()}
                  </span>
                  <span className={"num" + (fastest ? " fast" : "")} style={{ textAlign: "right" }}>{c.lastLap ? fmtLap(c.lastLap) : "—"}</span>
                  <TyreDot c={c.tyre} />
                  <StopsPill n={c.stops} />
                </div>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}

/** Posição e diferença dentro da classe (tier da equipe) de uma linha da classificação. */
function qClassPos(world: World, quali: { driverId: string; time: number }[], i: number) {
  if (i < 0) return { pos: 0, gap: 0, n: 0 };
  const tierOf = (id: string) => world.teams[world.drivers[id]?.teamId ?? ""]?.tier;
  const cls = tierOf(quali[i].driverId);
  const same = quali.filter((q) => tierOf(q.driverId) === cls);
  const pos = same.findIndex((q) => q.driverId === quali[i].driverId) + 1;
  return { pos, gap: quali[i].time - same[0].time, n: same.length };
}

function QualiReport({ world, quali, endu }: { world: World; quali: { driverId: string; time: number }[]; endu: boolean }) {
  const team = world.teams[world.player.teamId];
  const mineIdx = quali.map((q, i) => ({ q, i })).filter(({ q }) => world.drivers[q.driverId]?.teamId === team.id);
  const pole = quali[0];
  const poleD = pole && world.drivers[pole.driverId];
  const poleT = poleD && world.teams[poleD.teamId!];
  if (!mineIdx.length) return null;
  const verdict = (pos: number, n: number) => (pos === 1 ? "Pole position!" : pos <= 3 ? "Primeira fila de respeito." : pos <= Math.ceil(n / 3) ? "Bom resultado." : pos <= Math.ceil((n * 2) / 3) ? "No meio do pelotão." : "Classificação difícil.");
  return (
    <div className="qreport">
      {mineIdx.map(({ q, i }) => {
        const d = world.drivers[q.driverId];
        const cp = qClassPos(world, quali, i);
        const mate = !endu ? mineIdx.find((m) => m.i !== i) : undefined;
        const clsPole = endu ? quali.find((x) => world.teams[world.drivers[x.driverId]?.teamId ?? ""]?.tier === team.tier) : undefined;
        const clsPoleT = clsPole && world.teams[world.drivers[clsPole.driverId].teamId!];
        return (
          <div key={q.driverId} className={"qcard" + ((endu ? cp.pos : i + 1) === 1 ? " pole" : "")}>
            <div className="qname">{endu ? `Carro de ${team.short}` : `${d.first} ${d.last}`}</div>
            <div className="qpos">
              {endu ? (
                <>
                  <div><b>{cp.pos}º</b><span>na classe {cat(team.tier).short}</span><small>de {cp.n} carros</small></div>
                  <div><b>{i + 1}º</b><span>no geral</span><small>de {quali.length} carros</small></div>
                </>
              ) : (
                <div><b>{i + 1}º</b><span>no grid</span><small>de {quali.length} pilotos</small></div>
              )}
            </div>
            <p>
              <b>{verdict(endu ? cp.pos : i + 1, endu ? cp.n : quali.length)}</b>{" "}
              {endu
                ? cp.pos === 1
                  ? `Mais rápido da classe ${cat(team.tier).short}. ${i === 0 ? "E pole no geral também." : `Fica a +${(q.time - pole.time).toFixed(3)} da pole geral (${poleT?.short}, classe ${cat(poleT!.tier).short}).`}`
                  : `+${cp.gap.toFixed(3)} para a pole da classe (${clsPoleT?.short}) e +${(q.time - pole.time).toFixed(3)} para a pole geral (${poleT?.short}, classe ${cat(poleT!.tier).short}).`
                : i === 0
                  ? `Volta de ${fmtLap(q.time)}.`
                  : `+${(q.time - pole.time).toFixed(3)} para a pole de ${poleD?.last} (${poleT?.short}).`}
              {mate && ` ${mate.i > i ? "À frente" : "Atrás"} do companheiro ${world.drivers[mate.q.driverId].last} por ${Math.abs(q.time - mate.q.time).toFixed(3)} s.`}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/** Antes da classificação: reserva pagante pode entrar no lugar de um titular (menos o 1º piloto). */
function LineupCard({ eventIndex }: { eventIndex: number }) {
  const { world, act, toast } = useGame();
  const team = world.teams[world.player.teamId];
  const reserves = payReserves(world, team);
  const sw = world.player.lineupSwap;
  const notes = world.player.raceMods?.notes || [];
  if (!reserves.length && !sw && !notes.length) return null;
  const titulares = team.driverIds.map((id) => world.drivers[id]).filter(Boolean);
  return (
    <div className="order-card lineup">
      {notes.length > 0 && (
        <>
          <h3>Vale para esta corrida</h3>
          <ul className="notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </>
      )}
      {(reserves.length > 0 || sw) && (
        <>
          <h3>Escalação</h3>
          {sw ? (
            <div className="row between wrap" style={{ gap: 8 }}>
              <span><b>{world.drivers[sw.in]?.last}</b> (pagante) corre no lugar de <b>{world.drivers[sw.out]?.last}</b>. Entram {money(world.drivers[sw.in]?.contract?.pays ?? 0)} no caixa.</span>
              <button className="btn small ghost" onClick={() => { act("undoPaySwap"); toast("Escalação original de volta.", "info"); }}>Desfazer</button>
            </div>
          ) : (
            reserves.map((r) => (
              <div key={r.id} className="stack" style={{ gap: 6, marginTop: 6 }}>
                <span>{r.first} <b>{r.last}</b> <span className="dim">· geral {ovr(r)} · paga {money(r.contract?.pays ?? 0)} se correr</span></span>
                <div className="row wrap" style={{ gap: 6 }}>
                  {titulares.map((t) => {
                    const lock = t.contract?.status === "num1" ? "1º piloto: não pode sair" : t.contract?.payRole === "titular" ? "Pagante titular: vaga garantida" : null;
                    return (
                      <span key={t.id} data-tip={lock ?? `${t.last} fica de fora só nesta corrida, sem perder moral.`}>
                        <button className="btn small" disabled={!!lock} onClick={() => { const err = act("swapInPayDriver", { payId: r.id, outId: t.id, eventIndex }); toast(err || `${r.last} entra no lugar de ${t.last} nesta corrida.`, err ? "bad" : "good"); }}>
                          No lugar de {t.last}
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}
