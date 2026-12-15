"use client";
import { useMemo, useState } from "react";
import { cat, SKILL_SHORT } from "@/game/data";
import { ovr, SKILLS } from "@/game/generate";
import { availability, driverDemand, money, preferredTier } from "@/game/market";
import { playerTeam } from "@/game/season";
import type { Driver } from "@/game/types";
import { useGame } from "../ctx";
import Negotiation, { potentialRange } from "../Negotiation";
import { Nat, Seg, TeamLogo } from "../ui";

type Filter = "livres" | "contrato" | "todos";

export default function Market() {
  const { world } = useGame();
  const team = playerTeam(world);
  const [filter, setFilter] = useState<Filter>("livres");
  const [q, setQ] = useState("");
  const [onlyFit, setOnlyFit] = useState(true);
  const [young, setYoung] = useState(false);
  const [sel, setSel] = useState<Driver | null>(null);
  const window = world.week >= 47 || world.week <= 5;

  const rows = useMemo(() => {
    let list = Object.values(world.drivers).filter((d) => !d.retired && d.age >= 15 && d.teamId !== team.id && !world.player.scoutPool.includes(d.id));
    if (filter === "livres") list = list.filter((d) => !d.teamId && !d.academy);
    if (filter === "contrato") list = list.filter((d) => d.teamId);
    if (filter !== "contrato") list = list.filter((d) => !d.academy || world.player.academy.includes(d.id));
    if (onlyFit) list = list.filter((d) => availability(world, d, team).ok && Math.abs(preferredTier(d) - team.tier) <= 3);
    if (young) list = list.filter((d) => d.age <= 21);
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      list = list.filter((d) => `${d.first} ${d.last}`.toLowerCase().includes(s) || d.nat.toLowerCase() === s);
    }
    return list.sort((a, b) => ovr(b) - ovr(a)).slice(0, 80);
  }, [world, team, filter, q, onlyFit, young]);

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
        <div className="row wrap between" style={{ marginBottom: 12 }}>
          <Seg label="Filtro" value={filter} onChange={setFilter} options={[{ v: "livres", l: "Agentes livres" }, { v: "contrato", l: "Com contrato" }, { v: "todos", l: "Todos" }]} />
          <div className="row wrap">
            <label className="row" style={{ fontSize: 14, gap: 6 }}><input type="checkbox" checked={onlyFit} onChange={(e) => setOnlyFit(e.target.checked)} /> Só quem aceita a sua categoria</label>
            <label className="row" style={{ fontSize: 14, gap: 6 }}><input type="checkbox" checked={young} onChange={(e) => setYoung(e.target.checked)} /> Até 21 anos</label>
            <input className="input" style={{ width: 200 }} placeholder="Nome ou país (ex.: BRA)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar piloto" />
          </div>
        </div>
        <div className="scroll">
          <table className="t">
            <thead>
              <tr>
                <th>Geral</th>
                <th>Piloto</th>
                <th>Idade</th>
                <th>Potencial</th>
                {SKILLS.map((k) => <th key={k} className="r">{SKILL_SHORT[k]}</th>)}
                <th>Equipe atual</th>
                <th className="r">Pede por ano</th>
                <th className="r">Multa</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const [lo, hi] = potentialRange(world, d);
                const t = d.teamId ? world.teams[d.teamId] : null;
                const av = availability(world, d, team);
                return (
                  <tr key={d.id}>
                    <td className="num" style={{ fontSize: 18 }}>{ovr(d)}</td>
                    <td>
                      <Nat code={d.nat} /> {d.first} <b>{d.last}</b>
                      {d.traits.length > 0 && <div className="dim" style={{ fontSize: 12 }}>{d.traits.join(", ")}</div>}
                    </td>
                    <td className="num">{d.age}</td>
                    <td className="num">{lo}–{hi}</td>
                    {SKILLS.map((k) => <td key={k} className="r num">{Math.round(d.skills[k])}</td>)}
                    <td>{t ? <div className="row" style={{ gap: 6 }}><TeamLogo team={t} size={20} /><span style={{ fontSize: 13 }}>{t.short} · {cat(t.tier).short}</span></div> : <span className="muted">livre</span>}</td>
                    <td className="r num">{money(driverDemand(world, d, team))}</td>
                    <td className="r num">{d.contract ? money(d.contract.releaseClause) : "—"}</td>
                    <td className="r">
                      <button className="btn small" disabled={!av.ok} title={av.ok ? "" : av.reason} onClick={() => setSel(d)}>Negociar</button>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr><td colSpan={14} className="muted">Ninguém com esses filtros. Desmarque “Só quem aceita a sua categoria” para ver todos.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {sel && <Negotiation driver={sel} onClose={() => setSel(null)} />}
    </>
  );
}
