"use client";
import { ovr, SKILLS } from "@/game/generate";
import { cat, SKILL_SHORT, TRAITS } from "@/game/data";
import type { Driver, Team } from "@/game/types";

export function DriverCard({ d, team, showPotential = true, children, tier }: { d: Driver; team?: Team | null; showPotential?: boolean; children?: React.ReactNode; tier?: number }) {
  const o = ovr(d);
  const style: any = team ? { "--c1": team.colors.primary, "--c2": team.colors.secondary } : { "--c1": "#4b5868", "--c2": "#95a3b5" };
  const lv = cat(tier ?? team?.tier ?? 10).driverLevel;
  const rarity = o >= lv[1] - 4 ? "gold" : o >= (lv[0] + lv[1]) / 2 ? "silver" : "bronze";
  return (
    <article
      className={"dcard " + rarity}
      style={style}
      aria-label={`${d.first} ${d.last}, geral ${o}`}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
        e.currentTarget.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
      }}
    >
      <div className="top-row">
        <div className="ovr">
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
            <span key={k}>
              <em>{SKILL_SHORT[k]}</em>
              <b className={v >= o + 6 ? "hi" : v <= o - 8 ? "lo" : ""}>{v}</b>
            </span>
          );
        })}
      </div>
      {showPotential && (
        <div className="pot">
          Potencial {d.scoutLo === d.scoutHi ? d.scoutLo : `${d.scoutLo}–${d.scoutHi}`}
        </div>
      )}
      <div className="foot">
        {d.traits.map((t) => (
          <span key={t} className="chip trait" title={TRAITS[t]}>{t}</span>
        ))}
      </div>
      {children && <div style={{ padding: "0 12px 12px", position: "relative" }}>{children}</div>}
    </article>
  );
}
