// Comandos do jogo: a única forma de mudar o estado.
// O navegador aplica o comando na hora (para a tela responder rápido) e o servidor aplica o mesmo
// comando na cópia oficial. Os argumentos vêm do navegador, então tudo é conferido aqui.
import { FACILITIES, PATHS } from "./data";
import { resolveDilemma } from "./dilemmas";
import { generateWorld, type PlayerSetup } from "./generate";
import { signReserve, swapFromBench } from "./injury";
import {
  acceptSponsor,
  addFinance,
  pushNews,
  breakSponsorDeal,
  haggleSupplier,
  negotiate,
  negotiateSponsor,
  releaseDriver,
  signSupplier,
  takeSponsorCounter,
  type Offer,
} from "./market";
import { signPayDriver, swapInPayDriver, undoPaySwap } from "./paydrivers";
import { replayRace, type RaceInput } from "./racereplay";
import {
  advanceWeek,
  answerFamily,
  answerPromotion,
  blockers,
  currentRace,
  DEV_FOCUS,
  initWorld,
  pressTalk,
  releaseYouth,
  rngFor,
  signYouth,
  startDev,
  syncSuppliedParts,
  upgradeFacility,
  vote,
} from "./season";
import type { EmblemLayer } from "./emblem";
import { lockSetup, practiceNext, practiceRun, type RunRequest } from "./weekend";
import { bribeTeam, startOwnEngine } from "./structure";
import type { FacilityKey, InHousePart, World } from "./types";

import { CommandError } from "./cmderror";
export { CommandError };
const bad = (msg: string): never => {
  throw new CommandError(msg);
};

type Args = Record<string, any>;
const str = (v: unknown, max = 80) => (typeof v === "string" && v.length <= max ? v : bad("Argumento inválido."));
const int = (v: unknown, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : bad("Número inválido."));
const numIn = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : bad("Número inválido."));
const oneOf = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : bad("Opção inválida."));
const team = (w: World) => w.teams[w.player.teamId];
const driver = (w: World, id: unknown) => w.drivers[str(id)] ?? bad("Piloto não encontrado.");

/** Proposta de contrato vinda da tela: só os campos que o jogador escolhe, com limites. */
function cleanOffer(o: any): Offer {
  if (!o || typeof o !== "object") bad("Proposta inválida.");
  const money = (v: unknown) => numIn(v ?? 0, 0, 5_000_000);
  return {
    salary: money(o.salary),
    untilYear: int(o.untilYear ?? 0, 0, 2200),
    signingBonus: money(o.signingBonus),
    winBonus: money(o.winBonus),
    podiumBonus: money(o.podiumBonus),
    pointsBonus: money(o.pointsBonus),
    releaseClause: money(o.releaseClause),
    status: oneOf(o.status, ["num1", "num2", "equal"] as const),
    years: int(o.years, 1, 5),
  };
}

function cleanSetup(s: any): PlayerSetup {
  if (!s || typeof s !== "object") bad("Dados da equipe inválidos.");
  const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : bad("Cor inválida."));
  return {
    manager: str(s.manager, 40).trim() || bad("Nome inválido."),
    teamName: str(s.teamName, 40).trim() || bad("Nome inválido."),
    short: str(s.short, 4).trim().toUpperCase() || bad("Sigla inválida."),
    colors: { primary: color(s.colors?.primary), secondary: color(s.colors?.secondary), accent: color(s.colors?.accent) },
    shape: str(s.shape, 20) as PlayerSetup["shape"],
    pathId: oneOf(s.pathId, PATHS.map((p) => p.id)),
    nat: str(s.nat, 4),
    family: oneOf(s.family ?? "formula", ["formula", "endurance"] as const),
  };
}

/** Avança uma semana (ou até o próximo evento), como o botão do topo. */
function advance(w: World, untilEvent: boolean) {
  let msgs: string[] = [];
  let n = 0;
  let moved = 0;
  do {
    const wk = w.week;
    msgs = advanceWeek(w);
    if (w.week !== wk) moved++;
    n++;
    if (msgs.length || !untilEvent || blockers(w).length || n > 60) break;
  } while (true);
  return { msgs, n, moved };
}

/** Elogio/cobrança na imprensa: o resultado vem da última corrida oficial, não da tela. Uma vez por piloto e corrida. */
function press(w: World, id: string, kind: "praise" | "criticize") {
  const done = w.calendar.map((e, i) => ({ e, i })).filter((x) => x.e.done && x.e.result);
  const last = done[done.length - 1];
  if (!last) bad("Nenhuma corrida para comentar.");
  const row = last.e.result!.find((r) => r.driverId === id || (r.crew || []).includes(id)) ?? bad("Piloto não correu.");
  const log = (w.player.pressLog ??= { event: -1, ids: [] });
  if (log.event !== last.i) {
    log.event = last.i;
    log.ids = [];
  }
  if (log.ids.includes(id)) bad("Você já falou desse piloto nesta corrida.");
  log.ids.push(id);
  return pressTalk(w, id, kind, { pos: row.dnf ? 0 : row.pos, dnf: row.dnf, gained: row.dnf ? -5 : row.grid - row.pos });
}

function cleanLayers(layers: unknown): EmblemLayer[] {
  if (!Array.isArray(layers) || layers.length > 24 || JSON.stringify(layers).length > 8000) bad("Emblema inválido.");
  return layers as EmblemLayer[];
}

type Handler = (w: World, a: Args) => unknown;

export const COMMANDS: Record<string, Handler> = {
  advance: (w, a) => advance(w, !!a.untilEvent),
  negotiate: (w, a) => negotiate(w, driver(w, a.driverId), team(w), cleanOffer(a.offer)),
  signPayDriver: (w, a) => signPayDriver(w, driver(w, a.driverId), team(w), oneOf(a.role, ["titular", "reserva"] as const)),
  swapInPayDriver: (w, a) => swapInPayDriver(w, str(a.payId), str(a.outId), int(a.eventIndex, 0, 99)),
  undoPaySwap: (w) => undoPaySwap(w),
  pressTalk: (w, a) => press(w, str(a.driverId), oneOf(a.kind, ["praise", "criticize"] as const)),
  vote: (w, a) => vote(w, str(a.proposalId)) ?? bad("Proposta inválida."),
  answerPromotion: (w, a) => answerPromotion(w, !!a.accept),
  answerFamily: (w, a) => answerFamily(w, !!a.accept),
  resolveDilemma: (w, a) => {
    const i = int(a.option, 0, 5);
    return resolveDilemma(w, i, rngFor(w, 700 + i));
  },
  releaseYouth: (w, a) => releaseYouth(w, str(a.driverId)),
  signYouth: (w, a) => signYouth(w, str(a.driverId)),
  startDev: (w, a) => startDev(w, oneOf(a.part, ["chassis", "suspension", "brakes", "electronics", "engine"] as (InHousePart | "engine")[]), oneOf(a.focus, Object.keys(DEV_FOCUS) as (keyof typeof DEV_FOCUS)[])),
  haggleSupplier: (w, a) => {
    const id = str(a.supplierId);
    return haggleSupplier(w, id, rngFor(w, id.length * 13 + w.week));
  },
  signSupplier: (w, a) => {
    const sup = w.suppliers.find((s) => s.id === a.supplierId);
    if (sup?.part === "engine" && w.player.ownEngine) bad("A equipe fabrica o próprio motor.");
    const r = signSupplier(w, str(a.supplierId), int(a.years, 1, 3));
    syncSuppliedParts(w);
    return r;
  },
  signReserve: (w, a) => signReserve(w, str(a.driverId), str(a.forId)),
  swapFromBench: (w, a) => swapFromBench(w, str(a.benchId), str(a.outId)),
  releaseDriver: (w, a) => {
    const d = driver(w, a.driverId);
    if (d.teamId !== w.player.teamId) bad("Esse piloto não é da sua equipe.");
    return releaseDriver(w, d);
  },
  upgradeFacility: (w, a) => upgradeFacility(w, oneOf(a.key, Object.keys(FACILITIES) as FacilityKey[])),
  negotiateSponsor: (w, a) => {
    const pct = int(a.pct, 1, 40);
    const o = w.player.sponsorOffers.find((x) => x.id === a.offerId) ?? bad("Oferta não existe mais.");
    return negotiateSponsor(w, o.id, pct / 100, rngFor(w, pct + o.patience * 7 + o.base));
  },
  takeSponsorCounter: (w, a) => takeSponsorCounter(w, str(a.offerId)),
  acceptSponsor: (w, a) => acceptSponsor(w, str(a.offerId)),
  breakSponsorDeal: (w, a) => breakSponsorDeal(w, str(a.sponsorId)),
  dismissCelebration: (w, a) => {
    const id = a.id == null ? null : str(a.id);
    w.player.celebrations = (w.player.celebrations || []).filter((x) => (id ? x.id !== id : x.kind !== "driverTitle" && x.kind !== "teamTitle"));
  },
  setEmblem: (w, a) => {
    team(w).logo.layers = cleanLayers(a.layers);
  },
  finishRace: (w, a) => replayRace(w, a as RaceInput).summary,
  practiceRun: (w, a) => {
    const ei = int(a.eventIndex, 0, 99);
    if (currentRace(w) !== ei) bad("Essa corrida não está marcada para agora.");
    const r = practiceRun(w, ei, a.setup, a.runs as RunRequest[]);
    if (typeof r === "string") bad(r);
    return r;
  },
  lockSetup: (w, a) => {
    const ei = int(a.eventIndex, 0, 99);
    if (currentRace(w) !== ei) bad("Essa corrida não está marcada para agora.");
    const r = lockSetup(w, ei, str(a.key));
    if (r) bad(r);
    return true;
  },
  bribe: (w, a) => {
    const r = bribeTeam(w, str(a.teamId), str(a.proposalId), (l, v) => addFinance(w, l, v));
    if (r) bad(r);
    return true;
  },
  startOwnEngine: (w) => {
    const r = startOwnEngine(w, (l, v) => addFinance(w, l, v), (t, tone, b) => pushNews(w, t, tone, b));
    if (r) bad(r);
    return true;
  },
  practiceNext: (w, a) => {
    const ei = int(a.eventIndex, 0, 99);
    if (currentRace(w) !== ei) bad("Essa corrida não está marcada para agora.");
    return practiceNext(w, ei, !!a.toQuali);
  },
};

/** Executa um comando no mundo (navegador ou servidor). Lança CommandError se for inválido. */
export function runCommand(w: World, name: string, args: Args = {}) {
  const h = COMMANDS[name];
  if (!h) bad("Ação desconhecida.");
  return h(w, args ?? {});
}

/** Jogo novo: só no servidor (ele sorteia a semente). */
export function newGameWorld(setup: any, seed: number) {
  const w = generateWorld({ ...cleanSetup(setup), seed });
  const logo = w.teams[w.player.teamId].logo;
  if (Number.isInteger(setup?.logoSeed)) logo.seed = setup.logoSeed;
  if (setup?.layers != null) logo.layers = cleanLayers(setup.layers);
  return initWorld(w);
}
