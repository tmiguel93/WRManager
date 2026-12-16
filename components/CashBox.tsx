"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { weekLabel } from "@/game/data";
import { money } from "@/game/market";
import type { FinanceLine } from "@/game/types";
import { useGame } from "./ctx";
import MoneyTicker from "./MoneyTicker";

type Group = { key: string; year: number; week: number; lines: FinanceLine[]; inc: number; out: number };

/** Caixa no topo com o que entrou e saiu no último movimento e o extrato das últimas semanas. */
export default function CashBox() {
  const { world, go } = useGame();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => {
    const out: Group[] = [];
    for (const l of world.player.finance) {
      const key = `${l.year}-${l.week}`;
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        if (out.length >= 4) break;
        g = { key, year: l.year, week: l.week, lines: [], inc: 0, out: 0 };
        out.push(g);
      }
      g.lines.push(l);
      if (l.amount >= 0) g.inc += l.amount;
      else g.out += l.amount;
    }
    return out;
  }, [world.player.finance]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const last = groups[0];
  const net = last ? last.inc + last.out : 0;

  return (
    <div className="cashbox" ref={box}>
      <b><MoneyTicker value={world.player.money} /></b>
      <button className="cashflow" aria-expanded={open} onClick={() => setOpen(!open)} data-tip={open ? undefined : "Ver o extrato das últimas semanas"}>
        {last ? (
          <>
            <span className="in">▲ {money(last.inc)}</span>
            <span className="out">▼ {money(-last.out)}</span>
            <span className="when">{weekLabel(last.week)}</span>
          </>
        ) : (
          <span className="when">sem movimentos</span>
        )}
      </button>
      {open && (
        <div className="cashpop" role="dialog" aria-label="Extrato recente">
          {!groups.length && <p className="muted">Nenhum movimento ainda.</p>}
          {groups.map((g, i) => {
            const n = g.inc + g.out;
            return (
              <section key={g.key}>
                <header>
                  <span>{i === 0 ? "Último movimento" : weekLabel(g.week)}{i === 0 && <span className="dim"> · {weekLabel(g.week)}</span>}</span>
                  <b className={n >= 0 ? "good" : "bad"}>{n >= 0 ? "+" : ""}{money(n)}</b>
                </header>
                <ul>
                  {g.lines.map((l, k) => (
                    <li key={k}>
                      <span>{l.label}</span>
                      <span className={"num " + (l.amount >= 0 ? "good" : "bad")}>{l.amount >= 0 ? "+" : ""}{money(l.amount)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          <button className="btn small" style={{ width: "100%" }} onClick={() => { setOpen(false); go("financas"); }}>Abrir Finanças</button>
        </div>
      )}
      {last && <span className="sr-only">Último movimento: saldo {money(net)}</span>}
    </div>
  );
}
