// Corrida oficial: a partir das escolhas do jogador (classificação, estratégia e ordens volta a volta),
// refaz a corrida com o mesmo motor e a mesma semente. O navegador anima a corrida; o resultado que vale é este.
import { applyRace, currentRace } from "./season";
import { radioTalk, simulateWhole, startRace, stepLap, teamOrder, type RaceState, type TeamOrder } from "./sim";
import { runQualifying, type EnduQPlan, type QChoices } from "./weekend";
import type { Strategy, World } from "./types";

export type Decision =
  | { lap: number; kind: "order"; driverId: string; patch: { mode?: "atacar" | "normal" | "poupar"; pitRequest?: string | null; swapRequest?: boolean; refuel?: number } }
  | { lap: number; kind: "radio"; carKey: string; talk: "praise" | "push" }
  | { lap: number; kind: "team"; order: TeamOrder };

export interface RaceInput {
  eventIndex: number;
  sim?: boolean; // "simular sem assistir"
  risk?: Record<string, number>; // (versão antiga)
  qc?: QChoices; // fórmula: escolhas de pneu, voltas e abordagem no Q1, Q2 e Q3
  eq?: EnduQPlan; // endurance: quem classifica, saídas e combustível
  strat?: Record<string, Strategy>;
  decisions?: Decision[];
}

import { CommandError } from "./cmderror";

const fail = (m: string): never => {
  throw new CommandError(m);
};

const COMPOUNDS = ["macio", "médio", "duro", "inter", "chuva"];

function cleanStrategy(s: any): Strategy {
  if (!s || typeof s !== "object") fail("Estratégia inválida.");
  const out: Strategy = {
    startTyre: ["macio", "médio", "duro"].includes(s.startTyre) ? s.startTyre : fail("Pneu inválido."),
    stops: Number.isInteger(s.stops) && s.stops >= 0 && s.stops <= 60 ? s.stops : fail("Paradas inválidas."),
    pace: ["atacar", "normal", "poupar"].includes(s.pace) ? s.pace : fail("Ritmo inválido."),
  };
  if (s.startDriver != null) out.startDriver = Number.isInteger(s.startDriver) && s.startDriver >= 0 && s.startDriver <= 2 ? s.startDriver : fail("Piloto inválido.");
  if (s.doubleStint != null) out.doubleStint = !!s.doubleStint;
  if (s.plan != null) {
    if (!Array.isArray(s.plan) || s.plan.length < 1 || s.plan.length > 3 || !s.plan.every((x: unknown) => x === "macio" || x === "médio" || x === "duro")) fail("Plano de paradas inválido.");
    out.plan = s.plan.slice();
  }
  const frac = (v: unknown) => (typeof v === "number" && v >= 0.3 && v <= 1 ? v : fail("Combustível inválido."));
  if (s.startFuel != null) out.startFuel = frac(s.startFuel);
  if (s.refuel != null) out.refuel = frac(s.refuel);
  return out;
}

function applyDecision(w: World, st: RaceState, d: Decision) {
  if (d.kind === "order") {
    const c = st.cars.find((x) => x.player && x.driverId === d.driverId);
    if (!c) return;
    const p = d.patch || {};
    if (p.mode !== undefined) c.mode = ["atacar", "normal", "poupar"].includes(p.mode) ? p.mode : c.mode;
    if (p.pitRequest !== undefined) c.pitRequest = p.pitRequest === null || COMPOUNDS.includes(p.pitRequest) ? (p.pitRequest as any) : c.pitRequest;
    if (p.swapRequest !== undefined) c.swapRequest = !!p.swapRequest;
    if (p.refuel !== undefined && typeof p.refuel === "number" && p.refuel >= 0.3 && p.refuel <= 1) c.refuel = p.refuel;
  } else if (d.kind === "radio") {
    const c = st.cars.find((x) => x.player && x.driverId === d.carKey);
    if (c && (d.talk === "praise" || d.talk === "push")) radioTalk(w, st, d.carKey, d.talk);
  } else if (d.kind === "team") {
    if (["swap", "hold", "race"].includes(d.order)) teamOrder(w, st, d.order);
  }
}

/** Monta a corrida (antes da largada) exatamente como a tela faz. */
export function raceStart(w: World, input: RaceInput): RaceState {
  if (input.sim) return simulateWhole(w, input.eventIndex, {});
  const strat: Record<string, Strategy> = {};
  for (const [k, v] of Object.entries(input.strat || {})) strat[k] = cleanStrategy(v);
  const q = runQualifying(w, input.eventIndex, { ...(input.qc && typeof input.qc === "object" ? input.qc : {}), endu: input.eq } as unknown as QChoices);
  return startRace(w, input.eventIndex, q.grid, strat, q.tyres);
}

/** Corre a prova inteira aplicando as ordens na volta em que foram dadas e grava o resultado oficial. */
export function replayRace(w: World, input: RaceInput) {
  if (!input || typeof input !== "object") fail("Corrida inválida.");
  const ri = currentRace(w);
  if (ri === null || ri !== input.eventIndex) fail("Essa corrida não está marcada para agora.");
  const decisions = Array.isArray(input.decisions) ? input.decisions.slice(0, 4000) : [];
  for (const d of decisions) if (!d || !Number.isInteger(d.lap) || d.lap < 0 || d.lap > 2000) fail("Ordem de corrida inválida.");
  const st = raceStart(w, input);
  if (!input.sim) {
    let i = 0;
    while (!st.finished) {
      while (i < decisions.length && decisions[i].lap <= st.lap) applyDecision(w, st, decisions[i++]);
      stepLap(w, st);
    }
    while (i < decisions.length) applyDecision(w, st, decisions[i++]);
  }
  const moneyBefore = w.player.money;
  applyRace(w, st);
  return { st, summary: { moneyBefore, moneyAfter: w.player.money } };
}
