import { RNG, clamp } from "./rng";
import { BASE_WEIGHTS, cat, isEndurance, POINTS, TRACK_KIND_WEIGHTS } from "./data";
import { lapsFor, ovr } from "./generate";
import { getMods } from "./mods";
import type { Driver, PartKey, RaceResultRow, Strategy, Team, Track, World } from "./types";

export type Compound = "macio" | "médio" | "duro" | "chuva";
export const COMPOUND: Record<Compound, { delta: number; life: number; color: string; short: string }> = {
  macio: { delta: -0.75, life: 13, color: "#E5484D", short: "M" },
  médio: { delta: 0, life: 21, color: "#F2C230", short: "MD" },
  duro: { delta: 0.55, life: 31, color: "#E9ECEF", short: "D" },
  chuva: { delta: 0, life: 40, color: "#3E8EDE", short: "C" },
};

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
}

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
  log: { lap: number; text: string; tone: "good" | "bad" | "info" | "fast"; driverId?: string; kind?: "pass" | "lost" | "error" | "crash" | "fail" | "pit" | "fast" | "finish" | "slowpit" }[];
  rngState: number;
  fastest: { driverId: string; time: number } | null;
  finished: boolean;
  quali: { driverId: string; time: number }[];
  endurance?: boolean;
  classes?: number[];
  minutes1x?: number;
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
  if (wet) o = o * 0.6 + d.skills.wet * 0.4 + (d.traits.includes("Rei da Chuva") ? 4 : 0);
  return 50 + (o - mid) * 2.1;
}

export function teamReliability(world: World, team: Team) {
  let rel = team.reliability;
  if (team.isPlayer) {
    const p = world.player;
    const sups = Object.values(p.suppliers).map((d) => world.suppliers.find((s) => s.id === d!.supplierId)?.reliability ?? 60);
    const supRel = sups.length ? sups.reduce((a, b) => a + b, 0) / sups.length : 60;
    rel = rel * 0.5 + supRel * 0.5 + (p.facilities.factory.level - 1) * 3 + getMods(world).reliability;
  }
  return clamp(rel, 30, 99);
}

export function tyreLife(c: Compound, track: Track, world: World, d: Driver, player: boolean) {
  let life = COMPOUND[c].life / track.deg;
  life /= world.rules.active?.degMult ?? 1;
  if (player) life /= getMods(world).tyreDeg;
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
  const base = track.baseLap * (1 + (tier - 1) * 0.03) * (fc.wet ? 1.08 : 1);
  const pf = world.player.facilities.pitCrew.level;
  const pitLoss = 21 * (world.rules.active?.pitMult ?? 1);
  if (isEndurance(tier)) return startEndurance(world, eventIndex, quali, strategies, { track, tier, wet: fc.wet, laps, weights, rng });

  const cars: CarState[] = quali.map((q, i) => {
    const d = world.drivers[q.driverId];
    const t = world.teams[d.teamId!];
    const car = carRating(t, weights);
    let perf = car * 0.55 + driverNorm(d, tier, fc.wet) * 0.45;
    if (t.isPlayer) perf += mods.peak * 100 + (d.morale - 60) * 0.04 + mods.morale * 0.05;
    let plan: Compound[];
    let tyre: Compound;
    let mode: CarState["mode"] = "normal";
    if (fc.wet) {
      tyre = "chuva";
      plan = [];
    } else if (t.isPlayer && strategies[d.id]) {
      const s = strategies[d.id];
      tyre = s.startTyre;
      mode = s.pace;
      plan = s.stops >= 2 ? ["médio", "macio"] : s.stops === 1 ? [s.startTyre === "duro" ? "médio" : "duro"] : [];
    } else {
      const lifeM = tyreLife("médio", track, world, d, false);
      const stops = laps / lifeM > 1.7 ? 2 : laps / lifeM > 0.85 ? 1 : 0;
      tyre = rng.pick(stops === 2 ? (["macio", "médio"] as Compound[]) : (["médio", "médio", "macio", "duro"] as Compound[]));
      plan = stops === 2 ? ["médio", "macio"] : stops === 1 ? [tyre === "duro" ? "médio" : "duro"] : [];
    }
    return {
      driverId: d.id,
      teamId: t.id,
      player: t.isPlayer,
      perf,
      total: i * 0.25,
      lastLap: 0,
      best: 0,
      tyre,
      tyreAge: 0,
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

  return {
    eventIndex,
    trackId: track.id,
    tier,
    laps,
    lap: 0,
    wet: fc.wet,
    baseLap: base,
    pitLoss,
    cars,
    log: [{ lap: 0, text: fc.wet ? "Pista molhada. Todos largam de pneus de chuva." : "Pista seca. Luzes se apagando…", tone: "info" }],
    rngState: rng.s,
    fastest: null,
    finished: false,
    quali,
  };
  void pf;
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

  const running = st.cars.filter((c) => !c.dnf);
  for (const c of running) {
    const d = world.drivers[c.driverId];
    const life = tyreLife(c.tyre, track, world, d, c.player);
    let t = st.baseLap * (1 + (60 - c.perf) * 0.0006);
    t += COMPOUND[c.tyre].delta + degTime(c.tyreAge, life);
    const modeDelta = c.mode === "atacar" ? -0.32 : c.mode === "poupar" ? 0.42 : 0;
    t += modeDelta;
    let sd = 0.22 + (100 - d.skills.consistency) / 220 + (c.mode === "atacar" ? 0.08 : 0);
    if (c.player) sd *= 1 - mods.morale / 200;
    t += rng.gauss(0, sd);
    if (lapNo === 1) {
      // largada
      let start = rng.gauss(0, 0.9) - (d.traits.includes("Largada Relâmpago") ? 0.9 : 0);
      t += start + 2.5;
    }
    // erros
    let errP = 0.005 * ((105 - d.skills.consistency) / 50) * (c.mode === "atacar" ? 1.8 : c.mode === "poupar" ? 0.5 : 1);
    if (st.wet) errP *= 2.2 - d.skills.wet / 100;
    if (d.traits.includes("Cabeça Fria")) errP *= 0.5;
    if (c.player) errP *= 1 - mods.morale / 100;
    if (rng.chance(errP)) {
      if (rng.chance(st.wet ? 0.16 : 0.09)) {
        c.dnf = "Acidente";
        st.log.push({ lap: lapNo, text: `${name(c.driverId)} bateu e está fora da corrida.`, tone: "bad", driverId: c.driverId, kind: "crash" });
        continue;
      }
      const loss = rng.range(1.5, 5);
      t += loss;
      st.log.push({ lap: lapNo, text: `${name(c.driverId)} errou e perdeu ${loss.toFixed(1)} s.`, tone: "bad", driverId: c.driverId, kind: "error" });
    }
    // quebras
    const failP = ((100 - c.relFactor) / 100) * 0.0032 * (c.mode === "atacar" ? 1.25 : 1);
    if (rng.chance(failP)) {
      c.dnf = rng.pick(["Motor", "Câmbio", "Hidráulica", "Embreagem", "Freios", "Elétrica", "Suspensão"]);
      st.log.push({ lap: lapNo, text: `${name(c.driverId)} abandona: problema de ${c.dnf.toLowerCase()}.`, tone: "bad", driverId: c.driverId, kind: "fail" });
      continue;
    }
    // pit stop
    let pitNow = false;
    let next: Compound | null = null;
    if (c.pitRequest) {
      pitNow = true;
      next = c.pitRequest;
      c.pitRequest = null;
    } else if (!c.player || c.plan.length) {
      const remaining = st.laps - lapNo;
      const wornOut = c.tyreAge >= life * 0.92;
      if (c.plan.length && (wornOut || (c.plan.length === 1 && c.tyreAge >= life * 0.75 && remaining < life * 1.1))) {
        if (remaining > 2) {
          pitNow = true;
          next = c.plan.shift()!;
        }
      } else if (!c.plan.length && c.tyreAge > life * 1.15 && remaining > 4 && !st.wet) {
        pitNow = true;
        next = remaining > 14 ? "médio" : "macio";
      }
    }
    if (pitNow && next && lapNo < st.laps) {
      let loss = st.pitLoss + rng.gauss(0, 0.5);
      if (c.player) {
        const lvl = world.player.facilities.pitCrew.level;
        loss += (3 - lvl) * 0.45 + mods.pitLoss;
        if (rng.chance(0.07 - lvl * 0.012)) {
          const extra = rng.range(2.5, 6);
          loss += extra;
          st.log.push({ lap: lapNo, text: `Parada lenta para ${name(c.driverId)}: +${extra.toFixed(1)} s.`, tone: "bad", driverId: c.driverId, kind: "slowpit" });
        }
      } else {
        if (rng.chance(0.04)) loss += rng.range(2, 5);
      }
      t += loss;
      c.tyre = next;
      c.tyreAge = 0;
      c.stops += 1;
      c.pitLaps.push(lapNo);
      if (c.player) st.log.push({ lap: lapNo, text: `${name(c.driverId)} parou: pneus ${next}.`, tone: "info", driverId: c.driverId, kind: "pit" });
    } else {
      c.tyreAge += c.mode === "atacar" ? 1.25 : c.mode === "poupar" ? 0.8 : 1;
    }
    c.lastLap = t;
    c.total += t;
    if (lapNo > 1 && (!c.best || t < c.best)) c.best = t;
    if (lapNo > 1 && (!st.fastest || t < st.fastest.time)) {
      st.fastest = { driverId: c.driverId, time: t };
    }
  }

  // ultrapassagens: quem passa na soma de tempos precisa completar a manobra
  const order = st.cars.filter((c) => !c.dnf).sort((a, b) => a.pos - b.pos);
  for (let i = 1; i < order.length; i++) {
    const ahead = order[i - 1];
    const me = order[i];
    if (me.total < ahead.total) {
      const da = world.drivers[ahead.driverId];
      const dm = world.drivers[me.driverId];
      let chance = track.overtaking * 0.55 + (dm.skills.racecraft - da.skills.racecraft) / 160 + (ahead.total - me.total) * 0.12;
      if (dm.traits.includes("Predador")) chance += 0.15;
      if (da.traits.includes("Muralha")) chance -= 0.15;
      if (ahead.lastLap > me.lastLap + 15) chance = 1; // o da frente parou
      if (lapNo === 1) chance += 0.25;
      if (rng.chance(clamp(chance, 0.05, 0.97))) {
        if (me.player && ahead.lastLap < me.lastLap + 15) st.log.push({ lap: lapNo, text: `${name(me.driverId)} passou ${name(ahead.driverId)}.`, tone: "good", driverId: me.driverId, kind: "pass" });
        if (ahead.player && ahead.lastLap < me.lastLap + 15) st.log.push({ lap: lapNo, text: `${name(ahead.driverId)} foi ultrapassado por ${name(me.driverId)}.`, tone: "bad", driverId: me.driverId, kind: "lost" });
        order[i - 1] = me;
        order[i] = ahead;
        i = Math.max(0, i - 2);
      } else {
        me.total = ahead.total + rng.range(0.2, 0.6);
      }
    }
  }
  order.forEach((c, i) => (c.pos = i + 1));
  const dnfs = st.cars.filter((c) => c.dnf);
  dnfs.forEach((c, i) => (c.pos = order.length + i + 1));

  if (st.fastest && st.fastest.time && lapNo > 1) {
    const f = st.cars.find((c) => c.driverId === st.fastest!.driverId);
    if (f && f.lastLap === st.fastest.time) st.log.push({ lap: lapNo, text: `Volta mais rápida: ${name(f.driverId)} ${fmtLap(f.lastLap)}.`, tone: "fast", driverId: f.driverId, kind: "fast" });
  }

  if (lapNo >= st.laps) {
    st.finished = true;
    const w = order[0];
    if (w) st.log.push({ lap: lapNo, text: `Bandeirada! ${name(w.driverId)} vence.`, tone: "good", driverId: w.driverId, kind: "finish" });
  }
  st.rngState = rng.s;
  return st;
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
    };
  });
}

// Corrida instantânea (simular sem assistir)
export function simulateWhole(world: World, eventIndex: number, strategies: Record<string, Strategy>) {
  const q = qualify(world, eventIndex);
  const st = startRace(world, eventIndex, q, strategies);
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
    const base = track.baseLap * (cat(t.tier).classFactor || 1) * (wet ? 1.08 : 1);
    const s = t.isPlayer ? strategies[crew[0]] : undefined;
    const startIdx = s?.startDriver != null && crew[s.startDriver] ? s.startDriver : 0;
    const stintLaps = stintLapsFor(base);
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
      fuel: stintLaps,
      stintLaps,
      doubleStint: t.isPlayer ? !!s?.doubleStint : rng.chance(0.5),
      repairs: 0,
    });
  });
  const c0 = cat(tier);
  return {
    eventIndex,
    trackId: track.id,
    tier,
    laps,
    lap: 0,
    wet,
    baseLap: track.baseLap * Math.min(...classes.map((x) => cat(x).classFactor || 1)) * (wet ? 1.08 : 1),
    pitLoss: 34 * (world.rules.active?.pitMult ?? 1),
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
  for (const c of st.cars.filter((x) => !x.dnf)) {
    const id = c.drv!;
    const d = world.drivers[id];
    const fat = c.fatigue![id] ?? 0;
    const perf = c.carPerf! + driverNorm(d, c.cls!, st.wet) * 0.45 - fat * fat * 6 + (c.player ? (d.morale - 60) * 0.04 : 0);
    const life = c.stintLaps! * (c.doubleStint ? 2.15 : 1.2) * (COMPOUND[c.tyre].life / 21);
    let t = c.base! * (1 + (60 - perf) * 0.0006);
    t += COMPOUND[c.tyre].delta * 0.6 + degTime(c.tyreAge, life) * (c.base! / 90) * (c.doubleStint ? 0.8 : 1);
    t += c.mode === "atacar" ? -0.32 : c.mode === "poupar" ? 0.42 : 0;
    t += rng.gauss(0, 0.3 + (100 - d.skills.consistency) / 200 + fat * 0.4);
    // tráfego: carros mais lentos e mais rápidos na mesma pista
    t += rng.range(0, 0.9) * Math.min(1.6, fieldSize / 24);
    if (lapNo === 1) t += rng.gauss(0, 0.9) + 2.5;
    // erros (o cansaço pesa)
    let errP = 0.004 * ((105 - d.skills.consistency) / 50) * (c.mode === "atacar" ? 1.8 : c.mode === "poupar" ? 0.5 : 1) * (1 + fat * 2.5);
    if (st.wet) errP *= 2.2 - d.skills.wet / 100;
    if (d.traits.includes("Cabeça Fria")) errP *= 0.5;
    if (rng.chance(errP)) {
      const r = rng.next();
      if (r < (st.wet ? 0.08 : 0.04)) {
        c.dnf = "Acidente";
        st.log.push({ lap: lapNo, text: `${name(id)} bateu forte. Carro #${c.grid} fora.`, tone: "bad", driverId: c.driverId, kind: "crash" });
        continue;
      }
      if (r < 0.3) {
        const loss = rng.range(60, 200);
        t += loss;
        c.repairs! += 1;
        if (c.player || r < 0.12) st.log.push({ lap: lapNo, text: `${name(id)} bateu e foi aos boxes para reparos (${Math.round(loss)} s).`, tone: "bad", driverId: c.driverId, kind: "crash" });
      } else {
        const loss = rng.range(1.5, 6);
        t += loss;
        if (c.player) st.log.push({ lap: lapNo, text: `${name(id)} errou e perdeu ${loss.toFixed(1)} s.`, tone: "bad", driverId: c.driverId, kind: "error" });
      }
    }
    // quebras: a maioria se conserta nos boxes
    const failP = ((100 - c.relFactor) / 100) * 0.0024 * (c.mode === "atacar" ? 1.25 : 1);
    if (rng.chance(failP)) {
      const part = rng.pick(["motor", "câmbio", "hidráulica", "embreagem", "freios", "elétrica", "suspensão"]);
      if (rng.chance(0.3)) {
        c.dnf = part[0].toUpperCase() + part.slice(1);
        st.log.push({ lap: lapNo, text: `Carro #${c.grid} (${name(id)}) abandona: ${part}.`, tone: "bad", driverId: c.driverId, kind: "fail" });
        continue;
      }
      const loss = rng.range(120, 420);
      t += loss;
      c.repairs! += 1;
      if (c.player || rng.chance(0.3)) st.log.push({ lap: lapNo, text: `${name(id)} leva o carro aos boxes: reparo de ${part} (${Math.round(loss / 60)} min).`, tone: "bad", driverId: c.driverId, kind: "fail" });
    }
    // combustível e cansaço
    c.fuel! -= c.mode === "poupar" ? 0.9 : c.mode === "atacar" ? 1.08 : 1;
    c.stint! += 1;
    c.driven![id] = (c.driven![id] ?? 0) + 1;
    const fatigueRate = (1 / (c.stintLaps! * 2.6)) * (1.15 - d.skills.consistency / 400) * (c.mode === "atacar" ? 1.3 : 1);
    for (const k of c.crew!) c.fatigue![k] = k === id ? Math.min(1, (c.fatigue![k] ?? 0) + fatigueRate) : Math.max(0, (c.fatigue![k] ?? 0) - fatigueRate * 0.7);
    // pit: combustível acabando, pedido do jogador ou troca de piloto
    const remaining = st.laps - lapNo;
    const needFuel = c.fuel! < 1;
    const tired = fat > (c.player ? 0.92 : 0.75);
    if ((needFuel || c.pitRequest || c.swapRequest || tired) && remaining > 0) {
      const fuelPart = needFuel || c.fuel! < c.stintLaps! * 0.6;
      let loss = (fuelPart ? st.pitLoss : 22) + rng.gauss(0, 1.2);
      const tyreDue = c.pitRequest || (st.wet ? c.tyre !== "chuva" : c.tyre === "chuva") || c.tyreAge >= life * 0.8;
      if (tyreDue) loss += 12;
      const swap = c.swapRequest || (c.crew!.length > 1 && (tired || c.stint! >= c.stintLaps! * (c.player && c.doubleStint ? 2 : 2) - 0.5));
      if (swap) loss += 6;
      if (c.player) {
        const lvl = world.player.facilities.pitCrew.level;
        loss += (3 - lvl) * 0.8 + mods.pitLoss;
        if (rng.chance(0.06 - lvl * 0.01)) {
          const extra = rng.range(4, 12);
          loss += extra;
          st.log.push({ lap: lapNo, text: `Parada lenta: +${extra.toFixed(1)} s.`, tone: "bad", driverId: c.driverId, kind: "slowpit" });
        }
      }
      t += loss;
      if (fuelPart) c.fuel = c.stintLaps!;
      if (tyreDue) {
        c.tyre = c.pitRequest || (st.wet ? "chuva" : c.tyre === "chuva" ? "médio" : c.tyre);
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
          text: `Pit do carro #${c.grid}: ${[fuelPart && "combustível", tyreDue && "pneus " + c.tyre, swap && `${name(from)} → ${name(c.drv!)}`].filter(Boolean).join(", ")} (${loss.toFixed(0)} s).`,
          tone: "info",
          driverId: c.driverId,
          kind: "pit",
        });
    } else {
      c.tyreAge += c.mode === "atacar" ? 1.25 : c.mode === "poupar" ? 0.8 : 1;
    }
    c.lastLap = t;
    c.total += t;
    if (lapNo > 1 && t < c.base! * 1.4 && (!c.best || t < c.best)) c.best = t;
    if (lapNo > 1 && t < c.base! * 1.4 && (!st.fastest || t < st.fastest.time)) st.fastest = { driverId: id, time: t };
  }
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
    const w = order.find((c) => c.cls === st.tier);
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
      });
    });
    dnf.forEach((c) => out.push({ driverId: c.driverId, teamId: c.teamId, pos: 0, grid: c.grid, points: 0, dnf: c.dnf!, gap: c.dnf!, best: c.best, crew: c.crew, cls }));
  }
  // a classe do jogador primeiro
  return out.sort((a, b) => Number(b.cls === st.tier) - Number(a.cls === st.tier));
}
