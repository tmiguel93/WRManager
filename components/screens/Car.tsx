"use client";
import { useState } from "react";
import { isWindow, PART_LABEL } from "@/game/data";
import { supplierPrice, supplierRel } from "@/game/generate";
import { availableSuppliers, haggleSupplier, money, signSupplier } from "@/game/market";
import { DEV_FOCUS, devQuote, devSlots, IN_HOUSE, playerTeam, SUPPLIED, type DevPart } from "@/game/season";
import { FACILITY_MAX } from "@/game/data";
import { ownEngineCost, ownEngineRunning } from "@/game/structure";
import { teamReliability, weightsFor } from "@/game/sim";
import type { InHousePart, PartKey, SuppliedPart } from "@/game/types";
import { useGame } from "../ctx";
import { CarSprite } from "../CarSprite";
import { Bar, Money, Seg, SponsorLogo } from "../ui";

type Focus = keyof typeof DEV_FOCUS;

export default function Car() {
  const { world, act, toast } = useGame();
  const team = playerTeam(world);
  const p = world.player;
  const rivals = Object.values(world.teams).filter((t) => t.tier === team.tier);
  const wts = weightsFor(world, { kind: "mista" } as any);
  const [focus, setFocus] = useState<Record<string, Focus>>({});
  const [tab, setTab] = useState<SuppliedPart>("engine");
  const window = isWindow(world.week);
  const rel = teamReliability(world, team);

  function avg(k: PartKey) {
    return rivals.reduce((a, t) => a + t.parts[k], 0) / rivals.length;
  }
  function best(k: PartKey) {
    return Math.max(...rivals.map((t) => t.parts[k]));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Carro e fornecedores</h1>
          <p>Chassi, suspensão, freios e eletrônica são projetados pela sua fábrica. Motor, câmbio, embreagem e combustível vêm de fornecedores com contrato.</p>
        </div>
      </div>
      <div className="grid g-main">
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel">
            <h3>Peças <span className="muted">a marca mostra a média do grid; o peso vem do regulamento atual</span></h3>
            <table className="t">
              <thead>
                <tr><th>Peça</th><th style={{ width: "40%" }}>Nível</th><th className="r">Você</th><th className="r">Média</th><th className="r">Melhor</th><th className="r">Peso</th></tr>
              </thead>
              <tbody>
                {([...IN_HOUSE, ...SUPPLIED] as PartKey[]).map((k) => {
                  const deal = (p.suppliers as any)[k];
                  const s = deal ? world.suppliers.find((x) => x.id === deal.supplierId) : null;
                  const v = team.parts[k];
                  return (
                    <tr key={k}>
                      <td>
                        {PART_LABEL[k]}
                        {SUPPLIED.includes(k as SuppliedPart) && (
                          <div className="dim" style={{ fontSize: 12 }}>
                            {k === "engine" && p.ownEngine ? `motor próprio · confiabilidade ${Math.round(p.ownEngine.reliability)}` : s ? `${s.name} · confiabilidade ${s.reliability}` : "sem fornecedor"}
                          </div>
                        )}
                      </td>
                      <td><Bar v={v} mark={avg(k)} tone={v >= avg(k) ? "green" : undefined} /></td>
                      <td className="r num">{v.toFixed(1)}</td>
                      <td className="r num muted">{avg(k).toFixed(1)}</td>
                      <td className="r num muted">{best(k).toFixed(1)}</td>
                      <td className="r num muted">{Math.round(wts[k] * 100)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="row between" style={{ marginTop: 10, fontSize: 14 }}>
              <span>Confiabilidade estimada</span>
              <span className="num">{Math.round(rel)}</span>
            </div>
          </section>

          <section className="panel">
            <h3>Desenvolvimento <span className="muted">{p.dev.length} de {devSlots(world)} linhas em uso</span></h3>
            {p.dev.length > 0 && (
              <div className="stack" style={{ marginBottom: 14 }}>
                {p.dev.map((d) => (
                  <div key={d.id}>
                    <div className="row between" style={{ fontSize: 14 }}>
                      <span>{PART_LABEL[d.part]} · {d.focus}</span>
                      <span className="muted">{d.weeksLeft} sem. · ganho esperado {d.expectedGain[0]} a +{d.expectedGain[1]}</span>
                    </div>
                    <Bar v={d.weeksTotal - d.weeksLeft} max={d.weeksTotal} tone="amber" />
                  </div>
                ))}
              </div>
            )}
            <table className="t">
              <thead><tr><th>Peça</th><th>Abordagem</th><th className="r">Ganho</th><th className="r">Prazo</th><th className="r">Custo</th><th></th></tr></thead>
              <tbody>
                {([...IN_HOUSE, ...(p.ownEngine ? ["engine"] : [])] as DevPart[]).map((k) => {
                  const f = focus[k] || "equilibrado";
                  const qt = devQuote(world, k, f);
                  const busy = p.dev.some((d) => d.part === k);
                  return (
                    <tr key={k}>
                      <td>{PART_LABEL[k]}</td>
                      <td><Seg label={`Abordagem para ${PART_LABEL[k]}`} value={f} onChange={(v) => setFocus({ ...focus, [k]: v })} options={[{ v: "seguro", l: "Seguro" }, { v: "equilibrado", l: "Equilibrado" }, { v: "agressivo", l: "Agressivo" }]} /></td>
                      <td className="r num" style={{ whiteSpace: "nowrap" }}>{qt.gain[0].toLocaleString("pt-BR")} a +{qt.gain[1].toLocaleString("pt-BR")}</td>
                      <td className="r num" style={{ whiteSpace: "nowrap" }}>{qt.weeks} sem.</td>
                      <td className="r num" style={{ whiteSpace: "nowrap" }}>{money(qt.cost)}</td>
                      <td className="r">
                        <button
                          className="btn small primary"
                          disabled={busy || p.dev.length >= devSlots(world) || p.money < qt.cost}
                          onClick={() => {
                            const err = act("startDev", { part: k, focus: f });
                            toast(err || `Projeto de ${PART_LABEL[k].toLowerCase()} iniciado.`, err ? "bad" : "good");
                          }}
                        >
                          {busy ? "Em andamento" : "Iniciar"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="dim" style={{ fontSize: 13, marginTop: 8 }}>
              O ganho cresce com o nível do túnel de vento (chassi), da fábrica (suspensão e freios), do simulador (eletrônica), do Desenvolvimento de Equipe (todas as peças) e com o feedback dos pilotos. A abordagem agressiva pode dar errado.
              {p.ownEngine && " No motor próprio, projetos seguros também ganham confiabilidade; os agressivos podem perder."}
            </p>
          </section>
        </div>

        <div className="stack" style={{ gap: 16, alignContent: "start" }}>
          <section className="panel" style={{ display: "grid", placeItems: "center" }}>
            <CarSprite colors={team.colors} tier={team.tier} seed={team.id} width={104} />
          </section>
          <section className="panel">
            <h3>Motor próprio</h3>
            {p.ownEngine ? (
              <p className="muted" style={{ fontSize: 14 }}>
                A equipe fabrica o motor desde {p.ownEngine.since}. Confiabilidade {Math.round(p.ownEngine.reliability)}. O programa custa {money(ownEngineRunning(world))} a cada 4 semanas. Desenvolva o motor ao lado.
              </p>
            ) : (p.facilities.engineering?.level ?? 1) >= FACILITY_MAX ? (
              <>
                <p className="muted" style={{ fontSize: 14 }}>
                  Desenvolvimento de Equipe no nível {FACILITY_MAX}: dá para deixar o fornecedor e fazer o próprio motor. Ele nasce bem atrás dos outros e pouco confiável, e o contrato atual de motor acaba na hora.
                </p>
                <button className="btn primary" disabled={p.money < ownEngineCost(world)} onClick={() => { if (act("startOwnEngine") === true) toast("A fábrica de motores está pronta.", "good"); }}>
                  Fabricar motor próprio · {money(ownEngineCost(world))}
                </button>
              </>
            ) : (
              <p className="muted" style={{ fontSize: 14 }}>Leve o Desenvolvimento de Equipe ao nível {FACILITY_MAX} (hoje: {p.facilities.engineering?.level ?? 1}) para fabricar o próprio motor.</p>
            )}
          </section>
          <section className="panel">
            <h3>Fornecedores</h3>
            <Seg label="Peça fornecida" value={tab} onChange={setTab} options={[{ v: "engine", l: "Motor" }, { v: "gearbox", l: "Câmbio" }, { v: "clutch", l: "Embreagem" }, { v: "fuel", l: "Combustível" }]} />
            {(() => {
              const deal = p.suppliers[tab];
              const cur = deal ? world.suppliers.find((s) => s.id === deal.supplierId) : null;
              const canSign = window || !deal;
              if (tab === "engine" && p.ownEngine) return <p className="muted" style={{ marginTop: 12, fontSize: 14 }}>A equipe fabrica o próprio motor: não há fornecedor de motor.</p>;
              return (
                <div style={{ marginTop: 12 }}>
                  {cur && deal ? (
                    <div className="row" style={{ marginBottom: 12 }}>
                      <SponsorLogo s={cur} size={40} />
                      <div style={{ fontSize: 14 }}>
                        <b>{cur.name}</b>
                        <div className="muted">{money(deal.cost)} por temporada até {deal.untilYear}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="notice" style={{ marginBottom: 12 }}>Sem contrato. O carro não larga sem {PART_LABEL[tab].toLowerCase()}.</div>
                  )}
                  {!canSign && <p className="muted" style={{ fontSize: 13 }}>Trocas de fornecedor só na janela de dezembro e janeiro.</p>}
                  <div className="stack">
                    {availableSuppliers(world, tab).sort((a, b) => b.performance - a.performance).map((s) => {
                      const disc = p.supplierHaggles[s.id];
                      const price = Math.round(supplierPrice(s, team.tier) * (1 - (disc || 0) / 100));
                      return (
                        <div key={s.id} className="panel" style={{ padding: 10, background: "var(--asphalt)" }}>
                          <div className="row between">
                            <div className="row">
                              <SponsorLogo s={s} size={34} />
                              <div style={{ fontSize: 14 }}>
                                <b>{s.name}</b>
                                <div className="muted" style={{ fontSize: 13 }}>Desempenho {supplierRel(s, team.tier, world.suppliers)} · confiabilidade <span className={s.reliability < 65 ? "warn" : ""}>{Math.round(s.reliability)}</span></div>
                              </div>
                            </div>
                            <div className="num" style={{ textAlign: "right" }}>
                              {money(price)}
                              {disc ? <div className="good" style={{ fontSize: 12 }}>−{disc}%</div> : null}
                            </div>
                          </div>
                          {canSign && (
                            <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>
                              <button className="btn small" disabled={disc !== undefined} onClick={() => { const r = act("haggleSupplier", { supplierId: s.id }); toast(r.message, r.ok ? "good" : "bad"); }}>
                                Pedir desconto
                              </button>
                              {[1, 2, 3].map((y) => (
                                <button key={y} className="btn small primary" onClick={() => { act("signSupplier", { supplierId: s.id, years: y }); toast(`${s.name} contratado por ${y} ${y > 1 ? "anos" : "ano"}.`, "good"); }}>
                                  {y} {y > 1 ? "anos" : "ano"}{y > 1 ? ` (−${y === 2 ? 4 : 8}%)` : ""}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </section>
          <section className="panel" style={{ fontSize: 14 }}>
            <div className="row between"><span>Caixa</span><Money v={p.money} /></div>
          </section>
        </div>
      </div>
    </>
  );
}
