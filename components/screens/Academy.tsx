"use client";
import { seatsFor } from "@/game/data";
import { useState } from "react";
import { money } from "@/game/market";
import { academyCapacity, playerTeam, releaseYouth, scoutWidth, signYouth, youthCost } from "@/game/season";
import type { Driver } from "@/game/types";
import { useGame } from "../ctx";
import { DriverCard } from "../DriverCard";
import Negotiation from "../Negotiation";

export default function Academy() {
  const { world, act, toast } = useGame();
  const p = world.player;
  const team = playerTeam(world);
  const [promote, setPromote] = useState<Driver | null>(null);
  const cap = academyCapacity(world);
  const members = p.academy.map((id) => world.drivers[id]).filter(Boolean);
  const pool = p.scoutPool.map((id) => world.drivers[id]).filter(Boolean);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Academy</h1>
          <p>
            Jovens de 14 a 17 anos treinam todo mês e evoluem rumo ao potencial. Quem tem 15 anos ou mais pode ser promovido à equipe pedindo 40% menos salário.
            Vagas: {members.length}/{cap}. Precisão dos olheiros: ±{Math.round(scoutWidth(world) / 2)} pontos de potencial.
          </p>
        </div>
      </div>
      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>Na Academy</h3>
        {members.length === 0 && <p className="muted">Ninguém ainda. Contrate abaixo um dos jovens observados pelos olheiros.</p>}
        <div className="cards">
          {members.map((d) => (
            <DriverCard key={d.id} d={d} team={team}>
              <div className="row wrap" style={{ gap: 6 }}>
                <button className="btn small primary" disabled={d.age < 15 || team.driverIds.length >= seatsFor(team.tier)} title={d.age < 15 ? "Precisa ter 15 anos" : team.driverIds.length >= seatsFor(team.tier) ? "Sem vaga na equipe" : ""} onClick={() => setPromote(d)}>
                  Promover
                </button>
                <button className="btn small" onClick={() => { act("releaseYouth", { driverId: d.id }); toast(`${d.last} deixou a Academy.`); }}>Liberar</button>
              </div>
            </DriverCard>
          ))}
        </div>
      </section>
      <section className="panel">
        <h3>Observados pelos olheiros <span className="muted">nova lista a cada janela de negociações</span></h3>
        {pool.length === 0 && <p className="muted">Nenhum jovem observado agora.</p>}
        <div className="cards">
          {pool.map((d) => {
            const cost = youthCost(world, d);
            return (
              <DriverCard key={d.id} d={d} team={null}>
                <div className="row between">
                  <span className="num">{money(cost)}</span>
                  <button className="btn small primary" disabled={members.length >= cap || p.money < cost} onClick={() => { const err = act("signYouth", { driverId: d.id }); toast(err || `${d.first} ${d.last} entrou na Academy.`, err ? "bad" : "good"); }}>
                    Contratar
                  </button>
                </div>
              </DriverCard>
            );
          })}
        </div>
        <p className="dim" style={{ fontSize: 13, marginTop: 10 }}>Geral atual baixo é normal aqui: o que importa é a faixa de potencial. Melhore os Olheiros para estreitar a faixa.</p>
      </section>
      {promote && <Negotiation driver={promote} onClose={() => setPromote(null)} />}
    </>
  );
}
