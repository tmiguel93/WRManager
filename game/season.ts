import { RNG, clamp } from "./rng";
import {
  ENDURANCE_WEEKS,
  baseTier, eqTier, familyOf, isEndurance, seatsFor, topTier,
  cat, CHAMP_PRIZE, FACILITIES, isWindow, PALETTE, POINTS, RACE_PRIZE, RULE_POOL, SEASON_END_WEEK, SPONSOR_DEF, TRAITS, VOTE_WEEK,
} from "./data";
import { fillEnduranceGrids, fixDuplicateNames, makeCalendar, makeDriver, nid, offDiscipline, ovr, rollDiscipline, supplierFits, supplierRel, SKILLS } from "./generate";
import { addFinance, aiFillSeats, ensureFreePool, expireSponsorOffers, freeSponsorSlots, genSponsorOffers, money, preferredTier, pushNews } from "./market";
import { getMods } from "./mods";
import { applyInjury, weeklyInjuries } from "./injury";
import { undoPaySwap } from "./paydrivers";
import { SAVE_VERSION } from "./audit";
import { maybeDilemma, moraleWalkouts } from "./dilemmas";
import { bumpRelation, carRating, driverNorm, raceRows, weightsFor, type RaceState } from "./sim";
import type { DevProject, Driver, FacilityKey, InHousePart, PartKey, SuppliedPart, Team, World } from "./types";
import { facEff, fib, FACILITY_MAX } from "./data";
import { addNewEngines, assignTyreBrands, balanceSupplier, BRAND_NAMES, bribeChance, bribeRisk, bribeTargets, eff, evolveSuppliers, ownEngineRunning } from "./structure";

export const IN_HOUSE: InHousePart[] = ["chassis", "suspension", "brakes", "electronics"];
export const SUPPLIED: SuppliedPart[] = ["engine", "gearbox", "clutch", "fuel"];
/** Peças que vêm de fornecedor para o jogador (sem o motor, se a equipe fabrica o próprio). */
export const suppliedFor = (w: World): SuppliedPart[] => (w.player.ownEngine ? SUPPLIED.filter((k) => k !== "engine") : SUPPLIED);

export function playerTeam(w: World) {
  return w.teams[w.player.teamId];
}

export function rngFor(w: World, salt = 0) {
  const r = new RNG((w.seed ^ (w.year * 7919 + w.week * 104729 + salt * 31337)) >>> 0);
  return r;
}

export function bumpSeed(w: World) {
  const r = new RNG(w.seed + w.week);
  w.seed = r.int(1, 2 ** 31);
}

export function syncSuppliedParts(w: World) {
  const t = playerTeam(w);
  for (const part of suppliedFor(w)) {
    const deal = w.player.suppliers[part];
    const s = deal ? w.suppliers.find((x) => x.id === deal.supplierId) : null;
    t.parts[part] = s ? supplierRel(s, t.tier, w.suppliers) : 20;
  }
}

// ——— Bloqueios ———
export function blockers(w: World): string[] {
  const out: string[] = [];
  const t = playerTeam(w);
  const race = currentRace(w);
  if (race !== null) out.push("Há uma corrida nesta semana. Dispute ou simule o fim de semana.");
  if (w.player.promotionOffer) out.push("Responda ao convite de promoção de categoria.");
  if (w.player.familyOffer) out.push("Responda ao convite para mudar de modalidade.");
  if (w.week === VOTE_WEEK && !w.rules.voted) out.push("Vote no regulamento da temporada.");
  if (w.player.dilemma) out.push("Há uma decisão esperando por você (dilema da semana).");
  // lesionado sem substituto: precisa escalar alguém antes de correr
  const seatsNow = seatsFor(t.tier);
  const inj = (t.injured || []).map((id) => w.drivers[id]).filter(Boolean);
  if (t.driverIds.length < seatsNow && !inj.length && w.phase === "season" && w.week !== 5) out.push(`Falta ${seatsNow - t.driverIds.length} piloto na escalação: contrate no Mercado ou escale alguém do banco.`);
  if (t.driverIds.length < seatsNow && inj.length) out.push(`${inj.map((d) => d.last).join(" e ")} ${inj.length > 1 ? "estão lesionados" : "está lesionado"}: escale um substituto na tela de Pilotos (Academy ou reserva).`);
  if (w.week === 5) {
    const seats = seatsNow;
    if (t.driverIds.length < seats && !inj.length) out.push(`Contrate ${seats - t.driverIds.length} piloto(s) antes da primeira etapa.`);
    const miss = suppliedFor(w).filter((p) => !w.player.suppliers[p]);
    if (miss.length) out.push(`Feche contrato de fornecimento: ${miss.map((p) => ({ engine: "motor", gearbox: "câmbio", clutch: "embreagem", fuel: "combustível" })[p]).join(", ")}.`);
  }
  return out;
}

export function currentRace(w: World): number | null {
  if (w.phase !== "season") return null;
  const i = w.calendar.findIndex((e) => e.week === w.week && !e.done);
  return i >= 0 ? i : null;
}

export function nextRace(w: World) {
  return w.calendar.find((e) => !e.done && e.week >= w.week) || null;
}

// ——— Avanço semanal ———
export function advanceWeek(w: World): string[] {
  const b = blockers(w);
  if (b.length) return b;
  const rng = rngFor(w, 1);
  const p = w.player;
  const mods = getMods(w);
  const team = playerTeam(w);
  const scale = cat(team.tier).budgetScale;

  weeklyInjuries(w);
  expireSponsorOffers(w);
  weeklyPersonality(w, rng);
  moraleWalkouts(w, rng);
  maybeDilemma(w, rng, { academyFree: p.academy.length < academyCapacity(w) });

  // desenvolvimento
  for (const dp of p.dev) {
    dp.weeksLeft -= 1;
    if (dp.weeksLeft <= 0) finishDev(w, dp, rng);
  }
  p.dev = p.dev.filter((d) => d.weeksLeft > 0);

  // obras
  for (const k of Object.keys(p.facilities) as FacilityKey[]) {
    const f = p.facilities[k];
    if (f.building) {
      f.building.weeksLeft -= 1;
      if (f.building.weeksLeft <= 0) {
        f.level = f.building.toLevel;
        f.building = undefined;
        pushNews(w, `${FACILITIES[k].name} chegou ao nível ${f.level}`, "good");
        if (k === "commercial") {
          genSponsorOffers(w, rng);
          if (f.level === 9) {
            genSponsorOffers(w, rng, { slot: "secundário", n: 2 });
            pushNews(w, "Comercial nível 9: 2 vagas extras de patrocínio", "good", "A estrutura comercial completa abre espaço para mais dois patrocinadores secundários. Há ofertas novas na mesa.");
          }
        }
      }
    }
  }

  // ciclo de 4 semanas: finanças, academy, IA
  if (w.week % 4 === 0) {
    monthly(w, rng);
  }

  // janela de transferências
  if (isWindow(w.week)) {
    aiFillSeats(w, rng, w.week === 5);
    if (w.week === 1) genSponsorOffers(w, rng);
  }

  // avança o calendário
  w.week += 1;
  if (w.week > 52) {
    w.week = 1;
    w.year += 1;
    newYear(w, rng);
  }
  if (w.week === 6) {
    w.phase = "season";
    applyRules(w);
    syncSuppliedParts(w);
    aiFillSeats(w, rng, true);
    pushNews(w, `Começa a temporada ${w.year} da ${cat(team.tier).name}`, "info", w.rules.active ? `Regra nova: ${w.rules.active.name}.` : undefined);
  }
  if (w.week === SEASON_END_WEEK) seasonEnd(w, rng);
  if (w.week === 47) openWindow(w, rng);
  if (p.money < -scale * 400 && w.week % 4 === 0) pushNews(w, "Caixa no vermelho", "bad", "Corte custos ou feche novos patrocínios. Dívida alta derruba a reputação.");
  bumpSeed(w);
  void mods;
  return [];
}

function monthly(w: World, rng: RNG) {
  ensureFreePool(w, rng);
  // vaga de patrocínio livre atrai propostas
  const free = freeSponsorSlots(w);
  for (const slot of ["principal", "secundário"] as const) {
    if (free[slot] > 0 && !w.player.sponsorOffers.some((o) => o.slot === slot) && rng.chance(0.75)) {
      genSponsorOffers(w, rng, { slot, n: rng.int(1, 2) });
      pushNews(w, `Proposta para a vaga ${slot === "principal" ? "de patrocinador principal" : "de patrocinador secundário"}`, "info", "Uma empresa viu espaço livre no carro e mandou uma oferta.");
    }
  }
  const p = w.player;
  const team = playerTeam(w);
  const mods = getMods(w);
  const scale = cat(team.tier).budgetScale;
  // receitas
  const spon = p.sponsors.reduce((a, s) => a + s.base / 13, 0);
  if (spon) addFinance(w, "Patrocínios (parcela)", spon);
  for (const s of p.sponsors) s.paid = (s.paid || 0) + s.base / 13;
  // custos
  // lesionados e banco continuam recebendo
  const sal = [...team.driverIds, ...(team.injured || []), ...(team.bench || [])].reduce((a, id) => a + (w.drivers[id]?.contract?.salary || 0) / 13, 0);
  if (sal) addFinance(w, "Salários dos pilotos", -sal * mods.costs);
  const rule = w.rules.active;
  const sup = (Object.entries(p.suppliers) as [SuppliedPart, { cost: number } | undefined][]).reduce(
    (a, [k, d]) => a + ((d?.cost || 0) / 13) * (rule?.costMult ?? 1) * (k === "engine" && rule?.singleEngine ? 0.7 : 1),
    0,
  );
  if (sup) addFinance(w, "Fornecedores", -sup * mods.costs);
  // manutenção: setores que rendem mais desempenho custam mais para manter
  const maint = ((Object.entries(p.facilities) as [FacilityKey, { level: number }][]).reduce((a, [k, f]) => a + facEff(f.level) * (FACILITIES[k]?.weight ?? 1), 0) * 2.4 + 6) * Math.pow(scale, 0.75);
  addFinance(w, "Operação e instalações", -maint * mods.costs);
  if (p.ownEngine) addFinance(w, "Programa de motor próprio", -ownEngineRunning(w) * mods.costs);
  if (p.academy.length) addFinance(w, "Academy", -p.academy.length * 1.5 * Math.pow(scale, 0.5) * mods.costs);

  // academy e evolução durante a temporada
  const acLvl = eff(w, "academy");
  for (const id of p.academy) {
    const d = w.drivers[id];
    if (d) grow(d, 0.035 * (1 + acLvl * 0.18) * mods.driverGrowth, rng);
  }
  const simLvl = eff(w, "simulator");
  for (const id of team.driverIds) {
    const d = w.drivers[id];
    if (d && d.age <= 27) grow(d, 0.01 * (1 + simLvl * 0.2) * mods.driverGrowth, rng);
  }

  // IA desenvolve
  if (w.phase === "season") {
    for (const t of Object.values(w.teams)) {
      if (t.isPlayer) continue;
      const k = rng.pick(["chassis", "suspension", "brakes", "electronics", "engine"] as PartKey[]);
      t.parts[k] = clamp(t.parts[k] + rng.range(-0.2, 1.4) * (0.5 + t.reputation / 100), 10, 99);
    }
  }
}

function grow(d: Driver, rate: number, rng: RNG) {
  const o = ovr(d);
  const room = d.potential - o;
  if (room <= 0) return;
  for (const k of SKILLS) {
    d.skills[k] = clamp(d.skills[k] + Math.max(0, rng.gauss(room * rate, room * rate * 0.6)), 10, 99);
  }
}

function newYear(w: World, rng: RNG) {
  w.phase = "preseason";
  // fornecedores evoluem de um ano para o outro
  const ev = evolveSuppliers(w, rng);
  if (ev.length) pushNews(w, "Fornecedores mudaram para a nova temporada", "info", ev.slice(0, 6).join("; ") + ".");
  // quem passou a temporada fora da especialidade pode virar polivalente
  for (const d of Object.values(w.drivers)) {
    const t = d.teamId ? w.teams[d.teamId] : null;
    if (!t || d.retired || !offDiscipline(d, t.tier) || d.season.points + d.stats.races === 0) continue;
    if (rng.chance(0.35)) {
      d.discipline = "poli";
      if (t.isPlayer) pushNews(w, `${d.first} ${d.last} virou polivalente`, "good", "Depois de uma temporada inteira fora da especialidade, ele se adaptou e agora rende igual em fórmula e endurance.");
    }
  }
  for (const t of Object.values(w.teams)) t.season = { points: 0, wins: 0, podiums: 0 };
  for (const d of Object.values(w.drivers)) d.season = { points: 0, wins: 0, podiums: 0, best: 0 };
  w.calendar = makeCalendar(rng, w.tracks, playerTeam(w).tier);
  genSponsorOffers(w, rng);
}

export function openWindow(w: World, rng: RNG) {
  const p = w.player;
  p.supplierHaggles = {};
  for (const d of Object.values(w.drivers)) {
    d.negotiationsLeft = 3;
    d.mood = 1;
    d.counters = undefined;
  }
  w.rules.proposals = rng.shuffle(RULE_POOL.slice()).slice(0, 4);
  w.rules.voted = undefined;
  w.rules.bribes = [];
  newScoutPool(w, rng);
  ensureFreePool(w, rng);
  p.sponsorOffers = [];
  genSponsorOffers(w, rng);
  pushNews(w, "Janela de negociações aberta", "info", "Até o fim de janeiro: contratos de pilotos, patrocínios e fornecedores para a próxima temporada.");
}

// ——— Regulamento ———
export function vote(w: World, proposalId: string) {
  if (!w.rules.proposals.some((x) => x.id === proposalId)) return null;
  const rng = rngFor(w, 9);
  const votes: Record<string, number> = {};
  for (const pr of w.rules.proposals) votes[pr.id] = 0;
  votes[proposalId] += 1.5; // seu voto
  const bribes = w.rules.bribes ?? [];
  const bought: string[] = [];
  const caught: string[] = [];
  // cada equipe da categoria vota; as que receberam seu representante podem ser convencidas
  for (const t of bribeTargets(w)) {
    const b = bribes.find((x) => x.teamId === t.id);
    if (b && rng.chance(bribeChance(t))) {
      votes[b.proposalId] += 1;
      bought.push(t.name);
    } else votes[rng.pick(w.rules.proposals).id] += 1;
  }
  bribes.forEach((b, i) => {
    if (rng.chance(bribeRisk(i + 1))) caught.push(b.teamId);
  });
  const win = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
  w.rules.voted = proposalId;
  w.rules.active = w.rules.proposals.find((x) => x.id === win)!;
  pushNews(w, `Regulamento aprovado: ${w.rules.active.name}`, win === proposalId ? "good" : "info", `${w.rules.active.desc} Placar: ${Object.entries(votes).map(([k, v]) => `${w.rules.proposals.find((x) => x.id === k)!.name} ${v}`).join(", ")}.`);
  if (bribes.length) pushNews(w, `Seus representantes convenceram ${bought.length} de ${bribes.length} equipes`, bought.length ? "good" : "bad", bought.length ? `Votaram como você queria: ${bought.join(", ")}.` : "Ninguém mudou o voto, e o dinheiro não volta.");
  if (caught.length) {
    const team = playerTeam(w);
    const fine = Math.round(bribes.filter((b) => caught.includes(b.teamId)).reduce((a, b) => a + b.cost, 0) * 1.5);
    addFinance(w, "Multa: compra de votos", -fine);
    team.reputation = clamp(team.reputation - 4 * caught.length, 0, 100);
    pushNews(w, "Escândalo: representante flagrado comprando voto", "bad", `A federação descobriu ${caught.length === 1 ? "o acordo com a " : "os acordos com "}${caught.map((id) => w.teams[id].name).join(", ")}. Multa de ${money(fine)} e a reputação da equipe caiu.`);
  }
  w.rules.bribes = [];
  return { winner: w.rules.active, votes, bought: bought.length, caught: caught.length };
}

function applyRules(w: World) {
  const r = w.rules.active;
  assignTyreBrands(w);
  if (r?.newEngines) {
    const added = addNewEngines(w, rngFor(w, 61));
    if (added.length) pushNews(w, `Novos fabricantes de motor: ${added.map((s) => s.name).join(" e ")}`, "info", "Mais baratos e atrás dos outros, mas com muito espaço para evoluir. Já aparecem em Carro e fornecedores.");
  }
  if (r?.tyreBrands && r.tyreBrands >= 2) {
    const mine = w.rules.tyreBrand?.[w.player.teamId] ?? 0;
    pushNews(w, `Sua equipe vai usar pneus ${BRAND_NAMES[mine]}`, "info", `Há ${r.tyreBrands} marcas no grid nesta temporada, e a durabilidade muda de uma para outra.`);
  }
  if (!w.rules.active && w.rules.proposals.length) {
    w.rules.active = w.rules.proposals[0];
  }
}

// ——— Desenvolvimento do carro ———
export const DEV_FOCUS = {
  seguro: { weeks: 3, gain: [1, 3] as [number, number], cost: 0.7 },
  equilibrado: { weeks: 5, gain: [1, 6] as [number, number], cost: 1 },
  agressivo: { weeks: 7, gain: [-2, 10] as [number, number], cost: 1.35 },
};
const DEV_FACILITY: Record<InHousePart | "engine", FacilityKey> = {
  chassis: "windTunnel",
  suspension: "factory",
  brakes: "factory",
  electronics: "simulator",
  engine: "engineering",
};
export type DevPart = InHousePart | "engine";

export function devQuote(w: World, part: DevPart, focus: keyof typeof DEV_FOCUS) {
  const t = playerTeam(w);
  const mods = getMods(w);
  const f = DEV_FOCUS[focus];
  // setor da peça + Desenvolvimento de Equipe (vale para todas)
  const lvl = eff(w, DEV_FACILITY[part]) + (part === "engine" ? 0 : (eff(w, "engineering") - 1) * 0.5);
  const fb = t.driverIds.map((id) => w.drivers[id]).filter(Boolean);
  const feedback = fb.length ? fb.reduce((a, d) => a + d.skills.feedback + (d.traits.includes("Engenheiro de Pista") ? 10 : 0), 0) / fb.length : 40;
  const bonus = (lvl - 1) * 0.7 + (feedback - 50) / 25;
  const diminishing = t.parts[part] > 80 ? 0.6 : t.parts[part] > 65 ? 0.8 : 1;
  const lo = Math.round((f.gain[0] + bonus * 0.5) * mods.devGain * diminishing * 10) / 10;
  const hi = Math.round((f.gain[1] + bonus) * mods.devGain * diminishing * 10) / 10;
  const cost = Math.round(cat(t.tier).budgetScale * 38 * f.cost * (1 + t.parts[part] / 120) * mods.devCost * (w.rules.active?.devCostMult ?? 1) * (part === "engine" ? 1.7 : 1));
  return { cost, weeks: f.weeks, gain: [lo, hi] as [number, number] };
}

export function devSlots(w: World) {
  const f = w.player.facilities.factory.level;
  return 1 + getMods(w).devLines + (f >= 5 ? 1 : 0) + (f >= 9 ? 1 : 0);
}

export function startDev(w: World, part: DevPart, focus: keyof typeof DEV_FOCUS) {
  const p = w.player;
  if (part === "engine" && !p.ownEngine) return "A equipe não fabrica motor: o motor vem do fornecedor.";
  if (p.dev.length >= devSlots(w)) return "Todas as linhas de desenvolvimento estão ocupadas. Melhore a Fábrica para ter mais.";
  if (p.dev.some((d) => d.part === part)) return "Já existe um projeto nessa peça.";
  const q = devQuote(w, part, focus);
  if (p.money < q.cost) return "Dinheiro insuficiente para o projeto.";
  addFinance(w, `Projeto: ${part}`, -q.cost);
  const dp: DevProject = { id: nid(w, "dev"), part, focus, weeksTotal: q.weeks, weeksLeft: q.weeks, cost: q.cost, expectedGain: q.gain };
  p.dev.push(dp);
  return null;
}

function finishDev(w: World, dp: DevProject, rng: RNG) {
  const t = playerTeam(w);
  const g = Math.round(rng.range(dp.expectedGain[0], dp.expectedGain[1]) * 10) / 10;
  t.parts[dp.part] = clamp(Math.round((t.parts[dp.part] + g) * 10) / 10, 5, 99);
  // motor próprio: cada projeto também mexe na confiabilidade (projeto agressivo arrisca mais)
  if (dp.part === "engine" && w.player.ownEngine) {
    const dr = dp.focus === "seguro" ? rng.range(2, 5) : dp.focus === "agressivo" ? rng.range(-3, 4) : rng.range(0, 4);
    w.player.ownEngine.reliability = clamp(Math.round((w.player.ownEngine.reliability + dr) * 10) / 10, 30, 97);
  }
  const label = { chassis: "chassi", suspension: "suspensão", brakes: "freios", electronics: "eletrônica", engine: "motor" }[dp.part];
  pushNews(w, g >= 0 ? `Atualização de ${label}: +${g}` : `Projeto de ${label} falhou: ${g}`, g >= 0 ? "good" : "bad");
}

// ——— Instalações ———
export function facilityQuote(w: World, k: FacilityKey) {
  const f = w.player.facilities[k];
  const t = playerTeam(w);
  const mods = getMods(w);
  const L = f.level;
  // Fibonacci: cada nível custa e demora como a soma dos dois anteriores; setores de desempenho custam mais
  const cost = Math.round(70 * FACILITIES[k].weight * fib(L + 1) * Math.pow(cat(t.tier).budgetScale, 0.6) * mods.facilityCost);
  const weeks = Math.max(2, Math.round((2 + fib(L + 1) * 0.55) * mods.facilityTime));
  return { cost, weeks, max: L >= FACILITY_MAX };
}

export function upgradeFacility(w: World, k: FacilityKey) {
  const f = w.player.facilities[k];
  const q = facilityQuote(w, k);
  if (q.max) return "Nível máximo.";
  if (f.building) return "Já existe uma obra em andamento aqui.";
  if (w.player.money < q.cost) return "Dinheiro insuficiente.";
  addFinance(w, `Obra: ${FACILITIES[k].name}`, -q.cost);
  f.building = { toLevel: f.level + 1, weeksLeft: q.weeks };
  return null;
}

// ——— Academy ———
export function academyCapacity(w: World) {
  return Math.round(eff(w, "academy") * 2);
}

export function scoutWidth(w: World) {
  return Math.max(3, Math.round(32 - eff(w, "scouting") * 5 - getMods(w).scouting * 4));
}

export function newScoutPool(w: World, rng: RNG) {
  const p = w.player;
  // remove os antigos não contratados
  for (const id of p.scoutPool) {
    const d = w.drivers[id];
    if (d && !d.academy && !d.teamId) delete w.drivers[id];
  }
  p.scoutPool = [];
  const n = 4 + Math.round(eff(w, "scouting"));
  const width = scoutWidth(w);
  const mods = getMods(w);
  for (let i = 0; i < n; i++) {
    const d = makeDriver(w, rng, 10, { young: true, level: rng.range(22, 38) });
    d.potential = clamp(d.potential + (mods.scouting > 0 ? 4 : 0), ovr(d), 97);
    const lo = clamp(d.potential - rng.int(0, width), ovr(d), 99);
    d.scoutLo = lo;
    d.scoutHi = clamp(lo + width, lo, 99);
    w.drivers[d.id] = d;
    p.scoutPool.push(d.id);
  }
}

export function signYouth(w: World, id: string) {
  const p = w.player;
  if (p.academy.length >= academyCapacity(w)) return "Academy cheia. Amplie a Academy para abrir vagas.";
  const d = w.drivers[id];
  const cost = youthCost(w, d);
  if (p.money < cost) return "Dinheiro insuficiente.";
  addFinance(w, `Academy: ${d.first} ${d.last}`, -cost);
  d.academy = true;
  p.academy.push(id);
  p.scoutPool = p.scoutPool.filter((x) => x !== id);
  pushNews(w, `${d.first} ${d.last} (${d.age} anos) entra para a Academy`, "good");
  return null;
}

export function youthCost(w: World, d: Driver) {
  return Math.round((8 + (d.scoutHi - 40) * 0.5) * Math.pow(cat(playerTeam(w).tier).budgetScale, 0.5));
}

export function releaseYouth(w: World, id: string) {
  const d = w.drivers[id];
  w.player.academy = w.player.academy.filter((x) => x !== id);
  if (d) d.academy = false;
}

// ——— Resultado de corrida ———
export function applyRace(w: World, st: RaceState) {
  const p0 = w.player;
  delete p0.weekend; // treinos e acerto valem só para esta etapa
  for (const inj of st.injuries || []) applyInjury(w, inj.driverId, inj.weeks, inj.what);
  const ev = w.calendar[st.eventIndex];
  const rows = raceRows(w, st);
  const p = w.player;
  const team = playerTeam(w);
  const mods = getMods(w);
  const scale = cat(team.tier).budgetScale;
  ev.done = true;
  ev.result = rows;
  ev.pole = st.quali[0]?.driverId;
  ev.fastest = st.fastest?.driverId;
  ev.wet = st.wet;
  if (ev.pole && w.drivers[ev.pole]) w.drivers[ev.pole].stats.poles += 1;

  // a relação entre os companheiros melhora aos poucos a cada corrida
  if (w.player.relations) for (const k of Object.keys(w.player.relations)) w.player.relations[k] = Math.min(75, w.player.relations[k] + 2);
  let finishedBoth = 0;
  // no endurance só a classe do jogador conta aqui; as outras classes são simuladas no fim da temporada
  const counted = rows.filter((r) => r.cls == null || r.cls === team.tier);
  for (const r of counted) {
    const t = w.teams[r.teamId];
    const crew = (r.crew || [r.driverId]).map((id) => w.drivers[id]).filter(Boolean);
    const d = w.drivers[r.driverId];
    t.season.points += r.points;
    if (r.pos === 1) t.season.wins += 1;
    if (r.pos >= 1 && r.pos <= 3) t.season.podiums += 1;
    for (const m of crew) {
      m.stats.races += 1;
      m.stats.points += r.points;
      m.season.points += r.points;
      if (r.pos === 1) {
        m.stats.wins += 1;
        m.season.wins += 1;
        if (st.wet) m.stats.wetWins += 1;
      }
      if (r.pos >= 1 && r.pos <= 3) {
        m.stats.podiums += 1;
        m.season.podiums += 1;
      }
      if (r.pos && (!m.season.best || r.pos < m.season.best)) m.season.best = r.pos;
    }
    if (t.isPlayer) {
      if (r.pos) finishedBoth += r.crew ? 2 : 1;
      // prêmio
      if (r.pos && r.pos <= 10) addFinance(w, `Premiação ${ordinal(r.pos)} lugar`, RACE_PRIZE[r.pos - 1] * scale * mods.prize * (r.crew ? 2.6 : 1));
      // bônus contratuais
      for (const m of crew) {
        const c = m.contract;
        if (!c) continue;
        if (r.pos === 1 && c.winBonus) addFinance(w, `Bônus de vitória: ${m.last}`, -c.winBonus);
        if (r.pos >= 1 && r.pos <= 3 && c.podiumBonus) addFinance(w, `Bônus de pódio: ${m.last}`, -c.podiumBonus);
        if (r.points && c.pointsBonus) addFinance(w, `Bônus por pontos: ${m.last}`, -c.pointsBonus * r.points);
        if (c.pays) addFinance(w, `Piloto pagante: ${m.last}`, c.pays);
      }
      // patrocínio
      for (const s of p.sponsors) {
        for (const o of s.objectives) {
          if ((o.kind === "win" && r.pos === 1) || (o.kind === "podium" && r.pos >= 1 && r.pos <= 3)) {
            const sp = w.sponsors.find((x) => x.id === s.sponsorId)!;
            addFinance(w, `Bônus ${sp.name}`, o.bonus);
            s.earned += o.bonus;
          }
        }
      }
      // moral
      const expectedPos = 10 - (team.reputation / 12);
      const delta = r.pos ? (expectedPos - r.pos) * 1.2 : -6;
      for (const m of crew) m.morale = clamp(Math.round(m.morale + delta + mods.morale * 0.2), 5, 100);
    }
    void d;
  }
  if (finishedBoth === 2) {
    for (const s of p.sponsors)
      for (const o of s.objectives)
        if (o.kind === "finishBoth") {
          addFinance(w, `Bônus ${w.sponsors.find((x) => x.id === s.sponsorId)!.name}`, o.bonus);
          s.earned += o.bonus;
        }
  }
  sponsorPatience(w, team, counted.filter((r) => r.teamId === team.id), finishedBoth, st.eventIndex, rngFor(w, 300 + st.eventIndex));
  undoPaySwap(w); // o titular volta depois da corrida
  w.player.raceMods = undefined; // efeitos de dilemas valem só para esta corrida
  const win = counted.find((r) => r.pos === 1) || counted[0];
  const wd = w.drivers[win.driverId];
  const track = w.tracks.find((t) => t.id === ev.trackId)!;
  const mine = counted.filter((r) => r.teamId === team.id);
  // comemoração no painel: vitória ou pódio da equipe
  {
    const top = mine.filter((r) => r.pos >= 1).sort((a, b) => a.pos - b.pos)[0];
    if (top && top.pos <= 3) {
      const who = (top.crew || [top.driverId]).map((id) => w.drivers[id]).filter(Boolean);
      const names = who.map((d) => `${d.first} ${d.last}`).join(", ");
      const where = w.tracks.find((t) => t.id === ev.trackId)!.country;
      const double = mine.filter((r) => r.pos >= 1 && r.pos <= 2).length === 2;
      p0.celebrations = (p0.celebrations || []).filter((c) => c.kind !== "win" && c.kind !== "podium");
      p0.celebrations.push({
        id: `c${w.year}-${ev.round}`,
        kind: top.pos === 1 ? "win" : "podium",
        title: top.pos === 1 ? (double ? `Dobradinha em ${where}!` : `Vitória em ${where}!`) : `Pódio em ${where}`,
        body: top.pos === 1 ? `${names} ${who.length > 1 ? "vencem" : "vence"} a etapa ${ev.round}.` : `${names} termina${who.length > 1 ? "m" : ""} em ${top.pos}º na etapa ${ev.round}.`,
        driverIds: who.map((d) => d.id),
        year: w.year,
      });
    }
  }
  const best = mine.filter((r) => r.pos).sort((a, b) => a.pos - b.pos)[0];
  const crewName = (r: typeof win) => (r.crew ? r.crew.map((id) => w.drivers[id]?.last).join("/") : `${w.drivers[r.driverId].first} ${w.drivers[r.driverId].last}`);
  pushNews(
    w,
    `${track.country}: vitória de ${win.crew ? crewName(win) : `${wd.first} ${wd.last}`}`,
    best && best.pos <= 3 ? "good" : best ? "info" : "bad",
    mine.map((r) => `${r.crew ? crewName(r) : w.drivers[r.driverId].last}: ${r.pos ? ordinal(r.pos) : "abandono (" + r.dnf + ")"}`).join(" · "),
  );
  return rows;
}

export function ordinal(n: number) {
  return `${n}º`;
}

// ——— Classificações ———
export function driverStandings(w: World, tier: number) {
  return Object.values(w.drivers)
    .filter((d) => d.teamId && w.teams[d.teamId]?.tier === tier)
    .sort((a, b) => b.season.points - a.season.points || b.season.wins - a.season.wins || b.season.podiums - a.season.podiums);
}
export function teamStandings(w: World, tier: number) {
  return Object.values(w.teams)
    .filter((t) => t.tier === tier)
    .sort((a, b) => b.season.points - a.season.points || b.season.wins - a.season.wins);
}

// ——— Fim de temporada ———
function simulateOtherTiers(w: World, rng: RNG) {
  const pt = playerTeam(w).tier;
  const racedWith = new Set([pt, ...(cat(pt).companions || [])]);
  for (let tier = 1; tier <= 20; tier++) {
    if (tier === pt) continue;
    void racedWith;
    const teams = Object.values(w.teams).filter((t) => t.tier === tier);
    const entries: { d: Driver; crew: Driver[]; t: Team; s: number }[] = [];
    for (const t of teams) {
      const car = Object.values(t.parts).reduce((a, b) => a + b, 0) / 8;
      const ds = t.driverIds.map((id) => w.drivers[id]).filter(Boolean);
      if (isEndurance(tier)) {
        if (ds.length) entries.push({ d: ds[0], crew: ds, t, s: car * 0.55 + (ds.reduce((a, d) => a + driverNorm(d, tier, false), 0) / ds.length) * 0.45 });
      } else for (const d of ds) entries.push({ d, crew: [d], t, s: car * 0.55 + driverNorm(d, tier, false) * 0.45 });
    }
    const rounds = isEndurance(tier) ? ENDURANCE_WEEKS.length : 12;
    for (let r = 0; r < rounds; r++) {
      const res = entries
        .map((e) => ({ e, v: e.s + rng.gauss(0, 7) - (rng.chance(0.07) ? 100 : 0) }))
        .sort((a, b) => b.v - a.v);
      res.forEach((x, i) => {
        const pts = x.v < -20 ? 0 : POINTS[i] || 0;
        x.e.t.season.points += pts;
        if (i === 0 && x.v > -20) x.e.t.season.wins += 1;
        for (const d of x.e.crew) {
          d.season.points += pts;
          d.stats.points += pts;
          d.stats.races += 1;
          if (i === 0 && x.v > -20) {
            d.stats.wins += 1;
            d.season.wins += 1;
          }
          if (i < 3 && x.v > -20) {
            d.stats.podiums += 1;
            d.season.podiums += 1;
          }
        }
      });
    }
  }
}

function seasonEnd(w: World, rng: RNG) {
  const p = w.player;
  const team = playerTeam(w);
  const mods = getMods(w);
  const scale = cat(team.tier).budgetScale;
  w.phase = "offseason";
  simulateOtherTiers(w, rng);

  for (let tier = 1; tier <= 20; tier++) {
    const ds = driverStandings(w, tier);
    const ts = teamStandings(w, tier);
    if (ds[0]) {
      ds[0].stats.titles += 1;
      w.champions.unshift({ year: w.year, tier, driver: `${ds[0].first} ${ds[0].last}`, team: ts[0]?.name || "" });
    }
    ts.forEach((t, i) => {
      t.history.unshift({ year: w.year, tier, pos: i + 1 });
      const gain = (5.5 - (i + 1)) * 1.1 * (t.isPlayer ? mods.reputationGain : 1);
      t.reputation = clamp(Math.round(t.reputation + gain), 1, 99);
    });
    ds.forEach((d, i) => {
      d.reputation = clamp(Math.round(d.reputation + (6 - i) * 0.7), 1, 99);
    });
  }

  const ts = teamStandings(w, team.tier);
  const pos = ts.findIndex((t) => t.id === team.id) + 1;
  addFinance(w, `Premiação do campeonato (${ordinal(pos)})`, (CHAMP_PRIZE[pos - 1] ?? 80) * scale * mods.prize);
  for (const s of p.sponsors) {
    for (const o of s.objectives) {
      const sp = w.sponsors.find((x) => x.id === s.sponsorId)!;
      if (o.kind === "champPos" && pos <= o.target) {
        addFinance(w, `Meta cumprida: ${sp.name}`, o.bonus);
        s.earned += o.bonus;
      }
      if (o.kind === "points" && team.season.points >= o.target) {
        addFinance(w, `Meta cumprida: ${sp.name}`, o.bonus);
        s.earned += o.bonus;
      }
    }
  }
  const champ = driverStandings(w, team.tier)[0];
  {
    const driverTitle = champ && (champ.teamId === team.id || (team.injured || []).includes(champ.id));
    const teamTitle = pos === 1;
    const cn = cat(team.tier).name;
    if (driverTitle) p.celebrations = [...(p.celebrations || []), { id: `t${w.year}-d`, kind: "driverTitle", title: `${champ.first} ${champ.last} é campeão!`, body: `Título de pilotos da ${cn} ${w.year} com ${champ.season.points} pontos e ${champ.season.wins} vitórias.`, driverIds: [champ.id], year: w.year }];
    if (teamTitle) p.celebrations = [...(p.celebrations || []), { id: `t${w.year}-t`, kind: "teamTitle", title: `${team.name} campeã de equipes!`, body: `Título de construtores da ${cn} ${w.year} com ${team.season.points} pontos.`, year: w.year }];
    if (driverTitle) champ.morale = clamp(champ.morale + 10, 5, 100);
  }
  pushNews(w, `Temporada encerrada: ${team.name} termina em ${ordinal(pos)}`, pos <= 3 ? "good" : "info", champ ? `Campeão de pilotos: ${champ.first} ${champ.last}.` : undefined);
  if (pos <= 3 && team.tier !== topTier(team.tier)) {
    p.promotionOffer = team.tier - 1;
    pushNews(w, `Convite para a ${cat(team.tier - 1).name}!`, "good", "Você pode subir ou ficar mais um ano na categoria atual.");
  }
  // convite para mudar de modalidade (fórmula ↔ endurance), por reputação
  const e = Math.min(10, eqTier(team.tier) + 1);
  const target = isEndurance(team.tier) ? e : e + 10;
  // saves antigos não têm a outra modalidade no mundo: sem convite
  const worldHas = Object.values(w.teams).some((t) => t.tier === target) && (target <= 10 || w.tracks.some((t) => t.kind === "endurance"));
  if (team.reputation >= 30 && !p.promotionOffer && worldHas) {
    p.familyOffer = target;
    pushNews(w, `Convite da ${cat(target).name}`, "info", isEndurance(team.tier) ? "Uma vaga nos monopostos está aberta para a sua equipe." : "Organizadores do endurance querem a sua equipe: 3 pilotos por carro e provas de várias horas.");
  }
  p.seasonsPlayed += 1;

  evolveDrivers(w, rng);
  expireContracts(w);

  // carros: nova temporada, regressão à média
  for (const t of Object.values(w.teams)) {
    for (const k of Object.keys(t.parts) as PartKey[]) {
      if (t.isPlayer && suppliedFor(w).includes(k as SuppliedPart)) continue;
      const target = t.isPlayer ? 46 : 38 + t.reputation * 0.28 + rng.gauss(0, 6);
      t.parts[k] = clamp(Math.round((t.parts[k] * 0.78 + target * 0.22) * 10) / 10, 10, 99);
    }
  }
}

function evolveDrivers(w: World, rng: RNG) {
  const mods = getMods(w);
  const playerIds = new Set(playerTeam(w).driverIds);
  const retiredByTier: Record<number, number> = {};
  for (const d of Object.values(w.drivers)) {
    if (d.retired) continue;
    d.age += 1;
    const o = ovr(d);
    let change: number;
    if (d.age <= 21) change = (d.potential - o) * rng.range(0.15, 0.35);
    else if (d.age <= 25) change = (d.potential - o) * rng.range(0.1, 0.3);
    else if (d.age <= 30) change = rng.range(-0.5, 1.5);
    else if (d.age <= 34) change = rng.range(-1.5, 0.5);
    else change = rng.range(-3.5, -0.5);
    if (playerIds.has(d.id) && change > 0) change *= mods.driverGrowth;
    for (const k of SKILLS) d.skills[k] = clamp(Math.round(d.skills[k] + change + rng.gauss(0, 0.8)), 10, 99);
    // habilidades adquiridas
    if (d.stats.wetWins >= 2 && !d.traits.includes("Rei da Chuva") && rng.chance(0.4)) d.traits.push("Rei da Chuva");
    if (d.season.wins >= 3 && !d.traits.includes("Predador") && rng.chance(0.3)) d.traits.push("Predador");
    if (d.stats.poles >= 5 && !d.traits.includes("Volta Mágica") && rng.chance(0.25)) d.traits.push("Volta Mágica");
    if (d.age >= 29 && d.skills.consistency >= 75 && !d.traits.includes("Cabeça Fria") && rng.chance(0.12)) d.traits.push("Cabeça Fria");
    if (d.stats.titles >= 2 && !d.traits.includes("Queridinho da Mídia") && rng.chance(0.35)) d.traits.push("Queridinho da Mídia");
    if (d.traits.length > 4) d.traits = d.traits.slice(0, 4);
    // aposentadoria
    const tierNow = d.teamId ? w.teams[d.teamId]?.tier ?? 10 : 10;
    if (!d.academy && ((d.age >= 36 && rng.chance((d.age - 34) * 0.12)) || d.age >= 46 || (d.age >= 27 && !d.teamId && rng.chance(0.25)))) {
      if (d.id && playerIds.has(d.id) && d.contract && d.contract.untilYear > w.year) continue;
      d.retired = true;
      retiredByTier[tierNow] = (retiredByTier[tierNow] || 0) + 1;
      if (d.teamId) {
        const t = w.teams[d.teamId];
        t.driverIds = t.driverIds.filter((x) => x !== d.id);
        if (t.isPlayer) pushNews(w, `${d.first} ${d.last} anuncia aposentadoria`, "info");
        d.teamId = null;
        d.contract = null;
      }
    }
  }
  // novos talentos entram pela base
  const total = Object.values(retiredByTier).reduce((a, b) => a + b, 0);
  for (let i = 0; i < total + 6; i++) {
    const tier = rng.pick([10, 10, 9, 9, 8, 7, 6, 5, 4, 3, 20, 20, 20, 19, 19, 18, 17, 16, 15]);
    const d = makeDriver(w, rng, tier, { age: rng.int(16, 21) });
    w.drivers[d.id] = d;
  }
  // limpa aposentados antigos que não interessam mais (mantém tamanho do save)
  for (const d of Object.values(w.drivers)) {
    if (d.retired && d.stats.titles === 0 && d.stats.wins < 3) delete w.drivers[d.id];
  }
}

function expireContracts(w: World) {
  const team = playerTeam(w);
  for (const d of Object.values(w.drivers)) {
    if (d.contract && d.contract.untilYear <= w.year && d.teamId) {
      const t = w.teams[d.teamId];
      if (t?.isPlayer) pushNews(w, `Contrato de ${d.first} ${d.last} terminou`, "bad", "Ele agora é agente livre. Negocie na janela se quiser mantê-lo.");
      if (t) {
        t.driverIds = t.driverIds.filter((x) => x !== d.id);
        t.injured = (t.injured || []).filter((x) => x !== d.id);
        t.bench = (t.bench || []).filter((x) => x !== d.id);
      }
      if (d.contract.fromAcademy && t?.isPlayer) {
        d.academy = true;
        w.player.academy.push(d.id);
      }
      d.teamId = null;
      d.contract = null;
    }
  }
  const p = w.player;
  const keep = p.sponsors.filter((s) => s.untilYear > w.year);
  for (const s of p.sponsors.filter((s) => s.untilYear <= w.year)) pushNews(w, `Fim do contrato com ${w.sponsors.find((x) => x.id === s.sponsorId)!.name}`, "info");
  p.sponsors = keep.map((s) => ({ ...s, earned: 0 }));
  for (const k of suppliedFor(w)) {
    const d = p.suppliers[k];
    if (d && d.untilYear <= w.year) {
      pushNews(w, `Contrato de ${({ engine: "motor", gearbox: "câmbio", clutch: "embreagem", fuel: "combustível" })[k]} terminou`, "bad", "Feche um novo fornecedor na janela.");
      delete p.suppliers[k];
    }
  }
  void team;
}

// ——— Promoção ———
export function answerPromotion(w: World, accept: boolean) {
  const p = w.player;
  const target = p.promotionOffer;
  p.promotionOffer = null;
  if (!target || !accept) {
    pushNews(w, "Convite recusado. A equipe segue na categoria atual.", "info");
    return;
  }
  const team = playerTeam(w);
  const old = team.tier;
  const upper = teamStandings(w, target).slice(-1)[0];
  if (upper) upper.tier = old;
  team.tier = target;
  team.reputation = clamp(team.reputation + 8, 1, 99);
  // carro precisa se adaptar ao novo nível
  for (const k of IN_HOUSE) team.parts[k] = clamp(Math.round(team.parts[k] * 0.82), 10, 99);
  if (p.ownEngine) team.parts.engine = clamp(Math.round(team.parts.engine * 0.82), 10, 99);
  // fornecedores fora da faixa caem
  for (const k of SUPPLIED) {
    const d = p.suppliers[k];
    const s = d && w.suppliers.find((x) => x.id === d.supplierId);
    if (s && !supplierFits(s, target)) {
      delete p.suppliers[k];
      pushNews(w, `${s.name} não atende a nova categoria`, "bad", "Escolha outro fornecedor na janela.");
    }
  }
  syncSuppliedParts(w);
  pushNews(w, `${team.name} sobe para a ${cat(target).name}!`, "good", upper ? `${upper.name} faz o caminho inverso.` : undefined);
}

export function hint(w: World) {
  const t = playerTeam(w);
  return `${cat(t.tier).name} · ${t.driverIds.length}/${seatsFor(t.tier)} pilotos · ${money(w.player.money)}`;
}

export { TRAITS };

export function initWorld(w: World) {
  w.saveFormat = SAVE_VERSION;
  const rng = rngFor(w, 77);
  openWindow(w, rng);
  w.news = [];
  pushNews(w, `Bem-vindo, ${w.player.manager}`, "info", `A janela de negociações está aberta. Contrate ${seatsFor(playerTeam(w).tier) === 3 ? "três pilotos para o carro" : "dois pilotos"}, feche os quatro fornecedores e busque patrocinadores antes da primeira etapa, em fevereiro.`);
  return w;
}

// ——— Mudança de modalidade ———
export function answerFamily(w: World, accept: boolean) {
  const p = w.player;
  const target = p.familyOffer;
  p.familyOffer = null;
  if (!target || !accept) {
    if (target) pushNews(w, "Convite de mudança de modalidade recusado.", "info");
    return;
  }
  const team = playerTeam(w);
  const old = team.tier;
  const swap = teamStandings(w, target).slice(-1)[0];
  if (swap) {
    swap.tier = old;
    // ajusta o número de pilotos da equipe que trocou de lugar
    while (swap.driverIds.length > seatsFor(old)) {
      const id = swap.driverIds.pop()!;
      const d = w.drivers[id];
      if (d) {
        d.teamId = null;
        d.contract = null;
      }
    }
  }
  team.tier = target;
  for (const k of IN_HOUSE) team.parts[k] = clamp(Math.round(team.parts[k] * 0.85), 10, 99);
  // fórmula usa 2 pilotos: libera o de menor nível sem custo
  while (team.driverIds.length > seatsFor(target)) {
    const worst = team.driverIds.map((id) => w.drivers[id]).sort((a, b) => ovr(a) - ovr(b))[0];
    team.driverIds = team.driverIds.filter((x) => x !== worst.id);
    worst.teamId = null;
    worst.contract = null;
    pushNews(w, `${worst.first} ${worst.last} deixa a equipe em comum acordo`, "info", "Os monopostos só têm dois carros.");
  }
  for (const k of SUPPLIED) {
    const d = p.suppliers[k];
    const s = d && w.suppliers.find((x) => x.id === d.supplierId);
    if (s && !supplierFits(s, target)) delete p.suppliers[k];
  }
  syncSuppliedParts(w);
  pushNews(
    w,
    `${team.name} agora disputa a ${cat(target).name}!`,
    "good",
    familyOf(target) === "endurance" ? "Contrate o terceiro piloto na janela. Cada carro tem 3 pilotos que se revezam." : "Monopostos: dois carros, um piloto em cada.",
  );
  void baseTier;
}

// ——— conversa com a imprensa depois da corrida ———
/** Elogiar ou criticar o piloto em público: mexe na moral e na reputação dele. */
export function pressTalk(w: World, driverId: string, kind: "praise" | "criticize", result: { pos: number; dnf?: string; gained: number }): string {
  const d = w.drivers[driverId];
  if (!d) return "";
  const good = !result.dnf && (result.pos <= 3 || result.gained >= 3);
  const bad = !!result.dnf || result.gained <= -3;
  if (kind === "praise") {
    const m = good ? 7 : bad ? 2 : 4;
    const r = good ? 2 : bad ? 0 : 1;
    d.morale = clamp(d.morale + m, 5, 100);
    d.reputation = clamp(d.reputation + r, 1, 99);
    pushNews(w, `Chefe elogia ${d.first} ${d.last}`, "good", bad ? "A imprensa estranhou os elogios depois de um fim de semana ruim." : "Declarações na zona mista repercutem bem.");
    return `${d.last}: moral +${m}${r ? `, reputação +${r}` : ""}.`;
  }
  const calm = d.traits.includes("Cabeça Fria");
  const m = (good ? 12 : bad ? 4 : 7) * (calm ? 0.5 : 1);
  d.morale = clamp(Math.round(d.morale - m), 5, 100);
  d.reputation = clamp(d.reputation - 1, 1, 99);
  pushNews(w, `Chefe critica ${d.first} ${d.last} em público`, "bad", good ? `${d.last} não engoliu: tinha feito uma boa corrida.` : "A cobrança pública pesa no ambiente da equipe.");
  return `${d.last}: moral −${Math.round(m)}, reputação −1. Moral baixa aumenta erros e batidas.`;
}

/** Ajusta saves antigos ao carregar: especialidade dos pilotos e mercado de agentes livres. */
export function upgradeWorld(w: World) {
  let changed = false;
  // formato 3: instalações vão até o nível 10 (o antigo nível N vira 2N-1, mesmo efeito),
  // novo setor Desenvolvimento de Equipe e fornecedores rebalanceados (desempenho × confiabilidade)
  if ((w.saveFormat ?? 0) < 3) {
    for (const f of Object.values(w.player.facilities)) {
      f.level = Math.min(FACILITY_MAX, f.level * 2 - 1);
      if (f.building) f.building.toLevel = Math.min(FACILITY_MAX, f.building.toLevel * 2 - 1);
    }
    if (!w.player.facilities.engineering) w.player.facilities.engineering = { level: 1 };
    for (const s of w.suppliers) balanceSupplier(s);
    syncSuppliedParts(w);
    changed = true;
  }
  for (const d of Object.values(w.drivers)) {
    if (d.discipline) continue;
    const t = d.teamId ? w.teams[d.teamId] : null;
    const n = Number(String(d.id).replace(/\D/g, "")) || 1;
    d.discipline = rollDiscipline(new RNG((w.seed ^ (n * 2654435761)) >>> 0), t ? t.tier : 10);
    // quem já está numa equipe não fica fora da especialidade de repente
    if (t && offDiscipline(d, t.tier)) d.discipline = "poli";
    changed = true;
  }
  if (fillEnduranceGrids(w, rngFor(w, 71)) > 0) changed = true;
  // pilotos pagantes entre os agentes livres (saves antigos)
  if (!Object.values(w.drivers).some((d) => d.wealth !== undefined)) {
    const r = rngFor(w, 81);
    // só entre os mais fracos da faixa de cada categoria
    for (const d of Object.values(w.drivers)) {
      const fam = familyOf(playerTeam(w).tier);
      const c = cat(preferredTier(d, fam));
      const weak = ovr(d) <= c.driverLevel[0] + (c.driverLevel[1] - c.driverLevel[0]) * 0.5;
      d.wealth = !d.teamId && !d.academy && weak && !d.traits.includes("Superstar") && r.chance(0.16) ? Math.round(r.range(0.6, 1.6) * 100) / 100 : 0;
    }
    changed = true;
  }
  if (ensureFreePool(w, rngFor(w, 77)) > 0) changed = true;
  if (fixDuplicateNames(w, rngFor(w, 91)) > 0) changed = true;
  if (w.saveFormat !== SAVE_VERSION) {
    w.saveFormat = SAVE_VERSION;
    changed = true;
  }
  // contratos antigos ganham tolerância e o histórico de parcelas
  for (const s of w.player.sponsors) {
    if (s.tolerance == null) {
      const sp = w.sponsors.find((x) => x.id === s.sponsorId);
      s.tolerance = (sp?.prestige ?? 0) >= 55 || s.slot === "principal" ? 3 : 5;
      s.misses = 0;
      s.paid = s.paid ?? 0;
      changed = true;
    }
  }
  // ofertas de patrocínio antigas ganham prazo (antes nunca venciam)
  for (const o of w.player.sponsorOffers) if (o.weeksLeft == null) { o.weeksLeft = 4; changed = true; }
  // empresas novas no mercado de patrocínio
  const have = new Set(w.sponsors.map((s) => s.name));
  const r = rngFor(w, 93);
  for (const [name, industry, prestige] of SPONSOR_DEF) {
    if (have.has(name)) continue;
    w.sponsors.push({ id: nid(w, "p"), name, industry, prestige, color: r.pick(PALETTE), logo: { shape: r.pick(["shield", "circle", "chevron", "diamond", "hex", "wing", "bolt", "stripe"] as const), seed: r.int(1, 2 ** 30), mono: name.split(" ").map((s) => s[0]).join("").slice(0, 3) } });
    changed = true;
  }
  return changed;
}

/** Personalidades fortes na equipe do jogador: superstar (patrocínio e noitada) e encrenqueiro. */
function weeklyPersonality(w: World, rng: RNG) {
  const team = playerTeam(w);
  const scale = cat(team.tier).budgetScale;
  const ids = [...team.driverIds, ...(team.bench || [])];
  for (const id of ids) {
    const d = w.drivers[id];
    if (!d) continue;
    const name = `${d.first} ${d.last}`;
    if (d.traits.includes("Superstar")) {
      // traz patrocínio: empresas procuram a equipe por causa dele
      if (rng.chance(0.06)) {
        genSponsorOffers(w, rng, { slot: "secundário", n: 1 });
        pushNews(w, `Marca quer ${d.last} no carro`, "good", `A fama de ${name} trouxe uma nova proposta de patrocínio. Veja em Patrocínios.`);
      }
      if (rng.chance(0.07)) {
        d.morale = clamp(d.morale - rng.int(6, 12), 0, 100);
        const missed = rng.chance(0.35);
        if (missed) addFinance(w, `Multa: ${d.last} faltou a evento de patrocinador`, -Math.round(scale * rng.range(4, 9)));
        team.reputation = clamp(team.reputation - (missed ? 1 : 0), 0, 100);
        d.reputation = clamp(d.reputation + 1, 0, 99);
        pushNews(
          w,
          missed ? `${d.last} perde evento do patrocinador após noitada` : `${d.last} flagrado na balada`,
          "bad",
          missed ? `${name} não apareceu na ação comercial depois de uma noite longa. A equipe pagou multa contratual e a moral dele caiu.` : `Fotos de ${name} saindo de uma festa às 5 da manhã. A moral e o foco caíram; com moral baixa ele erra mais na pista.`,
        );
      }
    }
    if (d.traits.includes("Encrenqueiro") && rng.chance(0.06)) {
      const mate = team.driverIds.find((x) => x !== id);
      const kind = rng.pick(mate ? ["mate", "press", "fine"] : ["press", "fine"]);
      if (kind === "mate" && mate) {
        bumpRelation(w, id, mate, -rng.int(10, 18));
        d.morale = clamp(d.morale - 4, 0, 100);
        pushNews(w, `${d.last} bate boca com ${w.drivers[mate]?.last}`, "bad", `Discussão feia no motorhome. A relação entre os dois piorou: ordens de equipe ficam mais difíceis e o risco de toque entre eles aumenta.`);
      } else if (kind === "press") {
        team.reputation = clamp(team.reputation - 2, 0, 100);
        d.morale = clamp(d.morale - 5, 0, 100);
        pushNews(w, `${d.last} perde a linha com jornalistas`, "bad", `${name} se irritou numa entrevista e a declaração viralizou. Reputação da equipe caiu.`);
      } else {
        addFinance(w, `Multa: conduta de ${d.last}`, -Math.round(scale * rng.range(3, 7)));
        pushNews(w, `Federação multa ${d.last}`, "bad", `${name} foi punido por conduta antidesportiva fora da pista. A equipe paga a multa.`);
      }
    }
  }
}

/** Patrocinador cobra resultado: corridas seguidas sem cumprir nenhuma meta podem romper o contrato. */
function sponsorPatience(w: World, team: Team, mine: { pos: number }[], finishedBoth: number, eventIndex: number, rng: RNG) {
  const p = w.player;
  const best = Math.min(99, ...mine.filter((r) => r.pos >= 1).map((r) => r.pos));
  const standing = teamStandings(w, team.tier).findIndex((t) => t.id === team.id) + 1;
  const frac = (eventIndex + 1) / Math.max(1, w.calendar.length);
  for (const s of p.sponsors.slice()) {
    const sp = w.sponsors.find((x) => x.id === s.sponsorId)!;
    const tol = s.tolerance ?? 5;
    const met = s.objectives.some(
      (o) =>
        (o.kind === "win" && best === 1) ||
        (o.kind === "podium" && best <= 3) ||
        (o.kind === "finishBoth" && finishedBoth >= 2) ||
        (o.kind === "champPos" && standing <= o.target + 1) ||
        (o.kind === "points" && team.season.points >= o.target * frac * 0.8),
    );
    if (met) {
      s.misses = 0;
      continue;
    }
    s.misses = (s.misses || 0) + 1;
    if (s.misses === tol - 1) {
      pushNews(w, `${sp.name} cobra resultados`, "bad", `Já são ${s.misses} corridas sem cumprir as metas do contrato. Mais uma e o patrocinador pode romper.`);
    } else if (s.misses >= tol && rng.chance(0.6)) {
      p.sponsors = p.sponsors.filter((x) => x !== s);
      pushNews(w, `${sp.name} rompe o patrocínio`, "bad", `Depois de ${s.misses} corridas seguidas sem cumprir as metas, o patrocinador encerrou o contrato. A vaga ${s.slot} ficou livre e novas ofertas devem aparecer.`);
    }
  }
}
