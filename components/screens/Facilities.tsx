"use client";
import { FACILITIES, FACILITY_ORDER } from "@/game/data";
import { money } from "@/game/market";
import { facilityQuote, upgradeFacility } from "@/game/season";
import { useGame } from "../ctx";
import { Bar } from "../ui";

export default function Facilities() {
  const { world, act, toast } = useGame();
  const f = world.player.facilities;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Instalações</h1>
          <p>Cada nível melhora um setor da equipe e aumenta o custo mensal de operação. As obras levam semanas e o nível novo só vale quando ficam prontas.</p>
        </div>
      </div>
      <div className="grid g3">
        {FACILITY_ORDER.map((k) => {
          const st = f[k];
          const q = facilityQuote(world, k);
          return (
            <section key={k} className="panel">
              <h3>{FACILITIES[k].name} <span className="num" style={{ fontSize: 22 }}>{st.level}<span className="muted" style={{ fontSize: 14 }}>/5</span></span></h3>
              <div className="row" style={{ gap: 4, marginBottom: 10 }} aria-hidden="true">
                {[1, 2, 3, 4, 5].map((i) => (
                  <span key={i} style={{ flex: 1, height: 8, borderRadius: 2, background: i <= st.level ? "var(--team)" : st.building && i === st.building.toLevel ? "var(--amber)" : "var(--asphalt)" }} />
                ))}
              </div>
              <p className="muted" style={{ fontSize: 14, minHeight: 44 }}>{FACILITIES[k].effect}</p>
              {st.building ? (
                <div>
                  <div className="row between" style={{ fontSize: 14 }}><span>Obra para o nível {st.building.toLevel}</span><span className="muted">{st.building.weeksLeft} sem.</span></div>
                  <Bar v={q.weeks - st.building.weeksLeft} max={q.weeks} tone="amber" />
                </div>
              ) : q.max ? (
                <p className="good" style={{ fontSize: 14 }}>Nível máximo.</p>
              ) : (
                <div className="row between">
                  <span className="num">{money(q.cost)} · {q.weeks} sem.</span>
                  <button className="btn small primary" disabled={world.player.money < q.cost} onClick={() => { const err = act("upgradeFacility", { key: k }); toast(err || `Obra iniciada: ${FACILITIES[k].name}.`, err ? "bad" : "good"); }}>
                    Ampliar
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
