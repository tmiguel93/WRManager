import { balanceSupplier, supplierSpread } from "./structure";
import { RNG, clamp } from "./rng";
import {
  CATEGORIES, cat, ELITE_DRIVERS, ELITE_TEAMS, ENDURANCE_TRACKS_DEF, ENDURANCE_WEEKS, eqTier, NAMES, NAT_POOL, PALETTE, RACE_WEEKS, RULE_POOL, seatsFor,
  SPONSOR_DEF, SUPPLIER_DEF, TEAM_WORDS, TRACKS_DEF,
} from "./data";
import type {
  Driver, FacilityKey, LogoSpec, PartKey, RaceEvent, SkillKey, Supplier, SuppliedPart, Team, Track, World,
} from "./types";

export const SKILLS: SkillKey[] = ["pace", "racecraft", "consistency", "tyre", "wet", "feedback"];
const OVR_W: Record<SkillKey, number> = { pace: 0.32, racecraft: 0.2, consistency: 0.16, tyre: 0.12, wet: 0.08, feedback: 0.12 };

export function ovr(d: Pick<Driver, "skills">): number {
  let s = 0;
  for (const k of SKILLS) s += d.skills[k] * OVR_W[k];
  return Math.round(s);
}

export function nid(w: { idCounter: number }, p: string) {
  w.idCounter += 1;
  return p + w.idCounter.toString(36);
}

export function natTier(tier0: number): "elite" | "mid" | "base" {
  const tier = eqTier(tier0);
  return tier <= 2 ? "elite" : tier <= 6 ? "mid" : "base";
}

function makeSkills(rng: RNG, target: number): Record<SkillKey, number> {
  const s = {} as Record<SkillKey, number>;
  for (const k of SKILLS) s[k] = clamp(Math.round(target + rng.gauss(0, 7)), 15, 99);
  // reajusta para bater o alvo
  const cur = ovr({ skills: s });
  const diff = target - cur;
  for (const k of SKILLS) s[k] = clamp(s[k] + diff, 15, 99);
  return s;
}

export function makeDriver(
  w: World | { idCounter: number },
  rng: RNG,
  tier: number,
  opts: { age?: number; level?: number; nat?: string; young?: boolean; usedNumbers?: Set<number>; discipline?: Driver["discipline"] } = {},
): Driver {
  const c = cat(tier);
  const nat = opts.nat || rng.pick(NAT_POOL[natTier(tier)]);
  const pool = NAMES[nat] || NAMES.BRA;
  const age = opts.age ?? (opts.young ? rng.int(14, 17) : clamp(Math.round(rng.gauss(17 + (11 - eqTier(tier)) * 1.3 + (tier > 10 ? 3 : 0), 3.2)), 15, 38));
  // ~10% trazem patrocínio pessoal e pagam para correr; em geral são mais fracos que a média da categoria
  const payer = !opts.young && rng.chance(0.1);
  const [lv0, lv1] = c.driverLevel;
  const level = opts.level != null ? (payer ? Math.min(opts.level, lv0 + (lv1 - lv0) * 0.45) : opts.level) : payer ? rng.range(lv0 - 3, lv0 + (lv1 - lv0) * 0.45) : rng.range(lv0, lv1);
  const skills = makeSkills(rng, level);
  const cur = ovr({ skills });
  // jovens têm mais potencial em aberto
  const room = (age <= 18 ? rng.range(8, 50) : age <= 22 ? rng.range(3, 28) : age <= 26 ? rng.range(0, 10) : rng.range(0, 3)) * (payer ? 0.4 : 1);
  const potential = clamp(Math.round(cur + room), cur, 97);
  let number = rng.int(2, 99);
  if (opts.usedNumbers) {
    let tries = 0;
    while (opts.usedNumbers.has(number) && tries++ < 50) number = rng.int(2, 99);
    opts.usedNumbers.add(number);
  }
  const traits: string[] = [];
  if (rng.chance(0.12)) traits.push(rng.pick(["Rei da Chuva", "Gestor de Pneus", "Largada Relâmpago", "Muralha", "Predador", "Volta Mágica", "Cabeça Fria", "Engenheiro de Pista"]));
  // personalidade forte (rara)
  if (rng.chance(0.035)) traits.push("Superstar");
  else if (rng.chance(0.05)) traits.push("Encrenqueiro");
  const width = 30;
  const lo = clamp(potential - rng.int(0, width), cur, 99);
  const { first, last } = uniqueName(rng, (w as World).drivers, pool);
  return {
    id: nid(w as any, "d"),
    first,
    last,
    nat,
    age,
    number,
    skills,
    potential,
    scoutLo: lo,
    scoutHi: clamp(lo + width, lo, 99),
    traits,
    reputation: clamp(Math.round(100 - eqTier(tier) * 9 + (cur - c.driverLevel[0]) * 0.8 + rng.gauss(0, 6) + (traits.includes("Superstar") ? 18 : 0)), 1, 99),
    morale: 70,
    teamId: null,
    contract: null,
    academy: false,
    stats: { races: 0, wins: 0, podiums: 0, points: 0, titles: 0, poles: 0, wetWins: 0 },
    season: { points: 0, wins: 0, podiums: 0, best: 0 },
    discipline: opts.discipline ?? rollDiscipline(rng, tier),
    // ~10% trazem patrocínio pessoal e pagam para correr
    wealth: payer && !traits.includes("Superstar") ? Math.round(rng.range(0.6, 1.6) * 100) / 100 : 0,
  };
}

/** Especialidade sorteada pela categoria de origem: a maioria é especialista, uns 30% são polivalentes. */
export function rollDiscipline(rng: RNG, tier: number): Driver["discipline"] {
  const end = tier > 10;
  return rng.chance(end ? 0.36 : 0.28) ? "poli" : end ? "endurance" : "formula";
}

export function disciplineOf(d: Driver): NonNullable<Driver["discipline"]> {
  return d.discipline ?? "poli";
}

/** O piloto está fora da especialidade nesta categoria? */
export function offDiscipline(d: Driver, tier: number) {
  const dis = disciplineOf(d);
  return dis !== "poli" && dis !== (tier > 10 ? "endurance" : "formula");
}

export function salaryNorm(tier: number, o: number): number {
  const c = cat(tier);
  const x = clamp((o - c.driverLevel[0]) / (c.driverLevel[1] - c.driverLevel[0]), 0, 1.4);
  return Math.round(c.budgetScale * 14 * (1 + 7 * Math.pow(x, 2.1)));
}

export function trackPath(seed: number): string {
  const rng = new RNG(seed);
  const n = 11;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = rng.range(0.55, 1) * (i % 3 === 0 ? rng.range(0.7, 1) : 1);
    pts.push([Math.cos(a) * r * 1.5, Math.sin(a) * r]);
  }
  // Catmull-Rom fechado → Bézier
  const sx = 120,
    sy = 110,
    cx = 200,
    cy = 130;
  const P = pts.map(([x, y]) => [cx + x * sx, cy + y * sy] as [number, number]);
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n],
      p1 = P[i],
      p2 = P[(i + 1) % n],
      p3 = P[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + " Z";
}

export function lapsFor(track: Track, tier: number) {
  const c = cat(tier);
  if (c.family === "endurance") {
    const classes = [tier, ...(c.companions || [])];
    const fastest = Math.min(...classes.map((t) => cat(t).classFactor || 1));
    return Math.max(20, Math.round(((c.hours || 6) * 3600) / (track.baseLap * fastest)));
  }
  const t = clamp((100 - track.baseLap) / 40, 0, 1);
  return Math.round(c.laps[0] + (c.laps[1] - c.laps[0]) * t);
}

export function makeCalendar(rng: RNG, tracks: Track[], tier: number): RaceEvent[] {
  if (tier > 10) {
    const end = tracks.filter((t) => t.endurance);
    let ep = rng.shuffle(end.slice());
    if (tier >= 17) {
      const local = end.filter((t) => t.nat === "BRA");
      ep = [...local, ...rng.shuffle(end.filter((t) => t.nat !== "BRA" && t.id !== "e-norte"))];
    }
    ep = ep.slice(0, ENDURANCE_WEEKS.length);
    // a prova mais longa (24 h na França) fecha a temporada do Hypercar
    if (tier === 11) {
      const s24 = end.find((t) => t.id === "e-sarthe")!;
      ep = [...ep.filter((t) => t.id !== s24.id).slice(0, ENDURANCE_WEEKS.length - 1), s24];
    }
    return ep.map((t, i) => ({ round: i + 1, trackId: t.id, week: ENDURANCE_WEEKS[i], done: false }));
  }
  let pool = tracks.filter((t) => !t.endurance);
  if (tier >= 7) {
    const local = pool.filter((t) => ["BRA", "ARG"].includes(t.nat));
    const rest = rng.shuffle(pool.filter((t) => !["BRA", "ARG"].includes(t.nat)));
    pool = [...local, ...rest];
    pool = pool.slice(0, 12);
  } else {
    pool = rng.shuffle(pool).slice(0, 12);
  }
  rng.shuffle(pool);
  return pool.map((t, i) => ({ round: i + 1, trackId: t.id, week: RACE_WEEKS[i], done: false }));
}

function teamName(rng: RNG, used: Set<string>): string {
  for (let i = 0; i < 100; i++) {
    const core = rng.pick(TEAM_WORDS.core);
    const pre = rng.pick(TEAM_WORDS.prefix);
    const n = rng.chance(0.5) ? `${pre} ${core}` : `${core} ${pre}`;
    if (!used.has(n)) {
      used.add(n);
      return n;
    }
  }
  return "Equipe " + rng.int(100, 999);
}

function shortOf(name: string) {
  const parts = name.split(" ").filter((p) => !TEAM_WORDS.prefix.includes(p));
  const base = (parts[0] || name).normalize("NFD").replace(/[̀-ͯ]/g, "");
  return base.slice(0, 3).toUpperCase();
}

const SHAPES: LogoSpec["shape"][] = ["shield", "circle", "chevron", "diamond", "hex", "wing", "bolt", "stripe"];

function basePartsFor(rng: RNG, strength: number): Record<PartKey, number> {
  const parts = {} as Record<PartKey, number>;
  for (const k of ["chassis", "suspension", "brakes", "electronics", "engine", "gearbox", "clutch", "fuel"] as PartKey[]) {
    parts[k] = clamp(Math.round(strength + rng.gauss(0, 6)), 20, 98);
  }
  return parts;
}

export interface PlayerSetup {
  manager: string;
  teamName: string;
  short: string;
  colors: { primary: string; secondary: string; accent: string };
  shape: LogoSpec["shape"];
  pathId: string;
  nat: string;
  seed?: number;
  family?: "formula" | "endurance";
}

export function supplierRel(s: Supplier, tier: number, all: Supplier[]): number {
  const e = eqTier(tier);
  const avail = all.filter((x) => x.part === s.part && x.minTier <= e && x.maxTier >= e);
  const avg = avail.reduce((a, x) => a + x.performance, 0) / Math.max(1, avail.length);
  // categorias mais altas: a diferença entre marcas pesa mais
  return clamp(Math.round(50 + (s.performance - avg) * supplierSpread(tier)), 15, 99);
}

export function supplierPrice(s: Supplier, tier: number): number {
  return Math.round((s.cost * cat(tier).budgetScale) / cat(s.minTier).budgetScale);
}

export function supplierFits(s: Supplier, tier: number) {
  const e = eqTier(tier);
  return s.minTier <= e && s.maxTier >= e;
}

export function generateWorld(setup: PlayerSetup): World {
  const seed = setup.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = new RNG(seed);
  const w: World = {
    version: 1,
    seed,
    year: 2026,
    week: 47,
    tracks: [],
    calendar: [],
    teams: {},
    drivers: {},
    suppliers: [],
    sponsors: [],
    player: null as any,
    news: [],
    rules: { proposals: [], voteWeek: 3, active: null },
    champions: [],
    phase: "offseason",
    idCounter: 0,
  };

  w.tracks = TRACKS_DEF.map((t) => ({
    id: t.id,
    name: t.name,
    country: t.country,
    nat: t.nat,
    kind: t.kind as Track["kind"],
    laps: 0,
    baseLap: t.base,
    overtaking: t.ov,
    rainChance: t.rain,
    deg: t.deg,
    seed: rng.int(1, 2 ** 30),
  }));
  for (const t of ENDURANCE_TRACKS_DEF) {
    w.tracks.push({
      id: t.id,
      name: t.name,
      country: t.country,
      nat: t.nat,
      kind: "endurance",
      laps: 0,
      baseLap: t.base,
      overtaking: t.ov,
      rainChance: t.rain,
      deg: t.deg,
      seed: rng.int(1, 2 ** 30),
      km: t.km,
      endurance: true,
    });
  }

  // fornecedores
  for (const part of Object.keys(SUPPLIER_DEF) as SuppliedPart[]) {
    for (const [name, perf, rel, cost, minT, maxT] of SUPPLIER_DEF[part]) {
      const color = rng.pick(PALETTE);
      w.suppliers.push({
        id: nid(w, "s"),
        part,
        name,
        logo: { shape: rng.pick(SHAPES), seed: rng.int(1, 2 ** 30), mono: shortOf(name).slice(0, 2) },
        color,
        performance: perf,
        reliability: rel,
        cost,
        minTier: minT,
        maxTier: maxT,
      });
      balanceSupplier(w.suppliers[w.suppliers.length - 1]);
    }
  }

  w.sponsors = SPONSOR_DEF.map(([name, industry, prestige]) => ({
    id: nid(w, "p"),
    name,
    industry,
    prestige,
    color: rng.pick(PALETTE),
    logo: { shape: rng.pick(SHAPES), seed: rng.int(1, 2 ** 30), mono: name.split(" ").map((s) => s[0]).join("").slice(0, 3) },
  }));

  const usedNames = new Set<string>();
  // equipes e pilotos
  const startTier = setup.family === "endurance" ? 20 : 10;
  for (const c of CATEGORIES) {
    const used = new Set<number>();
    const nTeams = c.family === "endurance" ? ENDURANCE_GRID : 10;
    for (let i = 0; i < nTeams; i++) {
      if (c.tier === startTier && i === nTeams - 1) continue; // vaga do jogador
      let team: Team;
      if (c.tier === 1) {
        const e = ELITE_TEAMS[i];
        team = {
          id: nid(w, "t"),
          name: e.name,
          short: e.short,
          nat: e.nat,
          colors: { primary: e.colors[0], secondary: e.colors[1], accent: e.colors[2] },
          logo: { shape: e.shape as LogoSpec["shape"], seed: rng.int(1, 2 ** 30), mono: e.short },
          tier: 1,
          driverIds: [],
          parts: basePartsFor(rng, e.perf - 25),
          reliability: rng.int(70, 88),
          reputation: e.rep,
          isPlayer: false,
          season: { points: 0, wins: 0, podiums: 0 },
          history: [],
        };
      } else {
        team = makeAITeam(w, rng, c.tier, usedNames);
      }
      w.teams[team.id] = team;
    }
    // pilotos
    const teamsOfTier = Object.values(w.teams).filter((t) => t.tier === c.tier);
    if (c.tier === 1) {
      for (const [first, last, nat, age, num, lvl, ti, traits] of ELITE_DRIVERS) {
        const d = makeDriver(w, rng, 1, { age, level: lvl, nat, usedNumbers: used });
        d.first = first;
        d.last = last;
        d.number = num;
        d.traits = traits.slice();
        d.potential = Math.max(d.potential, ovr(d) + (age < 24 ? rng.int(3, 9) : 0));
        d.reputation = clamp(lvl + rng.int(-4, 4), 50, 99);
        if (ti >= 0) {
          const t = teamsOfTier[ti];
          d.teamId = t.id;
          t.driverIds.push(d.id);
          d.contract = makeAIContract(rng, d, 1, w.year);
        }
        w.drivers[d.id] = d;
      }
    } else {
      for (const t of teamsOfTier) {
        for (let k = 0; k < seatsFor(c.tier); k++) {
          const d = makeDriver(w, rng, c.tier, { usedNumbers: used });
          d.teamId = t.id;
          d.contract = makeAIContract(rng, d, c.tier, w.year);
          t.driverIds.push(d.id);
          w.drivers[d.id] = d;
        }
      }
    }
    // agentes livres
    const end = c.family === "endurance";
    const free = c.tier === startTier ? (end ? 26 : 12) : end ? (eqTier(c.tier) >= 7 ? 12 : 8) : eqTier(c.tier) >= 7 ? 6 : 4;
    for (let k = 0; k < free; k++) {
      const d = makeDriver(w, rng, c.tier, { usedNumbers: used });
      w.drivers[d.id] = d;
    }
  }

  // equipe do jogador
  const ptid = nid(w, "t");
  const player: Team = {
    id: ptid,
    name: setup.teamName,
    short: setup.short.toUpperCase().slice(0, 3),
    nat: setup.nat,
    colors: setup.colors,
    logo: { shape: setup.shape, seed: rng.int(1, 2 ** 30), mono: setup.short.toUpperCase().slice(0, 3) },
    tier: startTier,
    driverIds: [],
    parts: { chassis: 42, suspension: 42, brakes: 42, electronics: 42, engine: 40, gearbox: 40, clutch: 40, fuel: 40 },
    reliability: 70,
    reputation: 12,
    isPlayer: true,
    season: { points: 0, wins: 0, podiums: 0 },
    history: [],
  };
  w.teams[ptid] = player;

  const fac = {} as Record<FacilityKey, { level: number }>;
  for (const k of ["factory", "windTunnel", "simulator", "pitCrew", "academy", "scouting", "commercial", "engineering"] as FacilityKey[]) fac[k] = { level: 1 };

  w.player = {
    teamId: ptid,
    manager: setup.manager,
    pathId: setup.pathId,
    money: 950,
    facilities: fac,
    sponsors: [],
    sponsorOffers: [],
    suppliers: {},
    supplierHaggles: {},
    dev: [],
    academy: [],
    scoutPool: [],
    finance: [],
    promotionOffer: null,
    seasonsPlayed: 0,
  };

  w.calendar = makeCalendar(rng, w.tracks, startTier);
  w.rules.proposals = rng.shuffle(RULE_POOL.slice()).slice(0, 4);
  w.seed = rng.int(1, 2 ** 31);
  return w;
}

export function makeAIContract(rng: RNG, d: Driver, tier: number, year: number) {
  const sal = salaryNorm(tier, ovr(d));
  return {
    salary: Math.round(sal * rng.range(0.85, 1.15)),
    untilYear: year + rng.int(0, 2),
    signingBonus: 0,
    winBonus: Math.round(sal * 0.05),
    podiumBonus: Math.round(sal * 0.02),
    pointsBonus: 0,
    releaseClause: Math.round(sal * rng.range(1.5, 4)),
    status: "equal" as const,
  };
}

/** Nome que ninguém no mundo usa: sem nome e sobrenome iguais, nem mesmo sobrenome com a mesma inicial. */
export function uniqueName(rng: RNG, drivers: Record<string, Driver> | undefined, pool: { first: string[]; last: string[] }, skipId?: string) {
  const full = new Set<string>();
  const initial = new Set<string>();
  if (drivers)
    for (const k in drivers) {
      if (k === skipId) continue;
      const e = drivers[k];
      full.add(e.first + "|" + e.last);
      initial.add(e.first[0] + "|" + e.last);
    }
  let first = rng.pick(pool.first);
  let last = rng.pick(pool.last);
  for (let t = 0; t < 60 && initial.has(first[0] + "|" + last); t++) {
    first = rng.pick(pool.first);
    last = rng.pick(pool.last);
  }
  // pool do país esgotado: sobrenome composto e, se ainda repetir, sobrenome de qualquer país
  for (let t = 0; t < 60 && full.has(first + "|" + last); t++) last = `${rng.pick(pool.last)} ${rng.pick(pool.last)}`.split(" ").filter((x, i, a) => a.indexOf(x) === i).join(" ");
  if (full.has(first + "|" + last)) {
    const all = Object.values(NAMES).flatMap((p) => p.last);
    for (let t = 0; t < 400 && full.has(first + "|" + last); t++) last = rng.pick(all);
    for (let n = 2; full.has(first + "|" + last); n++) last = `${last.split(" ")[0]} ${rng.pick(all)}`;
  }
  return { first, last };
}

/** Renomeia pilotos com nome repetido (saves antigos). Mantém o piloto da equipe do jogador e os mais antigos. */
export function fixDuplicateNames(w: World, rng: RNG) {
  const seen = new Map<string, string>();
  const list = Object.values(w.drivers).sort((a, b) => {
    const pa = a.teamId === w.player.teamId ? 0 : 1;
    const pb = b.teamId === w.player.teamId ? 0 : 1;
    return pa - pb || Number(a.id.replace(/\D/g, "")) - Number(b.id.replace(/\D/g, ""));
  });
  let n = 0;
  for (const d of list) {
    const key = d.first + "|" + d.last;
    if (!seen.has(key)) {
      seen.set(key, d.id);
      continue;
    }
    if (d.legend) continue;
    const pool = NAMES[d.nat] || NAMES.BRA;
    const nm = uniqueName(rng, w.drivers, pool, d.id);
    d.first = nm.first;
    d.last = nm.last;
    seen.set(nm.first + "|" + nm.last, d.id);
    n++;
  }
  return n;
}

/** Equipes por categoria de endurance (o grid da prova soma as classes que dividem a pista). */
export const ENDURANCE_GRID = 24;

/** Equipe da IA nova para uma categoria (nome e sigla sem repetir na mesma categoria). */
export function makeAITeam(w: World, rng: RNG, tier: number, usedNames: Set<string>): Team {
  const name = teamName(rng, usedNames);
  const cols = rng.shuffle(PALETTE.slice()).slice(0, 3);
  const strength = clamp(Math.round(rng.gauss(50, 11)), 25, 78);
  const shorts = new Set(Object.values(w.teams || {}).filter((t) => t.tier === tier).map((t) => t.short));
  let short = shortOf(name);
  if (shorts.has(short)) {
    const letters = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
    for (let i = 1; i < letters.length - 1 && shorts.has(short); i++) short = letters[0] + letters[i] + letters[letters.length - 1];
  }
  return {
    id: nid(w, "t"),
    name,
    short,
    nat: rng.pick(NAT_POOL[natTier(tier)]),
    colors: { primary: cols[0], secondary: cols[1], accent: cols[2] },
    logo: { shape: rng.pick(SHAPES), seed: rng.int(1, 2 ** 30), mono: short },
    tier,
    driverIds: [],
    parts: basePartsFor(rng, strength),
    reliability: rng.int(62, 86),
    reputation: clamp(Math.round(100 - eqTier(tier) * 8.5 + (strength - 50) * 0.5 + rng.gauss(0, 5)), 3, 95),
    isPlayer: false,
    season: { points: 0, wins: 0, podiums: 0 },
    history: [],
  };
}

/** Completa as categorias de endurance até ENDURANCE_GRID equipes (saves antigos). */
export function fillEnduranceGrids(w: World, rng: RNG) {
  const used = new Set(Object.values(w.teams).map((t) => t.name));
  let added = 0;
  for (const c of CATEGORIES) {
    if (c.family !== "endurance") continue;
    const have = Object.values(w.teams).filter((t) => t.tier === c.tier).length;
    for (let i = have; i < ENDURANCE_GRID; i++) {
      const t = makeAITeam(w, rng, c.tier, used);
      w.teams[t.id] = t;
      for (let k = 0; k < seatsFor(c.tier); k++) {
        const d = makeDriver(w, rng, c.tier);
        d.teamId = t.id;
        d.contract = makeAIContract(rng, d, c.tier, w.year);
        t.driverIds.push(d.id);
        w.drivers[d.id] = d;
      }
      added++;
    }
  }
  return added;
}
