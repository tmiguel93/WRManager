"use client";
import { createContext, useContext } from "react";
import type { World } from "@/game/types";

export type Toast = { text: string; tone?: "good" | "bad" | "info" } | null;

export interface GameCtx {
  world: World;
  act: <T>(fn: (w: World) => T) => T;
  toast: (text: string, tone?: "good" | "bad" | "info") => void;
  go: (screen: string) => void;
  saveState: "salvo" | "salvando" | "erro";
}

export const Ctx = createContext<GameCtx | null>(null);
export function useGame() {
  const c = useContext(Ctx);
  if (!c) throw new Error("sem contexto");
  return c;
}
