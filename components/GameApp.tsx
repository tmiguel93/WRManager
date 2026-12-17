"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { World } from "@/game/types";
import { Ctx, type GameCtx } from "./ctx";
import NewGame from "./NewGame";
import Shell from "./Shell";
import { CommandError, runCommand } from "@/game/commands";
import { canonicalClone, stateHash } from "@/game/hash";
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
  // fila de ações a confirmar no servidor, em ordem
  const versionRef = useRef(0);
  const queue = useRef<{ name: string; args: Record<string, unknown>; hash: string }[]>([]);
  const sending = useRef(false);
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
      versionRef.current = Number(s.version) || 0;
      if (w) {
        worldRef.current = w;
        setWorld(w);
      }
      setLoading(false);
    })();
  }, [router]);

  // busca a cópia oficial no servidor e descarta o que estava na fila
  const resync = useCallback(async (why?: string) => {
    queue.current = [];
    try {
      const s = await fetch("/api/save").then((r) => r.json());
      if (s?.lock?.locked) {
        setLock(s.lock);
        return;
      }
      versionRef.current = Number(s.version) || 0;
      worldRef.current = s.save;
      setWorld(s.save);
      setSaveState("salvo");
      if (why) setToastMsg({ text: why, tone: "info" });
    } catch {
      setSaveState("erro");
    }
  }, []);

  const pump = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (queue.current.length) {
        const job = queue.current[0];
        let r: Response;
        try {
          r = await fetch("/api/cmd", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: job.name, args: job.args, base: versionRef.current }) });
        } catch {
          // sem conexão: tenta de novo daqui a pouco, na mesma ordem
          setSaveState("erro");
          await new Promise((res) => setTimeout(res, 3000));
          continue;
        }
        const j = await r.json().catch(() => null);
        if (r.status === 423 && j?.lock) {
          setLock(j.lock);
          queue.current = [];
          return;
        }
        if (!r.ok) {
          await resync(j?.error ? `${j.error} O jogo foi recarregado do servidor.` : "O jogo foi recarregado do servidor.");
          return;
        }
        queue.current.shift();
        versionRef.current = j.version;
        if (j.hash !== job.hash) {
          // o resultado do servidor é o que vale
          await resync("O servidor corrigiu o resultado da última ação.");
          return;
        }
      }
      setSaveState("salvo");
    } finally {
      sending.current = false;
      if (queue.current.length) pump();
    }
  }, [resync]);

  const toast = useCallback((text: string, tone?: "good" | "bad" | "info") => {
    setToastMsg({ text, tone });
  }, []);
  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 4200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const act = useCallback(<T,>(name: string, args: Record<string, unknown> = {}): T => {
    const cur = worldRef.current!;
    const w = canonicalClone(cur);
    let out: T;
    try {
      out = runCommand(w, name, args) as T;
    } catch (e) {
      if (e instanceof CommandError) {
        setToastMsg({ text: e.message, tone: "bad" });
        return undefined as T;
      }
      throw e;
    }
    worldRef.current = w;
    setWorld(w);
    queue.current.push({ name, args, hash: stateHash(w) });
    setSaveState("salvando");
    pump();
    return out;
  }, [pump]);
  const peek = useCallback(() => worldRef.current!, []);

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
        onCreate={(w, version) => {
          versionRef.current = version;
          queue.current = [];
          worldRef.current = w;
          setWorld(w);
        }}
      />
    );
  }

  const ctx: GameCtx = { world, act, peek, toast, go: (s) => goRef.current(s), saveState };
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
