"use client";
import { useEffect, useState } from "react";

/**
 * Dica flutuante para qualquer elemento com data-tip.
 * Fica fora das tabelas e cartões, então não é cortada por overflow.
 * Aparece com mouse (hover) e com teclado (foco).
 */
export default function TipLayer() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);

  useEffect(() => {
    let current: HTMLElement | null = null;
    const show = (el: HTMLElement) => {
      const text = el.dataset.tip;
      if (!text) return;
      current = el;
      const r = el.getBoundingClientRect();
      const below = r.top < 90;
      setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const find = (t: EventTarget | null) => (t instanceof Element ? (t.closest("[data-tip]") as HTMLElement | null) : null);
    let touch = false;
    const down = (e: PointerEvent) => {
      touch = e.pointerType === "touch" || e.pointerType === "pen";
      const el = find(e.target);
      // no toque: um toque abre a dica, outro toque (ou tocar fora) fecha
      if (touch && el) {
        if (el === current) hide();
        else show(el);
        return;
      }
      hide();
    };
    const over = (e: Event) => {
      if (touch && e.type === "pointerover") return;
      const el = find(e.target);
      if (el && el !== current) show(el);
      else if (!el && current) {
        current = null;
        setTip(null);
      }
    };
    const hide = () => {
      current = null;
      setTip(null);
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", over);
    const blur = () => { if (!touch) hide(); };
    document.addEventListener("focusout", blur);
    document.addEventListener("pointerdown", down);
    window.addEventListener("scroll", hide, true);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", over);
      document.removeEventListener("focusout", blur);
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  if (!tip) return null;
  const left = Math.min(Math.max(tip.x, 150), (typeof window !== "undefined" ? window.innerWidth : 1200) - 150);
  return (
    <div role="tooltip" className={"tiplayer" + (tip.below ? " below" : "")} style={{ left, top: tip.y }}>
      {tip.text}
    </div>
  );
}
