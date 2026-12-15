"use client";
import { useEffect } from "react";
import { Logo, monoColors } from "@/game/logo";
import { money } from "@/game/market";
import type { Sponsor, Supplier, Team } from "@/game/types";

export function Money({ v, signed = false }: { v: number; signed?: boolean }) {
  const cls = signed ? (v >= 0 ? "good" : "bad") : "";
  return <span className={"num " + cls}>{signed && v > 0 ? "+" : ""}{money(v)}</span>;
}

export function Nat({ code }: { code: string }) {
  return <span className="nat">{code}</span>;
}

export function Bar({ v, max = 100, mark, tone }: { v: number; max?: number; mark?: number; tone?: "amber" | "green" }) {
  return (
    <div className={"bar " + (tone || "")} role="meter" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={max}>
      <i style={{ width: `${Math.max(0, Math.min(100, (v / max) * 100))}%` }} />
      {mark !== undefined && <b style={{ left: `${Math.max(0, Math.min(100, (mark / max) * 100))}%` }} />}
    </div>
  );
}

export function TeamLogo({ team, size = 32 }: { team: Team; size?: number }) {
  return <Logo spec={team.logo} colors={team.colors} size={size} title={team.name} />;
}

export function SponsorLogo({ s, size = 36 }: { s: Sponsor | Supplier; size?: number }) {
  return <Logo spec={s.logo} colors={monoColors(s.color)} size={size} title={s.name} />;
}

const modalStack: number[] = [];
let modalSeq = 0;
export function Modal({ children, onClose, wide, label }: { children: React.ReactNode; onClose?: () => void; wide?: boolean; label: string }) {
  useEffect(() => {
    const me = ++modalSeq;
    modalStack.push(me);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && modalStack[modalStack.length - 1] === me) {
        e.stopImmediatePropagation();
        onClose?.();
      }
    };
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("keydown", k);
      const i = modalStack.indexOf(me);
      if (i >= 0) modalStack.splice(i, 1);
    };
  }, [onClose]);
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={"modal" + (wide ? " wide" : "")} role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function onTeamColor(hex: string) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.62 ? "#14181F" : "#FFFFFF";
}
