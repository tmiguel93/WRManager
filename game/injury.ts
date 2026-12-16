// Lesões: um acidente pode tirar o piloto de 2 semanas a 1 mês. A vaga abre na escalação e a equipe
// escala um substituto (Academy ou reserva contratado até a volta do titular).
import { seatsFor } from "./data";
import { ovr } from "./generate";
import { addFinance, driverDemand, money, pushNews } from "./market";
import type { Driver, Team, World } from "./types";

export const INJURY_KINDS = ["fratura no punho", "concussão", "costela trincada", "lesão no pescoço", "entorse no tornozelo", "lesão no ombro"];

const fullName = (d: Driver) => `${d.first} ${d.last}`;

export function injuredOf(w: World, t: Team) {
  return (t.injured || []).map((id) => w.drivers[id]).filter(Boolean);
}

/** Taxa para contratar um reserva até a volta do titular (paga na hora). */
export function reserveFee(w: World, d: Driver, weeks: number) {
  const t = w.teams[w.player.teamId];
  // valores do jogo em milhares; mínimo de 1 mil
  return Math.max(1, Math.round(((driverDemand(w, d, t) * Math.max(2, weeks)) / 52) * 1.25));
}

export function applyInjury(w: World, id: string, weeks: number, what: string) {
  const d = w.drivers[id];
  if (!d || !d.teamId || d.injury) return;
  const t = w.teams[d.teamId];
  d.injury = { weeksLeft: weeks, weeks, what };
  t.driverIds = t.driverIds.filter((x) => x !== id);
  t.injured = [...(t.injured || []), id];
  if (t.isPlayer) {
    pushNews(w, `${fullName(d)} está lesionado`, "bad", `Diagnóstico: ${what}. Fica fora por ${weeks} semanas. Escale um substituto na tela de Pilotos: suba alguém da Academy ou contrate um reserva.`);
    return;
  }
  // equipes da IA chamam o melhor agente livre como reserva
  const free = Object.values(w.drivers)
    .filter((x) => !x.teamId && !x.academy && !x.retired && !x.injury && x.age >= 16)
    .sort((a, b) => ovr(b) - ovr(a));
  const pick = free[Math.floor(free.length * 0.3)] || free[0];
  if (pick) hireReserve(w, t, pick, id, 0);
}

function hireReserve(w: World, t: Team, r: Driver, forId: string, fee: number) {
  const fromAcademy = r.academy;
  if (fromAcademy) {
    r.academy = false;
    w.player.academy = w.player.academy.filter((x) => x !== r.id);
  }
  r.teamId = t.id;
  r.contract = { salary: 0, untilYear: w.year, signingBonus: 0, winBonus: 0, podiumBonus: 0, pointsBonus: 0, releaseClause: 0, status: "num2", reserveFor: forId, fromAcademy };
  t.driverIds.push(r.id);
  if (fee) addFinance(w, `Reserva: ${r.last}`, -fee);
}

/** Opções de substituto para um lesionado da equipe do jogador. */
export function reserveOptions(w: World, forId: string) {
  const inj = w.drivers[forId];
  const weeks = inj?.injury?.weeksLeft ?? 2;
  const academy = w.player.academy.map((id) => w.drivers[id]).filter((d) => d && d.age >= 15 && !d.injury);
  const free = Object.values(w.drivers)
    .filter((x) => !x.teamId && !x.academy && !x.retired && !x.injury && x.age >= 16)
    .sort((a, b) => ovr(b) - ovr(a))
    .slice(0, 8)
    .map((d) => ({ d, fee: reserveFee(w, d, weeks) }));
  return { academy, free, weeks };
}

export function signReserve(w: World, driverId: string, forId: string): string | null {
  const t = w.teams[w.player.teamId];
  if (t.driverIds.length >= seatsFor(t.tier)) return "A escalação já está completa.";
  const r = w.drivers[driverId];
  const inj = w.drivers[forId];
  if (!r || !inj?.injury) return "Piloto indisponível.";
  const fee = r.academy ? 0 : reserveFee(w, r, inj.injury.weeksLeft);
  // sem caixa a taxa vira dívida: uma lesão nunca pode travar a temporada
  const debt = fee > w.player.money;
  hireReserve(w, t, r, forId, fee);
  pushNews(w, `${fullName(r)} substitui ${inj.last}`, debt ? "bad" : "info", r.contract?.fromAcademy ? "Sobe da Academy enquanto o titular se recupera." : `Reserva contratado até a volta do titular${fee ? ` por ${money(fee)}` : ""}.${debt ? " O caixa não cobria a taxa: o valor entrou como dívida." : ""}`);
  return null;
}

function releaseReserve(w: World, t: Team, r: Driver) {
  t.driverIds = t.driverIds.filter((x) => x !== r.id);
  const back = r.contract?.fromAcademy && t.isPlayer;
  r.teamId = null;
  r.contract = null;
  if (back) {
    r.academy = true;
    w.player.academy.push(r.id);
  }
}

/** Toda semana: recuperação. O titular volta e o substituto sai. */
export function weeklyInjuries(w: World) {
  for (const d of Object.values(w.drivers)) {
    if (!d.injury) continue;
    d.injury.weeksLeft -= 1;
    if (d.injury.weeksLeft > 0) continue;
    d.injury = undefined;
    const t = d.teamId ? w.teams[d.teamId] : null;
    if (!t) continue;
    t.injured = (t.injured || []).filter((x) => x !== d.id);
    const sub = t.driverIds.map((id) => w.drivers[id]).find((x) => x?.contract?.reserveFor === d.id);
    if (sub) releaseReserve(w, t, sub);
    if (t.driverIds.length < seatsFor(t.tier)) {
      t.driverIds.push(d.id);
      if (t.isPlayer) pushNews(w, `${fullName(d)} está de volta`, "good", sub ? `${sub.last} deixa a escalação${sub.academy ? " e volta para a Academy" : ""}.` : "Liberado pelos médicos.");
    } else {
      t.bench = [...(t.bench || []), d.id];
      if (t.isPlayer) pushNews(w, `${fullName(d)} está recuperado, mas sem vaga`, "info", "A escalação está completa. Na tela de Pilotos dá para colocá-lo no lugar de alguém.");
    }
  }
}

/** Põe um piloto do banco no lugar de outro da escalação. */
export function swapFromBench(w: World, benchId: string, outId: string): string | null {
  const t = w.teams[w.player.teamId];
  if (!(t.bench || []).includes(benchId) || !t.driverIds.includes(outId)) return "Troca inválida.";
  if (w.drivers[benchId]?.contract?.payRole === "reserva") return "Reserva pagante entra só para uma corrida: escale no fim de semana.";
  const out = w.drivers[outId];
  if (out.contract?.reserveFor) {
    releaseReserve(w, t, out);
  } else {
    t.driverIds = t.driverIds.filter((x) => x !== outId);
    t.bench = [...(t.bench || []), outId];
  }
  t.bench = (t.bench || []).filter((x) => x !== benchId);
  t.driverIds.push(benchId);
  return null;
}
