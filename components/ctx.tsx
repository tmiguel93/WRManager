"use client";
import { createContext, useContext } from "react";
import type { World } from "@/game/types";

export type Toast = { text: string; tone?: "good" | "bad" | "info" } | null;

export interface GameCtx {
  world: World;
  /** Executa uma ação do jogo: aplica na hora na tela e manda para o servidor confirmar. */
  act: <T = any>(name: string, args?: Record<string, unknown>) => T;
  /** O estado mais recente (inclusive logo depois de um act, antes de redesenhar). */
  peek: () => World;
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
