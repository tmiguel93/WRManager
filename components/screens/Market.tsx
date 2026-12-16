"use client";
import { useMemo, useState } from "react";
import { cat, DISCIPLINE_DESC, DISCIPLINE_LABEL, familyOf, SKILL_LABEL, SKILL_SHORT, skillTip, TRAITS } from "@/game/data";
import { disciplineOf, offDiscipline, ovr, SKILLS } from "@/game/generate";
import { availability, driverDemand, money, preferredTier } from "@/game/market";
import { playerTeam } from "@/game/season";
import { payFee } from "@/game/paydrivers";
import type { Driver, SkillKey } from "@/game/types";
import { useGame } from "../ctx";
import Negotiation, { potentialRange } from "../Negotiation";
import { Nat, Seg, TeamLogo } from "../ui";

type Situacao = "livres" | "contrato" | "todos";
type Perfil = "todos" | "serve" | "formula" | "endurance" | "poli" | "pagantes";
type SortKey = "ovr" | "age" | "pot" | "ask" | "clause" | "name" | SkillKey;

interface Filters {
  situacao: Situacao;
  q: string;
  onlyFit: boolean;
  perfil: Perfil;
  ageMin: string;
  ageMax: string;
  ovrMin: string;
  potMin: string;
  askMax: string;
  clauseMax: string;
  nat: string;
  trait: string;
  skillMin: Partial<Record<SkillKey, string>>;
}

const EMPTY: Filters = {
  situacao: "livres",
  q: "",
  onlyFit: true,
  perfil: "todos",
  ageMin: "",
  ageMax: "",
  ovrMin: "",
  potMin: "",
  askMax: "",
  clauseMax: "",
  nat: "",
  trait: "",
  skillMin: {},
};

const num = (s: string) => (s.trim() === "" || isNaN(Number(s)) ? null : Number(s));

export default function Market() {
  const { world } = useGame();
  const team = playerTeam(world);
  const fam = familyOf(team.tier);
  const [f, setF] = useState<Filters>(EMPTY);
  const [more, setMore] = useState(false);
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: "ovr", desc: true });
  const [sel, setSel] = useState<Driver | null>(null);
  const window = world.week >= 47 || world.week <= 5;
  const set = <K extends keyof Filters>(k: K) => (v: Filters[K]) => setF((o) => ({ ...o, [k]: v }));

  const base = useMemo(
    () => Object.values(world.drivers).filter((d) => !d.retired && d.age >= 15 && d.teamId !== team.id && !world.player.scoutPool.includes(d.id)),
    [world, team.id],
  );
  const nats = useMemo(() => Array.from(new Set(base.map((d) => d.nat))).sort(), [base]);
  const traits = Object.keys(TRAITS);

  const { rows, total } = useMemo(() => {
    let list = base;
    if (f.situacao === "livres") list = list.filter((d) => !d.teamId && !d.academy);
    if (f.situacao === "contrato") list = list.filter((d) => d.teamId);
    if (f.situacao !== "contrato") list = list.filter((d) => !d.academy || world.player.academy.includes(d.id));
    // pagante livre sempre aparece: dá para contratar como reserva mesmo sem vaga de titular
    if (f.onlyFit) list = list.filter((d) => ((d.wealth ?? 0) > 0 && !d.teamId) || (availability(world, d, team).ok && Math.abs(preferredTier(d, fam) - team.tier) <= 3));
    if (f.perfil === "serve") list = list.filter((d) => !offDiscipline(d, team.tier));
    else if (f.perfil === "pagantes") list = list.filter((d) => (d.wealth ?? 0) > 0);
    else if (f.perfil !== "todos") list = list.filter((d) => disciplineOf(d) === f.perfil);
    const ageMin = num(f.ageMin), ageMax = num(f.ageMax), ovrMin = num(f.ovrMin), potMin = num(f.potMin), askMax = num(f.askMax), clauseMax = num(f.clauseMax);
    if (ageMin !== null) list = list.filter((d) => d.age >= ageMin);
    if (ageMax !== null) list = list.filter((d) => d.age <= ageMax);
    if (ovrMin !== null) list = list.filter((d) => ovr(d) >= ovrMin);
    if (potMin !== null) list = list.filter((d) => potentialRange(world, d)[1] >= potMin);
    if (askMax !== null) list = list.filter((d) => driverDemand(world, d, team) <= askMax);
    if (clauseMax !== null) list = list.filter((d) => !d.contract || d.contract.releaseClause <= clauseMax);
    if (f.nat) list = list.filter((d) => d.nat === f.nat);
    if (f.trait) list = list.filter((d) => d.traits.includes(f.trait));
    for (const k of SKILLS) {
      const m = num(f.skillMin[k] ?? "");
      if (m !== null) list = list.filter((d) => d.skills[k] >= m);
    }
    if (f.q.trim()) {
      const s = f.q.trim().toLowerCase();
      list = list.filter((d) => `${d.first} ${d.last}`.toLowerCase().includes(s) || d.nat.toLowerCase() === s);
    }
    const val = (d: Driver): number | string => {
      switch (sort.k) {
        case "ovr": return ovr(d);
        case "age": return d.age;
        case "pot": return potentialRange(world, d)[1];
        case "ask": return driverDemand(world, d, team);
        case "clause": return d.contract ? d.contract.releaseClause : 0;
        case "name": return d.last.toLowerCase();
        default: return d.skills[sort.k];
      }
    };
    const sorted = list.slice().sort((a, b) => {
      const va = val(a), vb = val(b);
      const c = va < vb ? -1 : va > vb ? 1 : ovr(b) - ovr(a);
      return sort.desc ? -c : c;
    });
    return { rows: sorted.slice(0, 150), total: sorted.length };
  }, [world, team, fam, base, f, sort]);

  const activeCount =
    [f.ageMin, f.ageMax, f.ovrMin, f.potMin, f.askMax, f.clauseMax, f.nat, f.trait].filter(Boolean).length +
    Object.values(f.skillMin).filter((v) => v && v.trim()).length +
    (f.perfil !== "todos" ? 1 : 0);

  const Th = ({ k, children, tip, right }: { k: SortKey; children: React.ReactNode; tip?: string; right?: boolean }) => (
    <th className={right ? "r" : ""} aria-sort={sort.k === k ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button className="thsort" data-tip={tip} onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== "name" && k !== "age" && k !== "ask" && k !== "clause" }))}>
        {children}
        {sort.k === k && <span aria-hidden="true">{sort.desc ? " ▼" : " ▲"}</span>}
      </button>
    </th>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mercado de pilotos</h1>
          <p>
            {window
              ? "Janela aberta: contratos assinados agora valem para a próxima temporada."
              : "Fora da janela só dá para contratar se houver vaga aberta. Pilotos de outras equipes exigem pagar a multa rescisória."}
          </p>
        </div>
      </div>
      <div className="panel">
        <div className="row wrap between" style={{ marginBottom: 10 }}>
          <Seg label="Situação" value={f.situacao} onChange={set("situacao")} options={[{ v: "livres", l: "Agentes livres" }, { v: "contrato", l: "Com contrato" }, { v: "todos", l: "Todos" }]} />
          <div className="row wrap">
            <label className="row" style={{ fontSize: 14, gap: 6 }} data-tip="Esconde quem acha a sua categoria fraca demais (ou forte demais) para ele.">
              <input type="checkbox" checked={f.onlyFit} onChange={(e) => set("onlyFit")(e.target.checked)} /> Só quem aceita a sua categoria
            </label>
            <input className="input" style={{ width: 200 }} placeholder="Nome ou país (ex.: BRA)" value={f.q} onChange={(e) => set("q")(e.target.value)} aria-label="Buscar piloto" />
            <button className={"btn small" + (more ? " on" : "")} onClick={() => setMore(!more)} aria-expanded={more}>
              Filtros{activeCount ? ` (${activeCount})` : ""}
            </button>
          </div>
        </div>

        <div className="row wrap" style={{ marginBottom: 10, gap: 8 }}>
          <Seg
            label="Perfil"
            value={f.perfil}
            onChange={set("perfil")}
            options={[
              { v: "todos", l: "Todos os perfis" },
              { v: "serve", l: `Rende 100% em ${fam === "endurance" ? "endurance" : "fórmula"}` },
              { v: "formula", l: "Fórmula" },
              { v: "endurance", l: "Endurance" },
              { v: "poli", l: "Polivalente" },
              { v: "pagantes", l: "Pagantes" },
            ]}
          />
        </div>

        {more && (
          <div className="filters" role="group" aria-label="Filtros do mercado">
            <label>Idade
              <span className="range"><input className="input" inputMode="numeric" placeholder="mín" value={f.ageMin} onChange={(e) => set("ageMin")(e.target.value)} aria-label="Idade mínima" />–<input className="input" inputMode="numeric" placeholder="máx" value={f.ageMax} onChange={(e) => set("ageMax")(e.target.value)} aria-label="Idade máxima" /></span>
            </label>
            <label>Geral mínimo<input className="input" inputMode="numeric" placeholder="ex.: 60" value={f.ovrMin} onChange={(e) => set("ovrMin")(e.target.value)} /></label>
            <label>Potencial chega a<input className="input" inputMode="numeric" placeholder="ex.: 80" value={f.potMin} onChange={(e) => set("potMin")(e.target.value)} /></label>
            <label>Pede por ano até ($ mil)<input className="input" inputMode="numeric" placeholder="ex.: 120" value={f.askMax} onChange={(e) => set("askMax")(e.target.value)} /></label>
            <label>Multa até ($ mil)<input className="input" inputMode="numeric" placeholder="ex.: 300" value={f.clauseMax} onChange={(e) => set("clauseMax")(e.target.value)} /></label>
            <label>Nacionalidade
              <select className="input" value={f.nat} onChange={(e) => set("nat")(e.target.value)}>
                <option value="">Todas</option>
                {nats.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>Característica
              <select className="input" value={f.trait} onChange={(e) => set("trait")(e.target.value)}>
                <option value="">Qualquer</option>
                {traits.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <div className="skillmins">
              <span>Atributo mínimo</span>
              <div>
                {SKILLS.map((k) => (
                  <label key={k} data-tip={skillTip(k)}>
                    {SKILL_SHORT[k]}
                    <input className="input" inputMode="numeric" placeholder="—" aria-label={`${SKILL_LABEL[k]} mínimo`} value={f.skillMin[k] ?? ""} onChange={(e) => setF((o) => ({ ...o, skillMin: { ...o.skillMin, [k]: e.target.value } }))} />
                  </label>
                ))}
              </div>
            </div>
            <button className="btn small ghost" onClick={() => setF({ ...EMPTY, situacao: f.situacao, q: f.q, onlyFit: f.onlyFit })}>Limpar filtros</button>
          </div>
        )}

        <p className="dim" style={{ fontSize: 13, margin: "0 0 8px" }}>
          {total} piloto{total === 1 ? "" : "s"}{total > rows.length ? `, mostrando os ${rows.length} primeiros` : ""}. Clique no título de uma coluna para ordenar.
        </p>
        <div className="scroll">
          <table className="t">
            <thead>
              <tr>
                <Th k="ovr" tip="Geral: média ponderada dos seis atributos.">Geral</Th>
                <Th k="name">Piloto</Th>
                <th><span data-tip="Especialidade. Fora dela o piloto perde 3 pontos de geral na pista e cobra mais para mudar.">Perfil</span></th>
                <Th k="age">Idade</Th>
                <Th k="pot" tip="Potencial: faixa estimada pelos seus olheiros de até onde o geral pode chegar.">Potencial</Th>
                {SKILLS.map((k) => <Th key={k} k={k} right tip={skillTip(k)}>{SKILL_SHORT[k]}</Th>)}
                <th>Equipe atual</th>
                <Th k="ask" right tip="Salário por ano que ele pede para correr na sua equipe.">Pede por ano</Th>
                <Th k="clause" right tip="Multa rescisória: quanto você paga à equipe dele para tirá-lo do contrato.">Multa</Th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const [lo, hi] = potentialRange(world, d);
                const t = d.teamId ? world.teams[d.teamId] : null;
                const av = availability(world, d, team);
                const dis = disciplineOf(d);
                return (
                  <tr key={d.id}>
                    <td className="num" style={{ fontSize: 18 }}>{ovr(d)}</td>
                    <td>
                      <Nat code={d.nat} /> {d.first} <b>{d.last}</b>
                      {(d.wealth ?? 0) > 0 && <span className="chip payer" style={{ marginLeft: 6 }} data-tip="Paga para correr: o valor entra a cada corrida que ele disputa.">Pagante · traz {money(payFee(d, team.tier))}/corrida</span>}
                      {d.traits.length > 0 && <div className="dim" style={{ fontSize: 12 }}>{d.traits.map((x) => <span key={x} data-tip={TRAITS[x]}>{x} </span>)}</div>}
                    </td>
                    <td><span className={"chip disc " + dis + (offDiscipline(d, team.tier) ? " off" : "")} data-tip={DISCIPLINE_DESC[dis]}>{DISCIPLINE_LABEL[dis]}</span></td>
                    <td className="num">{d.age}</td>
                    <td className="num">{lo}–{hi}</td>
                    {SKILLS.map((k) => <td key={k} className="r num">{Math.round(d.skills[k])}</td>)}
                    <td>{t ? <div className="row" style={{ gap: 6 }}><TeamLogo team={t} size={20} /><span style={{ fontSize: 13 }}>{t.short} · {cat(t.tier).short}</span></div> : <span className="muted">livre</span>}</td>
                    <td className="r num">{money(driverDemand(world, d, team))}</td>
                    <td className="r num">{d.contract ? money(d.contract.releaseClause) : "—"}</td>
                    <td className="r">
                      <span data-tip={av.ok ? undefined : (d.wealth ?? 0) > 0 && !d.teamId ? "Como pagante dá para contratar mesmo assim (titular ou reserva)." : av.reason}><button className="btn small" disabled={!av.ok && !((d.wealth ?? 0) > 0 && !d.teamId)} onClick={() => setSel(d)}>Negociar</button></span>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr><td colSpan={15} className="muted">Ninguém com esses filtros. Afrouxe os filtros ou desmarque “Só quem aceita a sua categoria”.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {sel && <Negotiation driver={sel} onClose={() => setSel(null)} />}
    </>
  );
}
