// Dilemas no estilo PES 2013: pedidos e oportunidades que exigem uma decisão do chefe.
import { cat } from "./data";
import { makeDriver, ovr } from "./generate";
import { applyInjury } from "./injury";
import { addFinance, money, pushNews } from "./market";
import { clamp, RNG } from "./rng";
import { bumpRelation, relationOf } from "./sim";
import type { Driver, InHousePart, PendingDilemma, RaceMods, Team, World } from "./types";

type Ctx = Record<string, string | number>;
interface Option {
  label: string;
  hint: string; // o que pode acontecer, mostrado antes de decidir
  apply: (w: World, c: Ctx, rng: RNG) => string; // resultado (vira notícia)
}
interface DilemmaDef {
  id: string;
  who: (w: World, c: Ctx) => string;
  title: (w: World, c: Ctx) => string;
  text: (w: World, c: Ctx) => string;
  pick: (w: World, rng: RNG, extra: { academyFree: boolean }) => Ctx | null;
  options: Option[];
}

const PART_LABEL: Record<InHousePart, string> = { chassis: "chassi", suspension: "suspensão", brakes: "freios", electronics: "eletrônica" };
const team = (w: World) => w.teams[w.player.teamId];
const scale = (w: World) => cat(team(w).tier).budgetScale;
const drv = (w: World, id: string | number) => w.drivers[String(id)];
const nm = (d: Driver) => `${d.first} ${d.last}`;
const mor = (d: Driver, v: number) => (d.morale = clamp(Math.round(d.morale + v), 0, 100));
const mods = (w: World): RaceMods => (w.player.raceMods ??= {});
const note = (w: World, s: string) => (mods(w).notes = [...(mods(w).notes || []), s]);
const titulares = (w: World) => team(w).driverIds.map((id) => w.drivers[id]).filter(Boolean);
const pickDriver = (w: World, rng: RNG, f: (d: Driver) => boolean = () => true) => {
  const list = titulares(w).filter(f);
  return list.length ? rng.pick(list) : null;
};
const mateOf = (w: World, id: string) => team(w).driverIds.find((x) => x !== id);
const k = (n: number) => Math.round(n);

export const DILEMMAS: DilemmaDef[] = [
  {
    id: "dev-barato",
    who: () => "Diretor técnico",
    title: (w, c) => `Fornecedor alternativo para a ${PART_LABEL[c.part as InHousePart]}`,
    text: (w, c) => `Surgiu uma oficina que faz os componentes da ${PART_LABEL[c.part as InHousePart]} bem mais barato. O problema: entrega devagar. Também dá para pagar hora extra e acelerar o projeto atual.`,
    pick: (w) => {
      const dp = w.player.dev[0];
      return dp && dp.weeksLeft >= 2 ? { part: dp.part, dev: dp.id } : null;
    },
    options: [
      {
        label: "Trocar de fornecedor",
        hint: "Devolve 35% do custo do projeto, mas o prazo restante sobe 50%.",
        apply: (w, c) => {
          const dp = w.player.dev.find((x) => x.id === c.dev);
          if (!dp) return "O projeto já tinha terminado.";
          const back = k(dp.cost * 0.35);
          addFinance(w, `Reembolso: componentes da ${PART_LABEL[dp.part]}`, back);
          const extra = Math.ceil(dp.weeksLeft * 0.5);
          dp.weeksLeft += extra;
          dp.weeksTotal += extra;
          return `Economia de ${money(back)}; o projeto atrasa ${extra} semana(s).`;
        },
      },
      {
        label: "Pagar hora extra",
        hint: "Custa 25% do valor do projeto e corta 30% do prazo restante.",
        apply: (w, c) => {
          const dp = w.player.dev.find((x) => x.id === c.dev);
          if (!dp) return "O projeto já tinha terminado.";
          const cost = k(dp.cost * 0.25);
          addFinance(w, `Hora extra: ${PART_LABEL[dp.part]}`, -cost);
          const cut = Math.max(1, Math.floor(dp.weeksLeft * 0.3));
          dp.weeksLeft = Math.max(1, dp.weeksLeft - cut);
          return `Pagou ${money(cost)}; o projeto adianta ${cut} semana(s).`;
        },
      },
      { label: "Manter como está", hint: "Nada muda.", apply: () => "O projeto segue no ritmo planejado." },
    ],
  },
  {
    id: "numero",
    who: (w, c) => nm(drv(w, c.d)),
    title: (w, c) => `${drv(w, c.d).last} quer o número #${c.num}`,
    text: (w, c) => `${nm(drv(w, c.d))} sempre correu com o #${c.num} e pede o número de ${drv(w, c.m).last}. Diz que é amuleto e que isso mexe com a cabeça dele.`,
    pick: (w, rng) => {
      const d = pickDriver(w, rng);
      const m = d && mateOf(w, d.id);
      return d && m ? { d: d.id, m, num: drv(w, m).number } : null;
    },
    options: [
      {
        label: "Trocar os números",
        hint: `Moral dele sobe bastante; o companheiro fica chateado e a relação entre os dois piora.`,
        apply: (w, c) => {
          const d = drv(w, c.d), m = drv(w, c.m);
          [d.number, m.number] = [m.number, d.number];
          mor(d, 12);
          mor(m, -10);
          bumpRelation(w, d.id, m.id, -10);
          return `${d.last} agora usa o #${d.number}. ${m.last} não gostou.`;
        },
      },
      {
        label: "Negar o pedido",
        hint: "Ninguém troca nada; a moral de quem pediu cai.",
        apply: (w, c) => {
          mor(drv(w, c.d), -9);
          return `${drv(w, c.d).last} ficou frustrado com a resposta.`;
        },
      },
    ],
  },
  {
    id: "primeiro-piloto",
    who: (w, c) => nm(drv(w, c.d)),
    title: (w, c) => `${drv(w, c.d).last} quer ser o 1º piloto`,
    text: (w, c) => `${nm(drv(w, c.d))} acha que merece prioridade de estratégia e de peças novas. Quer o status de 1º piloto já.`,
    pick: (w, rng) => {
      const d = pickDriver(w, rng, (x) => x.contract?.status !== "num1" && !x.contract?.pays);
      const m = d && mateOf(w, d.id);
      return d && m ? { d: d.id, m } : null;
    },
    options: [
      {
        label: "Dar o status de 1º piloto",
        hint: "Moral dele dispara; o companheiro vira 2º piloto, perde moral e a relação piora.",
        apply: (w, c) => {
          const d = drv(w, c.d), m = drv(w, c.m);
          if (d.contract) d.contract.status = "num1";
          if (m.contract) m.contract.status = "num2";
          mor(d, 14);
          mor(m, -14);
          bumpRelation(w, d.id, m.id, -12);
          return `${d.last} é o novo 1º piloto. ${m.last} passa a 2º.`;
        },
      },
      {
        label: "Manter a igualdade",
        hint: "A moral de quem pediu cai bastante.",
        apply: (w, c) => {
          mor(drv(w, c.d), -12);
          return `${drv(w, c.d).last} não escondeu a irritação.`;
        },
      },
    ],
  },
  {
    id: "liberdade",
    who: (w, c) => nm(drv(w, c.d)),
    title: (w, c) => `${drv(w, c.d).last} quer liberdade na próxima corrida`,
    text: (w, c) => `${nm(drv(w, c.d))} pede para atacar do jeito dele na próxima corrida, sem ninguém do muro segurando.`,
    pick: (w, rng) => {
      const d = pickDriver(w, rng);
      return d ? { d: d.id } : null;
    },
    options: [
      {
        label: "Liberar",
        hint: "Moral sobe e ele anda mais rápido na próxima corrida, mas erra mais.",
        apply: (w, c) => {
          const d = drv(w, c.d);
          mor(d, 8);
          const m = mods(w);
          m.pace = { ...(m.pace || {}), [d.id]: (m.pace?.[d.id] ?? 0) + 0.18 };
          m.err = { ...(m.err || {}), [d.id]: (m.err?.[d.id] ?? 1) * 1.35 };
          note(w, `${d.last} corre livre: mais rápido e mais arriscado`);
          return `${d.last} vai para a próxima corrida com carta branca.`;
        },
      },
      {
        label: "Seguir o plano da equipe",
        hint: "A moral dele cai um pouco.",
        apply: (w, c) => {
          mor(drv(w, c.d), -6);
          return `${drv(w, c.d).last} aceitou, a contragosto.`;
        },
      },
    ],
  },
  {
    id: "evento-patrocinador",
    who: (w, c) => w.sponsors.find((s) => s.id === c.s)?.name ?? "Patrocinador",
    title: () => "Evento do patrocinador na semana da corrida",
    text: (w, c) => `O patrocinador quer ${drv(w, c.d).last} num evento com clientes na véspera da próxima corrida. Pagam um extra, mas o piloto chega cansado.`,
    pick: (w, rng) => {
      const sp = w.player.sponsors.length ? rng.pick(w.player.sponsors) : null;
      const d = pickDriver(w, rng);
      return sp && d ? { s: sp.sponsorId, d: d.id, cash: k(scale(w) * rng.range(5, 9)) } : null;
    },
    options: [
      {
        label: "Mandar o piloto",
        hint: "Entra um extra em dinheiro; ele perde moral e erra um pouco mais na próxima corrida.",
        apply: (w, c) => {
          const d = drv(w, c.d);
          addFinance(w, `Evento de patrocinador com ${d.last}`, Number(c.cash));
          mor(d, -5);
          const m = mods(w);
          m.err = { ...(m.err || {}), [d.id]: (m.err?.[d.id] ?? 1) * 1.15 };
          note(w, `${d.last} chega cansado do evento`);
          return `Recebeu ${money(Number(c.cash))}. ${d.last} chega cansado.`;
        },
      },
      {
        label: "Recusar",
        hint: "O patrocinador fica insatisfeito: conta como uma corrida sem cumprir o contrato.",
        apply: (w, c) => {
          const deal = w.player.sponsors.find((s) => s.sponsorId === c.s);
          if (deal) deal.misses = (deal.misses || 0) + 1;
          return "O patrocinador não gostou da recusa.";
        },
      },
    ],
  },
  {
    id: "pintura",
    who: (w, c) => w.sponsors.find((s) => s.id === c.s)?.name ?? "Patrocinador",
    title: () => "Patrocinador quer o carro com as cores dele",
    text: (w, c) => `${w.sponsors.find((s) => s.id === c.s)?.name} oferece aumentar o contrato se o carro ganhar uma pintura dominada pela marca. A torcida pode estranhar.`,
    pick: (w, rng) => {
      const deals = w.player.sponsors.filter((s) => s.slot === "principal");
      return deals.length ? { s: rng.pick(deals).sponsorId } : null;
    },
    options: [
      {
        label: "Aceitar a pintura",
        hint: "Contrato sobe 15%; reputação da equipe cai um pouco.",
        apply: (w, c) => {
          const deal = w.player.sponsors.find((s) => s.sponsorId === c.s);
          if (deal) deal.base = k(deal.base * 1.15);
          team(w).reputation = clamp(team(w).reputation - 2, 0, 100);
          return `Contrato agora vale ${money(deal?.base ?? 0)} por temporada.`;
        },
      },
      { label: "Manter as cores da equipe", hint: "Nada muda.", apply: () => "A identidade da equipe foi mantida." },
    ],
  },
  {
    id: "engenheiro-assediado",
    who: () => "Engenheiro-chefe",
    title: () => "Engenheiro-chefe recebeu proposta de rival",
    text: (w, c) => `Uma equipe rival ofereceu o dobro ao seu engenheiro-chefe. Ele fica se você cobrir com ${money(Number(c.cost))} agora.`,
    pick: (w) => ({ cost: k(scale(w) * 11) }),
    options: [
      {
        label: "Cobrir a proposta",
        hint: "Sai o dinheiro agora; o departamento segue intacto.",
        apply: (w, c) => {
          addFinance(w, "Aumento do engenheiro-chefe", -Number(c.cost));
          return "O engenheiro-chefe fica.";
        },
      },
      {
        label: "Deixar ir",
        hint: "Projetos em andamento atrasam 2 semanas e a confiabilidade cai.",
        apply: (w) => {
          for (const dp of w.player.dev) {
            dp.weeksLeft += 2;
            dp.weeksTotal += 2;
          }
          team(w).reliability = clamp(team(w).reliability - 3, 30, 99);
          return "O engenheiro-chefe saiu. O departamento sentiu o golpe.";
        },
      },
    ],
  },
  {
    id: "mecanicos",
    who: () => "Chefe de mecânicos",
    title: () => "Mecânicos pedem bônus por treino extra de pit stop",
    text: (w, c) => `A equipe de box quer treinar à noite antes da próxima corrida. Pedem ${money(Number(c.cost))} de bônus.`,
    pick: (w) => ({ cost: k(scale(w) * 3) }),
    options: [
      {
        label: "Pagar o bônus",
        hint: "Paradas meio segundo mais rápidas na próxima corrida.",
        apply: (w, c) => {
          addFinance(w, "Bônus dos mecânicos", -Number(c.cost));
          mods(w).pit = (mods(w).pit ?? 0) - 0.5;
          note(w, "Box treinado: paradas mais rápidas");
          return "Os mecânicos treinaram e estão afiados.";
        },
      },
      {
        label: "Negar",
        hint: "Paradas mais lentas na próxima corrida (mecânicos desmotivados).",
        apply: (w) => {
          mods(w).pit = (mods(w).pit ?? 0) + 0.4;
          note(w, "Box desmotivado: paradas mais lentas");
          return "Os mecânicos ficaram desmotivados.";
        },
      },
    ],
  },
  {
    id: "exibicao",
    who: (w, c) => nm(drv(w, c.d)),
    title: (w, c) => `${drv(w, c.d).last} convidado para corrida de exibição`,
    text: (w, c) => `${nm(drv(w, c.d))} foi chamado para uma corrida de kart de celebridades. Boa vitrine, mas tem risco.`,
    pick: (w, rng) => {
      const d = pickDriver(w, rng);
      return d ? { d: d.id } : null;
    },
    options: [
      {
        label: "Liberar",
        hint: "Reputação e moral sobem; 12% de risco de lesão leve.",
        apply: (w, c, rng) => {
          const d = drv(w, c.d);
          d.reputation = clamp(d.reputation + 3, 0, 99);
          mor(d, 7);
          if (rng.chance(0.12)) {
            applyInjury(w, d.id, 2, "lesão no punho na corrida de kart");
            return `${d.last} brilhou, mas machucou o punho: 2 semanas fora.`;
          }
          return `${d.last} fez sucesso no evento.`;
        },
      },
      {
        label: "Proibir",
        hint: "A moral dele cai um pouco.",
        apply: (w, c) => {
          mor(drv(w, c.d), -5);
          return `${drv(w, c.d).last} ficou chateado.`;
        },
      },
    ],
  },
  {
    id: "motor-dados",
    who: () => "Fornecedor de motor",
    title: () => "Atualização de motor em troca de dados",
    text: () => "O fornecedor de motor oferece uma atualização gratuita, ainda em teste, em troca dos seus dados de telemetria.",
    pick: (w) => (w.player.suppliers.engine ? {} : null),
    options: [
      {
        label: "Aceitar",
        hint: "Motor melhora; confiabilidade cai (pode quebrar mais).",
        apply: (w) => {
          const t = team(w);
          t.parts.engine = clamp(t.parts.engine + 2.5, 5, 99);
          t.reliability = clamp(t.reliability - 4, 30, 99);
          return "Motor atualizado. Fique de olho na confiabilidade.";
        },
      },
      { label: "Recusar", hint: "Nada muda.", apply: () => "Os dados continuam só com a equipe." },
    ],
  },
  {
    id: "investidor",
    who: () => "Investidor",
    title: () => "Investidor quer colocar dinheiro na equipe",
    text: (w, c) => `Um empresário oferece ${money(Number(c.cash))} agora. Em troca, quer cadeira no conselho e aparecer nas entrevistas.`,
    pick: (w, rng) => ({ cash: k(scale(w) * rng.range(30, 50)) }),
    options: [
      {
        label: "Aceitar o aporte",
        hint: "Dinheiro na hora; reputação da equipe cai (a torcida vê com desconfiança).",
        apply: (w, c) => {
          addFinance(w, "Aporte de investidor", Number(c.cash));
          team(w).reputation = clamp(team(w).reputation - 3, 0, 100);
          return `Entraram ${money(Number(c.cash))}.`;
        },
      },
      { label: "Recusar", hint: "Nada muda.", apply: () => "A equipe segue independente." },
    ],
  },
  {
    id: "bolsa-academy",
    who: () => "Coordenador da Academy",
    title: () => "Jovem talento pede bolsa na Academy",
    text: (w, c) => `Um piloto de kart de 15 anos impressionou nos testes. A família pede uma bolsa de ${money(Number(c.cost))}.`,
    pick: (w, rng, x) => (x.academyFree ? { cost: k(scale(w) * 4) } : null),
    options: [
      {
        label: "Pagar a bolsa",
        hint: "Ele entra na Academy com bom potencial.",
        apply: (w, c, rng) => {
          addFinance(w, "Bolsa da Academy", -Number(c.cost));
          const d = makeDriver(w, rng, team(w).tier > 10 ? 20 : 10, { young: true, age: 15 });
          d.potential = clamp(d.potential + 6, 40, 99);
          d.academy = true;
          w.drivers[d.id] = d;
          w.player.academy.push(d.id);
          return `${nm(d)} entrou na Academy.`;
        },
      },
      { label: "Dispensar", hint: "Nada muda.", apply: () => "O garoto foi para outra equipe." },
    ],
  },
  {
    id: "imprensa",
    who: (w, c) => nm(drv(w, c.d)),
    title: (w, c) => `${drv(w, c.d).last} quer responder às críticas`,
    text: (w, c) => `Um comentarista detonou ${nm(drv(w, c.d))} na TV. Ele quer responder em público.`,
    pick: (w, rng) => {
      const d = pickDriver(w, rng);
      return d ? { d: d.id } : null;
    },
    options: [
      {
        label: "Deixar responder",
        hint: "Moral dele sobe; a reputação da equipe pode subir ou cair.",
        apply: (w, c, rng) => {
          const d = drv(w, c.d);
          mor(d, 7);
          const r = rng.chance(0.5) ? 2 : -2;
          team(w).reputation = clamp(team(w).reputation + r, 0, 100);
          return r > 0 ? `${d.last} respondeu bem e ganhou a torcida.` : `A resposta de ${d.last} pegou mal.`;
        },
      },
      {
        label: "Pedir silêncio",
        hint: "A moral dele cai.",
        apply: (w, c) => {
          mor(drv(w, c.d), -7);
          return `${drv(w, c.d).last} engoliu a crítica.`;
        },
      },
    ],
  },
  {
    id: "aumento",
    who: (w, c) => nm(drv(w, c.d)),
    title: (w, c) => `${drv(w, c.d).last} pede aumento`,
    text: (w, c) => `${nm(drv(w, c.d))} acha que ganha pouco para o que entrega e pede 15% a mais (${money(Number(c.add))} por temporada).`,
    pick: (w, rng) => {
      const d = pickDriver(w, rng, (x) => (x.contract?.salary ?? 0) > 0 && ovr(x) >= 50);
      return d ? { d: d.id, add: k((d.contract!.salary) * 0.15) } : null;
    },
    options: [
      {
        label: "Dar o aumento",
        hint: "Salário sobe 15%; moral sobe bastante.",
        apply: (w, c) => {
          const d = drv(w, c.d);
          if (d.contract) d.contract.salary += Number(c.add);
          mor(d, 13);
          return `${d.last} agora ganha ${money(d.contract?.salary ?? 0)}.`;
        },
      },
      {
        label: "Negar",
        hint: "Moral cai muito. Com moral abaixo de 20, ele pode romper o contrato.",
        apply: (w, c) => {
          mor(drv(w, c.d), -16);
          return `${drv(w, c.d).last} saiu da reunião irritado.`;
        },
      },
    ],
  },
  {
    id: "briga-companheiros",
    who: () => "Gerente da equipe",
    title: (w, c) => `${drv(w, c.d).last} e ${drv(w, c.m).last} discutem no motorhome`,
    text: (w, c) => `Depois de um toque no treino, ${drv(w, c.d).last} culpa ${drv(w, c.m).last} na frente dos mecânicos.`,
    pick: (w, rng) => {
      const d = pickDriver(w, rng);
      const m = d && mateOf(w, d.id);
      return d && m && relationOf(w, d.id, m) < 80 ? { d: d.id, m } : null;
    },
    options: [
      {
        label: `Punir quem começou`,
        hint: "Moral de quem começou cai; a relação entre os dois melhora.",
        apply: (w, c) => {
          mor(drv(w, c.d), -9);
          bumpRelation(w, String(c.d), String(c.m), 8);
          return `${drv(w, c.d).last} foi advertido. O clima melhorou.`;
        },
      },
      {
        label: "Deixar pra lá",
        hint: "A relação entre os dois piora (mais risco de toque e de recusa de ordens).",
        apply: (w, c) => {
          bumpRelation(w, String(c.d), String(c.m), -12);
          return "O clima entre os dois ficou pesado.";
        },
      },
    ],
  },
  {
    id: "simulador",
    who: () => "Diretor técnico",
    title: () => "Horas extras no simulador",
    text: (w, c) => `Dá para alugar um simulador de ponta antes da próxima corrida por ${money(Number(c.cost))}.`,
    pick: (w) => ({ cost: k(scale(w) * 6) }),
    options: [
      {
        label: "Alugar",
        hint: "Todos os pilotos andam um pouco mais rápido na próxima corrida.",
        apply: (w, c) => {
          addFinance(w, "Aluguel de simulador", -Number(c.cost));
          const m = mods(w);
          m.pace = { ...(m.pace || {}), "*": (m.pace?.["*"] ?? 0) + 0.08 };
          note(w, "Simulador: pilotos mais preparados");
          return "Os pilotos chegam mais preparados.";
        },
      },
      { label: "Economizar", hint: "Nada muda.", apply: () => "O dinheiro ficou no caixa." },
    ],
  },
  {
    id: "proposta-rival",
    who: (w, c) => w.teams[String(c.t)]?.name ?? "Equipe rival",
    title: (w, c) => `${w.teams[String(c.t)]?.name} quer ${drv(w, c.d).last}`,
    text: (w, c) => `Satisfeito com a fase, ${nm(drv(w, c.d))} recebeu proposta de uma equipe de categoria acima, que topa pagar a multa de ${money(Number(c.fee))}. Ele quer ir.`,
    pick: (w, rng) => {
      const t = team(w);
      if (t.tier === 1 || t.tier === 11) return null;
      const d = pickDriver(w, rng, (x) => !!x.contract && !x.contract.pays && x.morale >= 60 && ovr(x) >= (cat(t.tier).driverLevel[1] - 4));
      if (!d) return null;
      const up = Object.values(w.teams).filter((x) => x.tier === t.tier - 1 && !x.isPlayer);
      return up.length ? { d: d.id, t: rng.pick(up).id, fee: Math.max(d.contract!.releaseClause, k(d.contract!.salary * 1.5)) } : null;
    },
    options: [
      {
        label: "Liberar e receber a multa",
        hint: "Dinheiro entra; ele sai e você precisa de um substituto antes da próxima corrida.",
        apply: (w, c) => {
          const d = drv(w, c.d);
          const to = w.teams[String(c.t)];
          addFinance(w, `Multa recebida: ${d.last} para ${to.name}`, Number(c.fee));
          transferOut(w, d, to);
          return `${d.last} foi para ${to.name}. Contrate um substituto.`;
        },
      },
      {
        label: "Segurar o piloto",
        hint: "Ele fica, mas a moral cai bastante.",
        apply: (w, c) => {
          mor(drv(w, c.d), -18);
          return `${drv(w, c.d).last} ficou, mas está insatisfeito.`;
        },
      },
    ],
  },
];

/** Tira o piloto da equipe do jogador e coloca na equipe de destino (ou deixa livre). */
export function transferOut(w: World, d: Driver, to: Team | null) {
  const t = team(w);
  t.driverIds = t.driverIds.filter((x) => x !== d.id);
  t.bench = (t.bench || []).filter((x) => x !== d.id);
  t.injured = (t.injured || []).filter((x) => x !== d.id);
  if (w.player.lineupSwap && (w.player.lineupSwap.out === d.id || w.player.lineupSwap.in === d.id)) w.player.lineupSwap = undefined;
  if (to) {
    // a equipe nova abre espaço dispensando o mais fraco
    const seats = to.driverIds.length;
    if (seats > 0) {
      const weakest = to.driverIds.map((id) => w.drivers[id]).sort((a, b) => ovr(a) - ovr(b))[0];
      if (weakest) {
        to.driverIds = to.driverIds.filter((x) => x !== weakest.id);
        weakest.teamId = null;
        weakest.contract = null;
      }
    }
    to.driverIds.push(d.id);
    d.teamId = to.id;
    if (d.contract) d.contract = { ...d.contract, untilYear: w.year + 2, status: "equal" };
  } else {
    d.teamId = null;
    d.contract = null;
  }
}

const dilemmaById = (id: string) => DILEMMAS.find((x) => x.id === id);

/** De vez em quando, um dilema chega para o chefe resolver. */
export function maybeDilemma(w: World, rng: RNG, extra: { academyFree: boolean }) {
  const p = w.player;
  if (p.dilemma || w.phase !== "season" || !rng.chance(0.17)) return;
  const recent = new Set((p.dilemmaLog || []).filter((x) => (w.year - x.year) * 52 + (w.week - x.week) < 12).map((x) => x.id));
  const pool = rng.shuffle(DILEMMAS.filter((x) => !recent.has(x.id)));
  for (const def of pool) {
    const ctx = def.pick(w, rng, extra);
    if (!ctx) continue;
    p.dilemma = { id: def.id, ctx, week: w.week, year: w.year };
    return;
  }
}

/** Texto do dilema pendente para a tela. */
export function describeDilemma(w: World, pd: PendingDilemma) {
  const def = dilemmaById(pd.id);
  if (!def) return null;
  return {
    who: def.who(w, pd.ctx),
    title: def.title(w, pd.ctx),
    text: def.text(w, pd.ctx),
    options: def.options.map((o) => ({ label: o.label, hint: o.hint })),
  };
}

export function resolveDilemma(w: World, optionIdx: number, rng: RNG) {
  const p = w.player;
  const pd = p.dilemma;
  if (!pd) return "Nada para decidir.";
  const def = dilemmaById(pd.id);
  p.dilemma = undefined;
  if (!def) return "Esse assunto já foi resolvido.";
  const title = def.title(w, pd.ctx);
  const opt = def.options[optionIdx] ?? def.options[def.options.length - 1];
  const result = opt.apply(w, pd.ctx, rng);
  p.dilemmaLog = [...(p.dilemmaLog || []).slice(-20), { id: def.id, year: w.year, week: w.week }];
  pushNews(w, `Decisão: ${title}`, "info", `${opt.label}. ${result}`);
  return result;
}

/** Moral abaixo de 20 por duas semanas: o piloto pode romper o contrato e pagar a multa à equipe. */
export function moraleWalkouts(w: World, rng: RNG) {
  const t = team(w);
  for (const id of [...t.driverIds, ...(t.bench || [])]) {
    const d = w.drivers[id];
    if (!d?.contract) continue;
    if (d.morale >= 20) {
      d.lowMorale = 0;
      continue;
    }
    d.lowMorale = (d.lowMorale || 0) + 1;
    if (d.lowMorale === 1) {
      pushNews(w, `${d.last} insatisfeito`, "bad", `Moral de ${d.morale}. Se continuar abaixo de 20, ${d.first} pode romper o contrato. Elogie, dê descanso ou atenda algum pedido dele.`);
      continue;
    }
    if (rng.chance(0.4)) {
      const fee = Math.round(d.contract.releaseClause * 0.5);
      addFinance(w, `Multa paga por ${d.last} ao romper o contrato`, fee);
      transferOut(w, d, null);
      d.morale = 55;
      d.lowMorale = 0;
      pushNews(w, `${d.first} ${d.last} rompe com a equipe`, "bad", `Insatisfeito há semanas, ${d.last} rescindiu o contrato e pagou ${money(fee)} de multa à equipe. Contrate um substituto antes da próxima corrida.`);
    }
  }
}
