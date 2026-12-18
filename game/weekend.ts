// Fim de semana de corrida: acerto do carro, treinos livres, classificação (Q1/Q2/Q3 na fórmula,
// sessão de 1 hora no endurance) e o pneu que sai do parc fermé.
// Tudo aqui é determinístico: o navegador mostra e o servidor refaz exatamente igual.
import { RNG, clamp } from "./rng";
import { cat, isEndurance } from "./data";
import { getMods } from "./mods";
import { carRating, COMPOUND, driverNorm, forecast, type Compound, weightsFor } from "./sim";
import type { Driver, PracticeHint, PracticeRun, Setup, SetupKey, Team, Track, WeekendState, World } from "./types";

export const SETUP_KEYS: SetupKey[] = ["asa", "suspensao", "altura", "marchas", "freio"];
export const SETUP_LABEL: Record<SetupKey, string> = {
  asa: "Asa",
  suspensao: "Suspensão",
  altura: "Altura do carro",
  marchas: "Relação de marchas",
  freio: "Balanço de freio",
};
/** O que significa cada ponta da régua (menos / mais). */
export const SETUP_ENDS: Record<SetupKey, [string, string]> = {
  asa: ["menos asa", "mais asa"],
  suspensao: ["mais macia", "mais dura"],
  altura: ["mais baixo", "mais alto"],
  marchas: ["mais curta", "mais longa"],
  freio: ["mais atrás", "mais à frente"],
};
export const SETUP_MIN = -5;
export const SETUP_MAX = 5;
export const neutralSetup = (): Setup => ({ asa: 0, suspensao: 0, altura: 0, marchas: 0, freio: 0 });

/** Número estável a partir de textos e números (para sortear sempre igual). */
export function hashOf(...parts: (string | number)[]) {
  let h = 0x811c9dc5;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x2c;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const KIND_BIAS: Record<string, Partial<Setup>> = {
  rápida: { asa: -2, marchas: 2, suspensao: 1, altura: -1 },
  travada: { asa: 2, marchas: -2, suspensao: -1 },
  rua: { asa: 3, suspensao: -2, altura: 1, marchas: -1, freio: 1 },
  mista: {},
  endurance: { asa: -1, marchas: 1, altura: 1 },
};

/** Acerto ideal da pista (escondido: só o piloto sente). */
export function trackIdeal(track: Track): Setup {
  const r = new RNG(hashOf("pista", track.id, track.seed));
  const b = KIND_BIAS[track.kind] || {};
  const out = neutralSetup();
  for (const k of SETUP_KEYS) out[k] = clamp(Math.round((b[k] ?? 0) + r.range(-2.4, 2.4)), -4, 4);
  return out;
}

/** Estilo do piloto: cada um gosta do carro de um jeito (desvio sobre o ideal da pista). */
export function driverStyle(d: Pick<Driver, "id">): Setup {
  const r = new RNG(hashOf("estilo", d.id));
  const out = neutralSetup();
  for (const k of SETUP_KEYS) {
    const x = r.next();
    out[k] = x < 0.04 ? -2 : x < 0.2 ? -1 : x > 0.96 ? 2 : x > 0.8 ? 1 : 0;
  }
  return out;
}

const STYLE_PHRASE: Record<SetupKey, [string, string]> = {
  asa: ["menos asa", "mais asa"],
  suspensao: ["suspensão macia", "suspensão dura"],
  altura: ["carro baixo", "carro alto"],
  marchas: ["marchas curtas", "marchas longas"],
  freio: ["freio para trás", "freio para a frente"],
};
/** Estilo do piloto em palavras (o que ele costuma pedir no acerto). */
export function styleText(d: Pick<Driver, "id">) {
  const s = driverStyle(d);
  const parts = SETUP_KEYS.filter((k) => s[k] !== 0).map((k) => (Math.abs(s[k]) > 1 ? "bem " : "") + STYLE_PHRASE[k][s[k] > 0 ? 1 : 0]);
  return parts.length ? `Prefere ${parts.join(", ")}.` : "Se adapta a qualquer acerto.";
}

export function idealFor(track: Track, d: Pick<Driver, "id">): Setup {
  const t = trackIdeal(track);
  const s = driverStyle(d);
  const out = neutralSetup();
  for (const k of SETUP_KEYS) out[k] = clamp(t[k] + s[k], SETUP_MIN, SETUP_MAX);
  return out;
}

/** Acerto real (0–100%) de um carro para um piloto. */
export function setupPct(setup: Setup, ideal: Setup) {
  let err = 0;
  for (const k of SETUP_KEYS) err += Math.abs((setup[k] ?? 0) - ideal[k]);
  return Math.round(clamp(100 - err * 3.6, 0, 100));
}

/** Segundos perdidos por volta com esse acerto. */
export function setupLossSec(pct: number, baseLap: number) {
  return Math.pow(clamp(1 - pct / 100, 0, 1), 1.2) * 1.5 * (baseLap / 90);
}

/** Acerto que o engenheiro chega sozinho (equipes da IA e quem pula os treinos). */
export function autoPct(world: World, eventIndex: number, d: Driver, team: Team) {
  const r = new RNG(hashOf("auto", world.seed, world.year, eventIndex, d.id));
  return Math.round(clamp(56 + d.skills.feedback * 0.22 + team.reputation * 0.08 + r.gauss(0, 5), 48, 95));
}

export const weekendFor = (w: World, eventIndex: number) => (w.player.weekend?.event === eventIndex ? w.player.weekend : undefined);
export const setupKeyFor = (w: World, driverId: string) => (isEndurance(w.teams[w.player.teamId].tier) ? "car" : driverId);

/** Acerto do jogador para este piloto: o dos treinos, ou o do engenheiro se o piloto não treinou. */
export function playerSetupPct(world: World, eventIndex: number, d: Driver) {
  const team = world.teams[world.player.teamId];
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const wk = weekendFor(world, eventIndex);
  const key = setupKeyFor(world, d.id);
  const practiced = wk?.runs.some((r) => (key === "car" ? true : r.driverId === d.id));
  if (!wk || !practiced || !wk.setup[key]) return autoPct(world, eventIndex, d, team);
  return setupPct(wk.setup[key], shifted(idealFor(track, d), wk.drift?.[key]));
}

/** Ideal com a mudança da pista no fim de semana (temperatura, borracha). */
function shifted(ideal: Setup, drift?: Setup): Setup {
  if (!drift) return ideal;
  const out = { ...ideal };
  for (const k of SETUP_KEYS) out[k] = clamp(ideal[k] + (drift[k] ?? 0), SETUP_MIN, SETUP_MAX);
  return out;
}

/** A pista muda e o acerto pode cair do nada (só para acerto não travado). */
function rollDrift(wk: WeekendState, key: string, r: RNG, chance: number) {
  if (wk.locked?.[key] || !r.chance(chance)) return false;
  const k = r.pick(SETUP_KEYS);
  const d = (wk.drift ??= {})[key] ?? neutralSetup();
  d[k] = clamp(d[k] + (r.chance(0.5) ? 1 : -1) * (r.chance(0.3) ? 2 : 1), -3, 3);
  wk.drift[key] = d;
  return true;
}
export const DRIFT_CHANCE = 0.22; // a cada saída com o acerto destravado
export const DRIFT_OVERNIGHT = 0.3; // da última saída até a classificação

/** Trava o acerto: não muda mais e não corre o risco de cair. */
export function lockSetup(world: World, eventIndex: number, key: string) {
  const team = world.teams[world.player.teamId];
  const wk = (world.player.weekend = weekendFor(world, eventIndex) ?? newWeekend(world, eventIndex));
  const valid = key === "car" ? isEndurance(team.tier) : team.driverIds.includes(key) && !isEndurance(team.tier);
  if (!valid) return "Acerto inválido.";
  if (!wk.setup[key]) return "Leve o carro para a pista antes de travar o acerto.";
  (wk.locked ??= {})[key] = true;
  return null;
}

/** Segundos por volta que o acerto custa para esse piloto nesta etapa (todos os carros). */
export function setupLossFor(world: World, eventIndex: number, d: Driver, baseLap: number) {
  const team = world.teams[d.teamId!];
  const pct = team?.isPlayer ? playerSetupPct(world, eventIndex, d) : autoPct(world, eventIndex, d, team);
  return setupLossSec(pct, baseLap);
}

// ═══════════ Treinos livres / sessão adaptativa ═══════════

export const PRACTICE_LAPS = { min: 3, max: 8 };
export const RUNS_PER_SESSION = 3;
export const sessionName = (endu: boolean, i: number) => (endu ? "Sessão adaptativa" : `Treino livre ${i + 1}`);

export const runsPerSession = (world: World) => (isEndurance(world.teams[world.player.teamId].tier) ? 2 : world.rules.active?.tyreLimit ? 2 : RUNS_PER_SESSION);
export const practiceSessions = (world: World) => (isEndurance(world.teams[world.player.teamId].tier) ? 1 : world.rules.active?.shortPractice ? 2 : 3);
/** Voltas lançadas permitidas por sessão da classificação (regras de pneus e de volta única). */
export const maxQLaps = (world: World) => (world.rules.active?.singleLap ? 1 : world.rules.active?.tyreLimit ? 2 : 4);

export function newWeekend(world: World, eventIndex: number): WeekendState {
  const team = world.teams[world.player.teamId];
  const runsLeft: Record<string, number> = {};
  for (const id of team.driverIds) runsLeft[id] = runsPerSession(world);
  return { event: eventIndex, phase: "pratica", session: 0, sessions: practiceSessions(world), runsLeft, setup: {}, runs: [], locked: {}, drift: {} };
}

function cleanSetup(s: unknown): Setup | null {
  if (!s || typeof s !== "object") return null;
  const out = neutralSetup();
  for (const k of SETUP_KEYS) {
    const v = (s as Record<string, unknown>)[k];
    if (!Number.isInteger(v) || (v as number) < SETUP_MIN || (v as number) > SETUP_MAX) return null;
    out[k] = v as number;
  }
  return out;
}

export interface RunRequest {
  driverId: string;
  laps: number;
}

/** Uma saída para a pista: voltas, tempos e o que o piloto sentiu no carro. */
export function practiceRun(world: World, eventIndex: number, setupIn: unknown, reqs: RunRequest[]): PracticeRun[] | string {
  const team = world.teams[world.player.teamId];
  const endu = isEndurance(team.tier);
  const wk = (world.player.weekend = weekendFor(world, eventIndex) ?? newWeekend(world, eventIndex));
  if (wk.phase !== "pratica") return "Os treinos já acabaram. Agora é a classificação.";
  if (!Array.isArray(reqs) || !reqs.length || reqs.length > 3) return "Escolha quem vai para a pista.";
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const fc = forecast(world, eventIndex);
  const out: PracticeRun[] = [];
  const setups = (Array.isArray(setupIn) ? setupIn : [setupIn]).map(cleanSetup);
  for (let i = 0; i < reqs.length; i++) {
    const { driverId, laps } = reqs[i] || ({} as RunRequest);
    const d = world.drivers[driverId];
    if (!d || !team.driverIds.includes(driverId)) return "Esse piloto não é da equipe.";
    if (!Number.isInteger(laps) || laps < PRACTICE_LAPS.min || laps > PRACTICE_LAPS.max) return "Número de voltas inválido.";
    if ((wk.runsLeft[driverId] ?? 0) <= 0) return `${d.last} já usou todas as saídas desta sessão.`;
    const key = endu ? "car" : driverId;
    // acerto travado: o carro sai com o que foi travado, sem mudança
    const setup = wk.locked?.[key] ? wk.setup[key] : setups[endu ? 0 : i] ?? setups[0];
    if (!setup) return "Acerto inválido.";
    wk.setup[key] = setup;
    wk.runsLeft[driverId] -= 1;
    const r = new RNG(hashOf("treino", world.seed, world.year, eventIndex, wk.session, driverId, wk.runs.length));
    // mesmo um acerto perfeito pode cair: a pista esquenta, ganha borracha, o vento vira
    const shift = rollDrift(wk, key, r, DRIFT_CHANCE);
    const ideal = shifted(idealFor(track, d), wk.drift?.[key]);
    const pct = setupPct(setup, ideal);
    // tempos: ritmo do piloto + carro + quanto o acerto atrapalha (com combustível e pneus variando)
    const base = baseLapFor(track, team.tier) * (fc.wet ? 1.06 : 1);
    const perf = carRating(team, weightsFor(world, track)) * 0.55 + driverNorm(d, team.tier, fc.wet) * 0.45;
    const times: number[] = [];
    for (let l = 0; l < laps; l++) {
      const tyre = l * 0.06;
      const fuel = (laps - l) * 0.03;
      const t = base * (1 + (60 - perf) * 0.0006) + setupLossSec(pct, base) + 0.6 - wk.session * 0.12 + tyre + fuel + r.gauss(0, 0.18 + (100 - d.skills.consistency) / 300);
      times.push(Math.round(t * 1000) / 1000);
    }
    // leitura do piloto: quanto menos feedback, mais ruído (e às vezes ele lê o contrário)
    const fb = d.skills.feedback;
    const sd = (0.3 + (100 - fb) / 42) / Math.sqrt(laps / 4);
    const flipP = clamp((58 - fb) / 230, 0, 0.2);
    const perceived = SETUP_KEYS.map((k) => {
      let diff = ideal[k] - setup[k] + r.gauss(0, sd);
      if (r.chance(flipP)) diff = -diff;
      return { k, diff };
    });
    const hints: PracticeHint[] = perceived
      .filter((p) => Math.abs(p.diff) >= 0.9)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
      .slice(0, 3)
      .map((p) => ({ key: p.k, dir: p.diff > 0 ? 1 : -1, strong: Math.abs(p.diff) >= 2.4 }));
    const ok = perceived.filter((p) => Math.abs(p.diff) < 0.6).map((p) => p.k);
    const read = Math.round(clamp(pct + r.gauss(0, 2 + (100 - fb) / 8), 0, 100));
    const run: PracticeRun = { session: wk.session, driverId, laps, setup, times, read, hints, ok, ...(shift ? { shift: true } : {}) };
    wk.runs.push(run);
    out.push(run);
  }
  return out;
}

/** Fecha a sessão: vai para o próximo treino ou para a classificação. */
export function practiceNext(world: World, eventIndex: number, toQuali: boolean) {
  const team = world.teams[world.player.teamId];
  const wk = (world.player.weekend = weekendFor(world, eventIndex) ?? newWeekend(world, eventIndex));
  if (wk.phase !== "pratica") return null;
  if (toQuali || wk.session + 1 >= wk.sessions) {
    wk.phase = "quali";
    // de um dia para o outro a pista muda: acerto destravado pode cair antes da classificação
    const r = new RNG(hashOf("noite", world.seed, world.year, eventIndex));
    for (const key of Object.keys(wk.setup).sort()) rollDrift(wk, key, r, DRIFT_OVERNIGHT);
    return null;
  }
  wk.session += 1;
  for (const id of team.driverIds) wk.runsLeft[id] = runsPerSession(world);
  return null;
}

const HINT_TEXT: Record<SetupKey, [string, string]> = {
  // [pede menos, pede mais]
  asa: ["Tem asa demais, o carro morre na reta.", "Falta asa: a traseira escorrega na saída das curvas."],
  suspensao: ["A suspensão está dura, o carro pula nas zebras.", "A suspensão está mole, o carro rola demais nas trocas de direção."],
  altura: ["Está alto demais, sinto falta de pressão aerodinâmica.", "Está baixo demais, o assoalho bate no chão."],
  marchas: ["As marchas estão longas, falta saída de curva.", "As marchas estão curtas, bato no limitador no fim da reta."],
  freio: ["O freio está muito à frente, travo a dianteira.", "O freio está muito atrás, a traseira solta na frenagem."],
};
const OK_TEXT: Record<SetupKey, string> = {
  asa: "a asa", suspensao: "a suspensão", altura: "a altura", marchas: "as marchas", freio: "o freio",
};

/** O que o piloto fala no rádio depois da saída. */
export function radioLines(run: PracticeRun) {
  const pre = run.shift ? ["A pista mudou, o carro não está igual à saída anterior."] : [];
  const lines = pre.concat(run.hints.map((h) => HINT_TEXT[h.key][h.dir > 0 ? 1 : 0] + (h.strong ? " Dá pra mexer bastante." : "")));
  if (lines.length === pre.length) lines.push("O carro está bom, não mexeria em nada.");
  else if (run.ok.length) lines.push(`Gostei de ${run.ok.slice(0, 2).map((k) => OK_TEXT[k]).join(" e ")}.`);
  return lines;
}

// ═══════════ Classificação da fórmula: Q1, Q2 e Q3 ═══════════

export type QTyre = "macio" | "médio" | "duro";
export interface QPlan {
  tyre: QTyre;
  laps: number; // voltas lançadas (1–4): o pneu vai para a corrida com esse desgaste
  risk: number; // -0,6 seguro, 0 normal, 1 ataque
}
export type QChoices = Record<string, Record<string, QPlan>>; // sessão ("1","2","3") → piloto → plano
export interface QRow {
  driverId: string;
  time: number;
  tyre: Compound;
  laps: number;
  out: boolean; // eliminado nesta sessão
}
export interface QualiOutcome {
  sessions: QRow[][]; // linhas de cada sessão já disputada
  grid: { driverId: string; time: number }[];
  tyres: Record<string, { tyre: Compound; wear: number }>; // pneu de largada (parc fermé)
  next: string[]; // quem disputa a próxima sessão (vazio quando acabou)
  done: boolean;
}

export const DEFAULT_QPLAN: QPlan = { tyre: "macio", laps: 2, risk: 0 };

export function baseLapFor(track: Track, tier: number) {
  return isEndurance(tier) ? track.baseLap * (cat(tier).classFactor || 1) : track.baseLap * (1 + (tier - 1) * 0.03);
}

export function cutSizes(n: number) {
  const q3 = Math.min(10, Math.max(2, Math.round(n * 0.5)));
  const q2 = Math.min(n, Math.round((n + q3) / 2));
  return { q2, q3 };
}

function cleanQPlan(p: any, maxLaps = 4): QPlan | null {
  if (!p || typeof p !== "object") return null;
  if (!["macio", "médio", "duro"].includes(p.tyre)) return null;
  if (!Number.isInteger(p.laps) || p.laps < 1 || p.laps > maxLaps) return null;
  const risk = p.risk === 1 ? 1 : p.risk === -0.6 ? -0.6 : 0;
  return { tyre: p.tyre, laps: p.laps, risk };
}

/**
 * Roda a classificação até onde houver escolhas do jogador para a sessão seguinte
 * (o servidor passa as três e roda tudo). Sem escolha para um piloto, vale o plano padrão.
 */
export function runQualifying(world: World, eventIndex: number, choices: QChoices = {}, upTo = 3): QualiOutcome {
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const team = world.teams[world.player.teamId];
  const tier = team.tier;
  if (isEndurance(tier)) return enduranceQuali(world, eventIndex, (choices as any)?.endu);
  const fc = forecast(world, eventIndex);
  const weights = weightsFor(world, track);
  const mods = getMods(world);
  const base = baseLapFor(track, tier) * (fc.wet ? 1.1 : 1);
  const wetTyre: Compound = fc.wet ? "chuva" : "médio";
  const teams = Object.values(world.teams).filter((x) => x.tier === tier);
  const entrants: string[] = [];
  const perf: Record<string, number> = {};
  const loss: Record<string, number> = {};
  for (const t of teams) {
    const car = carRating(t, weights);
    for (const id of t.driverIds) {
      const d = world.drivers[id];
      if (!d) continue;
      let p = car * 0.55 + driverNorm(d, tier, fc.wet) * 0.45;
      if (d.traits.includes("Volta Mágica")) p += 3;
      if (t.isPlayer) p += mods.quali * 4 + mods.peak * 100;
      perf[id] = p;
      loss[id] = setupLossFor(world, eventIndex, d, base);
      entrants.push(id);
    }
  }
  const { q2, q3 } = cutSizes(entrants.length);
  const sizes = [entrants.length, q2, q3];
  const sessions: QRow[][] = [];
  const tyres: Record<string, { tyre: Compound; wear: number }> = {};
  let field = entrants.slice();
  const eliminated: QRow[][] = [];
  for (let s = 1; s <= 3; s++) {
    if (s > upTo) break;
    const rng = new RNG(world.seed + eventIndex * 104729 + world.year * 3 + s * 7907);
    const rows: QRow[] = [];
    for (const id of field) {
      const d = world.drivers[id];
      const isMine = d.teamId === team.id;
      const cap = maxQLaps(world);
      const raw = (isMine && cleanQPlan(choices?.[String(s)]?.[id], cap)) || (isMine ? DEFAULT_QPLAN : aiPlan(world, eventIndex, id, s));
      const plan = { ...raw, laps: Math.min(raw.laps, cap) };
      const tyre: Compound = fc.wet ? wetTyre : plan.tyre;
      let best = Infinity;
      for (let l = 0; l < plan.laps; l++) {
        let noise = rng.gauss(0, 0.35 + (100 - d.skills.consistency) / 250 + plan.risk * 0.25);
        if (plan.risk > 0 && rng.chance(0.06 * plan.risk)) noise += rng.range(1.5, 3.5);
        if (rng.chance(0.08)) noise += rng.range(0.3, 1.2); // tráfego ou amarela na volta
        const t = base * (1 + (60 - perf[id]) * 0.0006) + loss[id] + (fc.wet ? 0 : COMPOUND[tyre].delta) + l * 0.07 - (s - 1) * 0.12 + noise - plan.risk * 0.18;
        best = Math.min(best, t);
      }
      rows.push({ driverId: id, time: Math.round(best * 1000) / 1000, tyre, laps: plan.laps, out: false });
    }
    rows.sort((a, b) => a.time - b.time);
    const keep = s < 3 ? sizes[s] : rows.length;
    rows.forEach((r, i) => {
      r.out = s < 3 && i >= keep;
      tyres[r.driverId] = { tyre: r.tyre, wear: r.laps };
    });
    sessions.push(rows);
    eliminated.push(rows.filter((r) => r.out));
    field = rows.filter((r) => !r.out).map((r) => r.driverId);
  }
  const done = sessions.length === 3;
  const grid: { driverId: string; time: number }[] = [];
  if (done) {
    for (const r of sessions[2]) grid.push({ driverId: r.driverId, time: r.time });
    for (let s = 1; s >= 0; s--) for (const r of eliminated[s]) grid.push({ driverId: r.driverId, time: r.time });
  }
  return { sessions, grid, tyres, next: done ? [] : field, done };
}

function aiPlan(world: World, eventIndex: number, id: string, s: number): QPlan {
  const r = new RNG(hashOf("qplan", world.seed, world.year, eventIndex, id, s));
  return { tyre: s === 1 && r.chance(0.2) ? "médio" : "macio", laps: r.int(1, 3), risk: 0 };
}

// ═══════════ Classificação do endurance: 1 hora, todos na pista ═══════════

export interface EnduQPlan {
  driverId: string; // quem faz a classificação
  runs: number; // saídas (1–3)
  fuel: number; // voltas de combustível em cada saída (2–8): a 1ª é de aquecimento
}
export interface EnduQRow {
  driverId: string; // dono do carro (primeiro da tripulação)
  by: string; // quem fez a volta
  time: number;
  laps: number[];
}

export function defaultEnduPlan(world: World): EnduQPlan {
  const team = world.teams[world.player.teamId];
  const crew = team.driverIds.map((id) => world.drivers[id]).filter(Boolean);
  const best = crew.slice().sort((a, b) => b.skills.pace - a.skills.pace)[0];
  return { driverId: best?.id ?? team.driverIds[0], runs: 2, fuel: 4 };
}

export function enduranceQuali(world: World, eventIndex: number, planIn?: Partial<EnduQPlan>): QualiOutcome & { endu: EnduQRow[] } {
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const team = world.teams[world.player.teamId];
  const tier = team.tier;
  const fc = forecast(world, eventIndex);
  const weights = weightsFor(world, track);
  const mods = getMods(world);
  const rng = new RNG(world.seed + eventIndex * 104729 + world.year * 3);
  const classes = [tier, ...(cat(tier).companions || [])];
  const def = defaultEnduPlan(world);
  const plan: EnduQPlan = {
    driverId: planIn?.driverId && team.driverIds.includes(planIn.driverId) ? planIn.driverId : def.driverId,
    runs: Number.isInteger(planIn?.runs) && planIn!.runs! >= 1 && planIn!.runs! <= 3 ? planIn!.runs! : def.runs,
    fuel: Number.isInteger(planIn?.fuel) && planIn!.fuel! >= 2 && planIn!.fuel! <= 8 ? planIn!.fuel! : def.fuel,
  };
  const rows: EnduQRow[] = [];
  const field = Object.values(world.teams).filter((x) => classes.includes(x.tier));
  const traffic = Math.min(1.6, field.length / 24);
  for (const t of field) {
    const crew = t.driverIds.map((id) => world.drivers[id]).filter(Boolean);
    if (!crew.length) continue;
    const base = baseLapFor(track, t.tier) * (fc.wet ? 1.1 : 1);
    const car = carRating(t, weights);
    let p: EnduQPlan;
    if (t.isPlayer) p = plan;
    else {
      const best = crew.slice().sort((a, b) => driverNorm(b, t.tier, fc.wet) - driverNorm(a, t.tier, fc.wet))[0];
      p = { driverId: best.id, runs: 2, fuel: 4 };
    }
    const d = world.drivers[p.driverId];
    let perf = car * 0.55 + driverNorm(d, t.tier, fc.wet) * 0.45;
    if (t.isPlayer) perf += mods.quali * 4 + mods.peak * 100;
    const loss = setupLossFor(world, eventIndex, d, base);
    const laps: number[] = [];
    let best = Infinity;
    for (let run = 0; run < p.runs; run++) {
      for (let l = 1; l < p.fuel; l++) {
        // 1ª volta de cada saída é de aquecimento; depois o carro fica mais leve e o pneu cai
        const fuelLeft = p.fuel - l;
        const tt =
          base * (1 + (60 - perf) * 0.0006) + loss + fuelLeft * 0.05 * (base / 90) + Math.max(0, l - 2) * 0.09 * (base / 90) + rng.range(0, 1.1) * traffic + rng.gauss(0, (0.3 + (100 - d.skills.consistency) / 250) * (base / 90));
        const v = Math.round(tt * 1000) / 1000;
        laps.push(v);
        best = Math.min(best, v);
      }
    }
    rows.push({ driverId: crew[0].id, by: d.id, time: best, laps: t.isPlayer ? laps : [] });
  }
  rows.sort((a, b) => a.time - b.time);
  const grid = rows.map((r) => ({ driverId: r.driverId, time: r.time }));
  return { sessions: [], grid, tyres: {}, next: [], done: true, endu: rows };
}

export const FUEL_FRACTIONS = [0.5, 0.75, 1];
