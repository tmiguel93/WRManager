"use client";
import { seatsFor } from "@/game/data";
import { relationOf } from "@/game/sim";
import { reserveOptions, signReserve, swapFromBench } from "@/game/injury";
import { ovr } from "@/game/generate";
import { useState } from "react";
import { money, releaseDriver } from "@/game/market";
import { playerTeam } from "@/game/season";
import type { Driver } from "@/game/types";
import { useGame } from "../ctx";
import { DriverCard } from "../DriverCard";
import Negotiation, { potentialRange } from "../Negotiation";
import { Modal } from "../ui";

const STATUS = { num1: "1º piloto", num2: "2º piloto", equal: "Igualdade" };

export default function Drivers() {
  const { world, act, go, toast } = useGame();
  const team = playerTeam(world);
  const [neg, setNeg] = useState<Driver | null>(null);
  const [fire, setFire] = useState<Driver | null>(null);
  const drivers = team.driverIds.map((id) => world.drivers[id]).filter(Boolean);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pilotos</h1>
          <p>Contratos, desempenho e moral. Renovações abrem no último ano de contrato.</p>
        </div>
        <button className="btn primary" onClick={() => go("mercado")}>Buscar pilotos</button>
      </div>
      {drivers.length === 0 && (
        <div className="panel"><p>Nenhum piloto contratado. A primeira etapa exige {seatsFor(team.tier) === 3 ? "três (um carro, três pilotos)" : "dois"}.</p><button className="btn primary" onClick={() => go("mercado")}>Abrir o mercado</button></div>
      )}
      {(team.injured || []).map((id) => {
        const inj = world.drivers[id];
        if (!inj?.injury) return null;
        const opts = reserveOptions(world, id);
        const covered = team.driverIds.some((x) => world.drivers[x]?.contract?.reserveFor === id);
        const sub = team.driverIds.map((x) => world.drivers[x]).find((x) => x?.contract?.reserveFor === id);
        const pick = (rid: string) => {
          const err = act("signReserve", { driverId: rid, forId: id });
          toast(err || "Substituto escalado.", err ? "bad" : "good");
        };
        return (
          <section key={id} className={"panel injury" + (covered ? "" : " urgent")} style={{ marginBottom: 16 }}>
            <div className="row between wrap" style={{ gap: 10 }}>
              <div>
                <b>
                  {inj.first} {inj.last} está lesionado
                </b>
                <div className="muted" style={{ fontSize: 14 }}>
                  {inj.injury.what} · volta em {inj.injury.weeksLeft} semana{inj.injury.weeksLeft > 1 ? "s" : ""} (de {inj.injury.weeks}) · continua recebendo salário
                </div>
              </div>
              <div className="injbar" aria-label={`Recuperação: ${Math.round((1 - inj.injury.weeksLeft / inj.injury.weeks) * 100)}%`}>
                <i style={{ width: `${Math.round((1 - inj.injury.weeksLeft / inj.injury.weeks) * 100)}%` }} />
              </div>
            </div>
            {covered ? (
              <p style={{ marginTop: 8 }}>
                Substituto: <b>{sub?.first} {sub?.last}</b> {sub?.contract?.fromAcademy ? "(sobe da Academy e volta quando o titular se recuperar)" : "(reserva até a volta do titular)"}.
              </p>
            ) : (
              <div className="grid g2" style={{ marginTop: 10, gap: 14 }}>
                <div>
                  <h4 style={{ margin: "0 0 6px" }}>Subir da Academy</h4>
                  {opts.academy.length === 0 && <p className="dim" style={{ fontSize: 13 }}>Ninguém com 15 anos ou mais na Academy.</p>}
                  {opts.academy.map((d) => (
                    <div key={d.id} className="row between" style={{ padding: "4px 0" }}>
                      <span>{d.first} {d.last} <span className="dim">· {d.age} anos · geral {ovr(d)}</span></span>
                      <button className="btn small primary" onClick={() => pick(d.id)}>Escalar</button>
                    </div>
                  ))}
                </div>
                <div>
                  <h4 style={{ margin: "0 0 6px" }}>Contratar reserva <span className="dim" style={{ fontWeight: 400 }}>até a volta do titular</span></h4>
                  {opts.free.map(({ d, fee }) => (
                    <div key={d.id} className="row between" style={{ padding: "4px 0" }}>
                      <span>{d.first} {d.last} <span className="dim">· {d.age} anos · geral {ovr(d)}</span></span>
                      <button className="btn small" data-tip={fee > world.player.money ? "O caixa não cobre: a taxa entra como dívida." : undefined} onClick={() => pick(d.id)}>{money(fee)}</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      })}
      {(team.bench || []).length > 0 && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <b>No banco</b>
          {(team.bench || []).map((id) => {
            const d = world.drivers[id];
            if (d.contract?.payRole === "reserva")
              return (
                <div key={id} className="row between wrap" style={{ marginTop: 6, gap: 6 }}>
                  <span>{d.first} {d.last} <span className="chip payer">Reserva pagante</span> <span className="dim">· geral {ovr(d)} · paga {money(d.contract.pays ?? 0)} por corrida</span></span>
                  <span className="dim" style={{ fontSize: 13 }}>Escale no fim de semana, antes da classificação</span>
                </div>
              );
            return (
              <div key={id} className="row between wrap" style={{ marginTop: 6, gap: 6 }}>
                <span>{d.first} {d.last} <span className="dim">· recuperado, sem vaga · geral {ovr(d)}</span></span>
                <span className="row wrap" style={{ gap: 4 }}>
                  {drivers.map((o) => (
                    <button key={o.id} className="btn small" onClick={() => { const err = act("swapFromBench", { benchId: id, outId: o.id }); toast(err || `${d.last} volta à escalação.`, err ? "bad" : "good"); }}>
                      No lugar de {o.last}
                    </button>
                  ))}
                </span>
              </div>
            );
          })}
        </section>
      )}
      {drivers.length >= 2 && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <b>Relação entre os pilotos</b>
          <div className="row wrap" style={{ gap: 18, marginTop: 6 }}>
            {drivers.flatMap((a, i) =>
              drivers.slice(i + 1).map((b) => {
                const r = relationOf(world, a.id, b.id);
                return (
                  <span key={a.id + b.id}>
                    {a.last} × {b.last}: <b className={r < 35 ? "bad" : r > 70 ? "good" : ""}>{r < 35 ? "ruim" : r < 55 ? "tensa" : r < 75 ? "boa" : "ótima"} ({r})</b>
                  </span>
                );
              }),
            )}
          </div>
          <p className="dim" style={{ fontSize: 13, marginTop: 6 }}>Ordens de equipe e toques entre os dois pioram a relação. Relação ruim aumenta a chance de recusa e de batida entre companheiros. Melhora aos poucos a cada corrida.</p>
        </div>
      )}
      <div className="stack" style={{ gap: 16 }}>
        {drivers.map((d) => {
          const [lo, hi] = potentialRange(world, d);
          const c = d.contract!;
          const lastYear = c && c.untilYear <= world.year + (world.week >= 47 ? 1 : 0);
          return (
            <section key={d.id} className="panel row" style={{ alignItems: "flex-start", gap: 20, flexWrap: "wrap" }}>
              <DriverCard d={{ ...d, scoutLo: lo, scoutHi: hi }} team={team} />
              <div style={{ flex: 1, minWidth: 260 }}>
                <h2>{d.first} {d.last}</h2>
                <p className="muted">{d.age} anos · {d.nat} · reputação {d.reputation} · moral {d.morale}</p>
                <div className="grid g2" style={{ marginTop: 10 }}>
                  <div>
                    <h3 style={{ fontSize: 15, marginBottom: 6 }}>Contrato</h3>
                    {c ? (
                      <table className="t">
                        <tbody>
                          <tr><td>Salário</td><td className="r num">{money(c.salary)}</td></tr>
                          <tr><td>Até</td><td className="r num">{c.untilYear}{lastYear && <span className="warn"> · último ano</span>}</td></tr>
                          <tr><td>Status</td><td className="r">{STATUS[c.status]}</td></tr>
                          <tr><td>Bônus vitória / pódio</td><td className="r num">{money(c.winBonus)} / {money(c.podiumBonus)}</td></tr>
                          <tr><td>Bônus por ponto</td><td className="r num">{money(c.pointsBonus)}</td></tr>
                          <tr><td>Multa rescisória</td><td className="r num">{money(c.releaseClause)}</td></tr>
                        </tbody>
                      </table>
                    ) : <p className="muted">Sem contrato.</p>}
                  </div>
                  <div>
                    <h3 style={{ fontSize: 15, marginBottom: 6 }}>Números</h3>
                    <table className="t">
                      <tbody>
                        <tr><td>Temporada</td><td className="r num">{d.season.points} pts · {d.season.wins} V · {d.season.podiums} P</td></tr>
                        <tr><td>Melhor resultado</td><td className="r num">{d.season.best ? `${d.season.best}º` : "—"}</td></tr>
                        <tr><td>Carreira</td><td className="r num">{d.stats.races} GPs · {d.stats.wins} V · {d.stats.podiums} P</td></tr>
                        <tr><td>Poles / títulos</td><td className="r num">{d.stats.poles} / {d.stats.titles}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="row" style={{ marginTop: 14 }}>
                  <button className="btn" disabled={!lastYear} title={lastYear ? "" : "Disponível no último ano de contrato"} onClick={() => setNeg(d)}>Renovar contrato</button>
                  <button className="btn danger" onClick={() => setFire(d)}>Dispensar</button>
                </div>
              </div>
            </section>
          );
        })}
      </div>
      {neg && <Negotiation driver={neg} onClose={() => setNeg(null)} />}
      {fire && (
        <Modal label="Dispensar piloto" onClose={() => setFire(null)}>
          <h2>Dispensar {fire.first} {fire.last}?</h2>
          <p className="muted" style={{ marginTop: 8 }}>
            A rescisão custa metade do salário de cada temporada restante de contrato ({money(Math.round((fire.contract?.salary || 0) * 0.5 * Math.max(1, (fire.contract?.untilYear || world.year) - world.year + (world.week >= 47 ? 0 : 1))))}). Não dá para desfazer.
          </p>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>
            <button className="btn" onClick={() => setFire(null)}>Manter</button>
            <button className="btn danger" onClick={() => { act("releaseDriver", { driverId: fire.id }); toast(`${fire.last} foi dispensado.`); setFire(null); }}>Dispensar e pagar rescisão</button>
          </div>
        </Modal>
      )}
    </>
  );
}
