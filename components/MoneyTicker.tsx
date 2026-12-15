"use client";
import { useEffect, useRef, useState } from "react";
import { money } from "@/game/market";

// Caixa que conta até o novo valor e solta um "+/−" flutuante.
export default function MoneyTicker({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [delta, setDelta] = useState<{ v: number; k: number } | null>(null);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    const to = value;
    prev.current = value;
    if (from === to) return;
    const d = to - from;
    if (Math.abs(d) >= 1) setDelta({ v: d, k: Date.now() });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(to);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 650);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(from + d * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span className="ticker">
      <span className={"num" + (value < 0 ? " bad" : "")}>{money(shown)}</span>
      {delta && (
        <span key={delta.k} className={"tick-delta " + (delta.v >= 0 ? "good" : "bad")} onAnimationEnd={() => setDelta(null)}>
          {delta.v >= 0 ? "+" : ""}{money(delta.v)}
        </span>
      )}
    </span>
  );
}
