"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { World } from "@/game/types";
import { Ctx, type GameCtx } from "./ctx";
import NewGame from "./NewGame";
import Shell from "./Shell";
import { upgradeWorld } from "@/game/season";
import LockScreen, { type Lock } from "./LockScreen";
import Guard from "./Guard";

type Me = { uid: number; name: string; email: string; isAdmin?: boolean; guard?: boolean } | null;

export default function GameApp() {
  const router = useRouter();
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [world, setWorld] = useState<World | null>(null);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState("painel");
  const [toastMsg, setToastMsg] = useState<{ text: string; tone?: string } | null>(null);
  const [saveState, setSaveState] = useState<"salvo" | "salvando" | "erro">("salvo");
  const worldRef = useRef<World | null>(null);
  const goRef = useRef<(s: string) => void>((s) => setScreen(s));
  const saveTimer = useRef<any>(null);
  const [lock, setLock] = useState<Lock | null>(null);

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/auth/me").then((r) => r.json()).catch(() => ({ user: null }));
      if (!r.user) {
        router.replace("/");
        return;
      }
      setMe(r.user);
      const s = await fetch("/api/save").then((r) => r.json()).catch(() => ({ save: null }));
      if (s?.lock?.locked) {
        setLock(s.lock);
        setLoading(false);
        return;
      }
      // o save oficial é o do servidor (o backup local antigo não vale mais)
      try {
        localStorage.removeItem("rm-save-" + r.user.uid);
      } catch {}
      const w: World | null = s.save;
      if (w) {
        upgradeWorld(w);
        worldRef.current = w;
        setWorld(w);
      }
      setLoading(false);
    })();
  }, [router]);

  const persist = useCallback((w: World) => {
    setSaveState("salvando");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const body = JSON.stringify(w);
      try {
        const r = await fetch("/api/save", { method: "PUT", body, headers: { "Content-Type": "application/json" } });
        if (r.status === 409 || r.status === 423) {
          const j = await r.json().catch(() => null);
          if (j?.reload) {
            location.reload();
            return;
          }
          if (j?.lock) setLock(j.lock);
          return;
        }
        setSaveState(r.ok ? "salvo" : "erro");
      } catch {
        setSaveState("erro");
      }
    }, 900);
  }, [me]);

  const toast = useCallback((text: string, tone?: "good" | "bad" | "info") => {
    setToastMsg({ text, tone });
  }, []);
  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 4200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const act = useCallback(<T,>(fn: (w: World) => T): T => {
    const cur = worldRef.current!;
    const w = structuredClone(cur);
    const out = fn(w);
    worldRef.current = w;
    setWorld(w);
    persist(w);
    return out;
  }, [persist]);

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
  };
  if (lock?.locked) return <LockScreen lock={lock} onLogout={logout} />;

  if (loading || me === undefined) {
    return <div className="main"><p className="muted">Carregando o paddock…</p></div>;
  }

  if (!world) {
    return (
      <NewGame
        manager={me?.name || ""}
        onCreate={(w) => {
          worldRef.current = w;
          setWorld(w);
          persist(w);
        }}
      />
    );
  }

  const ctx: GameCtx = { world, act, toast, go: (s) => goRef.current(s), saveState };
  return (
    <Ctx.Provider value={ctx}>
      <Shell
        screen={screen}
        setScreen={setScreen}
        registerGo={(fn) => (goRef.current = fn)}
        onLogout={async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          router.replace("/");
        }}
        onReset={async () => {
          await fetch("/api/save", { method: "DELETE" });
          worldRef.current = null;
          setWorld(null);
          setScreen("painel");
        }}
      />
      {toastMsg && <div className={"toast " + (toastMsg.tone || "")} role="status">{toastMsg.text}</div>}
      {me?.guard && !me?.isAdmin && <Guard onLock={setLock} />}
    </Ctx.Provider>
  );
}
