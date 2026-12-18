// Juiz do servidor: compara o save novo com o último save aprovado e aponta o que é impossível jogando.
// Regras com folga: o objetivo é nunca punir quem joga limpo.
import { CHAMP_PRIZE, cat, CATEGORIES, RACE_PRIZE, SEASON_END_WEEK } from "./data";
import { getMods } from "./mods";
import { lapsFor, ovr, SKILLS, supplierRel } from "./generate";
import type { Driver, World } from "./types";

export interface Violation {
  code: string; // tipo da regra
  what: string; // descrição para o registro e para a tela
}

const ACQUIRED_TRAITS = new Set(["Rei da Chuva", "Predador", "Volta Mágica", "Cabeça Fria", "Queridinho da Mídia"]);
const SUPPLIED = ["engine", "gearbox", "clutch", "fuel"] as const;
const IN_HOUSE = ["chassis", "suspension", "brakes", "electronics"] as const;
const name = (d: Driver) => `${d.first} ${d.last}`;
const abs = (n: number) => Math.abs(n);
const weekIndex = (w: World) => w.year * 52 + w.week;

/** Regras que valem para qualquer save, sem comparar com o anterior. */
export function absoluteChecks(w: World): Violation[] {
  const out: Violation[] = [];
  if (!w || typeof w !== "object" || !w.player || !w.drivers || !w.teams) return [{ code: "formato", what: "Save em formato inválido." }];
  if (!Number.isFinite(w.player.money) || abs(w.player.money) > 5_000_000) out.push({ code: "dinheiro-absurdo", what: `Caixa impossível: ${w.player.money}.` });
  for (const d of Object.values(w.drivers)) {
    if (!d?.skills) continue;
    for (const k of SKILLS) {
      const v = d.skills[k];
      if (!Number.isFinite(v) || v < 0 || v > 99) out.push({ code: "atributo-absurdo", what: `${name(d)}: ${k} = ${v}.` });
    }
    if (!Number.isFinite(d.potential) || d.potential > 99) out.push({ code: "potencial-absurdo", what: `${name(d)}: potencial ${d.potential}.` });
    if (!Number.isFinite(d.morale) || d.morale < 0 || d.morale > 100) out.push({ code: "moral-absurda", what: `${name(d)}: moral ${d.morale}.` });
  }
  for (const t of Object.values(w.teams)) {
    for (const [k, v] of Object.entries(t.parts || {})) if (!Number.isFinite(v) || v < 0 || v > 99) out.push({ code: "peca-absurda", what: `${t.name}: ${k} = ${v}.` });
    if (!Number.isFinite(t.reliability) || t.reliability > 99) out.push({ code: "peca-absurda", what: `${t.name}: confiabilidade ${t.reliability}.` });
  }
  for (const [k, f] of Object.entries(w.player.facilities || {})) if (!Number.isFinite(f.level) || f.level < 1 || f.level > 5) out.push({ code: "instalacao-absurda", what: `${k} nível ${f.level}.` });
  // resultados: ninguém leva mais voltas do que a prova tem
  for (const ev of w.calendar || []) {
    if (!ev.done || !ev.result) continue;
    const track = w.tracks.find((t) => t.id === ev.trackId);
    const tier = w.teams[w.player.teamId]?.tier ?? 10;
    const laps = track ? lapsFor(track, tier) : 9999;
    for (const r of ev.result) {
      const m = /\+(\d+)\s*v/.exec(r.gap || "");
      if (m && Number(m[1]) >= laps) out.push({ code: "resultado-impossivel", what: `Etapa ${ev.round}: ${r.gap} numa prova de ${laps} voltas.` });
      if (!Number.isFinite(r.points) || r.points < 0 || r.points > 25) out.push({ code: "resultado-impossivel", what: `Etapa ${ev.round}: ${r.points} pontos numa corrida.` });
    }
    const mineCls = ev.result.filter((r) => r.pos > 0 && (r.cls == null || r.cls === tier));
    const heavy = mineCls.filter((r) => Number(/\+(\d+)\s*v/.exec(r.gap || "")?.[1] ?? 0) >= Math.max(5, laps * 0.2)).length;
    if (mineCls.length >= 4 && heavy > mineCls.length / 2) out.push({ code: "resultado-impossivel", what: `Etapa ${ev.round}: ${heavy} de ${mineCls.length} carros com mais de 20% das voltas de atraso.` });
    const finished = mineCls.map((r) => r.pos);
    if (new Set(finished).size !== finished.length) out.push({ code: "resultado-impossivel", what: `Etapa ${ev.round}: posições repetidas.` });
  }
  return out;
}

/** Jogo novo (sem save anterior): tem de estar no ponto de partida. */
export function newGameChecks(w: World): Violation[] {
  const out = absoluteChecks(w);
  const t = w.teams?.[w.player?.teamId];
  if (!t) return [{ code: "formato", what: "Equipe do jogador não existe." }];
  if (w.player.money > 3000) out.push({ code: "jogo-novo", what: `Jogo novo com ${w.player.money} de caixa.` });
  if ((w.calendar || []).some((e) => e.done)) out.push({ code: "jogo-novo", what: "Jogo novo com corridas já disputadas." });
  // todo jogo novo começa em novembro de 2026; o primeiro salvamento tem de chegar ainda na pré-temporada
  const inPreseason = (w.year === 2026 && w.week >= 47) || (w.year === 2027 && w.week <= 8);
  if (!inPreseason) out.push({ code: "jogo-novo", what: `Jogo novo começando em ${w.week}/${w.year}.` });
  // carreira nova sempre começa na categoria de entrada (Fórmula Base ou Turismo Regional)
  if (t.tier !== 10 && t.tier !== 20) out.push({ code: "jogo-novo", what: `Jogo novo começando em ${cat(t.tier).name}.` });
  // pilotos dentro do que o gerador cria para cada categoria (os lendários da elite têm valores próprios)
  for (const d of Object.values(w.drivers)) {
    if (d.legend || !d.skills) continue;
    const tier = d.teamId ? w.teams[d.teamId]?.tier : null;
    const lvl = tier ? cat(tier).driverLevel[1] : Math.max(...CATEGORIES.map((c) => c.driverLevel[1]));
    if (ovr(d) > lvl + 15 || Math.max(...SKILLS.map((k) => d.skills[k])) > Math.min(99, lvl + 30)) out.push({ code: "jogo-novo", what: `${name(d)} acima do nível que o jogo cria (${Math.round(ovr(d))}).` });
  }
  for (const [k, f] of Object.entries(w.player.facilities)) if (f.level > 2) out.push({ code: "jogo-novo", what: `${k} nível ${f.level} num jogo novo.` });
  return out;
}

/** Compara o save anterior aprovado (prev) com o novo (next). */
export function compareChecks(prev: World, next: World): Violation[] {
  const out = absoluteChecks(next);
  if (out.some((v) => v.code === "formato")) return out;
  const dw = weekIndex(next) - weekIndex(prev);
  if (dw < 0) out.push({ code: "tempo", what: "O calendário voltou no tempo." });
  const weeks = Math.max(0, dw);
  // fechamento da temporada (semana 46) e virada do ano: envelhecimento, evolução e características novas
  const seasonEnd = (w: World) => w.year * 52 + (w.week >= SEASON_END_WEEK ? 1 : 0);
  const yearCross = next.year > prev.year || seasonEnd(next) > seasonEnd(prev) || (prev.phase !== next.phase && next.phase !== "season");
  const years = Math.max(0, next.year - prev.year) + (yearCross ? 1 : 0);

  // ——— pilotos ———
  for (const d of Object.values(next.drivers)) {
    const p = prev.drivers[d.id];
    if (!p) {
      const tier = d.teamId ? next.teams[d.teamId]?.tier ?? 10 : 10;
      const top = Math.max(...CATEGORIES.map((c) => c.driverLevel[1]));
      if (ovr(d) > Math.max(cat(tier).driverLevel[1] + 14, d.academy ? 70 : 0) && ovr(d) > top) out.push({ code: "piloto-novo", what: `Piloto novo forte demais: ${name(d)} (${Math.round(ovr(d))}).` });
      continue;
    }
    if (p.first !== d.first || p.last !== d.last || p.nat !== d.nat) out.push({ code: "nome", what: `${name(p)} virou ${name(d)} (${d.nat}).` });
    if (d.age < p.age || d.age - p.age > years + 1) out.push({ code: "idade", what: `${name(d)}: idade ${p.age} → ${d.age}.` });
    if ((d.wealth ?? 0) !== (p.wealth ?? 0) && p.wealth !== undefined) out.push({ code: "pagante", what: `${name(d)}: dinheiro pessoal alterado.` });
    for (const k of SKILLS) {
      const delta = d.skills[k] - p.skills[k];
      const maxUp = 3 + weeks * 3 + (yearCross ? 26 : 0);
      const maxDown = yearCross ? 8 : 0.6;
      if (delta > maxUp) out.push({ code: "atributo", what: `${name(d)}: ${k} ${Math.round(p.skills[k])} → ${Math.round(d.skills[k])}.` });
      if (delta < -maxDown) out.push({ code: "atributo", what: `${name(d)}: ${k} caiu de ${Math.round(p.skills[k])} para ${Math.round(d.skills[k])}.` });
    }
    if (d.potential - p.potential > (yearCross ? 10 : 7)) out.push({ code: "potencial", what: `${name(d)}: potencial ${p.potential} → ${d.potential}.` });
    if (ovr(d) > Math.max(d.potential, p.potential) + 5 && ovr(d) > ovr(p) + 0.5) out.push({ code: "potencial", what: `${name(d)}: geral ${Math.round(ovr(d))} acima do potencial ${d.potential}.` });
    const newTraits = d.traits.filter((t) => !p.traits.includes(t));
    for (const t of newTraits) if (!(yearCross && ACQUIRED_TRAITS.has(t))) out.push({ code: "caracteristica", what: `${name(d)} ganhou "${t}".` });
    if ((p.discipline ?? "poli") !== (d.discipline ?? "poli") && !(yearCross && d.discipline === "poli")) out.push({ code: "perfil", what: `${name(d)}: perfil ${p.discipline} → ${d.discipline}.` });
  }

  // ——— equipes e peças ———
  for (const t of Object.values(next.teams)) {
    const p = prev.teams[t.id];
    if (!p) continue;
    const parts = t.parts as Record<string, number>;
    const pparts = p.parts as Record<string, number>;
    for (const k of IN_HOUSE) {
      const d = parts[k] - pparts[k];
      const up = t.isPlayer ? 12 : 3 + weeks * 2.2 + (yearCross ? 30 : 0);
      const down = yearCross ? 40 : t.isPlayer ? 12 : 1 + weeks;
      if (d > up) out.push({ code: "peca", what: `${t.name}: ${k} ${pparts[k]} → ${parts[k]}.` });
      if (-d > down) out.push({ code: "peca", what: `${t.name}: ${k} caiu de ${pparts[k]} para ${parts[k]}.` });
    }
    if (t.isPlayer) {
      for (const k of SUPPLIED) {
        const deal = next.player.suppliers[k];
        const s = deal ? next.suppliers.find((x) => x.id === deal.supplierId) : null;
        const ceiling = s ? supplierRel(s, t.tier, next.suppliers) : 20;
        if (parts[k] > Math.max(ceiling, pparts[k]) + 3) out.push({ code: "peca", what: `${t.name}: ${k} ${parts[k]} acima do que o fornecedor entrega (${Math.round(ceiling)}).` });
      }
      if (t.reliability - p.reliability > 10) out.push({ code: "peca", what: `Confiabilidade ${p.reliability} → ${t.reliability}.` });
      if (t.reputation - p.reputation > 15) out.push({ code: "reputacao", what: `Reputação ${p.reputation} → ${t.reputation}.` });
    }
  }
  for (const s of next.suppliers || []) {
    const p = (prev.suppliers || []).find((x) => x.id === s.id);
    if (p && abs(s.performance - p.performance) > (yearCross ? 20 : 3)) out.push({ code: "fornecedor", what: `Fornecedor ${s.name}: ${p.performance} → ${s.performance}.` });
  }

  // ——— instalações ———
  for (const [k, f] of Object.entries(next.player.facilities)) {
    const p = (prev.player.facilities as Record<string, { level: number }>)[k];
    if (p && f.level - p.level > 1) out.push({ code: "instalacao", what: `${k}: nível ${p.level} → ${f.level}.` });
  }

  // ——— dinheiro: tem de bater com o extrato ———
  const pf = prev.player.finance || [];
  const nf = next.player.finance || [];
  let cut = -1;
  const sig = (l: { year: number; week: number; label: string; amount: number }) => `${l.year}|${l.week}|${l.label}|${l.amount}`;
  if (!pf.length) cut = nf.length;
  else {
    const head = pf.slice(0, Math.min(4, pf.length)).map(sig).join("§");
    for (let i = 0; i <= nf.length - Math.min(4, pf.length); i++) {
      if (nf.slice(i, i + Math.min(4, pf.length)).map(sig).join("§") === head) {
        cut = i;
        break;
      }
    }
  }
  if (cut < 0) {
    if (nf.length < 160) out.push({ code: "extrato", what: "O extrato de finanças foi reescrito." });
  } else {
    const fresh = nf.slice(0, cut);
    const sum = fresh.reduce((a, l) => a + l.amount, 0);
    const delta = next.player.money - prev.player.money;
    if (abs(delta - sum) > 1 + fresh.length * 0.6) out.push({ code: "dinheiro", what: `Caixa mudou ${Math.round(delta)}, mas o extrato soma ${Math.round(sum)}.` });
    const tier = next.teams[next.player.teamId]?.tier ?? 10;
    const scale = Math.max(cat(tier).budgetScale, cat(prev.teams[prev.player.teamId]?.tier ?? 10).budgetScale);
    const clauses = Object.values(prev.drivers).filter((d) => d.teamId === prev.player.teamId).map((d) => d.contract?.releaseClause ?? 0);
    const cap = Math.max(scale * 1600, ...clauses.map((c) => c * 1.6));
    for (const l of fresh) if (l.amount > cap) out.push({ code: "dinheiro", what: `Entrada de ${l.amount} em "${l.label}" acima do possível.` });
    if (fresh.length > 60 + weeks * 30) out.push({ code: "extrato", what: `${fresh.length} lançamentos novos de uma vez.` });
    out.push(...incomeChecks(prev, next, fresh.filter((l) => l.amount > 0), weeks, yearCross, scale));
  }

  // ——— corridas ———
  const myTier = prev.teams[prev.player.teamId]?.tier;
  if (next.year === prev.year && prev.calendar.length === next.calendar.length) {
    next.calendar.forEach((ev, i) => {
      const pe = prev.calendar[i];
      if (pe?.done && JSON.stringify(pe.result) !== JSON.stringify(ev.result)) out.push({ code: "resultado", what: `Resultado da etapa ${ev.round} foi alterado depois da corrida.` });
    });
    const newRaces = next.calendar.filter((ev, i) => ev.done && !prev.calendar[i]?.done).length;
    const t = next.teams[next.player.teamId];
    const pt = prev.teams[prev.player.teamId];
    if (t && pt && t.tier === myTier && t.season.points - pt.season.points > newRaces * 25 * Math.max(1, Math.min(2, t.driverIds.length))) out.push({ code: "pontos", what: `Equipe somou ${t.season.points - pt.season.points} pontos em ${newRaces} corrida(s).` });
  }

  // ——— patrocínios ———
  for (const s of next.player.sponsors) {
    const pd = prev.player.sponsors.find((x) => x.sponsorId === s.sponsorId);
    const po = prev.player.sponsorOffers.find((x) => x.sponsorId === s.sponsorId);
    const base = pd?.base ?? po?.base;
    if (base != null) {
      if (s.base > base * (pd ? 1.17 : 1.45) + 1) out.push({ code: "patrocinio", what: `Patrocínio ${base} → ${s.base}.` });
      continue;
    }
    // oferta que chegou e foi assinada entre dois salvamentos: tem de caber no máximo que a marca ofereceria
    const sp = next.sponsors.find((x) => x.id === s.sponsorId);
    const t = next.teams[next.player.teamId];
    const scale = cat(t.tier).budgetScale;
    const max = scale * (s.slot === "principal" ? 370 : 140) * (0.8 + (sp?.prestige ?? 100) / 200) * (1 + t.reputation / 150) * 1.6 * (t.tier > 10 ? 1.6 : 1) * 1.4 * 1.45;
    if (!sp || s.base > max) out.push({ code: "patrocinio", what: `Patrocínio novo de ${s.base} acima do que ${sp?.name ?? "a marca"} ofereceria (máx. ${Math.round(max)}).` });
  }
  return out;
}

/** Cada entrada de dinheiro tem de bater com o que a gera no jogo. */
function incomeChecks(prev: World, next: World, ins: { label: string; amount: number }[], weeks: number, yearCross: boolean, scale: number): Violation[] {
  const out: Violation[] = [];
  const bad = (l: { label: string; amount: number }, why: string) => out.push({ code: "dinheiro", what: `"${l.label}" (+${l.amount}): ${why}` });
  const prize = Math.max(getMods(prev).prize, getMods(next).prize) * 1.05;
  const endu = (next.teams[next.player.teamId]?.tier ?? 10) > 10 || (prev.teams[prev.player.teamId]?.tier ?? 10) > 10;
  const newRaces = next.year === prev.year ? next.calendar.filter((ev, i) => ev.done && !prev.calendar[i]?.done).length : next.calendar.filter((e) => e.done).length + 1;
  const cars = endu ? 1 : 2;
  const deals = [...prev.player.sponsors, ...next.player.sponsors];
  const sponsorName = (id: string) => (next.sponsors.find((s) => s.id === id) ?? prev.sponsors.find((s) => s.id === id))?.name ?? "?";
  const drivers = [...Object.values(prev.drivers), ...Object.values(next.drivers)];
  const byLast = (last: string) => drivers.filter((d) => d.last === last.trim());
  let prizeLines = 0;
  let parcels = 0;
  for (const l of ins) {
    const L = l.label;
    let m: RegExpExecArray | null;
    if ((m = /^Premiação (\d+)º lugar$/.exec(L))) {
      prizeLines++;
      const n = Number(m[1]);
      const max = (RACE_PRIZE[n - 1] ?? 0) * scale * prize * (endu ? 2.6 : 1) + 1;
      if (n < 1 || n > 10 || l.amount > max) bad(l, "prêmio acima da tabela");
    } else if ((m = /^Premiação do campeonato \((\d+)º\)$/.exec(L))) {
      if (!yearCross) bad(l, "prêmio de campeonato fora do fim da temporada");
      else if (l.amount > (CHAMP_PRIZE[Number(m[1]) - 1] ?? 80) * scale * prize + 1) bad(l, "prêmio acima da tabela");
    } else if (L === "Patrocínios (parcela)") {
      parcels++;
      const maxBase = next.player.sponsors.concat(prev.player.sponsors).reduce((acc, s) => acc + s.base, 0);
      if (l.amount > maxBase / 13 + 1) bad(l, "parcela maior que os contratos");
    } else if ((m = /^(?:Bônus|Meta cumprida:) (.+)$/.exec(L)) && !/^(?:de vitória|de pódio|por pontos|dos mecânicos)/.test(m[1])) {
      const name = m[1].trim();
      const bonus = Math.max(0, ...deals.filter((s) => sponsorName(s.sponsorId) === name).flatMap((s) => s.objectives.map((o) => o.bonus)));
      if (!bonus || l.amount > bonus + 1) bad(l, "bônus que o contrato não prevê");
    } else if ((m = /^Piloto pagante: (.+)$/.exec(L))) {
      const fee = Math.max(0, ...byLast(m[1]).map((d) => d.contract?.pays ?? 0));
      if (!fee || l.amount > fee + 1) bad(l, "valor diferente do contrato do pagante");
    } else if ((m = /^Multa recebida: (.+?) para /.exec(L))) {
      const max = Math.max(0, ...byLast(m[1]).map((d) => Math.max(d.contract?.releaseClause ?? 0, (d.contract?.salary ?? 0) * 1.5)));
      if (l.amount > max + 1) bad(l, "multa maior que a do contrato");
    } else if ((m = /^Multa paga por (.+?) ao romper/.exec(L))) {
      const max = Math.max(0, ...byLast(m[1]).map((d) => (d.contract?.releaseClause ?? 0) * 0.5));
      if (l.amount > max + 1) bad(l, "multa maior que a do contrato");
    } else if (/^Reembolso: componentes/.test(L)) {
      const max = Math.max(0, ...prev.player.dev.map((d) => d.cost * 0.35));
      if (l.amount > max + 1) bad(l, "reembolso maior que o projeto");
    } else if (/^Evento de patrocinador com /.test(L)) {
      if (l.amount > scale * 9 + 1) bad(l, "valor acima do evento");
    } else if (L === "Aporte de investidor") {
      if (l.amount > scale * 50 + 1) bad(l, "aporte acima do possível");
    } else {
      bad(l, "esse tipo de lançamento nunca é uma entrada de dinheiro");
    }
  }
  if (prizeLines > Math.max(0, newRaces) * cars) out.push({ code: "dinheiro", what: `${prizeLines} prêmios de corrida para ${newRaces} corrida(s).` });
  if (parcels > Math.floor(weeks / 4) + 1) out.push({ code: "dinheiro", what: `${parcels} parcelas de patrocínio em ${weeks} semana(s).` });
  return out;
}

/** Junta as violações novas (ignora as que já existiam no save aprovado, para não punir duas vezes). */
/** Versão atual do formato do save. Saves mais antigos passam pela atualização (upgradeWorld) uma única vez. */
export const SAVE_VERSION = 3;

export function auditSave(prev: World | null, next: World): { violations: Violation[]; legacy: Violation[] } {
  if (!prev) return { violations: newGameChecks(next), legacy: [] };
  const before = new Set(absoluteChecks(prev).map((v) => v.what));
  const all = compareChecks(prev, next);
  return { violations: all.filter((v) => !before.has(v.what)), legacy: all.filter((v) => before.has(v.what)) };
}
