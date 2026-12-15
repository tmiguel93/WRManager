import { RNG, clamp } from "./rng";
import { cat, CATEGORIES, eqTier, familyOf, isEndurance, seatsFor } from "./data";
import { makeAIContract, makeDriver, nid, ovr, salaryNorm, supplierFits, supplierPrice } from "./generate";
import { getMods } from "./mods";
import type { Contract, Driver, SponsorObjective, SponsorOffer, SuppliedPart, Team, World } from "./types";

export function preferredTier(d: Driver, family: "formula" | "endurance" = "formula") {
  const o = ovr(d);
  let best = family === "endurance" ? 20 : 10;
  let bestDist = 999;
  for (const c of CATEGORIES) {
    if ((c.family || "formula") !== family) continue;
    const mid = (c.driverLevel[0] + c.driverLevel[1]) / 2;
    const dist = Math.abs(mid - o);
    if (dist < bestDist) {
      bestDist = dist;
      best = c.tier;
    }
  }
  return best;
}

export function driverDemand(world: World, d: Driver, team: Team) {
  const o = ovr(d);
  let base = salaryNorm(team.tier, o);
  base *= 1 + (d.reputation - 50) / 250;
  if (d.teamId === team.id) base *= 0.95; // lealdade
  if (d.academy && team.isPlayer && world.player.academy.includes(d.id)) base *= 0.6; // cria da casa
  return Math.round(base);
}

export type DriverAvailability = { ok: true } | { ok: false; reason: string };

export function availability(world: World, d: Driver, team: Team): DriverAvailability {
  if (d.retired) return { ok: false, reason: "Aposentado." };
  if (d.teamId === team.id) return { ok: true };
  const pt = preferredTier(d, familyOf(team.tier));
  if (team.tier > pt + 2) return { ok: false, reason: `Quer correr em categoria mais alta (nível ${cat(pt).short}).` };
  if (d.age < 15) return { ok: false, reason: "Jovem demais para correr." };
  return { ok: true };
}

export function wantsNum1(d: Driver, team: Team) {
  const c = cat(team.tier);
  return ovr(d) >= c.driverLevel[1] - 4;
}

export interface Offer extends Contract {
  years: number;
}

export interface OfferResult {
  result: "accept" | "counter" | "reject" | "walkaway";
  message: string;
  score: number;
  counter?: Partial<Offer>;
}

function expected(team: Team) {
  // estimativa grosseira de desempenho para valorar bônus
  const strength = Object.values(team.parts).reduce((a, b) => a + b, 0) / 8;
  const x = clamp((strength - 35) / 40, 0, 1);
  return { wins: 12 * 0.18 * x * x, podiums: 12 * 0.5 * x * x, points: 12 * 6 * x };
}

export function evaluateOffer(world: World, d: Driver, team: Team, offer: Offer, releasePaid = false): OfferResult {
  const mods = getMods(world);
  const demand = driverDemand(world, d, team);
  const exp = expected(team);
  let value = offer.salary + (offer.signingBonus / Math.max(1, offer.years)) * 1.1 + offer.winBonus * exp.wins + offer.podiumBonus * exp.podiums + offer.pointsBonus * exp.points;
  let need = demand;
  const reasons: string[] = [];
  if (wantsNum1(d, team) && offer.status === "num2") {
    need *= 1.3;
    reasons.push("quer ser primeiro piloto");
  }
  if (offer.status === "num1") value *= 1.08;
  const idealYears = d.age <= 23 ? 2 : d.age >= 33 ? 1 : 3;
  if (Math.abs(offer.years - idealYears) >= 2) {
    need *= 1.06;
    reasons.push(idealYears === 1 ? "prefere contrato curto" : "prefere contrato mais longo");
  }
  if (offer.releaseClause < demand * 1.5) value *= 1.05;
  if (offer.releaseClause > demand * 6) {
    need *= 1.08;
    reasons.push("acha a multa rescisória alta demais");
  }
  const repFactor = 1 + (team.reputation - d.reputation) / 220;
  const tierPull = 1 + (preferredTier(d, familyOf(team.tier)) - team.tier) * 0.04;
  const moodF = (d.mood ?? 1);
  let score = (value / need) * repFactor * tierPull * (1 + mods.negotiation) * moodF;
  if (team.isPlayer) score *= 1 + (d.morale - 60) / 400;
  score = Math.round(score * 1000) / 1000;
  void releasePaid;

  if (score >= 1) return { result: "accept", score, message: `${d.first} ${d.last} aceitou a proposta.` };
  const left = (d.negotiationsLeft ?? 3) - 1;
  if (left <= 0) return { result: "walkaway", score, message: `${d.first} ${d.last} encerrou as conversas com a equipe nesta janela.` };
  if (score >= 0.86) {
    const factor = 1 / score + 0.03;
    const counter: Partial<Offer> = { salary: Math.round(offer.salary * factor) };
    if (reasons.includes("quer ser primeiro piloto")) counter.status = "num1";
    return {
      result: "counter",
      score,
      counter,
      message: `Contraproposta: salário de ${money(counter.salary!)}${counter.status ? " e status de primeiro piloto" : ""}.${reasons.length ? " Ele " + reasons.join(", ") + "." : ""}`,
    };
  }
  return {
    result: "reject",
    score,
    message: `Proposta recusada. Ele espera algo perto de ${money(Math.round(demand * (need / demand)))} por ano em valor total.${reasons.length ? " Também " + reasons.join(", ") + "." : ""}`,
  };
}

export function money(k: number) {
  const neg = k < 0;
  const v = Math.abs(k);
  const s = v >= 1000 ? `$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: v >= 10000 ? 1 : 2 })} mi` : `$ ${Math.round(v).toLocaleString("pt-BR")} mil`;
  return neg ? "−" + s : s;
}

export function addFinance(world: World, label: string, amount: number) {
  if (!Number.isFinite(amount)) return; // nunca corromper o caixa do save
  world.player.money = Math.round((world.player.money + amount) * 10) / 10;
  world.player.finance.unshift({ year: world.year, week: world.week, label, amount: Math.round(amount) });
  if (world.player.finance.length > 160) world.player.finance.length = 160;
}

export function pushNews(world: World, title: string, tone: "good" | "bad" | "info" = "info", body?: string) {
  world.news.unshift({ id: nid(world, "n"), year: world.year, week: world.week, title, body, tone });
  if (world.news.length > 80) world.news.length = 80;
}

export function negotiate(world: World, d: Driver, team: Team, offer: Offer): OfferResult {
  const res = evaluateOffer(world, d, team, offer);
  if (res.result === "accept") {
    signDriver(world, d, team, offer);
  } else {
    d.negotiationsLeft = (d.negotiationsLeft ?? 3) - 1;
    d.mood = Math.round(((d.mood ?? 1) * (res.result === "reject" ? 0.94 : 0.98)) * 1000) / 1000;
    if (res.result === "walkaway") d.negotiationsLeft = 0;
  }
  return res;
}

export function canNegotiate(world: World, d: Driver, team: Team): string | null {
  if ((d.negotiationsLeft ?? 3) <= 0) return "Ele não quer mais conversar nesta janela.";
  const own = d.teamId === team.id;
  const window = world.week >= 47 || world.week <= 5;
  if (own) {
    if (d.contract && d.contract.untilYear > world.year + (world.week >= 47 ? 1 : 0)) return "Contrato ainda longe do fim. Renovação só no último ano.";
    return null;
  }
  const seats = seatsFor(team.tier);
  if (!window && team.driverIds.length >= seats) return "Fora da janela (dez–jan) só dá para contratar se houver vaga aberta.";
  if (team.isPlayer && team.driverIds.length >= seats) return `Você já tem ${seats} pilotos. Dispense um antes de contratar.`;
  const a = availability(world, d, team);
  if (!a.ok) return a.reason;
  return null;
}

export function signDriver(world: World, d: Driver, team: Team, offer: Offer) {
  const renewing = d.teamId === team.id && !!d.contract;
  const contractYear = world.week >= 47 ? world.year + 1 : world.year;
  const untilYear = renewing ? d.contract!.untilYear + offer.years : contractYear + offer.years - 1;
  if (d.teamId && d.teamId !== team.id) {
    const old = world.teams[d.teamId];
    if (old) {
      old.driverIds = old.driverIds.filter((x) => x !== d.id);
      if (team.isPlayer && d.contract) addFinance(world, `Multa rescisória de ${d.first} ${d.last}`, -d.contract.releaseClause);
    }
  }
  if (team.isPlayer && offer.signingBonus) addFinance(world, `Luvas de ${d.first} ${d.last}`, -offer.signingBonus);
  d.contract = {
    salary: offer.salary,
    untilYear,
    signingBonus: offer.signingBonus,
    winBonus: offer.winBonus,
    podiumBonus: offer.podiumBonus,
    pointsBonus: offer.pointsBonus,
    releaseClause: offer.releaseClause,
    status: offer.status,
  };
  d.teamId = team.id;
  d.academy = false;
  d.negotiationsLeft = undefined;
  d.mood = undefined;
  d.morale = clamp(d.morale + 8, 0, 100);
  if (!team.driverIds.includes(d.id)) team.driverIds.push(d.id);
  if (team.isPlayer) {
    world.player.academy = world.player.academy.filter((x) => x !== d.id);
    pushNews(world, `${d.first} ${d.last} assina com a ${team.name}`, "good", `Contrato até ${d.contract.untilYear}, salário de ${money(offer.salary)} por temporada.`);
  }
}

export function releaseDriver(world: World, d: Driver) {
  const team = d.teamId ? world.teams[d.teamId] : null;
  if (!team) return;
  if (team.isPlayer && d.contract) {
    const yearsLeft = Math.max(0, d.contract.untilYear - world.year + (world.week >= 47 ? 0 : 1));
    const cost = Math.round(d.contract.salary * 0.5 * Math.max(1, yearsLeft));
    addFinance(world, `Rescisão de ${d.first} ${d.last}`, -cost);
    pushNews(world, `${team.name} dispensa ${d.first} ${d.last}`, "info");
  }
  team.driverIds = team.driverIds.filter((x) => x !== d.id);
  d.teamId = null;
  d.contract = null;
  d.morale = clamp(d.morale - 15, 0, 100);
}

// ——— Patrocínios ———

export function sponsorSlots(world: World) {
  const lvl = world.player.facilities.commercial.level;
  // nível 5 do Comercial abre 2 vagas extras de patrocinador secundário
  return { principal: 1, secundário: 1 + Math.min(3, Math.floor((lvl + 1) / 2)) + (lvl >= 5 ? 2 : 0) };
}

/** Vagas livres por tipo. */
export function freeSponsorSlots(world: World) {
  const s = sponsorSlots(world);
  const p = world.player;
  return {
    principal: Math.max(0, s.principal - p.sponsors.filter((x) => x.slot === "principal").length),
    secundário: Math.max(0, s.secundário - p.sponsors.filter((x) => x.slot === "secundário").length),
  };
}

export function genSponsorOffers(world: World, rng: RNG, opts: { slot?: "principal" | "secundário"; n?: number } = {}) {
  const p = world.player;
  const team = world.teams[p.teamId];
  const mods = getMods(world);
  const scale = cat(team.tier).budgetScale;
  const taken = new Set([...p.sponsors.map((s) => s.sponsorId), ...p.sponsorOffers.map((o) => o.sponsorId)]);
  const fitting = world.sponsors.filter((s) => !taken.has(s.id) && s.prestige <= team.reputation + 45 + (10 - eqTier(team.tier)) * 4);
  const n = opts.n ?? 2 + Math.floor(p.facilities.commercial.level / 2) + rng.int(0, 2);
  const commercial = 1 + (p.facilities.commercial.level - 1) * 0.07;
  const media = team.driverIds.some((id) => world.drivers[id]?.traits.includes("Queridinho da Mídia")) ? 1.1 : 1;
  const out: SponsorOffer[] = [];
  for (const s of rng.shuffle(fitting.slice()).slice(0, n)) {
    const principal = opts.slot ? opts.slot === "principal" : rng.chance(0.4);
    const baseV = scale * (principal ? rng.range(170, 300) : rng.range(45, 110)) * (0.8 + s.prestige / 200) * (1 + team.reputation / 150) * commercial * mods.sponsorValue * media * (isEndurance(team.tier) ? 1.3 : 1);
    const objectives: SponsorObjective[] = [];
    const kinds = rng.shuffle(["champPos", "podium", "win", "points", "finishBoth"] as SponsorObjective["kind"][]).slice(0, rng.int(1, 2));
    for (const k of kinds) {
      if (k === "champPos") objectives.push({ kind: k, target: rng.int(2, 6), bonus: Math.round(baseV * rng.range(0.25, 0.5)) });
      if (k === "podium") objectives.push({ kind: k, target: 1, bonus: Math.round(baseV * rng.range(0.04, 0.08)) });
      if (k === "win") objectives.push({ kind: k, target: 1, bonus: Math.round(baseV * rng.range(0.08, 0.14)) });
      if (k === "points") objectives.push({ kind: k, target: rng.int(60, 160), bonus: Math.round(baseV * rng.range(0.15, 0.3)) });
      if (k === "finishBoth") objectives.push({ kind: k, target: 1, bonus: Math.round(baseV * rng.range(0.01, 0.025)) });
    }
    out.push({
      id: nid(world, "o"),
      sponsorId: s.id,
      slot: principal ? "principal" : "secundário",
      base: Math.round(baseV),
      untilYear: (world.week >= 47 ? world.year + 1 : world.year) + rng.int(0, 2),
      objectives,
      earned: 0,
      patience: rng.int(1, 3),
    });
  }
  p.sponsorOffers.push(...out);
}

export function objectiveText(o: SponsorObjective) {
  switch (o.kind) {
    case "champPos":
      return `Terminar o campeonato de equipes em ${o.target}º ou melhor`;
    case "podium":
      return "Por pódio";
    case "win":
      return "Por vitória";
    case "points":
      return `Somar ${o.target} pontos na temporada`;
    case "finishBoth":
      return "Por corrida com os dois carros na bandeirada";
  }
}

export function negotiateSponsor(world: World, offerId: string, askPct: number, rng: RNG) {
  const p = world.player;
  const o = p.sponsorOffers.find((x) => x.id === offerId);
  if (!o) return { ok: false, message: "Oferta não existe mais." };
  const team = world.teams[p.teamId];
  const chance = clamp(0.8 - askPct * 3 + team.reputation / 400 + getMods(world).negotiation, 0.05, 0.95);
  if (rng.chance(chance)) {
    o.base = Math.round(o.base * (1 + askPct));
    o.objectives = o.objectives.map((x) => ({ ...x, bonus: Math.round(x.bonus * (1 + askPct / 2)) }));
    return { ok: true, message: `Aceitaram: base subiu para ${money(o.base)}.` };
  }
  o.patience -= 1;
  if (o.patience <= 0) {
    p.sponsorOffers = p.sponsorOffers.filter((x) => x.id !== offerId);
    return { ok: false, message: "O patrocinador se irritou e retirou a oferta." };
  }
  return { ok: false, message: "Recusaram o aumento. A oferta continua de pé, mas a paciência diminuiu." };
}

export function acceptSponsor(world: World, offerId: string) {
  const p = world.player;
  const o = p.sponsorOffers.find((x) => x.id === offerId);
  if (!o) return "Oferta não existe mais.";
  const slots = sponsorSlots(world);
  const used = p.sponsors.filter((s) => s.slot === o.slot).length;
  if (used >= slots[o.slot]) return `Sem vaga de patrocinador ${o.slot}. Encerre um contrato ou melhore o setor Comercial.`;
  p.sponsorOffers = p.sponsorOffers.filter((x) => x.id !== offerId);
  const { id: _id, patience: _p, ...deal } = o;
  p.sponsors.push(deal);
  const s = world.sponsors.find((x) => x.id === o.sponsorId)!;
  pushNews(world, `${s.name} é a nova patrocinadora ${o.slot === "principal" ? "principal" : "secundária"}`, "good", `${money(o.base)} por temporada até ${o.untilYear}.`);
  return null;
}

// ——— Fornecedores ———

export function availableSuppliers(world: World, part: SuppliedPart) {
  const tier = world.teams[world.player.teamId].tier;
  return world.suppliers.filter((s) => s.part === part && supplierFits(s, tier));
}

export function haggleSupplier(world: World, supplierId: string, rng: RNG) {
  const p = world.player;
  if (p.supplierHaggles[supplierId] !== undefined) return { ok: false, message: "Você já negociou com esse fornecedor nesta janela." };
  const team = world.teams[p.teamId];
  const chance = clamp(0.45 + team.reputation / 300 + getMods(world).negotiation + getMods(world).supplierDiscount, 0.05, 0.9);
  if (rng.chance(chance)) {
    const disc = Math.round(rng.range(6, 18));
    p.supplierHaggles[supplierId] = disc;
    return { ok: true, message: `Desconto de ${disc}% conseguido.` };
  }
  p.supplierHaggles[supplierId] = 0;
  return { ok: false, message: "O fornecedor manteve o preço de tabela." };
}

export function signSupplier(world: World, supplierId: string, years: number) {
  const p = world.player;
  const s = world.suppliers.find((x) => x.id === supplierId)!;
  const tier = world.teams[p.teamId].tier;
  const disc = p.supplierHaggles[supplierId] || 0;
  const yearDisc = years >= 3 ? 0.08 : years === 2 ? 0.04 : 0;
  const cost = Math.round(supplierPrice(s, tier) * (1 - disc / 100) * (1 - yearDisc));
  const startYear = world.week >= 47 ? world.year + 1 : world.year;
  p.suppliers[s.part] = { supplierId, cost, untilYear: startYear + years - 1 };
  pushNews(world, `Acordo com ${s.name}`, "good", `${money(cost)} por temporada até ${startYear + years - 1}.`);
}

// ——— IA preenche vagas ———

export function aiFillSeats(world: World, rng: RNG, aggressive = false) {
  const teams = Object.values(world.teams).filter((t) => !t.isPlayer && t.driverIds.length < seatsFor(t.tier));
  const free = Object.values(world.drivers).filter((d) => !d.teamId && !d.retired && !d.academy && d.age >= 15);
  rng.shuffle(teams);
  for (const t of teams) {
    if (!aggressive && rng.chance(0.55)) continue;
    while (t.driverIds.length < seatsFor(t.tier)) {
      const candidates = free
        .filter((d) => !d.teamId && Math.abs(preferredTier(d, familyOf(t.tier)) - t.tier) <= 1)
        .sort((a, b) => ovr(b) - ovr(a));
      let d = candidates[rng.int(0, Math.min(3, candidates.length - 1))];
      if (!d) {
        d = makeAIDriverFor(world, rng, t);
      }
      d.teamId = t.id;
      d.contract = makeAIContract(rng, d, t.tier, world.week >= 47 ? world.year + 1 : world.year);
      t.driverIds.push(d.id);
      if (!aggressive) break;
    }
  }
}

function makeAIDriverFor(world: World, rng: RNG, t: Team): Driver {
  const d = makeDriver(world, rng, t.tier);
  world.drivers[d.id] = d;
  return d;
}
