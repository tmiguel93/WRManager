import { NextResponse } from "next/server";
import { ensureSchema } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ENFORCE, getLock, liftLock, lockBody } from "@/lib/guard";
import { loadSave, storeSave } from "@/lib/saves";
import { CommandError, runCommand } from "@/game/commands";
import { stateHash } from "@/game/hash";

export const runtime = "nodejs";
export const maxDuration = 30;

// O servidor executa a ação na cópia oficial do jogo e devolve o carimbo do resultado.
// O navegador nunca manda o save: só "o que o jogador fez".
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  const raw = await req.text();
  if (raw.length > 400_000) return NextResponse.json({ error: "Ação grande demais." }, { status: 413 });
  let body: { name?: string; args?: Record<string, unknown>; base?: number };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  }
  await ensureSchema();
  let lock = await getLock(s.uid);
  if (lock.locked && !ENFORCE) {
    await liftLock(s.uid);
    lock = await getLock(s.uid);
  }
  if (lock.locked) return NextResponse.json(lockBody(lock), { status: 423 });

  const { w, version } = await loadSave(s.uid);
  if (!w) return NextResponse.json({ error: "Nenhum jogo salvo.", resync: true }, { status: 409 });
  if (body.base !== version) return NextResponse.json({ error: "O jogo mudou em outra aba.", resync: true, version }, { status: 409 });
  let result: unknown;
  try {
    result = runCommand(w, String(body.name || ""), body.args || {});
  } catch (e) {
    if (e instanceof CommandError) {
      return NextResponse.json({ error: (e as Error).message, resync: true }, { status: 422 });
    }
    console.error("[cmd] falhou", body.name, e);
    return NextResponse.json({ error: "Ação recusada pelo servidor.", resync: true }, { status: 422 });
  }
  const next = await storeSave(s.uid, w, version);
  if (next === null) return NextResponse.json({ error: "O jogo mudou em outra aba.", resync: true }, { status: 409 });
  return NextResponse.json({ version: next, hash: stateHash(w), result: typeof result === "string" ? result : null });
}
