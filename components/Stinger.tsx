"use client";
import { useCallback, useRef, useState } from "react";

// Vinheta de transmissão entre telas. Telas do mesmo nível: cobre, troca, descobre (~560 ms).
// Abrir corrida: quadriculado em tela cheia. Movimento reduzido: só um fade de 100 ms.
export type StingerKind = "page" | "race";

export function useStinger() {
  const [state, setState] = useState<{ kind: StingerKind; phase: "in" | "out" } | null>(null);
  const busy = useRef(false);
  const run = useCallback((kind: StingerKind, swap: () => void) => {
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || busy.current) {
      swap();
      return;
    }
    busy.current = true;
    const tin = kind === "race" ? 420 : 240;
    const tout = kind === "race" ? 480 : 320;
    setState({ kind, phase: "in" });
    setTimeout(() => {
      swap();
      setState({ kind, phase: "out" });
      setTimeout(() => {
        setState(null);
        busy.current = false;
      }, tout);
    }, tin);
  }, []);
  return { state, run };
}

export function Stinger({ state, emblem }: { state: { kind: StingerKind; phase: "in" | "out" } | null; emblem?: string }) {
  if (!state) return null;
  if (state.kind === "race") {
    return (
      <div className={"stinger-race " + state.phase} aria-hidden="true">
        <div className="checker" />
        <div className="flash" />
      </div>
    );
  }
  return (
    <div className={"stinger " + state.phase} aria-hidden="true">
      <i className="band b1" />
      <i className="band b2" />
      <i className="band b3" />
      {emblem && <span className="st-emblem" dangerouslySetInnerHTML={{ __html: emblem }} />}
    </div>
  );
}
