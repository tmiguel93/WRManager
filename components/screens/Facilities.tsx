"use client";
import { FACILITIES, FACILITY_MAX, FACILITY_ORDER, fib } from "@/game/data";
import { money } from "@/game/market";
import { facilityQuote } from "@/game/season";
import { ownEngineCost } from "@/game/structure";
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
          <p>
            Cada setor vai até o nível {FACILITY_MAX}. Custo e prazo crescem em escala Fibonacci (1, 1, 2, 3, 5, 8, 13…), e setores que rendem mais desempenho, como o túnel de vento, custam mais do que os de apoio, como a Academy. Cada nível também aumenta a manutenção mensal.
          </p>
        </div>
      </div>
      <div className="grid g3">
        {FACILITY_ORDER.map((k) => {
          const st = f[k] ?? { level: 1 };
          const q = facilityQuote(world, k);
          const def = FACILITIES[k];
          return (
            <section key={k} className="panel">
              <h3>
                {def.name}{" "}
                <span className="num" style={{ fontSize: 22 }}>
                  {st.level}
                  <span className="muted" style={{ fontSize: 14 }}>/{FACILITY_MAX}</span>
                </span>
              </h3>
              <div className="row" style={{ gap: 3, marginBottom: 8 }} aria-hidden="true">
                {Array.from({ length: FACILITY_MAX }, (_, i) => i + 1).map((i) => (
                  <span
                    key={i}
                    style={{ flex: 1, height: 8, borderRadius: 2, background: i <= st.level ? "var(--team)" : st.building && i === st.building.toLevel ? "var(--amber)" : "var(--asphalt)" }}
                  />
                ))}
              </div>
              <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                <span className="chip">{def.tag}</span>
                <span className="dim" style={{ fontSize: 12 }} data-tip="Quanto maior a prioridade, mais caro o setor fica a cada nível">
                  prioridade {def.weight >= 1.5 ? "máxima" : def.weight >= 1.2 ? "alta" : def.weight >= 0.8 ? "média" : "baixa"} · custo ×{def.weight.toLocaleString("pt-BR")}
                </span>
              </div>
              <p className="muted" style={{ fontSize: 14, minHeight: 44 }}>{def.effect}</p>
              {k === "engineering" && (
                <p className="dim" style={{ fontSize: 13 }}>
                  {world.player.ownEngine
                    ? "Motor próprio em produção: desenvolva na tela do Carro."
                    : `Nível ${FACILITY_MAX}: motor próprio por ${money(ownEngineCost(world))}, começando bem atrás dos fornecedores.`}
                </p>
              )}
              {st.building ? (
                <div>
                  <div className="row between" style={{ fontSize: 14 }}>
                    <span>Obra para o nível {st.building.toLevel}</span>
                    <span className="muted">{st.building.weeksLeft} sem.</span>
                  </div>
                  <Bar v={Math.max(0, q.weeks - st.building.weeksLeft)} max={q.weeks} tone="amber" />
                </div>
              ) : q.max ? (
                <p className="good" style={{ fontSize: 14 }}>Nível máximo.</p>
              ) : (
                <div className="row between">
                  <span className="num" title={`Fibonacci do nível ${st.level + 1}: ${fib(st.level + 1)}`}>
                    {money(q.cost)} · {q.weeks} sem.
                  </span>
                  <button
                    className="btn small primary"
                    disabled={world.player.money < q.cost}
                    onClick={() => {
                      const err = act("upgradeFacility", { key: k });
                      toast(err || `Obra iniciada: ${def.name}.`, err ? "bad" : "good");
                    }}
                  >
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
