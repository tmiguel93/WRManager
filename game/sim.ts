import { RNG, clamp } from "./rng";
import { BASE_WEIGHTS, cat, isEndurance, OFF_DISCIPLINE, POINTS, TRACK_KIND_WEIGHTS } from "./data";
import { lapsFor, offDiscipline, ovr } from "./generate";
import { getMods } from "./mods";
import type { Driver, PartKey, RaceResultRow, Strategy, Team, Track, World } from "./types";
import { runQualifying, setupLossFor } from "./weekend";
import { eff, tyreBrandFactor } from "./structure";

export type Compound = "macio" | "médio" | "duro" | "inter" | "chuva";
export const COMPOUND: Record<Compound, { delta: number; life: number; color: string; short: string }> = {
  macio: { delta: -0.75, life: 13, color: "#E5484D", short: "M" },
  médio: { delta: 0, life: 21, color: "#F2C230", short: "MD" },
  duro: { delta: 0.55, life: 31, color: "#E9ECEF", short: "D" },
  inter: { delta: 0, life: 30, color: "#2EA043", short: "I" },
  chuva: { delta: 0, life: 40, color: "#3E8EDE", short: "C" },
};

export const isSlick = (c: Compound) => c === "macio" || c === "médio" || c === "duro";
const tyreKind = (c: Compound) => (isSlick(c) ? "slick" : c);
/**
 * Quanto o pneu perde na pista com umidade w (0 = seca, 1 = encharcada), como fração da volta seca.
 * Calibrado pelos pontos de troca da Pirelli: slick → intermediário quando a volta chega a ~110–112%
 * do ritmo seco; intermediário → chuva perto de ~118%.
 */
export function gripFactor(c: Compound, w: number) {
  if (isSlick(c)) return 1 + 0.6 * w;
  if (c === "inter") return 1.065 + 0.25 * w;
  return 1.13 + 0.105 * w;
}
export function bestCompound(w: number): Compound {
  return w < 0.18 ? "médio" : w < 0.45 ? "inter" : "chuva";
}
export function trackState(w: number) {
  return w < 0.06 ? "seca" : w < 0.18 ? "úmida" : w < 0.45 ? "molhada" : w < 0.75 ? "muito molhada" : "encharcada";
}

export interface CarState {
  driverId: string;
  teamId: string;
  player: boolean;
  perf: number;
  total: number;
  lastLap: number;
  best: number;
  tyre: Compound;
  tyreAge: number;
  stops: number;
  plan: Compound[]; // próximos compostos
  pitLaps: number[];
  mode: "atacar" | "normal" | "poupar";
  pitRequest: Compound | null;
  dnf: string | null;
  grid: number;
  pos: number;
  relFactor: number;
  lastEvent?: string;
  // ——— endurance ———
  base?: number; // volta base da classe
  cls?: number; // tier (classe) do carro
  crew?: string[];
  drv?: string; // piloto ao volante
  fatigue?: Record<string, number>; // 0..1
  driven?: Record<string, number>; // voltas de cada um
  stint?: number; // voltas no stint atual
  fuel?: number; // voltas restantes de combustível
  stintLaps?: number;
  doubleStint?: boolean;
  swapRequest?: boolean;
  carPerf?: number;
  repairs?: number;
  // ——— incidentes ———
  dnfLap?: number; // volta do abandono
  dnfAt?: number; // onde parou (fração da volta)
  removed?: boolean; // carro já retirado pelos fiscais
  lastStop?: number; // segundos parado no último pit
  perfWet?: number; // desempenho na chuva (o seco fica em perf)
  // ——— punições ———
  tl?: number; // limites de pista excedidos
  penSec?: number; // segundos a cumprir (no próximo pit ou somados no fim)
  penDT?: number; // drive-throughs pendentes
  penSG?: number; // stop & go pendente (segundos)
  pens?: string[]; // resumo para torre e resultado
  penTotal?: number; // segundos de punição já somados ao tempo
  talk?: { praise?: boolean; push?: boolean }; // rádio do chefe nesta corrida
  errMul?: number; // efeito do rádio sobre os erros
  paceBonus?: number; // segundos por volta (cobrança)
  setupLoss?: number; // segundos por volta perdidos pelo acerto (fórmula)
  setupLossBy?: Record<string, number>; // endurance: por piloto (cada um tem seu estilo)
  used?: Compound[]; // compostos usados (parada obrigatória)
  refuel?: number; // endurance: fração do tanque em cada reabastecimento
  holdBehind?: string; // ordem de equipe: não atacar este piloto
  swapWith?: string; // ordem de equipe: deixar este piloto passar
}

// ——— Direção de prova ———
// Fórmula (FIA): amarela simples/dupla no trecho, VSC (ritmo ~40% mais lento, diferenças congeladas),
// safety car (pelotão agrupado; retardatários se desdobram; relargada na linha), bandeira vermelha.
// Endurance (WEC/ACO): slow zone a 80 km/h num trecho, Full Course Yellow (80 km/h na pista toda, box fechado)
// e safety car para acidentes grandes.
export type Flag = "green" | "yellow" | "dyellow" | "vsc" | "sc" | "red" | "fcy" | "slow";
export interface RaceControl {
  flag: Flag;
  until: number; // última volta sob essa bandeira
  at?: number; // trecho do incidente (fração da volta)
  since: number;
  restart?: number; // volta da relargada
  standing?: boolean; // relargada parada (depois da vermelha)
}
export const FLAG_LABEL: Record<Flag, string> = {
  green: "Bandeira verde",
  yellow: "Bandeira amarela",
  dyellow: "Amarela dupla",
  vsc: "Virtual safety car",
  sc: "Safety car",
  red: "Bandeira vermelha",
  fcy: "Full course yellow",
  slow: "Slow zone",
};
const NEUTRAL: Flag[] = ["vsc", "sc", "red", "fcy"];
export const isNeutral = (f?: Flag) => !!f && NEUTRAL.includes(f);

export interface RaceState {
  eventIndex: number;
  trackId: string;
  tier: number;
  laps: number;
  lap: number;
  wet: boolean;
  baseLap: number;
  pitLoss: number;
  cars: CarState[];
  log: { lap: number; text: string; tone: "good" | "bad" | "info" | "fast" | "flag" | "pen"; driverId?: string; kind?: "pass" | "lost" | "error" | "crash" | "fail" | "pit" | "fast" | "finish" | "slowpit" | "flag" | "weather" | "pen" | "order" }[];
  rngState: number;
  fastest: { driverId: string; time: number } | null;
  finished: boolean;
  quali: { driverId: string; time: number }[];
  endurance?: boolean;
  classes?: number[];
  minutes1x?: number;
  rc?: RaceControl;
  stationary?: number; // tempo parado típico num pit de pneus (s)
  // ——— clima ———
  rain?: number; // intensidade da chuva agora (0..1)
  wetness?: number; // umidade da pista (0..1)
  rainP?: number; // chance de começar a chover por minuto de prova
  rainStopP?: number; // chance de parar por minuto
  teamOrders?: boolean; // ordens permitidas nesta corrida
  injuries?: { driverId: string; weeks: number; what: string }[];
  fx?: { lap: number; kind: "pass" | "crash" | "fail" | "pit" | "pen" | "fast" | "contact" | "injury"; a: string; b?: string; text?: string }[];
}

type Fx = NonNullable<RaceState["fx"]>[number];
/** Evento visual para o mapa (todos os carros, não só os do jogador). */
function fx(st: RaceState, e: Fx) {
  (st.fx = st.fx || []).push(e);
  if (st.fx.length > 400) st.fx.splice(0, st.fx.length - 400);
}

const INJURY_WHAT = ["fratura no punho", "concussão", "costela trincada", "lesão no pescoço", "entorse no tornozelo", "lesão no ombro"];
/** Batida forte pode machucar: fora de 2 semanas a 1 mês. */
function maybeInjure(st: RaceState, driverId: string, p: number, rng: RNG, lapNo: number, name: string, player: boolean) {
  if (!rng.chance(p)) return;
  const weeks = rng.int(2, 4);
  const what = rng.pick(INJURY_WHAT);
  st.injuries = [...(st.injuries || []), { driverId, weeks, what }];
  st.log.push({ lap: lapNo, text: `${name} saiu do carro com dores e foi levado ao centro médico.`, tone: player ? "bad" : "pen", driverId, kind: "crash" });
  fx(st, { lap: lapNo, kind: "injury", a: driverId });
}

export const isEnd = (st: RaceState | null | undefined) => !!st?.endurance;
/** Piloto ao volante (fórmula: o próprio dono do carro). */
export const atWheel = (c: CarState) => c.drv || c.driverId;

export function weightsFor(world: World, track: Track): Record<PartKey, number> {
  const w = { ...BASE_WEIGHTS };
  const tk = TRACK_KIND_WEIGHTS[track.kind] || {};
  for (const k in tk) w[k as PartKey] += tk[k as PartKey]!;
  const rw = world.rules.active?.weights || {};
  for (const k in rw) w[k as PartKey] += rw[k as PartKey]!;
  let sum = 0;
  for (const k in w) {
    w[k as PartKey] = Math.max(0.01, w[k as PartKey]);
    sum += w[k as PartKey];
  }
  for (const k in w) w[k as PartKey] /= sum;
  return w;
}

export function carRating(team: Team, weights: Record<PartKey, number>) {
  let s = 0;
  for (const k in weights) s += team.parts[k as PartKey] * weights[k as PartKey];
  return s;
}

export function driverNorm(d: Driver, tier: number, wet: boolean) {
  const c = cat(tier);
  const mid = (c.driverLevel[0] + c.driverLevel[1]) / 2;
  let o = ovr(d);
  if (offDiscipline(d, tier)) o -= OFF_DISCIPLINE;
  if (wet) o = o * 0.6 + d.skills.wet * 0.4 + (d.traits.includes("Rei da Chuva") ? 4 : 0);
  return 50 + (o - mid) * 2.1;
}

export function teamReliability(world: World, team: Team) {
  let rel = team.reliability;
  if (team.isPlayer) {
    const p = world.player;
    const sups = Object.values(p.suppliers).map((d) => world.suppliers.find((s) => s.id === d!.supplierId)?.reliability ?? 60);
    if (p.ownEngine) sups.push(p.ownEngine.reliability);
    const supRel = sups.length ? sups.reduce((a, b) => a + b, 0) / sups.length : 60;
    rel = rel * 0.5 + supRel * 0.5 + (eff(world, "factory") - 1) * 3 + getMods(world).reliability;
  }
  return clamp(rel, 30, 99);
}

export function tyreLife(c: Compound, track: Track, world: World, d: Driver, player: boolean) {
  let life = COMPOUND[c].life / track.deg;
  life /= world.rules.active?.degMult ?? 1;
  if (player) life /= getMods(world).tyreDeg;
  life *= tyreBrandFactor(world, d.teamId);
  life *= 0.85 + d.skills.tyre / 330;
  if (d.traits.includes("Gestor de Pneus")) life *= 1.12;
  return life;
}

function degTime(age: number, life: number) {
  const x = age / life;
  return x <= 1 ? 1.6 * x * x : 1.6 + (x - 1) * 9;
}

export function forecast(world: World, eventIndex: number) {
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const rng = new RNG(world.seed + eventIndex * 7919 + world.year);
  const wet = rng.next() < track.rainChance * 0.7;
  return { wet, chance: Math.round(clamp(track.rainChance * 70 + (wet ? 25 : -10) + rng.range(-8, 8), 2, 97)) };
}

export function qualify(world: World, eventIndex: number, playerRisk: Record<string, number> = {}) {
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const team = world.teams[world.player.teamId];
  const tier = team.tier;
  const fc = forecast(world, eventIndex);
  const weights = weightsFor(world, track);
  const rng = new RNG(world.seed + eventIndex * 104729 + world.year * 3);
  const mods = getMods(world);
  const rows: { driverId: string; time: number }[] = [];
  if (isEndurance(tier)) {
    // uma volta por carro, feita pelo piloto mais rápido da tripulação
    const classes = [tier, ...(cat(tier).companions || [])];
    for (const t of Object.values(world.teams).filter((x) => classes.includes(x.tier))) {
      const crew = t.driverIds.map((id) => world.drivers[id]).filter(Boolean);
      if (!crew.length) continue;
      const base = track.baseLap * (cat(t.tier).classFactor || 1) * (fc.wet ? 1.1 : 1);
      const car = carRating(t, weights);
      const best = crew.slice().sort((a, b) => driverNorm(b, t.tier, fc.wet) - driverNorm(a, t.tier, fc.wet))[0];
      let perf = car * 0.55 + driverNorm(best, t.tier, fc.wet) * 0.45;
      if (t.isPlayer) perf += mods.quali * 4 + mods.peak * 100;
      const risk = playerRisk[crew[0].id] ?? 0;
      let noise = rng.gauss(0, (0.35 + (100 - best.skills.consistency) / 250 + risk * 0.25) * (base / 90));
      if (risk > 0 && rng.chance(0.06 * risk)) noise += rng.range(1.5, 3.5) * (base / 90);
      const time = base * (1 + (60 - perf) * 0.0006) + noise - risk * 0.18;
      rows.push({ driverId: crew[0].id, time: Math.round(time * 1000) / 1000 });
    }
    rows.sort((a, b) => a.time - b.time);
    return rows;
  }
  const base = track.baseLap * (1 + (tier - 1) * 0.03) * (fc.wet ? 1.1 : 1);
  for (const t of Object.values(world.teams).filter((x) => x.tier === tier)) {
    const car = carRating(t, weights);
    for (const id of t.driverIds) {
      const d = world.drivers[id];
      if (!d) continue;
      let perf = car * 0.55 + driverNorm(d, tier, fc.wet) * 0.45;
      if (d.traits.includes("Volta Mágica")) perf += 3;
      if (t.isPlayer) perf += mods.quali * 4 + mods.peak * 100;
      const risk = playerRisk[id] ?? 0; // -1..1
      let noise = rng.gauss(0, 0.35 + (100 - d.skills.consistency) / 250 + risk * 0.25);
      if (risk > 0 && rng.chance(0.06 * risk)) noise += rng.range(1.5, 3.5); // erro na volta rápida
      const time = base * (1 + (60 - perf) * 0.0006) + noise - risk * 0.18;
      rows.push({ driverId: id, time: Math.round(time * 1000) / 1000 });
    }
  }
  rows.sort((a, b) => a.time - b.time);
  return rows;
}

export function startRace(
  world: World,
  eventIndex: number,
  quali: { driverId: string; time: number }[],
  strategies: Record<string, Strategy>,
  qtyres: Record<string, { tyre: Compound; wear: number }> = {},
): RaceState {
  const ev = world.calendar[eventIndex];
  const track = world.tracks.find((t) => t.id === ev.trackId)!;
  const team = world.teams[world.player.teamId];
  const tier = team.tier;
  const fc = forecast(world, eventIndex);
  const laps = lapsFor(track, tier);
  const weights = weightsFor(world, track);
  const mods = getMods(world);
  const rng = new RNG(world.seed + eventIndex * 15485863 + world.year * 7);
  // ritmo seco; a chuva entra volta a volta pelo pneu e pela umidade da pista
  const base = track.baseLap * (1 + (tier - 1) * 0.03);
  const startRain = fc.wet ? rng.range(0.4, 0.9) : 0;
  const pf = eff(world, "pitCrew");
  // perda no pit lane (entrar, andar a 60–80 km/h e sair), sem contar o tempo parado
  const laneByKind: Record<string, number> = { rua: 17.5, travada: 18.5, mista: 19, rápida: 20.5 };
  // regra do reabastecimento: o tempo parado para pôr combustível entra na perda do pit
  const pitLoss = (laneByKind[track.kind] ?? 19) * (world.rules.active?.pitMult ?? 1) + (world.rules.active?.refuel && !isEndurance(tier) ? 4 : 0);
  if (isEndurance(tier)) {
    const es = startEndurance(world, eventIndex, quali, strategies, { track, tier, wet: fc.wet, laps, weights, rng });
    setupWeather(es, fc.chance, startRain, rng);
    for (const c of es.cars) if (fc.wet) c.tyre = bestCompound(es.wetness!);
    return es;
  }

  const cars: CarState[] = quali.map((q, i) => {
    const d = world.drivers[q.driverId];
    const t = world.teams[d.teamId!];
    const car = carRating(t, weights);
    let perf = car * 0.55 + driverNorm(d, tier, false) * 0.45;
    let perfWet = car * 0.55 + driverNorm(d, tier, true) * 0.45;
    if (t.isPlayer) {
      const bonus = mods.peak * 100 + (d.morale - 60) * 0.04 + mods.morale * 0.05;
      perf += bonus;
      perfWet += bonus;
    }
    let plan: Compound[];
    let tyre: Compound;
    let mode: CarState["mode"] = "normal";
    // parc fermé: larga com o pneu (e o desgaste) da classificação
    const qt = qtyres[d.id];
    let tyreAge = 0;
    if (fc.wet) {
      tyre = bestCompound(startRain);
      plan = [];
    } else if (t.isPlayer && strategies[d.id]) {
      const s = strategies[d.id];
      tyre = qt && isSlick(qt.tyre) ? qt.tyre : s.startTyre;
      tyreAge = qt ? qt.wear : 0;
      mode = s.pace;
      plan = s.plan?.length ? s.plan.slice(0, 3) : s.stops >= 2 ? ["médio", "macio"] : [tyre === "duro" ? "médio" : "duro"];
    } else {
      // IA: pelo menos uma parada, com um composto diferente do de largada (regra da parada obrigatória)
      const lifeM = tyreLife("médio", track, world, d, false);
      const stops = laps / lifeM > 1.7 ? 2 : 1;
      tyre = qt && isSlick(qt.tyre) ? qt.tyre : rng.pick(stops === 2 ? (["macio", "médio"] as Compound[]) : (["médio", "médio", "macio", "duro"] as Compound[]));
      tyreAge = qt ? qt.wear : 0;
      plan = stops === 2 ? (tyre === "macio" ? ["médio", "duro"] : ["duro", "macio"]) : [tyre === "duro" ? "médio" : "duro"];
    }
    return {
      driverId: d.id,
      teamId: t.id,
      player: t.isPlayer,
      perf,
      perfWet,
      total: i * 0.25,
      lastLap: 0,
      best: 0,
      tyre,
      tyreAge,
      used: [tyre],
      setupLoss: setupLossFor(world, eventIndex, d, base),
      stops: 0,
      plan,
      pitLaps: [],
      mode,
      pitRequest: null,
      dnf: null,
      grid: i + 1,
      pos: i + 1,
      relFactor: teamReliability(world, t),
    };
  });

  applyRaceMods(world, cars);
  const st: RaceState = {
    eventIndex,
    trackId: track.id,
    tier,
    laps,
    lap: 0,
    wet: fc.wet,
    baseLap: base,
    pitLoss,
    stationary: 2.3 + (tier - 1) * 0.2, // elite ~2,3 s; base ~4 s
    rc: { flag: "green", until: 0, since: 0 },
    cars,
    teamOrders: !world.rules.active?.noTeamOrders,
    log: [{ lap: 0, text: fc.wet ? `Pista ${trackState(startRain)}. Largada de pneus ${bestCompound(startRain) === "inter" ? "intermediários" : "de chuva"}.` : `Pista seca${fc.chance >= 30 ? `, ${fc.chance}% de chance de chuva` : ""}. Luzes se apagando…`, tone: "info" }],
    rngState: rng.s,
    fastest: null,
    finished: false,
    quali,
  };
  void pf;
  setupWeather(st, fc.chance, startRain, rng);
  st.rngState = rng.s;
  return st;
}


// ——— clima dinâmico ———
/** Uma volta de clima: chuva começa, aumenta, para e volta; a pista molha e seca aos poucos. */
function stepWeather(st: RaceState, rng: RNG, lapNo: number) {
  const min = st.baseLap / 60; // minutos de prova nesta volta
  let rain = st.rain ?? 0;
  let w = st.wetness ?? 0;
  if (rain > 0) {
    if (rng.chance(1 - Math.pow(1 - (st.rainStopP ?? 0.08), min))) {
      rain = 0;
      st.log.push({ lap: lapNo, text: "A chuva parou. A pista vai secar aos poucos.", tone: "flag", kind: "weather" });
    } else {
      const before = rain;
      rain = clamp(rain + rng.gauss(0, 0.07 * Math.sqrt(min)), 0.15, 1);
      if (before < 0.6 && rain >= 0.6) st.log.push({ lap: lapNo, text: "A chuva apertou!", tone: "flag", kind: "weather" });
      if (before >= 0.45 && rain < 0.45) st.log.push({ lap: lapNo, text: "A chuva diminuiu.", tone: "flag", kind: "weather" });
    }
  } else if (rng.chance(1 - Math.pow(1 - (st.rainP ?? 0), min))) {
    rain = rng.range(0.25, 0.85);
    st.log.push({ lap: lapNo, text: rain > 0.6 ? "Começou a chover forte!" : "Começou a chover.", tone: "flag", kind: "weather" });
  }
  if (rain > 0) w += (Math.min(1, rain * 1.05) - w) * Math.min(1, 0.22 * min);
  else w = Math.max(0, w - 0.045 * min); // linha seca aparece com os carros passando
  const wasWet = st.wet;
  st.rain = rain;
  st.wetness = w;
  st.wet = w > 0.45;
  if (wasWet && !st.wet && rain === 0) st.log.push({ lap: lapNo, text: "Linha seca aparecendo.", tone: "flag", kind: "weather" });
}

function setupWeather(st: RaceState, chance: number, startRain: number, rng: RNG) {
  const minutes = (st.laps * st.baseLap) / 60;
  // chance de chover em algum momento da prova, espalhada por minuto
  const c = clamp(chance / 100, 0.01, 0.95) * (startRain > 0 ? 0.8 : 0.6);
  st.rainP = 1 - Math.pow(1 - c, 1 / Math.max(10, minutes));
  st.rainStopP = st.endurance ? 1 / 35 : 1 / 14;
  st.rain = startRain;
  st.wetness = startRain;
  st.wet = startRain > 0.45;
  void rng;
}

/** Troca de pneu por causa do clima: o engenheiro chama quando o ganho paga a parada. */
function weatherCall(st: RaceState, c: CarState, remaining: number): Compound | null {
  const w = st.wetness ?? 0;
  const best = bestCompound(w);
  if (tyreKind(best) === tyreKind(c.tyre)) return null;
  const gain = (gripFactor(c.tyre, w) - gripFactor(best, w)) * (c.base ?? st.baseLap);
  const cost = st.pitLoss + (st.stationary ?? 3);
  if (gain < 0.6 || gain * Math.min(remaining, 10) < cost * 0.9) return null;
  if (!isSlick(best)) return best;
  return c.plan.length ? c.plan[0] : remaining > 14 ? "médio" : "macio";
}

// ——— punições ———
function penalize(st: RaceState, c: CarState, lapNo: number, kind: "time" | "dt" | "sg", sec: number, why: string, name: (id: string) => string, rng: RNG) {
  c.pens = c.pens || [];
  if (kind === "time") {
    c.penSec = (c.penSec ?? 0) + sec;
    c.pens.push(`+${sec} s`);
  } else if (kind === "dt") {
    c.penDT = (c.penDT ?? 0) + 1;
    c.pens.push("DT");
  } else {
    c.penSG = (c.penSG ?? 0) + sec;
    c.pens.push(`S&G ${sec} s`);
  }
  const what = kind === "time" ? `${sec} s de punição` : kind === "dt" ? "drive-through" : `stop & go de ${sec} s`;
  fx(st, { lap: lapNo, kind: "pen", a: c.driverId, text: kind === "time" ? `+${sec} s` : kind === "dt" ? "DT" : `S&G` });
  const who = name(atWheel(c));
  st.log.push({ lap: lapNo, text: `Comissários: ${what} para ${who} (${why}).`, tone: c.player ? "bad" : "pen", driverId: c.driverId, kind: "pen" });
  void rng;
}

/** Limites de pista: 3ª vez bandeira preta e branca, 4ª 5 s, 5ª 10 s; o ciclo recomeça. */
function trackLimits(st: RaceState, c: CarState, lapNo: number, name: (id: string) => string, rng: RNG) {
  c.tl = (c.tl ?? 0) + 1;
  const k = ((c.tl - 1) % 6) + 1;
  if (k === 3) st.log.push({ lap: lapNo, text: `Bandeira preta e branca para ${name(atWheel(c))}: terceira vez fora dos limites da pista.`, tone: c.player ? "bad" : "pen", driverId: c.driverId, kind: "pen" });
  else if (k === 4) penalize(st, c, lapNo, "time", 5, "limites de pista", name, rng);
  else if (k === 5) penalize(st, c, lapNo, "time", 10, "limites de pista", name, rng);
  else if (c.player && k < 3) st.log.push({ lap: lapNo, text: `${name(atWheel(c))} passou dos limites da pista (${k}ª vez). Volta apagada.`, tone: "info", driverId: c.driverId, kind: "pen" });
}

/** Punições pendentes que se cumprem passando pelo pit lane (drive-through, stop & go). */
function servePassThrough(st: RaceState, c: CarState, lapNo: number, name: (id: string) => string): number {
  let t = 0;
  if (c.penDT) {
    t += st.pitLoss;
    st.log.push({ lap: lapNo, text: `${name(atWheel(c))} cumpre o drive-through.`, tone: c.player ? "bad" : "info", driverId: c.driverId, kind: "pen" });
    c.penDT -= 1;
  } else if (c.penSG) {
    t += st.pitLoss + c.penSG;
    st.log.push({ lap: lapNo, text: `${name(atWheel(c))} cumpre stop & go de ${c.penSG} s.`, tone: c.player ? "bad" : "info", driverId: c.driverId, kind: "pen" });
    c.penSG = 0;
  }
  return t;
}

/** Na bandeirada, punições de tempo que não foram cumpridas num pit entram no tempo final. */
function applyLeftoverPenalties(st: RaceState) {
  for (const c of st.cars) {
    const left = (c.penSec ?? 0) + (c.penDT ? c.penDT * 20 : 0) + (c.penSG ? c.penSG + 20 : 0);
    if (left > 0 && !c.dnf) {
      c.total += left;
      c.penTotal = (c.penTotal ?? 0) + left;
      c.penSec = 0;
      c.penDT = 0;
      c.penSG = 0;
    }
  }
  const order = st.cars.filter((c) => !c.dnf).sort((a, b) => a.total - b.total);
  order.forEach((c, i) => (c.pos = i + 1));
}

// ——— conversa do chefe com o piloto ———
/** Está indo bem nesta corrida? Compara posição com a largada e erros recentes. */
function goingWell(st: RaceState, c: CarState) {
  const recentErr = st.log.some((e) => e.driverId === c.driverId && (e.kind === "error" || e.kind === "pen") && e.lap >= st.lap - 3);
  const pos = st.endurance ? classPos(st, c) : c.pos;
  return !recentErr && !c.dnf && (pos <= c.grid || pos <= 3);
}

/** Rádio na corrida: elogiar ou cobrar o piloto ao volante. Uma vez de cada por corrida. */
export function radioTalk(world: World, st: RaceState, carKey: string, kind: "praise" | "push"): string {
  const c = st.cars.find((x) => x.driverId === carKey && x.player);
  if (!c || c.dnf) return "Carro fora da corrida.";
  c.talk = c.talk || {};
  if (c.talk[kind]) return kind === "praise" ? "Você já elogiou nesta corrida." : "Você já cobrou nesta corrida.";
  c.talk[kind] = true;
  const d = world.drivers[atWheel(c)];
  const nm = `${d.first[0]}. ${d.last}`;
  const calm = d.traits.includes("Cabeça Fria");
  const well = goingWell(st, c);
  if (kind === "praise") {
    const gain = well ? 5 : 2;
    d.morale = clamp(d.morale + gain, 5, 100);
    c.errMul = (c.errMul ?? 1) * (well ? 0.8 : 0.95);
    st.log.push({ lap: st.lap, text: well ? `Rádio: "Grande corrida, ${d.first}!" ${nm} responde confiante.` : `Rádio: "Bom trabalho, ${d.first}." ${nm} responde seco: o elogio soou falso.`, tone: "good", driverId: c.driverId, kind: "order" });
    return well ? `${d.last} ganhou confiança (+${gain} de moral).` : `Elogio fraco: ${d.last} não está indo bem (+${gain}).`;
  }
  const loss = well ? 8 : 4;
  d.morale = clamp(d.morale - (calm ? Math.round(loss / 2) : loss), 5, 100);
  c.paceBonus = (c.paceBonus ?? 0) + 0.15;
  c.errMul = (c.errMul ?? 1) * (calm ? 1.2 : 1.5);
  st.log.push({ lap: st.lap, text: well ? `Rádio: "Precisa de mais, ${d.first}!" ${nm} reclama: estava fazendo uma boa corrida.` : `Rádio: "Acorda, ${d.first}! Quero mais ritmo." ${nm} vai forçar mais.`, tone: "bad", driverId: c.driverId, kind: "order" });
  return `${d.last} vai forçar o ritmo, mas pode errar mais (−${calm ? Math.round(loss / 2) : loss} de moral).`;
}

// ——— relação entre companheiros e ordens de equipe ———
const relKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export function relationOf(world: World, a: string, b: string) {
  return world.player.relations?.[relKey(a, b)] ?? 60;
}
export function bumpRelation(world: World, a: string, b: string, d: number) {
  const t = world.drivers[a]?.teamId;
  if (!t || t !== world.player.teamId) return;
  world.player.relations = world.player.relations || {};
  world.player.relations[relKey(a, b)] = clamp(relationOf(world, a, b) + d, 0, 100);
}
function remainingLaps(st: RaceState) {
  return st.laps - st.lap;
}

export type TeamOrder = "swap" | "hold" | "race";
/** Por que a equipe não pode dar essa ordem agora (ou null se pode). */
export function teamOrderBlock(world: World, st: RaceState, kind: TeamOrder): string | null {
  if (st.endurance) return "No endurance a equipe tem um carro só.";
  if (st.teamOrders === false) return "Regra da temporada: ordens de equipe proibidas.";
  const mine = st.cars.filter((c) => c.player && !c.dnf);
  if (mine.length < 2) return "Só há um carro da equipe na pista.";
  if (kind === "swap" && world.player.pathId === "motivador") return "Seu perfil (Motivador) não manda piloto abrir passagem: o grupo perderia a confiança em você.";
  if (kind === "swap" && isNeutral(flagNow(st))) return "Sob neutralização ninguém pode trocar de posição.";
  return null;
}

/** Dá a ordem. Mexe na moral e na relação dos pilotos; quem perde pode se recusar. */
export function teamOrder(world: World, st: RaceState, kind: TeamOrder): string {
  const block = teamOrderBlock(world, st, kind);
  if (block) return block;
  const rng = new RNG(st.rngState + st.lap * 31 + kind.length);
  const [ahead, behind] = st.cars.filter((c) => c.player && !c.dnf).sort((a, b) => a.pos - b.pos);
  const da = world.drivers[ahead.driverId];
  const db = world.drivers[behind.driverId];
  const rel = relationOf(world, da.id, db.id);
  const soft = world.player.pathId === "estrategista" || world.player.pathId === "pragmatico" ? 0.5 : 1;
  const nm = (d: typeof da) => `${d.first[0]}. ${d.last}`;
  if (kind === "race") {
    behind.holdBehind = undefined;
    ahead.holdBehind = undefined;
    st.log.push({ lap: st.lap, text: `Rádio: ${nm(da)} e ${nm(db)} liberados para disputar.`, tone: "info", kind: "order" });
    return "Pilotos liberados.";
  }
  if (kind === "hold") {
    behind.holdBehind = ahead.driverId;
    bumpRelation(world, da.id, db.id, -2);
    db.morale = clamp(db.morale - Math.round(2 * soft), 5, 100);
    st.log.push({ lap: st.lap, text: `Rádio: manter posições. ${nm(db)} não ataca ${nm(da)}.`, tone: "info", kind: "order" });
    return "Posições congeladas entre os dois.";
  }
  // swap: quem está na frente abre passagem. Primeiro piloto e relação ruim aumentam a chance de recusa.
  const status = da.contract?.status ?? "equal";
  let refuse = status === "num1" ? 0.55 : status === "num2" ? 0.05 : 0.25;
  refuse += (60 - rel) / 200;
  if (da.morale < 40) refuse += 0.1;
  refuse = clamp(refuse, 0.02, 0.85);
  if (rng.chance(refuse)) {
    bumpRelation(world, da.id, db.id, -12);
    db.morale = clamp(db.morale - 6, 5, 100);
    st.log.push({ lap: st.lap, text: `${nm(da)} ignora a ordem: "Não vou abrir!" A relação com ${nm(db)} azedou.`, tone: "bad", driverId: da.id, kind: "order" });
    return `${da.last} se recusou.`;
  }
  ahead.swapWith = behind.driverId;
  const hit = status === "num2" ? 3 : status === "equal" ? 8 : 14;
  da.morale = clamp(da.morale - Math.round(hit * soft), 5, 100);
  db.morale = clamp(db.morale + 3, 5, 100);
  bumpRelation(world, da.id, db.id, -Math.round(8 * soft));
  st.log.push({ lap: st.lap, text: `Rádio para ${nm(da)}: "${db.last} é mais rápido que você. Deixe passar."`, tone: "info", driverId: da.id, kind: "order" });
  return `${da.last} vai abrir passagem.`;
}

// ——— incidentes e bandeiras ———
type Incident = { kind: "crash" | "fail" | "spin" | "limp"; car: CarState; at: number };
const FLAG_RANK: Record<Flag, number> = { green: 0, yellow: 1, dyellow: 2, slow: 2, vsc: 3, fcy: 3, sc: 4, red: 5 };

function decideFlag(st: RaceState, inc: Incident[], rng: RNG, lapNo: number) {
  const cur: RaceControl = st.rc || { flag: "green", until: 0, since: 0 };
  if (lapNo >= st.laps) return; // bandeirada: nada novo
  const base = st.baseLap;
  const lapsFor = (minutes: number) => Math.max(1, Math.round((minutes * 60) / base));
  let best: { flag: Flag; laps: number; at: number } | null = null;
  const consider = (flag: Flag, laps: number, at: number) => {
    if (!best || FLAG_RANK[flag] > FLAG_RANK[best.flag]) best = { flag, laps, at };
  };
  for (const i of inc) {
    const r = rng.next();
    if (st.endurance) {
      if (i.kind === "crash") {
        if (r < 0.35) consider("sc", lapsFor(rng.range(20, 40)), i.at);
        else if (r < 0.7) consider("fcy", lapsFor(rng.range(5, 10)), i.at);
        else consider("slow", lapsFor(rng.range(4, 9)), i.at);
      } else if (i.kind === "fail") {
        if (r < 0.6) consider("slow", lapsFor(rng.range(3, 7)), i.at);
        else consider("fcy", lapsFor(rng.range(4, 8)), i.at);
      } else if (i.kind === "limp") consider(r < 0.5 ? "slow" : "yellow", 1, i.at);
      else consider("yellow", 1, i.at);
    } else {
      if (i.kind === "crash") {
        if (r < (st.wet ? 0.12 : 0.06) || (lapNo === 1 && r < 0.12)) consider("red", 1, i.at);
        else if (r < 0.62 || lapNo === 1) consider("sc", rng.int(3, 5), i.at);
        else consider("vsc", rng.int(1, 2), i.at);
      } else if (i.kind === "fail") {
        if (r < 0.15) consider("sc", rng.int(3, 4), i.at);
        else if (r < 0.6) consider("vsc", rng.int(1, 2), i.at);
        else consider("dyellow", 1, i.at);
      } else consider("yellow", 1, i.at);
    }
  }
  if (!best) return;
  const b = best as { flag: Flag; laps: number; at: number };
  // uma neutralização em curso só é trocada por outra mais grave
  if (cur.until >= lapNo + 1 && FLAG_RANK[b.flag] <= FLAG_RANK[cur.flag]) {
    if (isNeutral(cur.flag) && isNeutral(b.flag)) {
      cur.until = Math.max(cur.until, lapNo + Math.ceil(b.laps / 2));
      cur.restart = cur.until + 1;
    }
    return;
  }
  const until = Math.min(st.laps, lapNo + b.laps);
  // a bandeira vale da próxima volta até "until", inclusive; a relargada é na volta seguinte
  st.rc = { flag: b.flag, until, at: b.at, since: lapNo + 1, restart: isNeutral(b.flag) ? until + 1 : undefined, standing: b.flag === "red" };
  const where = `no trecho ${Math.floor(b.at * 3) + 1}`;
  const msg: Record<Flag, string> = {
    green: "",
    yellow: `Bandeira amarela ${where}. Proibido ultrapassar ali.`,
    dyellow: `Amarela dupla ${where}: carro parado na pista.`,
    vsc: "Virtual safety car: ritmo controlado e diferenças congeladas. Parar no box agora custa menos.",
    sc: "Safety car na pista! O pelotão vai se agrupar. Parar no box agora custa metade.",
    red: "Bandeira vermelha! Corrida suspensa: carros no pit lane, troca de pneus liberada.",
    fcy: "Full course yellow: 80 km/h na pista toda, ultrapassagem proibida e box fechado.",
    slow: `Slow zone ${where}: 80 km/h e sem ultrapassagens no trecho.`,
  };
  st.log.push({ lap: lapNo, text: msg[b.flag], tone: "flag", kind: "flag" });
}

/** Ajustes de fim de volta sob neutralização: agrupa o pelotão, encerra bandeiras, retira carros. */
function closeLap(st: RaceState, lapNo: number, rng: RNG) {
  const rc = st.rc;
  const order = st.cars.filter((c) => !c.dnf).sort((a, b) => a.total - b.total);
  if (rc && lapNo >= rc.since && lapNo <= rc.until && (rc.flag === "sc" || rc.flag === "red")) {
    // atrás do safety car: diferenças encolhem até ~0,5 s (fórmula) ou se mantêm por volta (endurance multiclasse)
    for (let i = 1; i < order.length; i++) {
      const ahead = order[i - 1];
      const me = order[i];
      const gap = me.total - ahead.total;
      if (st.endurance) {
        const L = Math.floor(gap / me.base!);
        const frac = gap - L * me.base!;
        me.total = ahead.total + L * me.base! + Math.max(0.8, frac * 0.3);
      } else {
        const keep = rc.flag === "red" ? 0 : 0.3;
        me.total = ahead.total + Math.max(0.45 + rng.range(0, 0.15), gap * keep);
      }
    }
    if (lapNo === rc.until && rc.flag === "sc") st.log.push({ lap: lapNo, text: st.endurance ? "Safety car sai nesta volta. Relargada na linha." : "Retardatários se desdobram. Safety car entra nesta volta.", tone: "flag", kind: "flag" });
  }
  // retirada dos carros: quando a bandeira acaba (ou depois de uma volta, sem bandeira)
  const flagOver = !rc || lapNo >= rc.until;
  for (const c of st.cars) if (c.dnf && !c.removed && c.dnfLap != null && (flagOver ? lapNo >= c.dnfLap + 1 : false)) c.removed = true;
  if (rc && lapNo === rc.until && rc.flag !== "green") {
    const wasNeutral = isNeutral(rc.flag);
    const f = rc.flag;
    // amarelas locais acabam sem aviso no rádio (a faixa na tela já mostra); neutralizações sim
    if (lapNo < st.laps && (wasNeutral || f === "slow")) st.log.push({ lap: lapNo, text: f === "red" ? "Relargada autorizada: largada parada no grid." : f === "slow" ? "Slow zone encerrada." : "Bandeira verde! Corrida liberada.", tone: "flag", kind: "flag" });
  }
}

/** Bandeira em vigor nesta volta. */
export function flagNow(st: RaceState, lap = st.lap): Flag {
  const rc = st.rc;
  if (!rc) return "green";
  return lap >= rc.since && lap <= rc.until ? rc.flag : "green";
}

/** Tempo parado num pit de pneus (s), pela categoria e pelo time de box. */
function stationaryTime(st: RaceState, c: CarState, world: World, rng: RNG) {
  let s = st.stationary ?? 3;
  if (c.player) s -= eff(world, "pitCrew") * 0.22 - (world.player.raceMods?.pit ?? 0);
  else s -= (world.teams[c.teamId].reputation / 100) * 0.5;
  s += Math.abs(rng.gauss(0, 0.25));
  return Math.max(1.9, s);
}

export function stepLap(world: World, st: RaceState): RaceState {
  if (st.finished) return st;
  if (st.endurance) return stepEndurance(world, st);
  const rng = new RNG(st.rngState);
  const track = world.tracks.find((t) => t.id === st.trackId)!;
  const mods = getMods(world);
  st.lap += 1;
  const lapNo = st.lap;
  const name = (id: string) => {
    const d = world.drivers[id];
    return `${d.first[0]}. ${d.last}`;
  };
  stepWeather(st, rng, lapNo);
  const w = st.wetness ?? 0;
  const flag = flagNow(st, lapNo);
  const neutral = isNeutral(flag);
  const restart = st.rc?.restart === lapNo;
  const incidents: Incident[] = [];
  // ritmo sob neutralização (VSC ~40% mais lento; SC um pouco mais)
  const neutralLap = st.baseLap * (flag === "vsc" ? 1.4 : 1.45);
  // custo de pit lane: menor sob SC/VSC porque o pelotão anda devagar
  const laneFactor = flag === "sc" || flag === "red" ? 0.45 : flag === "vsc" ? 0.6 : 1;

  const running = st.cars.filter((c) => !c.dnf);
  for (const c of running) {
    const d = world.drivers[c.driverId];
    const life = tyreLife(c.tyre, track, world, d, c.player);
    let t: number;
    if (neutral) {
      t = neutralLap + rng.gauss(0, 0.08);
    } else {
      const perfNow = c.perf * (1 - w) + (c.perfWet ?? c.perf) * w;
      t = st.baseLap * (1 + (60 - perfNow) * 0.0006) * gripFactor(c.tyre, w);
      t += (isSlick(c.tyre) ? COMPOUND[c.tyre].delta * (1 - w) : 0) + degTime(c.tyreAge, life);
      // ordem de equipe: quem vai abrir passagem tira o pé
      if (c.swapWith) {
        const mate = st.cars.find((x) => x.driverId === c.swapWith && !x.dnf);
        if (mate && mate.total > c.total) t += Math.min(8, mate.total - c.total) + 0.6;
      }
      t += c.mode === "atacar" ? -0.32 : c.mode === "poupar" ? 0.42 : 0;
      t -= c.paceBonus ?? 0;
      t += c.setupLoss ?? 0;
      if (world.rules.active?.refuel) t -= 0.55 * (st.baseLap / 90); // carro leve com reabastecimento
      let sd = 0.22 + (100 - d.skills.consistency) / 220 + (c.mode === "atacar" ? 0.08 : 0);
      if (c.player) sd *= 1 - mods.morale / 200;
      t += rng.gauss(0, sd);
      if (flag === "yellow") t += 0.4;
      if (flag === "dyellow") t += 1.2;
    }
    if (lapNo === 1 || (restart && st.rc?.standing)) {
      // largada (ou relargada parada depois da bandeira vermelha)
      const start = rng.gauss(0, 0.9) - (d.traits.includes("Largada Relâmpago") ? 0.9 : 0);
      t += start + 2.5;
      // largada queimada: o transponder acusa qualquer movimento antes das luzes apagarem
      if (rng.chance(0.004)) penalize(st, c, lapNo, "time", rng.chance(0.7) ? 5 : 10, "largada queimada", name, rng);
    }
    // limites de pista (mais comuns atacando e em pista rápida; quase nada sob neutralização)
    if (!neutral) {
      const tlP = 0.03 * (c.mode === "atacar" ? 1.6 : c.mode === "poupar" ? 0.5 : 1) * (1.3 - d.skills.consistency / 100) * (track.kind === "rápida" ? 1.4 : track.kind === "rua" ? 0.35 : 1) * (w > 0.2 ? 0.6 : 1);
      if (rng.chance(tlP)) trackLimits(st, c, lapNo, name, rng);
    } else if ((flag === "vsc" || flag === "sc") && rng.chance(0.005)) {
      penalize(st, c, lapNo, "time", 5, flag === "vsc" ? "abaixo do tempo delta do VSC" : "andou rápido demais atrás do safety car", name, rng);
    }
    // punição que se cumpre passando pelo pit lane (não sob safety car)
    if ((c.penDT || c.penSG) && flag !== "sc" && flag !== "red") {
      t += servePassThrough(st, c, lapNo, name);
      c.pitLaps.push(lapNo);
    }
    // erros (quase nunca sob neutralização)
    let errP = 0.005 * ((105 - d.skills.consistency) / 50) * (c.mode === "atacar" ? 1.8 : c.mode === "poupar" ? 0.5 : 1);
    // pista molhada pesa conforme o talento na chuva; pneu errado pesa muito mais
    errP *= 1 + w * (1.3 - d.skills.wet / 100);
    if (isSlick(c.tyre) && w > 0.2) errP *= 1 + (w - 0.2) * 10;
    if (c.tyre === "inter" && w > 0.7) errP *= 1.8;
    if (d.traits.includes("Cabeça Fria")) errP *= 0.5;
    if (c.player) errP *= 1 - mods.morale / 100;
    // moral baixa: mais erros e acidentes; moral alta: mais calma
    errP *= 1 + (60 - d.morale) / 120;
    errP *= c.errMul ?? 1;
    if (neutral) errP *= 0.1;
    if (restart) errP *= 1.6;
    const at = rng.next();
    if (rng.chance(errP)) {
      if (rng.chance(st.wet ? 0.16 : 0.09)) {
        c.dnf = "Acidente";
        c.dnfLap = lapNo;
        c.dnfAt = at;
        incidents.push({ kind: "crash", car: c, at });
        st.log.push({ lap: lapNo, text: `${name(c.driverId)} bateu e está fora da corrida.`, tone: "bad", driverId: c.driverId, kind: "crash" });
        fx(st, { lap: lapNo, kind: "crash", a: c.driverId });
        maybeInjure(st, c.driverId, st.wet ? 0.3 : 0.22, rng, lapNo, name(c.driverId), c.player);
        continue;
      }
      const loss = rng.range(1.5, 5);
      t += loss;
      if (loss > 3) incidents.push({ kind: "spin", car: c, at });
      st.log.push({ lap: lapNo, text: `${name(c.driverId)} ${loss > 3 ? "rodou" : "errou"} e perdeu ${loss.toFixed(1)} s.`, tone: "bad", driverId: c.driverId, kind: "error" });
    }
    // quebras
    const failP = ((100 - c.relFactor) / 100) * 0.0055 * (world.rules.active?.failMult ?? 1) * (c.mode === "atacar" ? 1.25 : 1) * (neutral ? 0.5 : 1);
    if (rng.chance(failP)) {
      c.dnf = rng.pick(["Motor", "Câmbio", "Hidráulica", "Embreagem", "Freios", "Elétrica", "Suspensão"]);
      c.dnfLap = lapNo;
      c.dnfAt = at;
      incidents.push({ kind: "fail", car: c, at });
      st.log.push({ lap: lapNo, text: `${name(c.driverId)} abandona: problema de ${c.dnf.toLowerCase()}.`, tone: "bad", driverId: c.driverId, kind: "fail" });
      fx(st, { lap: lapNo, kind: "fail", a: c.driverId, text: c.dnf });
      continue;
    }
    // pit stop
    let pitNow = false;
    let next: Compound | null = null;
    const remaining = st.laps - lapNo;
    if (flag === "red") {
      // bandeira vermelha: todos no pit lane, troca de pneus liberada sem perder tempo
      const bc = bestCompound(w);
      if (c.tyreAge > 3 || tyreKind(c.tyre) !== tyreKind(bc)) {
        const nt: Compound = !isSlick(bc) ? bc : remaining > 14 ? "médio" : "macio";
        if (c.plan.length) c.plan.shift();
        c.tyre = nt;
        c.tyreAge = 0;
        (c.used ??= []).push(nt);
        if (c.player) st.log.push({ lap: lapNo, text: `${name(c.driverId)} troca para pneus ${nt} durante a bandeira vermelha.`, tone: "info", driverId: c.driverId, kind: "pit" });
      }
    } else if (c.pitRequest) {
      pitNow = true;
      next = c.pitRequest;
      c.pitRequest = null;
    } else if (remaining > 1 && weatherCall(st, c, remaining)) {
      // clima: o engenheiro chama para o pneu certo
      next = weatherCall(st, c, remaining)!;
      pitNow = true;
      if (isSlick(next) && c.plan[0] === next) c.plan.shift();
      if (c.player) st.log.push({ lap: lapNo, text: `Engenheiro: box! Pista ${trackState(w)}, pneus ${next === "inter" ? "intermediários" : next === "chuva" ? "de chuva" : next} agora.`, tone: "info", driverId: c.driverId, kind: "pit" });
    } else if (!c.player || c.plan.length) {
      const wornOut = c.tyreAge >= life * 0.92;
      // sob SC/VSC a parada fica barata: quem está perto da janela aproveita
      const cheap = (flag === "sc" || flag === "vsc") && c.plan.length > 0 && c.tyreAge >= life * 0.45 && remaining > 3;
      // parada obrigatória ainda não feita: o engenheiro chama antes que acabe a corrida
      const mustStop = c.plan.length > 0 && !mandatoryDone(c) && w < 0.18 && remaining <= Math.max(3, Math.round(st.laps * (c.player ? 0.3 : 0.22 + ((c.grid * 37) % 29) / 100)));
      if (c.plan.length && (cheap || wornOut || mustStop || (c.plan.length === 1 && c.tyreAge >= life * 0.75 && remaining < life * 1.1))) {
        if (remaining > 2) {
          pitNow = true;
          next = c.plan.shift()!;
        }
      } else if (!c.plan.length && c.tyreAge > life * 1.15 && remaining > 4 && isSlick(c.tyre) && w < 0.18) {
        pitNow = true;
        next = remaining > 14 ? "médio" : "macio";
      }
    }
    if (pitNow && next && lapNo < st.laps) {
      const lane = st.pitLoss * laneFactor + rng.gauss(0, 0.4);
      let stop = stationaryTime(st, c, world, rng);
      if (c.player) stop += mods.pitLoss;
      // punição de tempo é cumprida parada, antes de a equipe tocar no carro
      if (c.penSec) {
        if (c.player) st.log.push({ lap: lapNo, text: `${name(c.driverId)} cumpre ${c.penSec} s de punição no box.`, tone: "bad", driverId: c.driverId, kind: "pen" });
        stop += c.penSec;
        c.penSec = 0;
      }
      // infrações no pit lane
      if (rng.chance(0.01)) penalize(st, c, lapNo, rng.chance(0.75) ? "time" : "dt", 5, "excesso de velocidade no pit lane", name, rng);
      const unsafeP = c.player ? 0.012 - eff(world, "pitCrew") * 0.003 : 0.007;
      if (rng.chance(unsafeP)) penalize(st, c, lapNo, "time", 5, "liberação insegura do box", name, rng);
      const slowP = c.player ? 0.06 - eff(world, "pitCrew") * 0.012 : 0.045;
      let slowNote = "";
      if (rng.chance(slowP)) {
        const extra = rng.range(2.5, 7);
        stop += extra;
        slowNote = rng.pick(["porca de roda presa", "pneu demorou a encaixar", "macaco falhou", "liberação atrasada"]);
        if (c.player) st.log.push({ lap: lapNo, text: `Parada lenta para ${name(c.driverId)}: ${slowNote} (+${extra.toFixed(1)} s).`, tone: "bad", driverId: c.driverId, kind: "slowpit" });
      }
      t += lane + stop;
      c.lastStop = stop;
      fx(st, { lap: lapNo, kind: "pit", a: c.driverId, text: `${stop.toFixed(1)} s` });
      c.tyre = next;
      c.tyreAge = 0;
      (c.used ??= []).push(next);
      c.stops += 1;
      c.pitLaps.push(lapNo);
      if (c.player)
        st.log.push({
          lap: lapNo,
          text: `${name(c.driverId)} parou: pneus ${next}. ${stop.toFixed(1)} s parado, ${(lane + stop).toFixed(1)} s no total${laneFactor < 1 ? ` (${flag === "vsc" ? "VSC" : "safety car"})` : ""}.`,
          tone: "info",
          driverId: c.driverId,
          kind: "pit",
        });
    } else {
      let wear = c.mode === "atacar" ? 1.25 : c.mode === "poupar" ? 0.8 : 1;
      if (!isSlick(c.tyre) && w < 0.15) wear *= 2.2; // pneu de chuva superaquece no seco
      if (isSlick(c.tyre) && w > 0.3) wear *= 0.7;
      c.tyreAge += neutral ? 0.45 : wear;
    }
    c.lastLap = t;
    c.total += t;
    if (lapNo > 1 && !neutral && (!c.best || t < c.best)) c.best = t;
    if (lapNo > 1 && !neutral && (!st.fastest || t < st.fastest.time)) {
      st.fastest = { driverId: c.driverId, time: t };
    }
  }

  // ultrapassagens: quem passa na soma de tempos precisa completar a manobra.
  // Sob SC/VSC/vermelha ninguém passa; com amarela a chance cai (só fora do trecho).
  const order = st.cars.filter((c) => !c.dnf).sort((a, b) => a.pos - b.pos);
  for (let i = 1; i < order.length; i++) {
    const ahead = order[i - 1];
    const me = order[i];
    if (me.total < ahead.total) {
      const aheadPitted = ahead.lastLap > me.lastLap + 8;
      if (neutral && !aheadPitted) {
        me.total = ahead.total + rng.range(0.2, 0.5);
        continue;
      }
      // ordem de equipe "manter posições": não ataca o companheiro
      if (me.holdBehind === ahead.driverId && !aheadPitted) {
        me.total = ahead.total + rng.range(0.4, 0.9);
        continue;
      }
      const da = world.drivers[ahead.driverId];
      const dm = world.drivers[me.driverId];
      let chance = track.overtaking * 0.55 + (dm.skills.racecraft - da.skills.racecraft) / 160 + (ahead.total - me.total) * 0.12;
      if (dm.traits.includes("Predador")) chance += 0.15;
      if (da.traits.includes("Muralha")) chance -= 0.15;
      if (aheadPitted) chance = 1; // o da frente parou
      if (lapNo === 1) chance += 0.25;
      if (restart) chance += 0.15;
      if (flag === "yellow" || flag === "dyellow") chance *= 0.6;
      // disputa roda a roda pode acabar em toque
      if (!aheadPitted) {
        const mates = me.teamId === ahead.teamId;
        const rel = mates ? relationOf(world, me.driverId, ahead.driverId) : 60;
        const contactP = 0.007 * (me.mode === "atacar" ? 1.6 : 1) * (1 + w) * (lapNo === 1 ? 2 : 1) * (mates && rel < 35 ? 3 : 1) * (dm.traits.includes("Encrenqueiro") || da.traits.includes("Encrenqueiro") ? 1.5 : 1);
        if (rng.chance(contactP)) {
          const loss = rng.range(2, 6);
          ahead.total += loss;
          fx(st, { lap: lapNo, kind: "contact", a: me.driverId, b: ahead.driverId });
          const verdict = rng.next();
          if (verdict < 0.45) penalize(st, me, lapNo, "time", rng.chance(0.6) ? 5 : 10, `causou colisão com ${name(ahead.driverId)}`, name, rng);
          else st.log.push({ lap: lapNo, text: `Toque entre ${name(me.driverId)} e ${name(ahead.driverId)}. Comissários: incidente de corrida, sem punição.`, tone: me.player || ahead.player ? "info" : "pen", driverId: me.driverId, kind: "pen" });
          if (rng.chance(0.15)) {
            ahead.pitRequest = isSlick(ahead.tyre) ? (remainingLaps(st) > 14 ? "médio" : "macio") : ahead.tyre;
            st.log.push({ lap: lapNo, text: `${name(ahead.driverId)} furou o pneu no toque e vai ao box.`, tone: ahead.player ? "bad" : "info", driverId: ahead.driverId, kind: "error" });
          }
          if (mates) bumpRelation(world, me.driverId, ahead.driverId, -10);
        }
      }
      if (rng.chance(clamp(chance, 0.05, 0.97))) {
        if ((flag === "yellow" || flag === "dyellow") && !aheadPitted && rng.chance(0.1)) penalize(st, me, lapNo, "time", 10, "ultrapassagem sob bandeira amarela", name, rng);
        if (!aheadPitted) fx(st, { lap: lapNo, kind: "pass", a: me.driverId, b: ahead.driverId });
        if (me.player && !aheadPitted) st.log.push({ lap: lapNo, text: `${name(me.driverId)} passou ${name(ahead.driverId)}.`, tone: "good", driverId: me.driverId, kind: "pass" });
        if (ahead.player && !aheadPitted) st.log.push({ lap: lapNo, text: `${name(ahead.driverId)} foi ultrapassado por ${name(me.driverId)}.`, tone: "bad", driverId: me.driverId, kind: "lost" });
        order[i - 1] = me;
        order[i] = ahead;
        i = Math.max(0, i - 2);
      } else {
        me.total = ahead.total + rng.range(0.2, 0.6);
      }
    }
  }
  // ordem de equipe "trocar posições": quem estava na frente deixa passar
  for (const c of order) {
    if (!c.swapWith) continue;
    const mate = order.find((x) => x.driverId === c.swapWith);
    if (mate && order.indexOf(c) < order.indexOf(mate)) {
      c.total = mate.total + rng.range(0.3, 0.7);
      const i1 = order.indexOf(c),
        i2 = order.indexOf(mate);
      order[i1] = mate;
      order[i2] = c;
      order.sort((a, b) => a.total - b.total);
    }
    if (mate) st.log.push({ lap: lapNo, text: `Ordem cumprida: ${name(c.driverId)} abre passagem para ${name(mate.driverId)}.`, tone: "info", driverId: mate.driverId, kind: "order" });
    c.swapWith = undefined;
  }
  order.forEach((c, i) => (c.pos = i + 1));

  decideFlag(st, incidents, rng, lapNo);
  closeLap(st, lapNo, rng);
  // a ordem não muda ao agrupar
  const order2 = st.cars.filter((c) => !c.dnf).sort((a, b) => a.pos - b.pos);
  order2.forEach((c, i) => (c.pos = i + 1));
  const dnfs = st.cars.filter((c) => c.dnf);
  dnfs.forEach((c, i) => (c.pos = order2.length + i + 1));

  if (st.fastest && st.fastest.time && lapNo > 1 && !neutral) {
    const f = st.cars.find((c) => c.driverId === st.fastest!.driverId);
    if (f && f.lastLap === st.fastest.time) {
      st.log.push({ lap: lapNo, text: `Volta mais rápida: ${name(f.driverId)} ${fmtLap(f.lastLap)}.`, tone: "fast", driverId: f.driverId, kind: "fast" });
      fx(st, { lap: lapNo, kind: "fast", a: f.driverId, text: fmtLap(f.lastLap) });
    }
  }

  if (lapNo >= st.laps) {
    st.finished = true;
    applyLeftoverPenalties(st);
    // parada obrigatória: na pista seca, todo carro precisa usar dois compostos de pneu seco
    for (const c of st.cars) {
      if (c.dnf || mandatoryDone(c)) continue;
      c.dnf = "Desclassificado";
      c.dnfLap = lapNo;
      st.log.push({ lap: lapNo, text: `${name(c.driverId)} desclassificado: não cumpriu a parada obrigatória com dois compostos.`, tone: c.player ? "bad" : "pen", driverId: c.driverId, kind: "pen" });
    }
    st.cars.filter((c) => c.dnf).forEach((c, i, arr) => (c.pos = st.cars.length - arr.length + i + 1));
    const win = st.cars.find((c) => c.pos === 1 && !c.dnf);
    const under = flagNow(st, lapNo);
    for (const c of st.cars) if (c.penTotal && !c.dnf) st.log.push({ lap: lapNo, text: `${name(c.driverId)} tem ${c.penTotal} s somados ao tempo final (punição não cumprida).`, tone: c.player ? "bad" : "pen", driverId: c.driverId, kind: "pen" });
    if (win) st.log.push({ lap: lapNo, text: `Bandeirada${under === "sc" ? " atrás do safety car" : ""}! ${name(win.driverId)} vence.`, tone: "good", driverId: win.driverId, kind: "finish" });
  }
  st.rngState = rng.s;
  return st;
}

/** Cumpriu a regra dos dois compostos? (quem usou pneu de chuva ou intermediário está liberado) */
export function mandatoryDone(c: CarState) {
  const used = c.used ?? [c.tyre];
  if (used.some((x) => !isSlick(x))) return true;
  return new Set(used).size >= 2;
}

export function fmtLap(t: number) {
  if (!t) return "—";
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, "0")}`;
}

export function raceRows(world: World, st: RaceState): RaceResultRow[] {
  if (st.endurance) return enduranceRows(world, st);
  const sorted = st.cars.slice().sort((a, b) => a.pos - b.pos);
  const leader = sorted[0];
  return sorted.map((c) => {
    const pos = c.dnf ? 0 : c.pos;
    const gap = c.dnf ? c.dnf : c === leader ? fmtLap(leader.total).replace(/^/, "") : `+${(c.total - leader.total).toFixed(3)}`;
    return {
      driverId: c.driverId,
      teamId: c.teamId,
      pos,
      grid: c.grid,
      points: pos && pos <= 10 ? POINTS[pos - 1] : 0,
      dnf: c.dnf || undefined,
      gap,
      best: c.best,
      pen: c.penTotal || undefined,
    };
  });
}

// Corrida instantânea (simular sem assistir)
export function simulateWhole(world: World, eventIndex: number, strategies: Record<string, Strategy>) {
  const q = runQualifying(world, eventIndex, {});
  const st = startRace(world, eventIndex, q.grid, strategies, q.tyres);
  while (!st.finished) stepLap(world, st);
  return st;
}

// ═══════════════ Endurance ═══════════════
// Cada carro tem até 3 pilotos que se revezam. O carro para quando o combustível acaba;
// no pit pode trocar pneus e piloto. Classes diferentes dividem a pista (tráfego multiclasse).

function stintLapsFor(base: number) {
  return Math.max(6, Math.round(2900 / base)); // ~48 min de combustível
}

function startEndurance(
  world: World,
  eventIndex: number,
  quali: { driverId: string; time: number }[],
  strategies: Record<string, Strategy>,
  o: { track: Track; tier: number; wet: boolean; laps: number; weights: Record<PartKey, number>; rng: RNG },
): RaceState {
  const { track, tier, wet, laps, weights, rng } = o;
  const mods = getMods(world);
  const classes = [tier, ...(cat(tier).companions || [])];
  const cars: CarState[] = [];
  quali.forEach((q, i) => {
    const owner = world.drivers[q.driverId];
    const t = owner && owner.teamId ? world.teams[owner.teamId] : null;
    if (!t) return;
    const crew = t.driverIds.filter((id) => world.drivers[id]);
    const base = track.baseLap * (cat(t.tier).classFactor || 1);
    const s = t.isPlayer ? strategies[crew[0]] : undefined;
    const startIdx = s?.startDriver != null && crew[s.startDriver] ? s.startDriver : 0;
    const stintLaps = stintLapsFor(base);
    const setupLossBy: Record<string, number> = {};
    for (const id of crew) setupLossBy[id] = setupLossFor(world, eventIndex, world.drivers[id], base);
    const startFuel = s?.startFuel != null ? clamp(s.startFuel, 0.3, 1) : 1;
    let perf = carRating(t, weights) * 0.55;
    if (t.isPlayer) perf += mods.peak * 100 + mods.morale * 0.05;
    const fatigue: Record<string, number> = {};
    const driven: Record<string, number> = {};
    crew.forEach((id) => {
      fatigue[id] = 0;
      driven[id] = 0;
    });
    cars.push({
      driverId: crew[0],
      teamId: t.id,
      player: t.isPlayer,
      perf,
      carPerf: perf,
      total: i * 0.35,
      lastLap: 0,
      best: 0,
      tyre: wet ? "chuva" : s?.startTyre || "médio",
      tyreAge: 0,
      stops: 0,
      plan: [],
      pitLaps: [],
      mode: s?.pace || "normal",
      pitRequest: null,
      dnf: null,
      grid: i + 1,
      pos: i + 1,
      relFactor: teamReliability(world, t),
      base,
      cls: t.tier,
      crew,
      drv: crew[startIdx],
      fatigue,
      driven,
      stint: 0,
      fuel: stintLaps * startFuel,
      stintLaps,
      setupLossBy,
      refuel: s?.refuel != null ? clamp(s.refuel, 0.3, 1) : 1,
      doubleStint: t.isPlayer ? !!s?.doubleStint : rng.chance(0.5),
      repairs: 0,
    });
  });
  const c0 = cat(tier);
  applyRaceMods(world, cars);
  return {
    eventIndex,
    trackId: track.id,
    tier,
    laps,
    lap: 0,
    wet,
    baseLap: track.baseLap * Math.min(...classes.map((x) => cat(x).classFactor || 1)),
    pitLoss: 24 * (world.rules.active?.pitMult ?? 1), // pit lane longo do endurance, sem o tempo parado
    rc: { flag: "green", until: 0, since: 0 },
    cars,
    log: [{ lap: 0, text: `${c0.hours} horas de corrida, ${cars.length} carros em ${classes.length} classe${classes.length > 1 ? "s" : ""}.${wet ? " Pista molhada." : ""}`, tone: "info" }],
    rngState: rng.s,
    fastest: null,
    finished: false,
    quali,
    endurance: true,
    classes,
    minutes1x: c0.minutes1x,
  };
}

/** Próximo piloto: o mais descansado que não está ao volante. */
export function nextDriver(c: CarState) {
  const crew = c.crew || [];
  return crew.filter((id) => id !== c.drv).sort((a, b) => (c.fatigue![a] ?? 0) - (c.fatigue![b] ?? 0) || (c.driven![a] ?? 0) - (c.driven![b] ?? 0))[0] || c.drv!;
}

function stepEndurance(world: World, st: RaceState): RaceState {
  const rng = new RNG(st.rngState);
  const track = world.tracks.find((t) => t.id === st.trackId)!;
  const mods = getMods(world);
  st.lap += 1;
  const lapNo = st.lap;
  const name = (id: string) => {
    const d = world.drivers[id];
    return d ? `${d.first[0]}. ${d.last}` : "?";
  };
  const fieldSize = st.cars.length;
  stepWeather(st, rng, lapNo);
  const w = st.wetness ?? 0;
  const flag = flagNow(st, lapNo);
  const neutral = isNeutral(flag);
  const incidents: Incident[] = [];
  // SC e FCY: todas as classes a ~80 km/h, no mesmo ritmo
  const neutralLap = st.baseLap * 1.55;
  const laneFactor = flag === "sc" ? 0.5 : 1;
  for (const c of st.cars.filter((x) => !x.dnf)) {
    const id = c.drv!;
    const d = world.drivers[id];
    const fat = c.fatigue![id] ?? 0;
    const dn = driverNorm(d, c.cls!, false) * (1 - w) + driverNorm(d, c.cls!, true) * w;
    const perf = c.carPerf! + dn * 0.45 - fat * fat * 6 + (c.player ? (d.morale - 60) * 0.04 : 0);
    const life = c.stintLaps! * (c.doubleStint ? 2.15 : 1.2) * (COMPOUND[c.tyre].life / 21);
    let t: number;
    if (neutral) t = neutralLap + rng.gauss(0, 0.1);
    else {
      t = c.base! * (1 + (60 - perf) * 0.0006) * gripFactor(c.tyre, w);
      t += (isSlick(c.tyre) ? COMPOUND[c.tyre].delta * 0.6 * (1 - w) : 0) + degTime(c.tyreAge, life) * (c.base! / 90) * (c.doubleStint ? 0.8 : 1);
      t += c.mode === "atacar" ? -0.32 : c.mode === "poupar" ? 0.42 : 0;
      t -= c.paceBonus ?? 0;
      t += c.setupLossBy?.[id] ?? 0;
      // tanque cheio pesa: até ~0,4 s por volta (em volta de 90 s)
      t += clamp((c.fuel ?? 0) / (c.stintLaps || 1), 0, 1) * 0.4 * (c.base! / 90);
      t += rng.gauss(0, 0.3 + (100 - d.skills.consistency) / 200 + fat * 0.4);
      // tráfego: carros mais lentos e mais rápidos na mesma pista
      t += rng.range(0, 0.9) * Math.min(1.6, fieldSize / 24);
      if (flag === "slow") t += c.base! * 0.12; // trecho a 80 km/h
      if (flag === "yellow" || flag === "dyellow") t += 0.6;
    }
    if (lapNo === 1) t += rng.gauss(0, 0.9) + 2.5;
    // punições do endurance: limites de pista, velocidade sob FCY/slow zone, toque no tráfego
    if (!neutral && flag !== "slow") {
      if (rng.chance(0.004 * (c.mode === "atacar" ? 1.6 : 1) * (1.3 - d.skills.consistency / 100))) trackLimits(st, c, lapNo, name, rng);
      if (rng.chance(0.0007 * (1 + w))) {
        if (rng.chance(0.5)) penalize(st, c, lapNo, "dt", 0, "causou colisão no tráfego", name, rng);
        else if (c.player) st.log.push({ lap: lapNo, text: `Toque de ${name(id)} com um carro mais lento. Incidente de corrida.`, tone: "info", driverId: c.driverId, kind: "pen" });
        t += rng.range(1, 4);
      }
    } else if ((flag === "fcy" || flag === "slow") && rng.chance(0.0015)) {
      penalize(st, c, lapNo, rng.chance(0.6) ? "dt" : "sg", 30, flag === "fcy" ? "acima de 80 km/h no full course yellow" : "acima de 80 km/h na slow zone", name, rng);
    }
    if ((c.penDT || c.penSG) && flag !== "sc" && flag !== "fcy") {
      t += servePassThrough(st, c, lapNo, name);
      c.pitLaps.push(lapNo);
    }
    // erros (o cansaço pesa)
    let errP = 0.004 * ((105 - d.skills.consistency) / 50) * (c.mode === "atacar" ? 1.8 : c.mode === "poupar" ? 0.5 : 1) * (1 + fat * 2.5);
    errP *= 1 + w * (1.3 - d.skills.wet / 100);
    if (isSlick(c.tyre) && w > 0.2) errP *= 1 + (w - 0.2) * 10;
    if (c.tyre === "inter" && w > 0.7) errP *= 1.8;
    if (d.traits.includes("Cabeça Fria")) errP *= 0.5;
    errP *= 1 + (60 - d.morale) / 120;
    errP *= c.errMul ?? 1;
    if (neutral) errP *= 0.1;
    const at = rng.next();
    if (rng.chance(errP)) {
      const r = rng.next();
      if (r < (st.wet ? 0.08 : 0.04)) {
        c.dnf = "Acidente";
        c.dnfLap = lapNo;
        c.dnfAt = at;
        incidents.push({ kind: "crash", car: c, at });
        st.log.push({ lap: lapNo, text: `${name(id)} bateu forte. Carro #${c.grid} fora.`, tone: "bad", driverId: c.driverId, kind: "crash" });
        fx(st, { lap: lapNo, kind: "crash", a: c.driverId });
        maybeInjure(st, id, 0.2, rng, lapNo, name(id), c.player);
        continue;
      }
      if (r < 0.3) {
        const loss = rng.range(60, 200);
        t += loss;
        c.repairs! += 1;
        incidents.push({ kind: "limp", car: c, at });
        if (c.player || r < 0.12) st.log.push({ lap: lapNo, text: `${name(id)} bateu e foi aos boxes para reparos (${Math.round(loss)} s).`, tone: "bad", driverId: c.driverId, kind: "crash" });
      } else {
        const loss = rng.range(1.5, 6);
        t += loss;
        if (loss > 4) incidents.push({ kind: "spin", car: c, at });
        if (c.player) st.log.push({ lap: lapNo, text: `${name(id)} ${loss > 4 ? "rodou" : "errou"} e perdeu ${loss.toFixed(1)} s.`, tone: "bad", driverId: c.driverId, kind: "error" });
      }
    }
    // quebras: a maioria se conserta nos boxes
    const failP = ((100 - c.relFactor) / 100) * 0.0042 * (world.rules.active?.failMult ?? 1) * (c.mode === "atacar" ? 1.25 : 1) * (neutral ? 0.5 : 1);
    if (rng.chance(failP)) {
      const part = rng.pick(["motor", "câmbio", "hidráulica", "embreagem", "freios", "elétrica", "suspensão"]);
      if (rng.chance(0.3)) {
        c.dnf = part[0].toUpperCase() + part.slice(1);
        c.dnfLap = lapNo;
        c.dnfAt = at;
        incidents.push({ kind: "fail", car: c, at });
        st.log.push({ lap: lapNo, text: `Carro #${c.grid} (${name(id)}) abandona: ${part}.`, tone: "bad", driverId: c.driverId, kind: "fail" });
        fx(st, { lap: lapNo, kind: "fail", a: c.driverId, text: part });
        continue;
      }
      const loss = rng.range(120, 420);
      t += loss;
      c.repairs! += 1;
      if (c.player || rng.chance(0.3)) st.log.push({ lap: lapNo, text: `${name(id)} leva o carro aos boxes: reparo de ${part} (${Math.round(loss / 60)} min).`, tone: "bad", driverId: c.driverId, kind: "fail" });
    }
    // combustível e cansaço
    c.fuel! -= (c.mode === "poupar" ? 0.9 : c.mode === "atacar" ? 1.08 : 1) * (neutral ? 0.5 : 1);
    c.stint! += 1;
    c.driven![id] = (c.driven![id] ?? 0) + 1;
    const fatigueRate = (1 / (c.stintLaps! * 2.6)) * (1.15 - d.skills.consistency / 400) * (c.mode === "atacar" ? 1.3 : 1) * (neutral ? 0.5 : 1);
    for (const k of c.crew!) c.fatigue![k] = k === id ? Math.min(1, (c.fatigue![k] ?? 0) + fatigueRate) : Math.max(0, (c.fatigue![k] ?? 0) - fatigueRate * 0.7);
    // pit: combustível acabando, pedido do jogador ou troca de piloto
    const remaining = st.laps - lapNo;
    const needFuel = c.fuel! < 1;
    const tired = fat > (c.player ? 0.92 : 0.75);
    // sob safety car, quem já gastou metade do tanque aproveita a parada barata
    const cheapSC = flag === "sc" && !c.player && c.fuel! < c.stintLaps! * 0.5;
    // FCY: box fechado (só parada de emergência por combustível)
    const pitClosed = flag === "fcy" && !needFuel;
    const weatherPit = remaining > 1 && !!weatherCall(st, c, remaining);
    if (weatherPit && c.player && !c.pitRequest && !pitClosed) st.log.push({ lap: lapNo, text: `Engenheiro: box! Pista ${trackState(w)}, hora de trocar de pneu.`, tone: "info", driverId: c.driverId, kind: "pit" });
    if ((needFuel || c.pitRequest || c.swapRequest || tired || cheapSC || weatherPit) && remaining > 0 && !pitClosed) {
      // reabastecimento até a fração escolhida do tanque: ~35 s para um tanque cheio (WEC)
      const target = c.stintLaps! * (c.refuel ?? 1);
      const fuelPart = needFuel || c.fuel! < target * 0.6;
      const added = fuelPart ? Math.max(0, target - Math.max(0, c.fuel!)) : 0;
      const fuelTime = fuelPart ? Math.max(5, 35 * (added / c.stintLaps!)) : 0;
      const wcall = weatherCall(st, c, remaining);
      const tyreDue = c.pitRequest || wcall || c.tyreAge >= life * 0.8;
      // pneus só depois do reabastecimento, com uma pistola por vez: ~17 s
      let tyreTime = tyreDue ? 17 + Math.abs(rng.gauss(0, 1)) : 0;
      if (c.player && tyreDue) tyreTime -= eff(world, "pitCrew") * 0.6;
      const swap = c.swapRequest || (c.crew!.length > 1 && (tired || c.stint! >= c.stintLaps! * 2 - 0.5));
      // troca de piloto acontece durante o reabastecimento; sem ele, custa ~8 s
      const swapTime = swap && fuelTime < 10 ? 8 : 0;
      let stop = fuelTime + tyreTime + swapTime + 3;
      if (c.player) {
        stop += mods.pitLoss;
        const lvl = eff(world, "pitCrew");
        if (rng.chance(0.06 - lvl * 0.01)) {
          const extra = rng.range(4, 12);
          stop += extra;
          st.log.push({ lap: lapNo, text: `Parada lenta: ${rng.pick(["engate de combustível travou", "porca de roda presa", "demora no cinto do piloto"])} (+${extra.toFixed(1)} s).`, tone: "bad", driverId: c.driverId, kind: "slowpit" });
        }
      }
      if (c.penSec) {
        if (c.player) st.log.push({ lap: lapNo, text: `Carro #${c.grid} cumpre ${c.penSec} s de punição no box.`, tone: "bad", driverId: c.driverId, kind: "pen" });
        stop += c.penSec;
        c.penSec = 0;
      }
      if (rng.chance(0.0015)) penalize(st, c, lapNo, "dt", 0, "excesso de velocidade no pit lane", name, rng);
      const lane = st.pitLoss * laneFactor + rng.gauss(0, 0.8);
      const loss = lane + stop;
      c.lastStop = stop;
      fx(st, { lap: lapNo, kind: "pit", a: c.driverId, text: `${Math.round(stop)} s` });
      t += loss;
      if (fuelPart) c.fuel = Math.max(c.fuel!, target);
      if (tyreDue) {
        c.tyre = c.pitRequest || wcall || (tyreKind(c.tyre) !== tyreKind(bestCompound(w)) ? bestCompound(w) : c.tyre);
        c.tyreAge = 0;
      } else c.tyreAge += 1;
      const from = id;
      if (swap) {
        c.drv = nextDriver(c);
        c.stint = 0;
      }
      c.pitRequest = null;
      c.swapRequest = false;
      c.stops += 1;
      c.pitLaps.push(lapNo);
      if (c.player)
        st.log.push({
          lap: lapNo,
          text: `Pit do carro #${c.grid}: ${[fuelPart && "combustível", tyreDue && "pneus " + c.tyre, swap && `${name(from)} → ${name(c.drv!)}`].filter(Boolean).join(", ")}. ${stop.toFixed(0)} s parado, ${loss.toFixed(0)} s no total${flag === "sc" ? " (safety car)" : ""}.`,
          tone: "info",
          driverId: c.driverId,
          kind: "pit",
        });
    } else {
      if (pitClosed && c.player && (c.pitRequest || c.swapRequest) && !st.log.some((e) => e.lap >= (st.rc?.since ?? 0) && e.text.startsWith("Box fechado"))) st.log.push({ lap: lapNo, text: "Box fechado durante o full course yellow. A parada fica para quando abrir.", tone: "info", driverId: c.driverId, kind: "pit" });
      c.tyreAge += (c.mode === "atacar" ? 1.25 : c.mode === "poupar" ? 0.8 : 1) * (neutral ? 0.5 : 1);
    }
    c.lastLap = t;
    c.total += t;
    if (lapNo > 1 && !neutral && t < c.base! * 1.4 && (!c.best || t < c.best)) c.best = t;
    if (lapNo > 1 && !neutral && t < c.base! * 1.4 && (!st.fastest || t < st.fastest.time)) st.fastest = { driverId: id, time: t };
  }
  decideFlag(st, incidents, rng, lapNo);
  closeLap(st, lapNo, rng);
  // ordem geral e briga por posição dentro da mesma classe
  const order = st.cars.filter((c) => !c.dnf).sort((a, b) => a.total - b.total);
  order.forEach((c, i) => (c.pos = i + 1));
  st.cars.filter((c) => c.dnf).forEach((c, i) => (c.pos = order.length + i + 1));
  // eventos da classe do jogador
  const mine = st.cars.filter((c) => c.player && !c.dnf);
  for (const m of mine) {
    const before = classPos(st, m);
    if (m.lastEvent && m.lastEvent !== String(before) && lapNo > 1) {
      const was = Number(m.lastEvent);
      if (before < was) st.log.push({ lap: lapNo, text: `${name(m.drv!)} sobe para ${before}º na classe.`, tone: "good", driverId: m.driverId, kind: "pass" });
      else st.log.push({ lap: lapNo, text: `${name(m.drv!)} cai para ${before}º na classe.`, tone: "bad", driverId: m.driverId, kind: "lost" });
    }
    m.lastEvent = String(before);
  }
  if (lapNo >= st.laps) {
    st.finished = true;
    applyLeftoverPenalties(st);
    const w = st.cars.filter((c) => !c.dnf && c.cls === st.tier).sort((a, b) => a.total - b.total)[0];
    if (w) st.log.push({ lap: lapNo, text: `Bandeirada! Carro #${w.grid} (${w.crew!.map(name).join(" / ")}) vence a classe.`, tone: "good", driverId: w.driverId, kind: "finish" });
  }
  st.rngState = rng.s;
  return st;
}

export function classPos(st: RaceState, c: CarState) {
  return st.cars.filter((x) => !x.dnf && x.cls === c.cls && x.total < c.total).length + 1;
}

/** Hora de corrida (em horas reais da prova) a partir da volta. */
export function raceClock(st: RaceState) {
  const h = cat(st.tier).hours || 0;
  return { now: (st.lap / st.laps) * h, total: h };
}

function enduranceRows(world: World, st: RaceState): RaceResultRow[] {
  const out: RaceResultRow[] = [];
  for (const cls of st.classes || [st.tier]) {
    const cs = st.cars.filter((c) => c.cls === cls);
    const fin = cs.filter((c) => !c.dnf).sort((a, b) => a.total - b.total);
    const dnf = cs.filter((c) => c.dnf);
    const lead = fin[0];
    fin.forEach((c, i) => {
      const lapsDown = lead ? Math.floor((c.total - lead.total) / c.base!) : 0;
      out.push({
        driverId: c.driverId,
        teamId: c.teamId,
        pos: i + 1,
        grid: c.grid,
        points: i < 10 ? POINTS[i] : 0,
        gap: c === lead ? `${st.laps} voltas` : lapsDown >= 1 ? `+${lapsDown} volta${lapsDown > 1 ? "s" : ""}` : `+${(c.total - lead.total).toFixed(1)}`,
        best: c.best,
        crew: c.crew,
        cls,
        pen: c.penTotal || undefined,
      });
    });
    dnf.forEach((c) => out.push({ driverId: c.driverId, teamId: c.teamId, pos: 0, grid: c.grid, points: 0, dnf: c.dnf!, gap: c.dnf!, best: c.best, crew: c.crew, cls }));
  }
  // a classe do jogador primeiro
  return out.sort((a, b) => Number(b.cls === st.tier) - Number(a.cls === st.tier));
}

/** Efeitos de dilemas para esta corrida: ritmo e erros dos carros do jogador. */
function applyRaceMods(world: World, cars: CarState[]) {
  const m = world.player.raceMods;
  if (!m) return;
  for (const c of cars) {
    if (!c.player) continue;
    const pace = (m.pace?.[c.driverId] ?? 0) + (m.pace?.["*"] ?? 0);
    const err = (m.err?.[c.driverId] ?? 1) * (m.err?.["*"] ?? 1);
    if (pace) c.paceBonus = (c.paceBonus ?? 0) + pace;
    if (err !== 1) c.errMul = (c.errMul ?? 1) * err;
  }
}
