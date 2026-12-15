"use client";
import { useState } from "react";
import { cat, CATEGORIES, weekLabel } from "@/game/data";
import { driverStandings, playerTeam, teamStandings } from "@/game/season";
import { buildTrack, trackSvgPath } from "@/game/track";
import type { RaceEvent } from "@/game/types";
import { useGame } from "../ctx";
import { Modal, Nat, Seg, TeamLogo } from "../ui";

export default function Season() {
  const { world } = useGame();
  const team = playerTeam(world);
  const [tab, setTab] = useState<"cal" | "pil" | "eq" | "out">("cal");
  const [tier, setTier] = useState(team.tier);
  const [ev, setEv] = useState<RaceEvent | null>(null);
  const ds = driverStandings(world, tier);
  const ts = teamStandings(world, tier);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Temporada {world.week >= 47 ? world.year + 1 : world.year}</h1>
          <p>{cat(team.tier).name} · corridas de fevereiro a novembro · regulamento: {world.rules.active ? world.rules.active.name : "padrão"}</p>
        </div>
        <Seg label="Seção" value={tab} onChange={setTab} options={[{ v: "cal", l: "Calendário" }, { v: "pil", l: "Pilotos" }, { v: "eq", l: "Equipes" }, { v: "out", l: "Campeões" }]} />
      </div>

      {(tab === "pil" || tab === "eq") && (
        <div className="row wrap" style={{ marginBottom: 12 }}>
          <label htmlFor="tier" className="muted" style={{ fontSize: 14 }}>Categoria</label>
          <select id="tier" className="input" style={{ width: 260 }} value={tier} onChange={(e) => setTier(Number(e.target.value))}>
            {(["formula", "endurance"] as const).map((f) => (
              <optgroup key={f} label={f === "endurance" ? "Turismo e endurance" : "Monopostos"}>
                {CATEGORIES.filter((c) => (c.family || "formula") === f).map((c) => <option key={c.tier} value={c.tier}>{c.name}{c.tier === team.tier ? " (sua)" : ""}</option>)}
              </optgroup>
            ))}
          </select>
          {tier !== team.tier && <span className="dim" style={{ fontSize: 13 }}>Outras categorias são simuladas por estatística no fim da temporada.</span>}
        </div>
      )}

      {tab === "cal" && (
        <section className="panel scroll">
          <table className="t">
            <thead><tr><th>Etapa</th><th>Data</th><th>Grande Prêmio</th><th>Tipo</th><th>Vencedor</th><th>Seus resultados</th><th></th></tr></thead>
            <tbody>
              {world.calendar.map((e) => {
                const tr = world.tracks.find((t) => t.id === e.trackId)!;
                const w = e.result?.find((r) => r.pos === 1 && (r.cls == null || r.cls === team.tier)) || e.result?.[0];
                const mine = e.result?.filter((r) => r.teamId === team.id) || [];
                const crewOf = (r: NonNullable<typeof w>) => (r.crew ? r.crew.map((id) => world.drivers[id]?.last).join("/") : `${world.drivers[r.driverId]?.first[0]}. ${world.drivers[r.driverId]?.last}`);
                return (
                  <tr key={e.round} className={!e.done && e.week === world.week ? "me" : ""}>
                    <td className="num">{e.round}</td>
                    <td className="num">{weekLabel(e.week)}</td>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <svg viewBox={tr.kind === "endurance" ? "0 0 1800 1116" : "0 0 1000 620"} width="54" height="34" aria-hidden="true"><path d={trackSvgPath(buildTrack(tr.seed, tr.kind), 6)} fill="none" stroke={e.done ? "var(--dim)" : "var(--team)"} strokeWidth={tr.kind === "endurance" ? 60 : 34} strokeLinejoin="round" /></svg>
                        <span><Nat code={tr.nat} /> {tr.country} <span className="dim" style={{ fontSize: 13 }}>· {tr.name}</span></span>
                      </div>
                    </td>
                    <td className="muted">{tr.kind}{e.wet ? " · chuva" : ""}</td>
                    <td>{w ? crewOf(w) : "—"}</td>
                    <td className="num">{mine.map((r) => (r.pos ? `${r.pos}º` : "Ab")).join(" / ") || "—"}</td>
                    <td className="r">{e.done && <button className="btn small" onClick={() => setEv(e)}>Resultado</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {tab === "pil" && (
        <section className="panel scroll">
          <table className="t">
            <thead><tr><th>Pos</th><th>Piloto</th><th>Equipe</th><th className="r">V</th><th className="r">Pódios</th><th className="r">Pontos</th></tr></thead>
            <tbody>
              {ds.map((d, i) => {
                const t = world.teams[d.teamId!];
                return (
                  <tr key={d.id} className={t.isPlayer ? "me" : ""}>
                    <td className="num">{i + 1}</td>
                    <td><Nat code={d.nat} /> {d.first} <b>{d.last}</b> <span className="dim num">#{d.number}</span></td>
                    <td><div className="row" style={{ gap: 6 }}><TeamLogo team={t} size={20} />{t.name}</div></td>
                    <td className="r num">{d.season.wins}</td>
                    <td className="r num">{d.season.podiums}</td>
                    <td className="r num" style={{ fontSize: 17 }}>{d.season.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {tab === "eq" && (
        <section className="panel scroll">
          <table className="t">
            <thead><tr><th>Pos</th><th>Equipe</th><th>Pilotos</th><th className="r">Reputação</th><th className="r">V</th><th className="r">Pontos</th></tr></thead>
            <tbody>
              {ts.map((t, i) => (
                <tr key={t.id} className={t.isPlayer ? "me" : ""}>
                  <td className="num">{i + 1}</td>
                  <td><div className="row" style={{ gap: 8 }}><TeamLogo team={t} size={26} /><b>{t.name}</b></div></td>
                  <td className="muted" style={{ fontSize: 13 }}>{t.driverIds.map((id) => world.drivers[id]?.last).join(", ")}</td>
                  <td className="r num">{t.reputation}</td>
                  <td className="r num">{t.season.wins}</td>
                  <td className="r num" style={{ fontSize: 17 }}>{t.season.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "out" && (
        <section className="panel scroll">
          {world.champions.length === 0 && <p className="muted">Os campeões aparecem aqui ao fim de cada temporada.</p>}
          <table className="t">
            <thead><tr><th>Ano</th><th>Categoria</th><th>Campeão</th><th>Equipe campeã</th></tr></thead>
            <tbody>
              {world.champions.slice(0, 60).map((c, i) => (
                <tr key={i}><td className="num">{c.year}</td><td>{cat(c.tier).name}</td><td>{c.driver}</td><td>{c.team}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {ev && (
        <Modal label="Resultado" onClose={() => setEv(null)}>
          <div className="modal-head">
            <h2>Etapa {ev.round}: {world.tracks.find((t) => t.id === ev.trackId)!.country}</h2>
            <button className="btn ghost" onClick={() => setEv(null)}>Fechar</button>
          </div>
          <table className="t">
            <thead><tr><th>Pos</th><th>Piloto</th><th>Largada</th><th className="r">Tempo</th><th className="r">Pts</th></tr></thead>
            <tbody>
              {ev.result!.map((r, i) => {
                const d = world.drivers[r.driverId];
                const t = world.teams[r.teamId];
                return (
                  <tr key={r.driverId} className={t?.isPlayer ? "me" : ""}>
                    <td className="num">{r.pos || "Ab"}</td>
                    <td>
                      {r.cls != null && <span className={"cls" + (r.cls === team.tier ? " mine" : "")}>{cat(r.cls).short}</span>}
                      {r.crew ? r.crew.map((id) => world.drivers[id]?.last).join(" / ") : d ? `${d.first} ${d.last}` : "—"} <span className="dim" style={{ fontSize: 13 }}>{t?.short}</span>
                      {(r.crew ? r.crew.includes(ev.fastest || "") : ev.fastest === r.driverId) && <span className="fast"> · volta mais rápida</span>}
                    </td>
                    <td className="num">{r.grid}</td>
                    <td className="r num">{r.gap}{r.pen ? <span className="penflag" title="Punição somada ao tempo">+{r.pen} s</span> : null}</td>
                    <td className="r num">{r.points || ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Modal>
      )}
    </>
  );
}
