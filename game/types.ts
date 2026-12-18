export type InHousePart = "chassis" | "suspension" | "brakes" | "electronics";
export type SuppliedPart = "engine" | "gearbox" | "clutch" | "fuel";
export type PartKey = InHousePart | SuppliedPart;

export type SkillKey = "pace" | "racecraft" | "consistency" | "tyre" | "wet" | "feedback";

export interface Contract {
  salary: number; // por temporada
  untilYear: number; // última temporada do contrato
  signingBonus: number; // luvas (pagas na assinatura)
  winBonus: number;
  podiumBonus: number;
  pointsBonus: number; // por ponto marcado
  releaseClause: number; // multa rescisória
  status: "num1" | "num2" | "equal";
  reserveFor?: string; // substituto temporário de um piloto lesionado
  fromAcademy?: boolean; // volta para a Academy quando o titular se recuperar
  pays?: number; // piloto pagante: quanto ele paga à equipe por corrida que disputa
  payRole?: "titular" | "reserva"; // reserva pagante entra no lugar de um titular antes da corrida
}

export interface DriverStats {
  races: number;
  wins: number;
  podiums: number;
  points: number;
  titles: number;
  poles: number;
  wetWins: number;
}

export type Discipline = "formula" | "endurance" | "poli";

export interface Driver {
  id: string;
  first: string;
  last: string;
  nat: string; // código de país
  age: number;
  number: number;
  skills: Record<SkillKey, number>;
  potential: number; // oculto
  scoutLo: number; // faixa revelada do potencial
  scoutHi: number;
  traits: string[];
  reputation: number; // 0-100
  morale: number; // 0-100
  teamId: string | null;
  contract: Contract | null;
  academy: boolean;
  injury?: { weeksLeft: number; weeks: number; what: string };
  counters?: (Contract & { years: number })[]; // contrapropostas que ele mesmo fez (valem até a próxima janela)
  retired?: boolean;
  stats: DriverStats;
  season: { points: number; wins: number; podiums: number; best: number };
  negotiationsLeft?: number;
  mood?: number; // tolerância na negociação atual
  legend?: string; // piloto real a que remete
  discipline?: Discipline; // especialidade (fórmula, endurance ou os dois)
  wealth?: number; // piloto pagante: quanto dinheiro ele traz (fator; o valor cresce com a categoria)
  lowMorale?: number; // semanas seguidas com moral abaixo de 20
}

export interface LogoSpec {
  shape: "shield" | "circle" | "chevron" | "diamond" | "hex" | "wing" | "bolt" | "stripe";
  seed: number;
  mono: string; // sigla
  layers?: import("./emblem").EmblemLayer[];
}

export interface Team {
  id: string;
  name: string;
  short: string;
  nat: string;
  colors: { primary: string; secondary: string; accent: string };
  logo: LogoSpec;
  tier: number; // 1 = elite, 10 = base
  driverIds: string[]; // escalação ativa
  injured?: string[]; // lesionados (continuam com contrato, fora da escalação)
  bench?: string[]; // recuperados sem vaga na escalação
  parts: Record<PartKey, number>; // 0-100 relativo à categoria
  reliability: number; // 0-100
  reputation: number;
  isPlayer: boolean;
  season: { points: number; wins: number; podiums: number };
  history: { year: number; tier: number; pos: number }[];
}

export interface Category {
  tier: number;
  name: string;
  short: string;
  driverLevel: [number, number];
  budgetScale: number; // multiplicador de dinheiro
  laps: [number, number];
  family?: "formula" | "endurance";
  car?: "formula" | "proto" | "gt" | "touring";
  classFactor?: number; // endurance: ritmo relativo da classe (1 = mais rápida)
  hours?: number; // endurance: duração real da prova
  minutes1x?: number; // endurance: duração em 1×
  companions?: number[]; // classes que dividem a pista
}

export interface Track {
  id: string;
  name: string;
  country: string;
  nat: string;
  kind: "rápida" | "travada" | "mista" | "rua" | "endurance";
  km?: number;
  endurance?: boolean;
  laps: number;
  baseLap: number;
  overtaking: number; // 0-1 (1 = fácil)
  rainChance: number;
  deg: number;
  seed: number;
}

export interface RaceEvent {
  round: number;
  trackId: string;
  week: number;
  done: boolean;
  result?: RaceResultRow[];
  pole?: string;
  fastest?: string;
  wet?: boolean;
}

export interface RaceResultRow {
  driverId: string;
  teamId: string;
  crew?: string[];
  cls?: number;
  pos: number; // 0 = DNF
  grid: number;
  points: number;
  dnf?: string;
  gap?: string;
  best?: number;
  pen?: number; // segundos de punição somados
}

export interface Supplier {
  id: string;
  part: SuppliedPart;
  name: string;
  logo: LogoSpec;
  color: string;
  performance: number; // 0-100 relativo
  reliability: number;
  cost: number; // por temporada (escala tier base)
  minTier: number; // melhor tier que atende (1 = atende até elite)
  maxTier: number;
}

export interface SupplierDeal {
  supplierId: string;
  cost: number;
  untilYear: number;
}

export interface SponsorObjective {
  kind: "champPos" | "podium" | "win" | "points" | "finishBoth";
  target: number;
  bonus: number;
}

export interface Sponsor {
  id: string;
  name: string;
  industry: string;
  logo: LogoSpec;
  color: string;
  prestige: number; // 0-100
}

export interface SponsorDeal {
  sponsorId: string;
  slot: "principal" | "secundário";
  base: number; // por temporada
  untilYear: number;
  objectives: SponsorObjective[];
  earned: number;
  paid?: number; // parcelas já recebidas
  tolerance?: number; // corridas seguidas sem cumprir que o patrocinador aceita (3 ou 5)
  misses?: number; // corridas seguidas sem cumprir
}

export interface SponsorOffer extends SponsorDeal {
  id: string;
  patience: number;
  weeksLeft?: number; // semanas até a oferta expirar
  counterPct?: number; // aumento que o patrocinador topa depois de recusar o pedido
  asked?: number; // quanto já se subiu sobre o valor inicial (%)
}

export type FacilityKey =
  | "factory"
  | "windTunnel"
  | "simulator"
  | "pitCrew"
  | "academy"
  | "scouting"
  | "commercial"
  | "engineering"; // Desenvolvimento de Equipe (no nível 10 libera o motor próprio)

export interface FacilityState {
  level: number;
  building?: { toLevel: number; weeksLeft: number };
}

export interface DevProject {
  id: string;
  part: InHousePart | "engine"; // "engine" só com motor próprio
  focus: "seguro" | "equilibrado" | "agressivo";
  weeksTotal: number;
  weeksLeft: number;
  cost: number;
  expectedGain: [number, number];
}

export interface PathDef {
  id: string;
  name: string;
  pro: string;
  con: string;
  mods: Partial<Mods>;
}

export interface Mods {
  negotiation: number; // +% aceitação
  devGain: number; // multiplicador ganho dev
  devCost: number;
  sponsorValue: number;
  costs: number; // multiplicador custos gerais
  facilityCost: number;
  facilityTime: number;
  pitLoss: number; // segundos
  tyreDeg: number; // multiplicador
  reliability: number; // pontos
  driverGrowth: number; // multiplicador
  quali: number; // bônus de ritmo
  prize: number; // multiplicador premiação
  scouting: number; // precisão extra
  morale: number;
  reputationGain: number;
  supplierDiscount: number; // chance extra
  peak: number; // pace %
  devLines: number; // linhas de desenvolvimento extras
}

export interface NewsItem {
  id: string;
  year: number;
  week: number;
  title: string;
  body?: string;
  tone: "good" | "bad" | "info";
}

export interface RuleProposal {
  id: string;
  name: string;
  desc: string;
  weights?: Partial<Record<PartKey, number>>;
  degMult?: number;
  devCostMult?: number;
  pitMult?: number;
  noTeamOrders?: boolean;
  failMult?: number; // multiplica a chance de quebra
  refuel?: boolean; // fórmula com reabastecimento: carro mais leve, parada mais longa
  tyreLimit?: boolean; // jogos de pneus limitados no fim de semana
  shortPractice?: boolean; // só 2 treinos livres
  singleLap?: boolean; // classificação de volta única
  tyreBrands?: number; // 1, 2 ou 3 marcas de pneu no grid
  newEngines?: boolean; // novos fabricantes de motor entram na categoria
  singleEngine?: boolean; // motor único para todos
  costMult?: number; // fornecedores ficam mais caros/baratos
}

export interface FinanceLine {
  year: number;
  week: number;
  label: string;
  amount: number;
}

export interface Celebration {
  id: string;
  kind: "win" | "podium" | "driverTitle" | "teamTitle";
  title: string;
  body: string;
  driverIds?: string[];
  year: number;
}

export interface RaceMods {
  pit?: number; // segundos a mais (ou a menos) parado no box, carros do jogador
  pace?: Record<string, number>; // segundos por volta ganhos (piloto ou "*" para todos)
  err?: Record<string, number>; // multiplicador de erro (piloto ou "*")
  notes?: string[]; // o que vale para a próxima corrida
}

export interface PendingDilemma {
  id: string;
  ctx: Record<string, string | number>;
  week: number;
  year: number;
}

export interface Player {
  dilemma?: PendingDilemma; // decisão esperando resposta
  dilemmaLog?: { id: string; year: number; week: number }[];
  raceMods?: RaceMods; // efeitos de dilemas na próxima corrida
  lineupSwap?: { out: string; in: string; event: number }; // reserva pagante escalado nesta corrida
  pressLog?: { event: number; ids: string[] };
  ownEngine?: { since: number; reliability: number }; // motor próprio (Desenvolvimento de Equipe nível 10)
  weekend?: WeekendState; // treinos do fim de semana de corrida em andamento // quem já foi comentado na imprensa após a última corrida
  relations?: Record<string, number>; // relação entre pilotos da equipe (0–100), chave "idA|idB"
  teamId: string;
  manager: string;
  pathId: string;
  money: number;
  facilities: Record<FacilityKey, FacilityState>;
  sponsors: SponsorDeal[];
  sponsorOffers: SponsorOffer[];
  suppliers: Partial<Record<SuppliedPart, SupplierDeal>>;
  supplierHaggles: Record<string, number>;
  dev: DevProject[];
  academy: string[]; // ids
  scoutPool: string[];
  finance: FinanceLine[];
  promotionOffer?: number | null;
  celebrations?: Celebration[]; // vitórias e títulos a comemorar no painel
  familyOffer?: number | null; // convite para mudar de família (tier de destino)
  seasonsPlayed: number;
}

export interface Strategy {
  startTyre: "macio" | "médio" | "duro";
  stops: number;
  pace: "atacar" | "normal" | "poupar";
  startDriver?: number; // endurance: índice do piloto que larga
  doubleStint?: boolean; // endurance: pneus para dois stints
  plan?: ("macio" | "médio" | "duro")[]; // fórmula: compostos de cada parada, em ordem
  startFuel?: number; // endurance: fração do tanque na largada (0,3–1)
  refuel?: number; // endurance: fração do tanque em cada reabastecimento (0,3–1)
}

// ——— acerto do carro e fim de semana de corrida ———
export type SetupKey = "asa" | "suspensao" | "altura" | "marchas" | "freio";
export type Setup = Record<SetupKey, number>; // cliques de -5 a +5
export interface PracticeHint {
  key: SetupKey;
  dir: -1 | 1; // -1: diminuir, +1: aumentar
  strong: boolean;
}
export interface PracticeRun {
  session: number;
  driverId: string;
  laps: number;
  setup: Setup;
  times: number[];
  read: number; // quanto o piloto acha que o carro está acertado (0–100)
  hints: PracticeHint[];
  ok: SetupKey[];
  shift?: boolean; // a pista mudou durante essa saída e o acerto caiu
}
export interface WeekendState {
  locked?: Record<string, boolean>; // acerto travado (não muda mais e não corre risco de cair)
  drift?: Record<string, Setup>; // quanto a pista mudou desde o início do fim de semana
  event: number;
  phase: "pratica" | "quali";
  session: number; // treino atual (0 = TL1 ou sessão adaptativa)
  sessions: number; // 3 na fórmula, 1 no endurance
  runsLeft: Record<string, number>; // saídas que cada piloto ainda tem nesta sessão
  setup: Record<string, Setup>; // fórmula: por piloto; endurance: "car"
  runs: PracticeRun[];
}

export interface World {
  version: number;
  seed: number;
  year: number; // temporada vigente
  week: number; // 1..52
  tracks: Track[];
  calendar: RaceEvent[];
  teams: Record<string, Team>;
  drivers: Record<string, Driver>;
  suppliers: Supplier[];
  sponsors: Sponsor[];
  player: Player;
  news: NewsItem[];
  rules: {
    proposals: RuleProposal[];
    voted?: string;
    active?: RuleProposal | null;
    voteWeek: number;
    bribes?: { teamId: string; proposalId: string; cost: number }[]; // representantes enviados nesta votação
    tyreBrand?: Record<string, number>; // marca de pneu de cada equipe (quando há guerra de pneus)
  };
  champions: { year: number; tier: number; driver: string; team: string }[];
  phase: "preseason" | "season" | "offseason";
  idCounter: number;
  saveFormat?: number; // formato do save (para a auditoria saber se as atualizações já foram aplicadas)
}
