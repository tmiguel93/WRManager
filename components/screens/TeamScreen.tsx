"use client";
import { BribePanel } from "../RuleVote";
import { canBribe } from "@/game/structure";
import { useState } from "react";
import { cat, PATHS } from "@/game/data";
import { playerTeam } from "@/game/season";
import { useGame } from "../ctx";
import { Suit } from "../Livery";
import { CarSprite } from "../CarSprite";
import { Modal, TeamLogo } from "../ui";
import { EmblemEditorModal } from "../EmblemEditor";
import { TEMPLATES } from "@/game/emblem";

export default function TeamScreen({ onReset }: { onReset: () => void }) {
  const { world, act, toast } = useGame();
  const [editing, setEditing] = useState(false);
  const team = playerTeam(world);
  const path = PATHS.find((p) => p.id === world.player.pathId)!;
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <div className="page-head">
        <div className="row" style={{ gap: 16 }}>
          <TeamLogo team={team} size={72} />
          <div>
            <h1>{team.name}</h1>
            <p>{team.nat} · {cat(team.tier).name} · reputação {team.reputation} · chefe {world.player.manager}</p>
          </div>
          <button className="btn primary" onClick={() => setEditing(true)}>Editar emblema</button>
        </div>
      </div>
      <div className="grid g-main">
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel">
            <h3>Perfil de gestão: {path.name}</h3>
            <p className="good" style={{ fontSize: 14 }}>{path.pro}</p>
            <p className="bad" style={{ fontSize: 14 }}>{path.con}</p>
          </section>
          <section className="panel">
            <h3>Regulamento em vigor</h3>
            {world.rules.active ? (
              <p><b>{world.rules.active.name}.</b> <span className="muted">{world.rules.active.desc}</span></p>
            ) : (
              <p className="muted">Regulamento padrão. A votação acontece em janeiro.</p>
            )}
            {canBribe(world) && (
              <>
                <h3 style={{ marginTop: 14 }}>Em votação para {world.week >= 47 ? world.year + 1 : world.year}</h3>
                <ul style={{ margin: "4px 0", paddingLeft: 18, fontSize: 14 }}>
                  {world.rules.proposals.map((p) => (
                    <li key={p.id}><b>{p.name}.</b> <span className="muted">{p.desc}</span></li>
                  ))}
                </ul>
                <BribePanel />
              </>
            )}
          </section>
          <section className="panel">
            <h3>Histórico</h3>
            {team.history.length === 0 && <p className="muted">A primeira temporada ainda não terminou.</p>}
            <table className="t">
              <tbody>
                {team.history.map((h) => (
                  <tr key={h.year}><td className="num">{h.year}</td><td>{cat(h.tier).name}</td><td className="r num">{h.pos}º</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="panel">
            <h3>Recomeçar</h3>
            <p className="muted" style={{ fontSize: 14 }}>Apaga esta carreira e volta para a criação de equipe.</p>
            <button className="btn danger" onClick={() => setConfirm(true)}>Apagar carreira</button>
          </section>
        </div>
        <section className="panel" style={{ alignSelf: "start", display: "grid", placeItems: "center", gap: 12 }}>
          <div className="row" style={{ alignItems: "flex-end", gap: 24 }}>
            <CarSprite colors={team.colors} tier={team.tier} seed={team.id} width={104} />
            <Suit colors={team.colors} width={70} />
          </div>
        </section>
      </div>
      {editing && (
        <EmblemEditorModal
          initial={team.logo.layers && team.logo.layers.length ? team.logo.layers : TEMPLATES[0].make({ p: team.colors.primary, s: team.colors.secondary, a: team.colors.accent }, team.short)}
          team={{ p: team.colors.primary, s: team.colors.secondary, a: team.colors.accent }}
          mono={team.short}
          onClose={() => setEditing(false)}
          onSave={(l) => {
            act("setEmblem", { layers: l });
            setEditing(false);
            toast("Emblema atualizado.", "good");
          }}
        />
      )}
      {confirm && (
        <Modal label="Apagar carreira" onClose={() => setConfirm(false)}>
          <h2>Apagar a carreira da {team.name}?</h2>
          <p className="muted" style={{ marginTop: 8 }}>Todo o progresso salvo na nuvem será removido. Não dá para desfazer.</p>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>
            <button className="btn" onClick={() => setConfirm(false)}>Manter carreira</button>
            <button className="btn danger" onClick={onReset}>Apagar carreira</button>
          </div>
        </Modal>
      )}
    </>
  );
}
