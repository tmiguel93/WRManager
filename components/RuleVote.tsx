"use client";
// Regulamento em votação: propostas e representantes ("propina") enviados às outras equipes.
import { useState } from "react";
import { money } from "@/game/market";
import { bribeChance, bribeCost, bribeRisk, bribeTargets, canBribe, MAX_BRIBES } from "@/game/structure";
import { useGame } from "./ctx";
import { TeamLogo } from "./ui";

export function BribePanel() {
  const { world, act, toast } = useGame();
  const props = world.rules.proposals;
  const [pick, setPick] = useState(props[0]?.id ?? "");
  if (!canBribe(world) || !props.length) return null;
  const sent = world.rules.bribes ?? [];
  const full = sent.length >= MAX_BRIBES;
  return (
    <div className="bribe">
      <h3>Representantes nas outras equipes <span className="muted">{sent.length} de {MAX_BRIBES}</span></h3>
      <p className="muted" style={{ fontSize: 14 }}>
        Mande alguém "conversar" com uma equipe para ela votar na proposta que você quer. O dinheiro não volta, equipes grandes são mais difíceis de convencer, e cada representante a mais aumenta a chance de a federação descobrir (próximo: {Math.round(bribeRisk(sent.length + 1) * 100)}%). Se descobrir, a multa é 1,5 vez o que foi pago e a reputação cai.
      </p>
      <label className="row" style={{ gap: 8, margin: "8px 0" }}>
        <span className="muted">Comprar voto para</span>
        <select value={pick} onChange={(e) => setPick(e.target.value)}>
          {props.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <div className="bribe-list">
        {bribeTargets(world).map((t) => {
          const b = sent.find((x) => x.teamId === t.id);
          const cost = bribeCost(world, t);
          return (
            <div key={t.id} className="row between bribe-row">
              <span className="row" style={{ gap: 6 }}>
                <TeamLogo team={t} size={20} /> {t.name} <span className="dim" style={{ fontSize: 12 }}>reputação {t.reputation} · {Math.round(bribeChance(t) * 100)}% de topar</span>
              </span>
              {b ? (
                <span className="good" style={{ fontSize: 13 }}>Representante enviado: {props.find((p) => p.id === b.proposalId)?.name}</span>
              ) : (
                <button
                  className="btn small"
                  disabled={full || world.player.money < cost || !pick}
                  onClick={() => {
                    if (act("bribe", { teamId: t.id, proposalId: pick }) === true) toast(`Representante a caminho da ${t.name}.`, "info");
                  }}
                >
                  Enviar · {money(cost)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
