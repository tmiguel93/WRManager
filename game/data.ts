import type { Category, FacilityKey, Mods, PathDef, PartKey, RuleProposal, SkillKey } from "./types";

export const CATEGORIES: Category[] = [
  { tier: 1, name: "Fórmula Mundial", short: "F-Mundial", driverLevel: [74, 95], budgetScale: 60, laps: [44, 58] },
  { tier: 2, name: "Fórmula Continental", short: "F-Continental", driverLevel: [66, 84], budgetScale: 14, laps: [30, 38] },
  { tier: 3, name: "Fórmula Internacional", short: "F-Internacional", driverLevel: [61, 79], budgetScale: 8, laps: [24, 30] },
  { tier: 4, name: "Fórmula Regional Europa", short: "FR Europa", driverLevel: [57, 75], budgetScale: 5, laps: [22, 26] },
  { tier: 5, name: "Fórmula Regional Américas", short: "FR Américas", driverLevel: [54, 72], budgetScale: 4, laps: [20, 26] },
  { tier: 6, name: "Fórmula 4 Sul-Americana", short: "F4 Sul-Am", driverLevel: [50, 68], budgetScale: 2.6, laps: [18, 24] },
  { tier: 7, name: "Fórmula Academia", short: "F-Academia", driverLevel: [46, 64], budgetScale: 2, laps: [18, 22] },
  { tier: 8, name: "Fórmula Vee Brasil", short: "F-Vee", driverLevel: [42, 60], budgetScale: 1.6, laps: [16, 20] },
  { tier: 9, name: "Fórmula Júnior Paulista", short: "F-Júnior", driverLevel: [38, 56], budgetScale: 1.3, laps: [14, 18] },
  { tier: 10, name: "Fórmula Base Regional", short: "F-Base", driverLevel: [34, 53], budgetScale: 1, laps: [12, 16] },
  // ——— Endurance (11 = topo, 20 = base). Classes rápidas correm junto com as mais lentas ———
  { tier: 11, name: "Mundial de Endurance — Hypercar", short: "Hypercar", driverLevel: [72, 92], budgetScale: 45, laps: [0, 0], family: "endurance", car: "proto", classFactor: 1.0, hours: 24, minutes1x: 120, companions: [12, 14] },
  { tier: 12, name: "Protótipo 2 Internacional", short: "P2", driverLevel: [64, 82], budgetScale: 12, laps: [0, 0], family: "endurance", car: "proto", classFactor: 1.05, hours: 12, minutes1x: 90, companions: [13, 15] },
  { tier: 13, name: "Protótipo 3 Continental", short: "P3", driverLevel: [60, 77], budgetScale: 7, laps: [0, 0], family: "endurance", car: "proto", classFactor: 1.1, hours: 8, minutes1x: 75, companions: [15] },
  { tier: 14, name: "GT3 Mundial", short: "GT3 Mundial", driverLevel: [60, 78], budgetScale: 7, laps: [0, 0], family: "endurance", car: "gt", classFactor: 1.16, hours: 8, minutes1x: 75, companions: [11, 12] },
  { tier: 15, name: "GT3 Copa Americana", short: "GT3 Copa", driverLevel: [56, 74], budgetScale: 5, laps: [0, 0], family: "endurance", car: "gt", classFactor: 1.18, hours: 6, minutes1x: 60, companions: [13] },
  { tier: 16, name: "GT4 Internacional", short: "GT4 Int.", driverLevel: [52, 70], budgetScale: 3.5, laps: [0, 0], family: "endurance", car: "gt", classFactor: 1.24, hours: 6, minutes1x: 60, companions: [17] },
  { tier: 17, name: "GT4 Sul-Americano", short: "GT4 Sul-Am", driverLevel: [48, 66], budgetScale: 2.6, laps: [0, 0], family: "endurance", car: "gt", classFactor: 1.26, hours: 6, minutes1x: 60, companions: [18] },
  { tier: 18, name: "Copa Turismo Sul-Americana", short: "Turismo Sul-Am", driverLevel: [44, 62], budgetScale: 1.8, laps: [0, 0], family: "endurance", car: "touring", classFactor: 1.3, hours: 4, minutes1x: 45, companions: [19] },
  { tier: 19, name: "Turismo Nacional", short: "Turismo Nac.", driverLevel: [40, 58], budgetScale: 1.4, laps: [0, 0], family: "endurance", car: "touring", classFactor: 1.32, hours: 4, minutes1x: 45, companions: [20, 18] },
  { tier: 20, name: "Turismo Regional", short: "Turismo Reg.", driverLevel: [34, 54], budgetScale: 1, laps: [0, 0], family: "endurance", car: "touring", classFactor: 1.34, hours: 4, minutes1x: 45, companions: [19, 18] },
];
export const cat = (tier: number) => CATEGORIES[tier - 1];
export const isEndurance = (tier: number) => tier > 10;
export const familyOf = (tier: number) => (tier > 10 ? "endurance" : "formula");
export const topTier = (tier: number) => (tier > 10 ? 11 : 1);
export const baseTier = (tier: number) => (tier > 10 ? 20 : 10);
export const eqTier = (tier: number) => (tier > 10 ? tier - 10 : tier); // nível equivalente (fornecedores, nacionalidades)
export const seatsFor = (tier: number) => (tier > 10 ? 3 : 2);
export const carTypeOf = (tier: number) => cat(tier).car || "formula";
export const ENDURANCE_WEEKS = [8, 14, 20, 26, 32, 38, 44];

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const RACE_PRIZE = [60, 42, 30, 22, 16, 12, 9, 7, 5, 3]; // mil × escala
export const CHAMP_PRIZE = [700, 520, 400, 320, 260, 210, 170, 140, 115, 95]; // mil × escala

export const RACE_WEEKS = [6, 9, 12, 15, 19, 22, 26, 29, 32, 36, 40, 45];
export const SEASON_END_WEEK = 46;
export const VOTE_WEEK = 3;
export const isWindow = (week: number) => week >= 47 || week <= 5;

export const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTH_START = [1, 5, 9, 14, 18, 22, 27, 31, 35, 40, 44, 47];
export const weekToMonth = (w: number) => {
  let m = 0;
  for (let i = 0; i < 12; i++) if (w >= MONTH_START[i]) m = i;
  return m;
};
export const weekLabel = (w: number) => {
  const m = weekToMonth(w);
  const d = Math.min(28, 1 + (w - MONTH_START[m]) * 7);
  return `${d} ${MONTHS[m]}`;
};

export const PART_LABEL: Record<PartKey, string> = {
  chassis: "Chassi / aerodinâmica",
  suspension: "Suspensão",
  brakes: "Freios",
  electronics: "Tecnologia embarcada",
  engine: "Motor",
  gearbox: "Câmbio",
  clutch: "Embreagem",
  fuel: "Combustível",
};

export const BASE_WEIGHTS: Record<PartKey, number> = {
  chassis: 0.24,
  suspension: 0.12,
  brakes: 0.09,
  electronics: 0.09,
  engine: 0.26,
  gearbox: 0.09,
  clutch: 0.05,
  fuel: 0.06,
};

export const TRACK_KIND_WEIGHTS: Record<string, Partial<Record<PartKey, number>>> = {
  rápida: { engine: 0.08, chassis: -0.04, brakes: -0.02, fuel: 0.02 },
  travada: { chassis: 0.05, suspension: 0.04, engine: -0.08, brakes: 0.02 },
  mista: {},
  rua: { brakes: 0.05, suspension: 0.04, engine: -0.06, gearbox: 0.02 },
};

export const SKILL_LABEL: Record<SkillKey, string> = {
  pace: "Ritmo",
  racecraft: "Disputa",
  consistency: "Constância",
  tyre: "Pneus",
  wet: "Chuva",
  feedback: "Feedback",
};
export const SKILL_SHORT: Record<SkillKey, string> = {
  pace: "RIT",
  racecraft: "DIS",
  consistency: "CON",
  tyre: "PNE",
  wet: "CHU",
  feedback: "FDB",
};

export const SKILL_DESC: Record<SkillKey, string> = {
  pace: "Velocidade pura: tempo de volta na classificação e no ritmo de corrida.",
  racecraft: "Disputa roda a roda: facilidade para ultrapassar e para defender posição.",
  consistency: "Regularidade volta a volta: menos erros, rodadas e acidentes.",
  tyre: "Trato com os pneus: faz o jogo durar mais voltas e cair menos no fim.",
  wet: "Rendimento com chuva ou pista molhada.",
  feedback: "Retorno técnico: lê melhor o que falta no acerto nos treinos e acelera o desenvolvimento das peças.",
};
export const skillTip = (k: SkillKey) => `${SKILL_LABEL[k]} (${SKILL_SHORT[k]}): ${SKILL_DESC[k]}`;

export const DISCIPLINE_LABEL: Record<"formula" | "endurance" | "poli", string> = {
  formula: "Fórmula",
  endurance: "Endurance",
  poli: "Polivalente",
};
export const DISCIPLINE_DESC: Record<"formula" | "endurance" | "poli", string> = {
  formula: "Especialista em monopostos. Em carros de endurance rende um pouco menos e cobra mais para mudar.",
  endurance: "Especialista em protótipos, GT e turismo. Em fórmula rende um pouco menos e cobra mais para mudar.",
  poli: "Polivalente: rende igual em fórmula e em endurance e topa os dois mundos.",
};
export const OFF_DISCIPLINE = 3; // pontos de geral perdidos fora da especialidade

export const TRAITS: Record<string, string> = {
  "Rei da Chuva": "Rende muito mais em pista molhada.",
  "Gestor de Pneus": "Desgasta menos os pneus.",
  "Largada Relâmpago": "Ganha posições na largada.",
  Muralha: "Muito difícil de ultrapassar.",
  Predador: "Ultrapassa com mais facilidade.",
  "Volta Mágica": "Rende mais no classificatório.",
  "Cabeça Fria": "Raramente erra sob pressão.",
  "Engenheiro de Pista": "Acelera o desenvolvimento do carro.",
  "Queridinho da Mídia": "Aumenta o valor dos patrocínios.",
  Superstar: "Celebridade: atrai patrocinadores e deixa as ofertas até 25% maiores, mas pede salário alto e às vezes cai na noitada (moral, multas e faltas em eventos).",
  Encrenqueiro: "Pavio curto: briga com companheiro, imprensa e comissários. Mais toques na pista e multas de vez em quando.",
};

// weight: prioridade (quanto o setor rende em desempenho); multiplica custo e manutenção
export const FACILITIES: Record<FacilityKey, { name: string; effect: string; weight: number; tag: string }> = {
  windTunnel: { name: "Túnel de vento", effect: "Ganhos maiores no chassi e na aerodinâmica.", weight: 1.7, tag: "Desempenho" },
  engineering: { name: "Desenvolvimento de Equipe", effect: "Todos os projetos do carro rendem mais. No nível 10, a equipe pode fabricar o próprio motor.", weight: 1.6, tag: "Desempenho" },
  factory: { name: "Fábrica", effect: "Suspensão, freios e confiabilidade. Nos níveis 5 e 9, mais uma linha de desenvolvimento.", weight: 1.45, tag: "Desempenho" },
  simulator: { name: "Simulador", effect: "Tecnologia embarcada e evolução dos pilotos durante a temporada.", weight: 1.25, tag: "Desempenho" },
  pitCrew: { name: "Centro de pit stop", effect: "Paradas mais rápidas e menos erros nos boxes.", weight: 1.0, tag: "Corrida" },
  commercial: { name: "Comercial", effect: "Patrocínios mais valiosos e mais vagas de patrocinador. No nível 9, abre 2 vagas extras.", weight: 0.85, tag: "Dinheiro" },
  academy: { name: "Academy", effect: "Mais vagas e treino melhor para os jovens.", weight: 0.65, tag: "Pilotos" },
  scouting: { name: "Olheiros", effect: "Revela o potencial dos pilotos com mais precisão.", weight: 0.55, tag: "Pilotos" },
};
export const FACILITY_ORDER: FacilityKey[] = ["windTunnel", "engineering", "factory", "simulator", "pitCrew", "commercial", "academy", "scouting"];
export const FACILITY_MAX = 10;
/** Fibonacci: 1, 1, 2, 3, 5, 8, 13, 21, 34, 55 */
export function fib(n: number) {
  let a = 1, b = 1;
  for (let i = 2; i < n; i++) [a, b] = [b, a + b];
  return n <= 2 ? 1 : b;
}
/** Efeito de um nível (1–10) na escala de antes (que ia até 5): o nível 9 rende o que o antigo 5 rendia. */
export const facEff = (level: number) => 1 + (level - 1) * 0.5;

export const DEFAULT_MODS: Mods = { devLines: 0,
  negotiation: 0,
  devGain: 1,
  devCost: 1,
  sponsorValue: 1,
  costs: 1,
  facilityCost: 1,
  facilityTime: 1,
  pitLoss: 0,
  tyreDeg: 1,
  reliability: 0,
  driverGrowth: 1,
  quali: 0,
  prize: 1,
  scouting: 0,
  morale: 0,
  reputationGain: 1,
  supplierDiscount: 0,
  peak: 0,
};

export const PATHS: PathDef[] = [
  { id: "estrategista", name: "Estrategista", pro: "Pit stops 0,8 s mais rápidos e pneus duram 6% mais.", con: "Patrocinadores pagam 8% menos.", mods: { pitLoss: -0.8, tyreDeg: 0.94, sponsorValue: 0.92 } },
  { id: "negociador", name: "Negociador", pro: "+12% de chance de aceitação em qualquer negociação.", con: "Desenvolvimento do carro rende 8% menos.", mods: { negotiation: 0.12, devGain: 0.92 } },
  { id: "engenheiro", name: "Engenheiro", pro: "Desenvolve 2 peças ao mesmo tempo desde o início (ex.: eletrônica + suspensão) e projetos rendem 10% mais.", con: "Pilotos e patrocinadores negociam mais duro (-6%).", mods: { devGain: 1.1, negotiation: -0.06, devLines: 1 } },
  { id: "cacador", name: "Caçador de Talentos", pro: "Olheiros muito mais precisos e jovens evoluem 15% mais rápido.", con: "Reputação da equipe cresce 15% mais devagar.", mods: { scouting: 2, driverGrowth: 1.15, reputationGain: 0.85 } },
  { id: "marqueteiro", name: "Marqueteiro", pro: "Patrocínios valem 18% mais.", con: "Pit crew mais lenta (+0,6 s por parada).", mods: { sponsorValue: 1.18, pitLoss: 0.6 } },
  { id: "financista", name: "Financista", pro: "Custos operacionais 12% menores.", con: "Obras nas instalações levam 30% mais tempo.", mods: { costs: 0.88, facilityTime: 1.3 } },
  { id: "motivador", name: "Motivador", pro: "Pilotos com moral alta: mais constância e menos erros.", con: "Fornecedores dão menos desconto.", mods: { morale: 12, supplierDiscount: -0.12 } },
  { id: "visionario", name: "Visionário", pro: "Instalações 20% mais baratas e mais rápidas.", con: "Premiação de corrida 12% menor.", mods: { facilityCost: 0.8, facilityTime: 0.8, prize: 0.88 } },
  { id: "expiloto", name: "Ex-Piloto", pro: "Pilotos evoluem 10% mais e rendem mais no quali.", con: "Patrocinadores pagam 6% menos.", mods: { driverGrowth: 1.1, quali: 0.25, sponsorValue: 0.94 } },
  { id: "pragmatico", name: "Pragmático", pro: "Carro bem mais confiável (+8).", con: "Ritmo máximo 1% menor.", mods: { reliability: 8, peak: -0.01 } },
];

export const RULE_POOL: RuleProposal[] = [
  { id: "motor-congelado", name: "Motores congelados", desc: "O motor pesa menos no desempenho; o chassi passa a decidir mais.", weights: { engine: -0.08, chassis: 0.06, suspension: 0.02 } },
  { id: "pneu-duro", name: "Pneus mais duráveis", desc: "Desgaste de pneus cai 30%. Menos paradas, mais corridas de uma parada.", degMult: 0.7 },
  { id: "pneu-macio", name: "Pneus de alta degradação", desc: "Desgaste de pneus sobe 35%. Estratégia vira protagonista.", degMult: 1.35 },
  { id: "teto-gastos", name: "Teto de gastos no desenvolvimento", desc: "Projetos do carro custam 25% menos para todos.", devCostMult: 0.75 },
  { id: "aero-livre", name: "Aerodinâmica liberada", desc: "Chassi e aerodinâmica pesam muito mais.", weights: { chassis: 0.08, engine: -0.04, electronics: -0.02, gearbox: -0.02 } },
  { id: "pit-lento", name: "Limite de velocidade no pit menor", desc: "Cada parada custa 4 s a mais.", pitMult: 1.18 },
  { id: "sem-ordens", name: "Ordens de equipe proibidas", desc: "Como na F1 de 2003 a 2010: nada de mandar um piloto abrir passagem para o outro.", noTeamOrders: true },
  { id: "eletronica", name: "Pacote eletrônico aberto", desc: "Tecnologia embarcada e câmbio ganham peso.", weights: { electronics: 0.06, gearbox: 0.03, chassis: -0.05, clutch: -0.02, fuel: -0.02 } },
  { id: "reabastecimento", name: "Volta do reabastecimento", desc: "Os carros largam leves e reabastecem nas paradas: voltas mais rápidas, mas cada parada fica 4 s mais longa.", refuel: true },
  { id: "limite-pneus", name: "Limite de jogos de pneus", desc: "Só 2 saídas por treino livre e no máximo 2 voltas lançadas em cada sessão da classificação.", tyreLimit: true },
  { id: "novos-motores", name: "Abertura para novos fabricantes de motor", desc: "Duas marcas novas de motor entram na categoria, mais baratas e com muito a evoluir.", newEngines: true },
  { id: "motor-unico", name: "Motor único para todos", desc: "Um fornecedor de motor para a categoria inteira: o motor deixa de fazer diferença e o contrato fica 30% mais barato.", singleEngine: true, weights: { engine: -0.3 } },
  { id: "pneu-unico", name: "Uma marca de pneu", desc: "Todos usam o mesmo pneu, mais conservador: desgaste 10% menor.", tyreBrands: 1, degMult: 0.9 },
  { id: "pneu-duas", name: "Guerra de pneus: 2 marcas", desc: "Duas marcas de pneu no grid. Uma delas vai durar mais que a outra, e cada equipe é sorteada para uma.", tyreBrands: 2 },
  { id: "pneu-tres", name: "Guerra de pneus: 3 marcas", desc: "Três marcas de pneu: a diferença de durabilidade entre as equipes fica grande.", tyreBrands: 3 },
  { id: "pecas-contadas", name: "Peças com uso limitado", desc: "Motores e câmbios precisam durar mais: quebras ficam 40% mais frequentes, mas fornecedores cobram 10% menos.", failMult: 1.4, costMult: 0.9 },
  { id: "fim-de-semana-curto", name: "Fim de semana compacto", desc: "Só 2 treinos livres antes da classificação.", shortPractice: true },
  { id: "volta-unica", name: "Classificação de volta única", desc: "Cada piloto tem uma só volta lançada por sessão da classificação: errou, largou atrás.", singleLap: true },
];

export const NAMES: Record<string, { first: string[]; last: string[] }> = {
  BRA: { first: ["Gabriel", "Felipe", "Rafael", "Pedro", "Lucas", "Enzo", "Caio", "Thiago", "Bruno", "Vinícius", "Matheus", "Igor", "Eduardo", "Rodrigo", "Diego", "Arthur", "Henrique", "Murilo", "Davi", "Leonardo"], last: ["Ferraz", "Almeida", "Barreto", "Castilho", "Moraes", "Teixeira", "Pacheco", "Siqueira", "Rezende", "Nogueira", "Fontana", "Brandão", "Viana", "Queiroz", "Tavares", "Prado", "Lacerda", "Monteiro", "Coutinho", "Sampaio"] },
  ARG: { first: ["Franco", "Agustín", "Matías", "Nicolás", "Tomás", "Joaquín", "Facundo", "Santiago"], last: ["Echeverría", "Gutiérrez", "Bustos", "Ledesma", "Ponce", "Rinaldi", "Aguirre", "Sosa"] },
  GBR: { first: ["Oliver", "Harry", "Jack", "George", "James", "Callum", "Ethan", "Alfie", "Freddie", "Archie"], last: ["Whitmore", "Ashby", "Penrose", "Kendall", "Thornton", "Hargreaves", "Pembroke", "Ellison", "Barrow", "Coates"] },
  ITA: { first: ["Andrea", "Luca", "Matteo", "Lorenzo", "Gabriele", "Riccardo", "Alessio", "Tommaso"], last: ["Benedetti", "Carraro", "Fiorini", "Marchetti", "Ruggieri", "Pellegrini", "Galli", "Orsini"] },
  FRA: { first: ["Théo", "Hugo", "Victor", "Louis", "Raphaël", "Arthur", "Jules", "Maxime"], last: ["Delacroix", "Fournier", "Lambert", "Moreau", "Chevalier", "Rousseau", "Girard", "Leblanc"] },
  GER: { first: ["Lukas", "Felix", "Jonas", "Leon", "Maximilian", "Tim", "Niklas", "Paul"], last: ["Kessler", "Brandt", "Vogel", "Hartmann", "Lindner", "Kraus", "Engel", "Seidel"] },
  ESP: { first: ["Pablo", "Álvaro", "Sergio", "Marc", "Javier", "Iker", "Daniel", "Hugo"], last: ["Ortega", "Navarro", "Iglesias", "Serrano", "Vidal", "Cano", "Prieto", "Molina"] },
  NED: { first: ["Daan", "Sem", "Thijs", "Bram", "Ruben", "Jesse"], last: ["de Vries", "Bakker", "Visser", "Mulder", "van Dijk", "Smit"] },
  AUS: { first: ["Jack", "Cooper", "Riley", "Lachlan", "Mitchell"], last: ["Fletcher", "Doyle", "Brennan", "Calder", "Hollis"] },
  JPN: { first: ["Haruto", "Ren", "Sota", "Yuto", "Kaito", "Riku"], last: ["Nakamura", "Takeda", "Morita", "Fujikawa", "Sakamoto", "Ishida"] },
  USA: { first: ["Logan", "Tyler", "Mason", "Carter", "Brody", "Colton"], last: ["Hayes", "Bennett", "Sawyer", "Dalton", "Mercer", "Reeves"] },
  MEX: { first: ["Santiago", "Emiliano", "Diego", "Patricio", "Rodrigo"], last: ["Villarreal", "Cárdenas", "Robles", "Saldaña", "Treviño"] },
  FIN: { first: ["Eetu", "Joonas", "Aleksi", "Tuomas"], last: ["Laaksonen", "Nieminen", "Heikkilä", "Rantanen"] },
  CAN: { first: ["Liam", "Noah", "Owen", "Nathan"], last: ["Tremblay", "Gagnon", "MacLeod", "Bouchard"] },
  BEL: { first: ["Arne", "Wout", "Maxim", "Lars"], last: ["Peeters", "Janssens", "Maes", "Claes"] },
  POR: { first: ["Tiago", "Duarte", "Gonçalo", "Rúben"], last: ["Carvalho", "Pinto", "Gaspar", "Lobo"] },
  CHN: { first: ["Hao", "Yifan", "Zihan", "Junjie"], last: ["Zhou", "Liang", "Feng", "Tang"] },
  DEN: { first: ["Mads", "Emil", "Oscar", "Frederik"], last: ["Lund", "Holm", "Dahl", "Kjær"] },
  NZL: { first: ["Hamish", "Blake", "Finn"], last: ["Rutherford", "Kerr", "McAllister"] },
  URU: { first: ["Bruno", "Mateo", "Facundo"], last: ["Olivera", "Silveira", "Pereyra"] },
  COL: { first: ["Sebastián", "Andrés", "Camilo"], last: ["Restrepo", "Zuluaga", "Ospina"] },
};

// Nacionalidades por faixa de categoria (categorias de base são locais)
export const NAT_POOL: Record<"elite" | "mid" | "base", string[]> = {
  elite: ["GBR", "ITA", "FRA", "GER", "ESP", "NED", "AUS", "JPN", "USA", "MEX", "FIN", "CAN", "BRA", "ARG", "BEL", "DEN", "CHN", "NZL"],
  mid: ["GBR", "ITA", "FRA", "GER", "ESP", "NED", "BRA", "ARG", "USA", "MEX", "POR", "BEL", "JPN", "CHN", "DEN", "COL"],
  base: ["BRA", "BRA", "BRA", "BRA", "BRA", "ARG", "URU", "COL", "POR", "BRA", "MEX", "ARG"],
};

export const TEAM_WORDS = {
  prefix: ["Equipe", "Scuderia", "Racing", "Motorsport", "Team", "Corse", "Squadra", "Escuderia", "Garage", "Works"],
  core: ["Aurora", "Vértice", "Trovão", "Cobalto", "Falcão", "Kraken", "Meridian", "Onda", "Ferro", "Brasa", "Lince", "Atlas", "Nebulosa", "Ciclone", "Granito", "Tucano", "Carcará", "Jaguar Azul", "Sertão", "Litoral", "Serra", "Pampa", "Cerrado", "Vulcano", "Orion", "Polaris", "Sigma", "Delta", "Ômega", "Fênix", "Hélice", "Torque", "Pistão", "Apex", "Vácuo", "Zênite", "Corsário", "Eclipse", "Hidra", "Mustang", "Rotor", "Volt", "Nitro", "Baía", "Capivara", "Arara", "Ipê", "Quasar", "Tempestade", "Bigorna", "Jacaré", "Sabiá", "Gavião", "Tamanduá", "Onça", "Boitatá", "Saci", "Curupira", "Iara", "Jaguatirica", "Maritaca", "Quero-Quero", "Seriema", "Urutau", "Paineira", "Jequitibá", "Aroeira", "Mandacaru", "Caatinga", "Pantanal", "Mantiqueira", "Borborema", "Xingu", "Tapajós", "Araguaia", "Paraná", "Iguaçu", "Vento Sul", "Minuano", "Garoa", "Relâmpago", "Cometa", "Asteroide", "Meteoro", "Titã", "Netuno", "Saturno", "Andrômeda", "Centauro", "Pegasus", "Lyra", "Vega", "Rigel", "Sirius", "Antares", "Altair"],
};

export const PALETTE = [
  "#D7263D", "#1B998B", "#2E86AB", "#F46036", "#E2C044", "#5B2A86", "#0B6E4F", "#C1121F", "#003049", "#F77F00",
  "#7209B7", "#3A86FF", "#06D6A0", "#EF476F", "#118AB2", "#073B4C", "#8D99AE", "#E9C46A", "#264653", "#9B2226",
  "#00A6FB", "#FF5D8F", "#6A994E", "#BC6C25", "#4361EE", "#B5179E", "#2B2D42", "#FFB703", "#219EBC", "#FB8500",
];

// Elite semi-fictícia: remete ao grid real com nomes trocados
export const ELITE_TEAMS = [
  { name: "Taurus Racing", short: "TAU", nat: "AUT", colors: ["#1E2A5A", "#D7263D", "#F2C230"], shape: "bolt", rep: 92, perf: 90 },
  { name: "Papaya Racing", short: "PAP", nat: "GBR", colors: ["#FF8000", "#1B1F2B", "#47C7FC"], shape: "chevron", rep: 90, perf: 93 },
  { name: "Scuderia Rossaccia", short: "ROS", nat: "ITA", colors: ["#DC0000", "#F5D000", "#FFFFFF"], shape: "shield", rep: 96, perf: 88 },
  { name: "Argento GP", short: "ARG", nat: "GER", colors: ["#A8B3BD", "#00A19C", "#111827"], shape: "circle", rep: 93, perf: 89 },
  { name: "Ascot Green Racing", short: "ASC", nat: "GBR", colors: ["#00594F", "#CEDC00", "#FFFFFF"], shape: "wing", rep: 78, perf: 74 },
  { name: "Alpen Bleu", short: "ALP", nat: "FRA", colors: ["#0B2D72", "#FF87BC", "#FFFFFF"], shape: "diamond", rep: 74, perf: 70 },
  { name: "Wilton Racing", short: "WIL", nat: "GBR", colors: ["#005AFF", "#0A1A3A", "#FFFFFF"], shape: "hex", rep: 80, perf: 76 },
  { name: "Torino Junior", short: "TOJ", nat: "ITA", colors: ["#6692FF", "#FFFFFF", "#D7263D"], shape: "bolt", rep: 70, perf: 75 },
  { name: "Haskell Formula", short: "HAS", nat: "USA", colors: ["#E8E8E8", "#B6171E", "#1B1F2B"], shape: "stripe", rep: 66, perf: 71 },
  { name: "Ringwerk Racing", short: "RIN", nat: "GER", colors: ["#52575C", "#F50537", "#FFFFFF"], shape: "circle", rep: 72, perf: 69 },
] as const;

// [nome, sobrenome, nat, idade, número, ritmo-base, equipe-index]
export const ELITE_DRIVERS: [string, string, string, number, number, number, number, string[]][] = [
  ["Maks", "Verstraaten", "NED", 29, 1, 95, 0, ["Volta Mágica", "Predador", "Rei da Chuva"]],
  ["Yuto", "Tsunoga", "JPN", 26, 22, 80, 0, []],
  ["Landro", "Norvell", "GBR", 27, 4, 91, 1, ["Volta Mágica"]],
  ["Oskar", "Piastrelli", "AUS", 25, 81, 90, 1, ["Cabeça Fria"]],
  ["Charles", "Lecomte", "MON", 29, 16, 91, 2, ["Volta Mágica"]],
  ["Lewin", "Hamford", "GBR", 41, 44, 88, 2, ["Rei da Chuva", "Gestor de Pneus", "Queridinho da Mídia"]],
  ["Jorge", "Rossel", "GBR", 28, 63, 89, 3, ["Cabeça Fria"]],
  ["Kimi", "Antonetti", "ITA", 20, 12, 84, 3, []],
  ["Fernando", "Alcázar", "ESP", 45, 14, 86, 4, ["Muralha", "Predador", "Engenheiro de Pista"]],
  ["Lance", "Strollo", "CAN", 28, 18, 76, 4, []],
  ["Pierre", "Gasselin", "FRA", 30, 10, 81, 5, []],
  ["Franco", "Colaneri", "ARG", 23, 43, 78, 5, []],
  ["Alex", "Albion", "THA", 30, 23, 84, 6, ["Engenheiro de Pista"]],
  ["Carlos", "Sainte", "ESP", 32, 55, 85, 6, ["Gestor de Pneus"]],
  ["Isaac", "Hadjari", "FRA", 22, 6, 82, 7, []],
  ["Arvid", "Lindqvist", "SWE", 19, 37, 77, 7, []],
  ["Esteban", "Ocampo", "FRA", 30, 31, 80, 8, []],
  ["Oliver", "Bearden", "GBR", 21, 87, 80, 8, ["Largada Relâmpago"]],
  ["Nico", "Hulsman", "GER", 39, 27, 80, 9, ["Muralha"]],
  ["Gabriel", "Bortolin", "BRA", 22, 5, 81, 9, []],
  ["Sergio", "Pérea", "MEX", 37, 11, 80, -1, ["Gestor de Pneus", "Muralha"]],
  ["Valtteri", "Bottinen", "FIN", 37, 77, 79, -1, []],
  ["Liam", "Lawsen", "NZL", 24, 30, 79, -1, []],
  ["Felipe", "Drugovino", "BRA", 26, 9, 78, -1, ["Cabeça Fria"]],
];

export const TRACKS_DEF = [
  { id: "sp", name: "Circuito da Represa", country: "São Paulo", nat: "BRA", kind: "mista", rain: 0.35, ov: 0.65, deg: 1.1, base: 71 },
  { id: "mon", name: "Circuito do Principado", country: "Mônaco", nat: "MON", kind: "rua", rain: 0.1, ov: 0.12, deg: 0.7, base: 73 },
  { id: "ita", name: "Autodromo del Parco", country: "Itália", nat: "ITA", kind: "rápida", rain: 0.15, ov: 0.75, deg: 0.9, base: 81 },
  { id: "gbr", name: "Aeródromo Real", country: "Inglaterra", nat: "GBR", kind: "rápida", rain: 0.4, ov: 0.6, deg: 1.15, base: 87 },
  { id: "bel", name: "Circuito das Ardenas", country: "Bélgica", nat: "BEL", kind: "rápida", rain: 0.45, ov: 0.7, deg: 1.0, base: 105 },
  { id: "jpn", name: "Circuito do Oito", country: "Japão", nat: "JPN", kind: "mista", rain: 0.3, ov: 0.4, deg: 1.2, base: 90 },
  { id: "hun", name: "Anel da Planície", country: "Hungria", nat: "HUN", kind: "travada", rain: 0.15, ov: 0.25, deg: 1.1, base: 78 },
  { id: "sin", name: "Circuito da Baía Noturna", country: "Singapura", nat: "SGP", kind: "rua", rain: 0.3, ov: 0.3, deg: 1.0, base: 95 },
  { id: "aus", name: "Parque do Lago", country: "Austrália", nat: "AUS", kind: "mista", rain: 0.2, ov: 0.5, deg: 0.95, base: 80 },
  { id: "can", name: "Circuito da Ilha", country: "Canadá", nat: "CAN", kind: "rápida", rain: 0.25, ov: 0.7, deg: 0.85, base: 74 },
  { id: "usa", name: "Circuito das Américas do Sul", country: "Texas", nat: "USA", kind: "mista", rain: 0.15, ov: 0.6, deg: 1.15, base: 96 },
  { id: "mex", name: "Autódromo dos Irmãos", country: "México", nat: "MEX", kind: "rápida", rain: 0.1, ov: 0.55, deg: 0.9, base: 78 },
  { id: "esp", name: "Circuito da Catalunha Alta", country: "Espanha", nat: "ESP", kind: "travada", rain: 0.1, ov: 0.35, deg: 1.3, base: 76 },
  { id: "aut", name: "Anel dos Alpes", country: "Áustria", nat: "AUT", kind: "rápida", rain: 0.3, ov: 0.75, deg: 1.0, base: 66 },
  { id: "ned", name: "Circuito das Dunas", country: "Holanda", nat: "NED", kind: "travada", rain: 0.35, ov: 0.25, deg: 1.05, base: 72 },
  { id: "arg", name: "Autódromo do Prata", country: "Buenos Aires", nat: "ARG", kind: "mista", rain: 0.25, ov: 0.55, deg: 1.0, base: 77 },
  { id: "goi", name: "Circuito do Cerrado", country: "Goiânia", nat: "BRA", kind: "mista", rain: 0.2, ov: 0.5, deg: 1.05, base: 79 },
  { id: "cur", name: "Anel das Araucárias", country: "Curitiba", nat: "BRA", kind: "travada", rain: 0.45, ov: 0.35, deg: 1.0, base: 70 },
  { id: "car", name: "Circuito da Serra Gaúcha", country: "Rio Grande do Sul", nat: "BRA", kind: "mista", rain: 0.4, ov: 0.45, deg: 1.1, base: 68 },
  { id: "bah", name: "Circuito do Deserto", country: "Bahrein", nat: "BHR", kind: "travada", rain: 0.02, ov: 0.65, deg: 1.35, base: 92 },
] as const;

// Pistas de endurance: longas, com retas enormes. base = volta de referência da classe mais rápida (s)
export const ENDURANCE_TRACKS_DEF = [
  { id: "e-sarthe", name: "Circuito das 24 Horas", country: "França", nat: "FRA", km: 13.6, rain: 0.3, ov: 0.8, deg: 0.9, base: 212 },
  { id: "e-norte", name: "Anel Verde do Norte", country: "Alemanha", nat: "GER", km: 25.3, rain: 0.45, ov: 0.6, deg: 1.0, base: 500 },
  { id: "e-ardenas", name: "Ardenas Longo", country: "Bélgica", nat: "BEL", km: 7.0, rain: 0.45, ov: 0.75, deg: 1.0, base: 128 },
  { id: "e-florida", name: "Aeródromo da Flórida", country: "EUA", nat: "USA", km: 6.0, rain: 0.25, ov: 0.65, deg: 1.25, base: 112 },
  { id: "e-panorama", name: "Monte Panorama do Sul", country: "Austrália", nat: "AUS", km: 6.2, rain: 0.2, ov: 0.5, deg: 1.1, base: 122 },
  { id: "e-fuji", name: "Circuito do Monte Sagrado", country: "Japão", nat: "JPN", km: 4.6, rain: 0.35, ov: 0.6, deg: 1.0, base: 92 },
  { id: "e-seis", name: "Autódromo das Seis Horas", country: "Goiás", nat: "BRA", km: 4.3, rain: 0.2, ov: 0.55, deg: 1.05, base: 86 },
  { id: "e-serra", name: "Circuito da Serra Longa", country: "Rio Grande do Sul", nat: "BRA", km: 5.8, rain: 0.4, ov: 0.55, deg: 1.1, base: 108 },
] as const;

export const SUPPLIER_DEF = {
  engine: [
    ["Ferrum Motori", 88, 82, 9000, 1, 3],
    ["Mercator Hybrid", 92, 88, 11000, 1, 2],
    ["Hondara Power", 90, 84, 9500, 1, 2],
    ["Renova Sport", 78, 74, 5200, 1, 4],
    ["Ringwerk V6", 80, 70, 6000, 1, 3],
    ["Cosmo Motori", 74, 80, 2600, 2, 6],
    ["Mecachrome-Sul", 70, 85, 1700, 3, 8],
    ["Fordham Ecoboost", 66, 78, 900, 4, 10],
    ["Motores Paulista", 58, 72, 420, 6, 10],
    ["Toyoshi Formula", 72, 90, 1300, 4, 9],
    ["Volkswerk 1.6", 55, 88, 300, 8, 10],
  ],
  gearbox: [
    ["Xtrion Racing", 90, 86, 1800, 1, 4],
    ["Hewlett Box", 80, 88, 700, 2, 8],
    ["Sadeo Transmissões", 74, 80, 380, 4, 10],
    ["Câmbios Ribeirão", 60, 74, 140, 7, 10],
    ["Quaife Line", 68, 90, 260, 5, 10],
  ],
  clutch: [
    ["AP Pista", 90, 88, 600, 1, 6],
    ["Saxon Clutch", 80, 84, 260, 2, 9],
    ["Tilden Racing", 72, 90, 140, 4, 10],
    ["Embreagens Vale", 60, 76, 60, 7, 10],
  ],
  fuel: [
    ["Shellux V-Power", 90, 90, 1500, 1, 5],
    ["Petrovia Podium", 84, 88, 700, 1, 8],
    ["Castellan Edge", 78, 85, 380, 2, 10],
    ["Arabesque Energy", 88, 82, 1300, 1, 4],
    ["Combustíveis Ipiranguinha", 62, 80, 90, 6, 10],
  ],
} as const;

export const SPONSOR_DEF: [string, string, number][] = [
  ["Banco Meridiano", "Banco", 80], ["Volt Energy Drink", "Energético", 70], ["NexaCloud", "Tecnologia", 85],
  ["TeleVértice", "Telecom", 65], ["Cervejaria Serra Alta", "Bebidas", 55], ["AeroLíneas Aurora", "Aviação", 75],
  ["Orbital Watches", "Relógios", 90], ["Kripta Exchange", "Cripto", 60], ["Pneus Granito", "Automotivo", 40],
  ["Lubrax Prime", "Lubrificantes", 50], ["Mercado Capivara", "Varejo", 35], ["Café Cerrado", "Alimentos", 30],
  ["Seguros Atlas", "Seguros", 58], ["Hélice Logística", "Logística", 45], ["Quasar Games", "Games", 52],
  ["Farmácias Ipê", "Saúde", 38], ["Construtora Bigorna", "Construção", 33], ["Rádio Pampa FM", "Mídia", 20],
  ["Auto Peças Tucano", "Automotivo", 22], ["Açaí Litoral", "Alimentos", 18], ["Moto Delta", "Motos", 28],
  ["Fintech Orion", "Banco", 62], ["Luxe Couture", "Moda", 78], ["Solaris Energia", "Energia", 68],
  ["Imobiliária Baía", "Imóveis", 25], ["Óticas Zênite", "Varejo", 26], ["Grupo Sertão Agro", "Agronegócio", 48],
  ["Streamly", "Streaming", 72], ["Pizzaria Pistão", "Alimentos", 12], ["Academia Torque", "Fitness", 15],
  ["Borracharia Ligeiro", "Automotivo", 8], ["Sorveteria Polar", "Alimentos", 10], ["Gráfica Ponteiro", "Serviços", 11],
  ["Posto Avenida", "Combustível", 14], ["Rede Hortifruti Verde", "Varejo", 16], ["Escola de Idiomas Ponte", "Educação", 17],
  ["Clínica Sorriso Pleno", "Saúde", 19], ["Barbearia Navalha", "Serviços", 9], ["Transportes Carcará", "Logística", 23],
  ["Loja de Tintas Arco-Íris", "Construção", 21], ["Cooperativa Vale Verde", "Agronegócio", 27], ["Pet Shop Focinho", "Varejo", 13],
  ["Energia dos Ventos", "Energia", 36], ["Faculdade Horizonte", "Educação", 31], ["Concessionária Rota", "Automotivo", 34],
  ["Isotônico Hydra", "Bebidas", 44], ["Chocolates Montanha", "Alimentos", 41], ["Plano de Saúde Vida+", "Saúde", 46],
  ["Bike & Cia", "Esportes", 24], ["Material Esportivo Raia", "Esportes", 39], ["App de Entregas Já", "Tecnologia", 49],
  ["Seguradora Escudo", "Seguros", 53], ["Telefonia Pulsar", "Telecom", 57], ["Cimento Rocha Forte", "Construção", 43],
  ["Banco Cooperado Sul", "Banco", 47], ["Linhas Aéreas Condor", "Aviação", 66], ["Relógios Meridian", "Relógios", 74],
  ["Petro Austral", "Combustível", 82], ["Holding Atlântida", "Investimentos", 88], ["Montadora Vértice", "Automotivo", 92],
];
