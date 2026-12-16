"use client";
import { useEffect } from "react";
import type { Lock } from "./LockScreen";

/**
 * Detecta o console (DevTools) aberto durante o jogo.
 * Usa a instrução "debugger": ela só pausa o jogo quando o DevTools está aberto. Se a pausa acontecer
 * duas vezes em 20 segundos, o jogo avisa o servidor, que aplica a suspensão.
 * Só roda na versão publicada e nunca para administradores.
 */
export default function Guard({ onLock }: { onLock: (l: Lock) => void }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    // via Function para o "debugger" não ser removido na compilação
    const trap = new Function("debugger");
    let hits: number[] = [];
    let sent = false;
    const id = setInterval(() => {
      const t = performance.now();
      trap();
      if (performance.now() - t < 300) return;
      const now = Date.now();
      hits = [...hits.filter((h) => now - h < 20_000), now];
      if (hits.length < 2 || sent) return;
      sent = true;
      fetch("/api/guard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ signal: "debugger" }) })
        .then((r) => r.json())
        .then((j) => j?.lock && onLock(j.lock))
        .catch(() => {});
    }, 1500);
    return () => clearInterval(id);
  }, [onLock]);
  return null;
}
