// Estrutura da equipe e da categoria: níveis das instalações, motor próprio, fornecedores
// (desempenho × confiabilidade, evolução a cada ano), marcas de pneu e a "propina" na votação do regulamento.
import { cat, eqTier, facEff, FACILITY_MAX } from "./data";
import { nid } from "./generate";
import { RNG, clamp } from "./rng";
import type { FacilityKey, Supplier, Team, World } from "./types";
import { hashOf } from "./weekend";

/** Efeito do setor na escala usada pelo jogo (nível 1 = 1, nível 9 = 5, nível 10 = 5,5). */
export const eff = (w: World, k: FacilityKey) => facEff(w.player.facilities[k]?.level ?? 1);

// ═══════════ Fornecedores ═══════════

/** Desempenho custa confiabilidade: quem anda mais quebra mais (e cobra mais). */
export function balanceSupplier(s: Supplier) {
  s.reliability = Math.round(clamp(s.reliability - (s.performance - 74) * 0.55, 42, 95));
  s.cost = Math.round(s.cost * 1.35);
}

/** Quanto o desempenho do fornecedor pesa no carro: quanto mais alta a categoria, maior a diferença entre marcas. */
export function supplierSpread(tier: number) {
  return 1.3 + (10 - eqTier(tier)) * 0.04;
}

/** Fornecedores evoluem a cada temporada: quem ganha desempenho costuma perder um pouco de confiabilidade e sobe o preço. */
export function evolveSuppliers(w: World, rng: RNG) {
  const news: string[] = [];
  for (const s of w.suppliers) {
    const young = s.performance < 70;
    const dp = Math.round(rng.range(-3, young ? 7 : 5) * 10) / 10;
    const dr = Math.round((rng.range(-3, 4) - Math.max(0, dp) * 0.35) * 10) / 10;
    s.performance = clamp(Math.round((s.performance + dp) * 10) / 10, 40, 97);
    s.reliability = clamp(Math.round((s.reliability + dr) * 10) / 10, 40, 97);
    s.cost = Math.round(s.cost * (1 + dp * 0.025));
    if (Math.abs(dp) >= 4) news.push(`${s.name} ${dp > 0 ? "evoluiu" : "perdeu rendimento"} (${dp > 0 ? "+" : ""}${dp})`);
  }
  return news;
}

const NEW_ENGINE_NAMES = ["Kestrel Powertrain", "Andaluz Motores", "Nordwerk E-Hybrid", "Sakura Dynamics", "Taurus Engenharia", "Vulcano Corse"];

/** Regra "novos fabricantes": duas marcas novas entram, mais baratas e atrás das outras. */
export function addNewEngines(w: World, rng: RNG) {
  const tier = w.teams[w.player.teamId].tier;
  const e = eqTier(tier);
  const fit = w.suppliers.filter((s) => s.part === "engine" && s.minTier <= e && s.maxTier >= e);
  const avgP = fit.reduce((a, s) => a + s.performance, 0) / Math.max(1, fit.length);
  const avgC = fit.reduce((a, s) => a + s.cost, 0) / Math.max(1, fit.length);
  const taken = new Set(w.suppliers.map((s) => s.name));
  const names = NEW_ENGINE_NAMES.filter((n) => !taken.has(n));
  const out: Supplier[] = [];
  for (const name of names.slice(0, 2)) {
    const s: Supplier = {
      id: nid(w, "s"),
      part: "engine",
      name,
      logo: { shape: rng.pick(["shield", "circle", "chevron", "diamond", "hex", "wing", "bolt", "stripe"] as const), seed: rng.int(1, 2 ** 30), mono: name.slice(0, 2).toUpperCase() },
      color: rng.pick(["#d64545", "#2f7fd8", "#e8a33d", "#3fae6a", "#8e5bd8", "#d8d8d8"]),
      performance: Math.round(avgP - rng.range(6, 12)),
      reliability: Math.round(rng.range(60, 74)),
      cost: Math.round(avgC * 0.55),
      minTier: Math.max(1, e - 2),
      maxTier: Math.min(10, e + 2),
    };
    w.suppliers.push(s);
    out.push(s);
  }
  return out;
}

// ═══════════ Pneus ═══════════

const BRAND_LIFE: Record<number, number[]> = { 2: [1.06, 0.95], 3: [1.09, 1.0, 0.9] };
export const BRAND_NAMES = ["Granito", "Vortex", "Kanto"];

export function assignTyreBrands(w: World) {
  const n = w.rules.active?.tyreBrands ?? 1;
  w.rules.tyreBrand = {};
  if (n < 2) return;
  for (const t of Object.values(w.teams)) w.rules.tyreBrand[t.id] = hashOf("pneu", w.seed, w.year, t.id) % n;
}

/** Durabilidade relativa do pneu da equipe (1 = normal). */
export function tyreBrandFactor(w: World, teamId: string | null | undefined) {
  const n = w.rules.active?.tyreBrands ?? 1;
  if (n < 2 || !teamId) return 1;
  const b = w.rules.tyreBrand?.[teamId] ?? hashOf("pneu", w.seed, w.year, teamId) % n;
  return BRAND_LIFE[n][b] ?? 1;
}

// ═══════════ Motor próprio ═══════════

export const ownEngineCost = (w: World) => Math.round(cat(w.teams[w.player.teamId].tier).budgetScale * 900);
export const ownEngineRunning = (w: World) => Math.round(cat(w.teams[w.player.teamId].tier).budgetScale * 16); // a cada 4 semanas

/** Média dos motores da categoria (para o motor novo nascer bem atrás). */
function tierEngineAvg(w: World, tier: number) {
  const teams = Object.values(w.teams).filter((t) => t.tier === tier && !t.isPlayer);
  return teams.reduce((a, t) => a + t.parts.engine, 0) / Math.max(1, teams.length);
}

export function startOwnEngine(w: World, pay: (label: string, v: number) => void, news: (t: string, tone: "good" | "bad" | "info", body?: string) => void) {
  const p = w.player;
  const team = w.teams[p.teamId];
  if (p.ownEngine) return "A equipe já fabrica o próprio motor.";
  if ((p.facilities.engineering?.level ?? 1) < FACILITY_MAX) return `O motor próprio exige Desenvolvimento de Equipe no nível ${FACILITY_MAX}.`;
  const cost = ownEngineCost(w);
  if (p.money < cost) return "Dinheiro insuficiente para montar a fábrica de motores.";
  pay("Fábrica de motores", -cost);
  p.ownEngine = { since: w.year, reliability: 52 };
  if (p.suppliers.engine) delete p.suppliers.engine;
  team.parts.engine = clamp(Math.round(tierEngineAvg(w, team.tier) - 18), 10, 99);
  news("A equipe agora fabrica o próprio motor", "good", "O primeiro motor nasce bem atrás dos fornecedores e pouco confiável. Desenvolva na tela do Carro para alcançar e passar os outros.");
  return null;
}

// ═══════════ Propina na votação do regulamento ═══════════

export const MAX_BRIBES = 5;
export const bribeCost = (w: World, t: Team) => Math.round(cat(t.tier).budgetScale * (60 + t.reputation * 1.6));
/** Chance de o representante convencer a equipe (as grandes são mais difíceis). */
export const bribeChance = (t: Team) => clamp(0.82 - t.reputation / 230, 0.35, 0.8);
/** Chance de cada representante ser flagrado: cresce com o número de equipes compradas. */
export const bribeRisk = (n: number) => clamp(0.1 + (n - 1) * 0.04, 0.1, 0.3);

export function bribeTargets(w: World) {
  const tier = w.teams[w.player.teamId].tier;
  return Object.values(w.teams)
    .filter((t) => t.tier === tier && !t.isPlayer)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function canBribe(w: World) {
  return !w.rules.voted && w.rules.proposals.length > 0 && (w.week >= 47 || w.week <= 3);
}

export function bribeTeam(w: World, teamId: string, proposalId: string, pay: (label: string, v: number) => void) {
  if (!canBribe(w)) return "Só dá para mandar representantes enquanto a votação do regulamento está aberta.";
  const t = w.teams[teamId];
  if (!t || !bribeTargets(w).some((x) => x.id === teamId)) return "Essa equipe não vota na sua categoria.";
  if (!w.rules.proposals.some((p) => p.id === proposalId)) return "Proposta inválida.";
  const list = (w.rules.bribes ??= []);
  if (list.some((b) => b.teamId === teamId)) return "Já há um representante seu nessa equipe.";
  if (list.length >= MAX_BRIBES) return `No máximo ${MAX_BRIBES} equipes por votação.`;
  const cost = bribeCost(w, t);
  if (w.player.money < cost) return "Dinheiro insuficiente.";
  pay(`Representante na ${t.name}`, -cost);
  list.push({ teamId, proposalId, cost });
  return null;
}
