import { eff } from "./structure";
import { RNG, clamp } from "./rng";
import { cat, CATEGORIES, eqTier, familyOf, isEndurance, seatsFor } from "./data";
import { disciplineOf, makeAIContract, makeDriver, nid, offDiscipline, ovr, salaryNorm, supplierFits, supplierPrice } from "./generate";
import { getMods } from "./mods";
import type { Contract, Driver, SponsorDeal, SponsorObjective, SponsorOffer, SuppliedPart, Team, World } from "./types";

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
  if (d.traits.includes("Superstar")) base *= 1.2;
  if (d.teamId === team.id) base *= 0.95; // lealdade
  if (d.academy && team.isPlayer && world.player.academy.includes(d.id)) base *= 0.6; // cria da casa
  return Math.round(base);
}

export type DriverAvailability = { ok: true } | { ok: false; reason: string };

export function availability(world: World, d: Driver, team: Team): DriverAvailability {
  if (d.retired) return { ok: false, reason: "Aposentado." };
  if (d.teamId === team.id) return { ok: true };
  const pt = preferredTier(d, familyOf(team.tier));
  const homegrown = team.isPlayer && isHomegrown(world, d);
  if (team.tier > pt + 2 && !homegrown) return { ok: false, reason: `Quer correr em categoria mais alta (nível ${cat(pt).short}).` };
  if (d.age < 15) return { ok: false, reason: "Jovem demais para correr." };
  return { ok: true };
}

/** Cria da Academy do jogador (ou que veio dela e voltou para renovar). */
export function isHomegrown(world: World, d: Driver) {
  return world.player.academy.includes(d.id) || !!d.contract?.fromAcademy || (d.academy && !d.teamId);
}

export function wantsNum1(d: Driver, team: Team) {
  const c = cat(team.tier);
  return ovr(d) >= c.driverLevel[1] - 4;
}

export interface Offer extends Contract {
  years: number;
}

export interface OfferReason {
  text: string;
  tone: "good" | "bad" | "info";
}
export interface CounterOption {
  label: string;
  why: string;
  offer: Offer;
}
export interface OfferResult {
  result: "accept" | "counter" | "reject" | "walkaway";
  message: string;
  score: number;
  counter?: Partial<Offer>;
  counters?: CounterOption[];
  reasons?: OfferReason[];
  gap?: number; // quanto falta em valor anual (milhares)
}

function expected(team: Team) {
  // estimativa grosseira de desempenho para valorar bônus
  const strength = Object.values(team.parts).reduce((a, b) => a + b, 0) / 8;
  const x = clamp((strength - 35) / 40, 0, 1);
  return { wins: 12 * 0.18 * x * x, podiums: 12 * 0.5 * x * x, points: 12 * 6 * x };
}

/** Anos de contrato que o piloto prefere, pela idade. */
export function idealYearsFor(d: Driver) {
  return d.age <= 23 ? 2 : d.age >= 33 ? 1 : 3;
}

/** Nota da proposta (≥ 1 = aceita) e o porquê, fator a fator. Não muda nada no mundo. */
export function scoreOffer(world: World, d: Driver, team: Team, offer: Offer) {
  const mods = getMods(world);
  const demand = driverDemand(world, d, team);
  const exp = expected(team);
  const reasons: OfferReason[] = [];
  const luvasYear = (offer.signingBonus / Math.max(1, offer.years)) * 1.1;
  const bonusYear = offer.winBonus * exp.wins + offer.podiumBonus * exp.podiums + offer.pointsBonus * exp.points;
  let value = offer.salary + luvasYear + bonusYear;
  let need = demand;
  const pct = Math.round((offer.salary / demand - 1) * 100);
  reasons.push({ text: pct >= 0 ? `Salário ${pct}% acima do que ele pede` : `Salário ${-pct}% abaixo do que ele pede`, tone: pct >= -5 ? "good" : "bad" });
  if (luvasYear > 0) reasons.push({ text: `Luvas valem ~${money(Math.round(luvasYear))} por ano para ele`, tone: "good" });
  if (bonusYear > demand * 0.03) reasons.push({ text: `Bônus prováveis: ~${money(Math.round(bonusYear))} por ano`, tone: "good" });
  if (wantsNum1(d, team) && offer.status === "num2") {
    need *= 1.3;
    reasons.push({ text: "Quer ser primeiro piloto, não segundo", tone: "bad" });
  } else if (wantsNum1(d, team) && offer.status === "equal") {
    need *= 1.08;
    reasons.push({ text: "Prefere status de primeiro piloto", tone: "bad" });
  }
  if (offer.status === "num1") {
    value *= 1.08;
    reasons.push({ text: "Status de primeiro piloto agrada", tone: "good" });
  }
  // duração: longe do ideal incomoda; no auge da carreira, contrato longo é segurança
  const ideal = idealYearsFor(d);
  if (Math.abs(offer.years - ideal) >= 2) {
    need *= 1.06;
    reasons.push({ text: ideal === 1 ? "Prefere contrato curto (veterano)" : offer.years < ideal ? "Quer mais tempo de contrato" : "Acha o contrato longo demais", tone: "bad" });
  }
  const securityAge = d.age >= 25 && d.age <= 32;
  if (securityAge && offer.years >= 3) {
    value *= 1 + 0.03 * (offer.years - 2);
    reasons.push({ text: `Contrato de ${offer.years} anos dá segurança`, tone: "good" });
  }
  if (offer.releaseClause < demand * 1.5) value *= 1.05;
  if (offer.releaseClause > demand * 6) {
    need *= 1.08;
    reasons.push({ text: "Multa rescisória alta demais", tone: "bad" });
  }
  if (offDiscipline(d, team.tier)) {
    need *= 1.1;
    reasons.push({ text: isEndurance(team.tier) ? "Especialista em fórmula: resiste a ir para o endurance" : "Especialista em endurance: resiste a ir para a fórmula", tone: "bad" });
  } else if (disciplineOf(d) === "poli") {
    reasons.push({ text: "Polivalente: topa fórmula e endurance", tone: "good" });
  }
  const homegrown = team.isPlayer && isHomegrown(world, d);
  let repFactor = 1 + (team.reputation - d.reputation) / 220;
  const pt = preferredTier(d, familyOf(team.tier));
  let tierPull = 1 + (pt - team.tier) * 0.04;
  if (homegrown) {
    // cria da casa: confia no projeto e quer subir junto com a equipe
    repFactor = Math.max(1, repFactor);
    tierPull = 1.06;
    reasons.push({ text: "Cria da Academy: quer subir de categoria junto com a equipe", tone: "good" });
  } else {
    if (repFactor < 0.93) reasons.push({ text: "Acha a equipe pequena para a reputação dele", tone: "bad" });
    else if (repFactor > 1.07) reasons.push({ text: "Equipe de nome pesa a favor", tone: "good" });
    if (tierPull < 0.97) reasons.push({ text: `Sonha com categoria mais alta (${cat(pt).short})`, tone: "bad" });
  }
  const moodF = d.mood ?? 1;
  if (moodF < 0.97) reasons.push({ text: "Já está impaciente com as tentativas", tone: "bad" });
  let score = (value / need) * repFactor * tierPull * (1 + mods.negotiation) * moodF;
  if (team.isPlayer) score *= 1 + (d.morale - 60) / 400;
  score = Math.round(score * 1000) / 1000;
  return { score, reasons, value, need, demand, ideal };
}

/** Menor salário que faz o piloto aceitar, mantendo o resto da proposta. */
function solveSalary(world: World, d: Driver, team: Team, base: Offer, target = 1.01) {
  let lo = 0,
    hi = Math.max(10, base.salary * 4 + scoreOffer(world, d, team, base).demand * 3);
  if (scoreOffer(world, d, team, { ...base, salary: hi }).score < target) return null;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (scoreOffer(world, d, team, { ...base, salary: mid }).score >= target) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi);
}

function buildCounters(world: World, d: Driver, team: Team, offer: Offer): CounterOption[] {
  const out: CounterOption[] = [];
  const s0 = scoreOffer(world, d, team, offer);
  // 1) só mais salário
  const sal = solveSalary(world, d, team, offer);
  if (sal != null) out.push({ label: "Mais salário", why: `Mantém tudo e pede ${money(sal)} por temporada.`, offer: { ...offer, salary: sal } });
  // 2) salário menor, luvas maiores (dinheiro garantido na assinatura)
  {
    const salary = Math.round(Math.min(offer.salary, s0.demand) * 0.9);
    const base = { ...offer, salary };
    let lo = offer.signingBonus,
      hi = offer.signingBonus + s0.demand * offer.years * 2;
    if (scoreOffer(world, d, team, { ...base, signingBonus: hi }).score >= 1.01) {
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        if (scoreOffer(world, d, team, { ...base, signingBonus: mid }).score >= 1.01) hi = mid;
        else lo = mid;
      }
      out.push({ label: "Salário menor, luvas maiores", why: `Aceita ${money(salary)} por ano se receber ${money(Math.ceil(hi))} de luvas na assinatura.`, offer: { ...base, signingBonus: Math.ceil(hi) } });
    }
  }
  // 3) salário menor com contrato mais longo (segurança) — ou na duração que ele prefere
  {
    const years = d.age >= 33 ? s0.ideal : Math.min(4, Math.max(offer.years + 1, s0.ideal));
    if (years !== offer.years) {
      const sY = solveSalary(world, d, team, { ...offer, years });
      if (sY != null && (sal == null || sY < sal * 0.995)) out.push({ label: years > offer.years ? "Contrato mais longo" : "Contrato mais curto", why: `${years} ${years > 1 ? "anos" : "ano"} de contrato e ${money(sY)} por temporada.`, offer: { ...offer, years, salary: sY } });
    }
  }
  // 4) primeiro piloto
  if (wantsNum1(d, team) && offer.status !== "num1" && !team.driverIds.some((id) => id !== d.id && world.drivers[id]?.contract?.status === "num1")) {
    const sN = solveSalary(world, d, team, { ...offer, status: "num1" });
    if (sN != null) out.push({ label: "Primeiro piloto", why: `Com status de 1º piloto, aceita ${money(sN)} por temporada.`, offer: { ...offer, status: "num1", salary: sN } });
  }
  // 5) multa menor
  if (offer.releaseClause > s0.demand * 6) {
    const rc = Math.round(s0.demand * 3);
    const sR = solveSalary(world, d, team, { ...offer, releaseClause: rc });
    if (sR != null) out.push({ label: "Multa menor", why: `Multa de ${money(rc)} e ${money(sR)} por temporada.`, offer: { ...offer, releaseClause: rc, salary: sR } });
  }
  return out.slice(0, 4);
}

export function evaluateOffer(world: World, d: Driver, team: Team, offer: Offer, releasePaid = false): OfferResult {
  void releasePaid;
  const { score, reasons, value, need } = scoreOffer(world, d, team, offer);
  const gap = Math.max(0, Math.round(need / Math.max(0.01, score / (value / need)) - value));
  if (score >= 1) return { result: "accept", score, reasons, message: `${d.first} ${d.last} aceitou a proposta.` };
  const left = (d.negotiationsLeft ?? 3) - 1;
  if (left <= 0) return { result: "walkaway", score, reasons, gap, message: `${d.first} ${d.last} encerrou as conversas com a equipe nesta janela.` };
  const bad = reasons.filter((r) => r.tone === "bad").map((r) => r.text[0].toLowerCase() + r.text.slice(1));
  if (score >= 0.8) {
    const counters = buildCounters(world, d, team, offer);
    return {
      result: "counter",
      score,
      reasons,
      gap,
      counters,
      counter: counters[0]?.offer,
      message: `Ainda não fechou${bad.length ? `: ${bad[0]}${bad.length > 1 ? " e mais" : ""}` : ", o valor total ficou um pouco abaixo"}. Ele mandou ${counters.length} contraproposta${counters.length > 1 ? "s" : ""}: aceitar uma delas fecha na hora.`,
    };
  }
  return {
    result: "reject",
    score,
    reasons,
    gap,
    message: `Ficou longe demais para ele fazer contraproposta. Para voltar a conversar, chegue perto de ${money(Math.round(value + gap))} por ano em valor total (salário + luvas diluídas + bônus) e resolva os pontos em vermelho.`,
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
  // contraproposta feita por ele é compromisso: aceitar exatamente uma delas fecha o contrato
  const promised = (d.counters || []).some((c) => sameOffer(c, offer));
  const res = promised ? { result: "accept" as const, score: 1, message: `${d.first} ${d.last} aceitou: era a proposta dele.` } : evaluateOffer(world, d, team, offer);
  if (res.result === "accept") {
    d.counters = undefined;
    signDriver(world, d, team, offer);
  } else {
    d.counters = res.result === "counter" ? res.counters?.map((c) => c.offer) : undefined;
    d.negotiationsLeft = (d.negotiationsLeft ?? 3) - 1;
    d.mood = Math.round(((d.mood ?? 1) * (res.result === "reject" ? 0.94 : 0.98)) * 1000) / 1000;
    if (res.result === "walkaway") d.negotiationsLeft = 0;
  }
  return res;
}

function sameOffer(a: Offer, b: Offer) {
  const k: (keyof Offer)[] = ["salary", "years", "signingBonus", "winBonus", "podiumBonus", "pointsBonus", "releaseClause", "status"];
  return k.every((x) => a[x] === b[x]);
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
  const lvl = eff(world, "commercial");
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
  const limit = team.reputation + 45 + (10 - eqTier(team.tier)) * 4;
  let fitting = world.sponsors.filter((s) => !taken.has(s.id) && s.prestige <= limit);
  const n = opts.n ?? 2 + Math.floor(eff(world, "commercial") / 2) + rng.int(0, 2);
  // nunca fica sem proposta: se faltar empresa do porte da equipe, entram as mais modestas que sobraram
  if (fitting.length < n) {
    const rest = world.sponsors.filter((s) => !taken.has(s.id) && s.prestige > limit).sort((a, b) => a.prestige - b.prestige);
    fitting = fitting.concat(rest.slice(0, n - fitting.length));
  }
  const commercial = 1 + (eff(world, "commercial") - 1) * 0.07;
  const media = team.driverIds.reduce((m, id) => {
    const tr = world.drivers[id]?.traits || [];
    return m * (tr.includes("Queridinho da Mídia") ? 1.1 : 1) * (tr.includes("Superstar") ? 1.25 : 1);
  }, 1);
  const out: SponsorOffer[] = [];
  for (const s of rng.shuffle(fitting.slice()).slice(0, n)) {
    const principal = opts.slot ? opts.slot === "principal" : rng.chance(0.4);
    const baseV = scale * (principal ? rng.range(210, 370) : rng.range(60, 140)) * (0.8 + s.prestige / 200) * (1 + team.reputation / 150) * commercial * mods.sponsorValue * media * (isEndurance(team.tier) ? 1.6 : 1);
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
      paid: 0,
      misses: 0,
      tolerance: s.prestige >= 55 || principal ? 3 : 5,
      patience: rng.int(2, 3),
      weeksLeft: rng.int(6, 10),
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

/** Chance de o patrocinador aceitar um aumento de askPct (0.15 = +15%). */
export function sponsorAskChance(world: World, offerId: string, askPct: number) {
  const p = world.player;
  const o = p.sponsorOffers.find((x) => x.id === offerId);
  if (!o) return 0;
  const team = world.teams[p.teamId];
  const s = world.sponsors.find((x) => x.id === o.sponsorId);
  const already = (o.asked || 0) / 100; // pedir de novo em cima do que já subiu pesa mais
  const media = team.driverIds.some((id) => world.drivers[id]?.traits.includes("Superstar")) ? 0.06 : 0;
  return clamp(0.95 - (askPct + already * 0.8) * 2.8 + team.reputation / 400 - (s?.prestige ?? 50) / 900 + getMods(world).negotiation + media, 0.03, 0.97);
}

export function negotiateSponsor(world: World, offerId: string, askPct: number, rng: RNG) {
  const p = world.player;
  const o = p.sponsorOffers.find((x) => x.id === offerId);
  if (!o) return { ok: false, message: "Oferta não existe mais." };
  const chance = sponsorAskChance(world, offerId, askPct);
  if (askPct <= 0) return { ok: false, message: "Escolha uma porcentagem para pedir." };
  if (rng.chance(chance)) {
    o.base = Math.round(o.base * (1 + askPct));
    o.objectives = o.objectives.map((x) => ({ ...x, bonus: Math.round(x.bonus * (1 + askPct / 2)) }));
    o.asked = Math.round((o.asked || 0) + askPct * 100);
    o.counterPct = undefined;
    return { ok: true, message: `Aceitaram +${Math.round(askPct * 100)}%: base subiu para ${money(o.base)}.` };
  }
  o.patience -= 1;
  if (o.patience <= 0) {
    p.sponsorOffers = p.sponsorOffers.filter((x) => x.id !== offerId);
    return { ok: false, message: "O patrocinador se irritou e retirou a oferta." };
  }
  // pedido razoável recusado: eles voltam com um meio-termo
  const counter = Math.floor(askPct * 100 * rng.range(0.35, 0.6));
  if (counter >= 2) {
    o.counterPct = counter;
    return { ok: false, message: `Recusaram +${Math.round(askPct * 100)}%, mas toparam +${counter}%. A paciência diminuiu.` };
  }
  return { ok: false, message: "Recusaram o aumento. A oferta continua de pé, mas a paciência diminuiu." };
}

/** Aceita o meio-termo que o patrocinador ofereceu. */
export function takeSponsorCounter(world: World, offerId: string) {
  const o = world.player.sponsorOffers.find((x) => x.id === offerId);
  if (!o?.counterPct) return null;
  const pct = o.counterPct / 100;
  o.base = Math.round(o.base * (1 + pct));
  o.objectives = o.objectives.map((x) => ({ ...x, bonus: Math.round(x.bonus * (1 + pct / 2)) }));
  o.asked = Math.round((o.asked || 0) + o.counterPct);
  o.counterPct = undefined;
  return `Fechado o meio-termo: base de ${money(o.base)}.`;
}

/** Ofertas perdem validade com o tempo (senão a fila trava as vagas). */
export function expireSponsorOffers(world: World) {
  const p = world.player;
  const gone: string[] = [];
  for (const o of p.sponsorOffers) {
    o.weeksLeft = (o.weeksLeft ?? 6) - 1;
    if (o.weeksLeft <= 0) gone.push(o.id);
  }
  if (gone.length) {
    const names = p.sponsorOffers.filter((o) => gone.includes(o.id)).map((o) => world.sponsors.find((s) => s.id === o.sponsorId)?.name).filter(Boolean);
    p.sponsorOffers = p.sponsorOffers.filter((o) => !gone.includes(o.id));
    pushNews(world, names.length === 1 ? `Oferta de ${names[0]} expirou` : `${names.length} ofertas de patrocínio expiraram`, "info", "Propostas ficam na mesa por algumas semanas. Vagas livres continuam atraindo novas ofertas.");
  }
}

export function acceptSponsor(world: World, offerId: string) {
  const p = world.player;
  const o = p.sponsorOffers.find((x) => x.id === offerId);
  if (!o) return "Oferta não existe mais.";
  const slots = sponsorSlots(world);
  const used = p.sponsors.filter((s) => s.slot === o.slot).length;
  if (used >= slots[o.slot]) return `Sem vaga de patrocinador ${o.slot}. Encerre um contrato ou melhore o setor Comercial.`;
  p.sponsorOffers = p.sponsorOffers.filter((x) => x.id !== offerId);
  const { id: _id, patience: _p, weeksLeft: _w, counterPct: _c, asked: _a, ...deal } = o;
  p.sponsors.push({ ...deal, paid: 0, misses: 0, earned: 0 });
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
        .filter((d) => !d.teamId && Math.abs(preferredTier(d, familyOf(t.tier)) - t.tier) <= 1 && (!offDiscipline(d, t.tier) || rng.chance(0.15)))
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

/** Quantos agentes livres cada categoria deve ter (endurance usa 3 pilotos por carro). */
export function freePoolTarget(tier: number, playerTier: number) {
  const near = Math.abs(tier - playerTier) <= 2 && familyOf(tier) === familyOf(playerTier);
  if (isEndurance(tier)) return near ? 16 : 9;
  return near ? 9 : 5;
}

/** Completa o mercado de agentes livres, sobretudo nas categorias perto do jogador. */
export function ensureFreePool(world: World, rng: RNG) {
  const playerTier = world.teams[world.player.teamId]?.tier ?? 10;
  const free = Object.values(world.drivers).filter((d) => !d.teamId && !d.retired && !d.academy && d.age >= 15);
  const count: Record<number, number> = {};
  for (const d of free) {
    for (const fam of ["formula", "endurance"] as const) {
      if (offDiscipline(d, fam === "endurance" ? 20 : 10)) continue;
      const pt = preferredTier(d, fam);
      count[pt] = (count[pt] || 0) + 1;
    }
  }
  let added = 0;
  for (const c of CATEGORIES) {
    const missing = freePoolTarget(c.tier, playerTier) - (count[c.tier] || 0);
    for (let k = 0; k < missing; k++) {
      // nível no meio da faixa da categoria para cair como "preferida" dela
      const [lo, hi] = c.driverLevel;
      const d = makeDriver(world, rng, c.tier, { level: rng.range(lo + (hi - lo) * 0.2, hi - (hi - lo) * 0.15) });
      world.drivers[d.id] = d;
      added++;
    }
  }
  return added;
}

/** Multa para a equipe romper um patrocínio: 40% do que já foi liberado (parcelas e bônus), no mínimo 10% do valor anual. */
export function sponsorBreakFee(deal: SponsorDeal) {
  return Math.max(Math.round(0.4 * ((deal.paid || 0) + (deal.earned || 0))), Math.round(deal.base * 0.1));
}

/** A equipe rompe o contrato com o patrocinador, paga a multa e libera a vaga. */
export function breakSponsorDeal(world: World, sponsorId: string) {
  const p = world.player;
  const deal = p.sponsors.find((s) => s.sponsorId === sponsorId);
  if (!deal) return { ok: false, message: "Contrato não encontrado." };
  const fee = sponsorBreakFee(deal);
  const sp = world.sponsors.find((x) => x.id === sponsorId);
  addFinance(world, `Multa por romper com ${sp?.name ?? "patrocinador"}`, -fee);
  p.sponsors = p.sponsors.filter((s) => s !== deal);
  pushNews(world, `Equipe rompe com ${sp?.name}`, "info", `A equipe pagou ${money(fee)} de multa (40% do que já tinha recebido) e a vaga ${deal.slot} ficou livre para negociar outro patrocínio.`);
  return { ok: true, message: `Contrato rompido. Multa de ${money(fee)} paga; a vaga ${deal.slot} está livre.` };
}
