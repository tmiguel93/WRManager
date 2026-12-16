// Pilotos pagantes: trazem dinheiro por corrida que disputam.
import { cat, isEndurance, seatsFor } from "./data";
import { addFinance, money, pushNews } from "./market";
import type { Driver, Team, World } from "./types";

export const MAX_PAY_RESERVES = 2;

/** Quanto o piloto paga por corrida nesta categoria. Cresce aos poucos com o nível da categoria. */
export function payFee(d: Driver, tier: number) {
  if (!d.wealth) return 0;
  return Math.max(1, Math.round(cat(tier).budgetScale * 22 * d.wealth * (isEndurance(tier) ? 1.25 : 1)));
}

export const isPayer = (d: Driver | undefined) => !!d && (d.wealth ?? 0) > 0;

export function payReserves(world: World, team: Team) {
  return (team.bench || []).map((id) => world.drivers[id]).filter((d) => d?.contract?.payRole === "reserva");
}

/** Contrata um piloto pagante como titular (ocupa vaga) ou como reserva pagante (fica no banco). */
export function signPayDriver(world: World, d: Driver, team: Team, role: "titular" | "reserva") {
  if (!isPayer(d)) return "Esse piloto não traz patrocínio pessoal.";
  if (d.teamId) return "Ele está sob contrato com outra equipe.";
  if (role === "titular" && team.driverIds.length >= seatsFor(team.tier)) return "Não há vaga de titular. Contrate como reserva pagante ou libere uma vaga.";
  if (role === "reserva" && payReserves(world, team).length >= MAX_PAY_RESERVES) return `Limite de ${MAX_PAY_RESERVES} reservas pagantes.`;
  const fee = payFee(d, team.tier);
  const contractYear = world.week >= 47 ? world.year + 1 : world.year;
  d.contract = {
    salary: 0,
    untilYear: contractYear,
    signingBonus: 0,
    winBonus: 0,
    podiumBonus: 0,
    pointsBonus: 0,
    releaseClause: Math.round(fee * 2),
    status: role === "titular" ? "num2" : "equal",
    pays: fee,
    payRole: role,
  };
  d.teamId = team.id;
  d.academy = false;
  world.player.academy = world.player.academy.filter((x) => x !== d.id);
  if (role === "titular") team.driverIds.push(d.id);
  else team.bench = [...(team.bench || []), d.id];
  pushNews(
    world,
    `${d.first} ${d.last} chega como piloto pagante`,
    "good",
    role === "titular"
      ? `Assume uma vaga de titular até ${contractYear} e paga ${money(fee)} por corrida disputada.`
      : `Fica como reserva até ${contractYear}. Pode entrar no lugar de um titular (menos o 1º piloto) antes de cada corrida, pagando ${money(fee)} por corrida.`,
  );
  return null;
}

/** Escala o reserva pagante no lugar de um titular só nesta corrida. O titular não perde moral. */
export function swapInPayDriver(world: World, payId: string, outId: string, eventIndex: number) {
  const team = world.teams[world.player.teamId];
  const pay = world.drivers[payId];
  const out = world.drivers[outId];
  if (!pay || pay.contract?.payRole !== "reserva" || !(team.bench || []).includes(payId)) return "Reserva pagante não encontrado.";
  if (!out || !team.driverIds.includes(outId)) return "Titular não encontrado.";
  if (out.contract?.status === "num1") return `${out.last} é o 1º piloto: não pode ser substituído.`;
  if (out.contract?.payRole === "titular") return `${out.last} também é pagante e tem vaga garantida no contrato.`;
  if (world.player.lineupSwap) undoPaySwap(world);
  team.driverIds = team.driverIds.map((x) => (x === outId ? payId : x));
  team.bench = [...(team.bench || []).filter((x) => x !== payId), outId];
  world.player.lineupSwap = { out: outId, in: payId, event: eventIndex };
  return null;
}

/** Desfaz a troca (volta o titular). Chamado ao fim da corrida ou se o jogador mudar de ideia. */
export function undoPaySwap(world: World) {
  const sw = world.player.lineupSwap;
  if (!sw) return;
  const team = world.teams[world.player.teamId];
  if (team.driverIds.includes(sw.in) && (team.bench || []).includes(sw.out)) {
    team.driverIds = team.driverIds.map((x) => (x === sw.in ? sw.out : x));
    team.bench = [...(team.bench || []).filter((x) => x !== sw.out), sw.in];
  }
  world.player.lineupSwap = undefined;
}

/** Cobra dos pagantes que correram. */
export function chargePayDrivers(world: World, raced: Driver[]) {
  for (const d of raced) {
    const fee = d.contract?.pays;
    if (fee) addFinance(world, `Piloto pagante: ${d.last}`, fee);
  }
}
