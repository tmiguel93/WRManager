import { NextResponse } from "next/server";
import { ensureSchema } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ENFORCE, getLock, liftLock, lockBody } from "@/lib/guard";
import { createSave } from "@/lib/saves";
import { CommandError, newGameWorld } from "@/game/commands";

export const runtime = "nodejs";
export const maxDuration = 30;

// Jogo novo: o mundo é gerado aqui, com semente sorteada pelo servidor.
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  const setup = await req.json().catch(() => null);
  await ensureSchema();
  let lock = await getLock(s.uid);
  if (lock.locked && !ENFORCE) {
    await liftLock(s.uid);
    lock = await getLock(s.uid);
  }
  if (lock.locked) return NextResponse.json(lockBody(lock), { status: 423 });
  try {
    const w = newGameWorld(setup, Math.floor(Math.random() * 2 ** 31));
    const version = await createSave(s.uid, w);
    return NextResponse.json({ save: w, version });
  } catch (e) {
    if (e instanceof CommandError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("[newgame]", e);
    return NextResponse.json({ error: "Não foi possível criar o jogo." }, { status: 500 });
  }
}
