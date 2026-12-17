"use client";
import { useState } from "react";
import { DriverSheet } from "./DriverSheet";
import { disciplineOf, offDiscipline, ovr, SKILLS } from "@/game/generate";
import { money } from "@/game/market";
import { payFee } from "@/game/paydrivers";
import { cat, DISCIPLINE_DESC, DISCIPLINE_LABEL, SKILL_SHORT, skillTip, TRAITS } from "@/game/data";
import type { Driver, Team } from "@/game/types";

export function DriverCard({ d, team, showPotential = true, children, tier }: { d: Driver; team?: Team | null; showPotential?: boolean; children?: React.ReactNode; tier?: number }) {
  const o = ovr(d);
  const style: any = team ? { "--c1": team.colors.primary, "--c2": team.colors.secondary } : { "--c1": "#4b5868", "--c2": "#95a3b5" };
  const lv = cat(tier ?? team?.tier ?? 10).driverLevel;
  const rarity = o >= lv[1] - 4 ? "gold" : o >= (lv[0] + lv[1]) / 2 ? "silver" : "bronze";
  const [open, setOpen] = useState(false);
  const openSheet = (e: React.SyntheticEvent) => {
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea, label")) return;
    setOpen(true);
  };
  return (
    <>
    <article
      className={"dcard clickable " + rarity}
      style={style}
      aria-label={`${d.first} ${d.last}, geral ${o}. Clique para ver a ficha completa`}
      tabIndex={0}
      onClick={openSheet}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
          e.preventDefault();
          setOpen(true);
        }
      }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
        e.currentTarget.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
      }}
    >
      <div className="top-row">
        <div className="ovr" data-tip="Geral: média ponderada dos seis atributos. Ritmo e Disputa pesam mais.">
          {o}
          <small>geral · {d.nat}</small>
        </div>
        <div className="numbig">#{d.number}</div>
      </div>
      <div className="nm">
        <div className="f">{d.first} · {d.age} anos</div>
        <div className="l">{d.last}</div>
      </div>
      <div className="attrs">
        {SKILLS.map((k) => {
          const v = Math.round(d.skills[k]);
          return (
            <span key={k} data-tip={skillTip(k)} tabIndex={0}>
              <em>{SKILL_SHORT[k]}</em>
              <b className={v >= o + 6 ? "hi" : v <= o - 8 ? "lo" : ""}>{v}</b>
            </span>
          );
        })}
      </div>
      {showPotential && (
        <div className="pot" data-tip="Potencial: até onde o geral pode chegar. A faixa estreita com olheiros melhores (Instalações › Olheiros).">
          Potencial {d.scoutLo === d.scoutHi ? d.scoutLo : `${d.scoutLo}–${d.scoutHi}`}
        </div>
      )}
      <div className="foot">
        {(d.wealth ?? 0) > 0 && <span className="chip payer" data-tip={`Piloto pagante: traz patrocínio pessoal e paga ${money(payFee(d, tier ?? team?.tier ?? 10))} por corrida que disputar nesta categoria.`}>Pagante</span>}
        <span className={"chip disc " + disciplineOf(d) + (offDiscipline(d, tier ?? team?.tier ?? 10) ? " off" : "")} data-tip={DISCIPLINE_DESC[disciplineOf(d)]}>{DISCIPLINE_LABEL[disciplineOf(d)]}</span>
        {d.traits.map((t) => (
          <span key={t} className="chip trait" data-tip={TRAITS[t]}>{t}</span>
        ))}
      </div>
      {children && <div style={{ padding: "0 12px 12px", position: "relative" }}>{children}</div>}
    </article>
    {open && <DriverSheet d={d} team={team} onClose={() => setOpen(false)} />}
    </>
  );
}
