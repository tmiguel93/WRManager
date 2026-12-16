"use client";
import { useEffect, useState } from "react";
import { money } from "@/game/market";

export interface Recap {
  key: number;
  weeks: number;
  from: string;
  to: string;
  money: number;
  items: { title: string; tone: "good" | "bad" | "info" }[];
  next?: string;
}

/** Resumo que desliza ao passar a semana: data nova, caixa e o que aconteceu. */
export default function WeekRecap({ recap, onDone }: { recap: Recap | null; onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!recap) return;
    setLeaving(false);
    const t1 = setTimeout(() => setLeaving(true), 4600);
    const t2 = setTimeout(onDone, 5000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [recap?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!recap) return null;
  return (
    <aside className={"weekrecap" + (leaving ? " out" : "")} role="status" aria-live="polite" onClick={onDone}>
      <div className="wr-date">
        <span className="wr-from">{recap.from}</span>
        <span className="wr-arrow" aria-hidden="true">→</span>
        <b key={recap.key} className="wr-to">{recap.to}</b>
        {recap.weeks > 1 && <span className="dim" style={{ fontSize: 12 }}>· {recap.weeks} semanas</span>}
      </div>
      <div className={"wr-money " + (recap.money > 0 ? "good" : recap.money < 0 ? "bad" : "dim")}>
        Caixa {recap.money > 0 ? "+" : ""}{recap.money === 0 ? "sem mudança" : money(recap.money)}
      </div>
      {recap.items.length > 0 ? (
        <ul>
          {recap.items.slice(0, 4).map((it, i) => (
            <li key={i} className={it.tone} style={{ animationDelay: `${0.12 + i * 0.08}s` }}>
              {it.title}
            </li>
          ))}
          {recap.items.length > 4 && <li className="dim">+{recap.items.length - 4} notícias no painel</li>}
        </ul>
      ) : (
        <p className="dim" style={{ margin: "4px 0 0", fontSize: 13 }}>Semana tranquila na fábrica.</p>
      )}
      {recap.next && <div className="dim" style={{ fontSize: 12, marginTop: 6 }}>{recap.next}</div>}
    </aside>
  );
}
