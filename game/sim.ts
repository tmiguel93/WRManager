import { RNG, clamp } from "./rng";
import { BASE_WEIGHTS, cat, POINTS, TRACK_KIND_WEIGHTS } from "./data";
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
}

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
  const base = track.baseLap * (1 + (tier - 1) * 0.03) * (fc.wet ? 1.1 : 1);
  const rows: { driverId: string; time: number }[] = [];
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
