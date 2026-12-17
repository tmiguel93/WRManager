import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ENFORCE, getLock, liftLock, lockBody, oneTimePardon } from "@/lib/guard";
import { openSave } from "@/lib/saves";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  await ensureSchema();
  await oneTimePardon(s.uid, s.email);
  let lock = await getLock(s.uid);
  if (lock.locked && !ENFORCE) {
    await liftLock(s.uid);
    lock = await getLock(s.uid);
  }
  if (lock.locked) return NextResponse.json(lockBody(lock), { status: 423 });
  const { w, version } = await openSave(s.uid);
  return NextResponse.json({ save: w, version });
}

// O save inteiro não é mais aceito do navegador: o servidor é quem executa cada ação.
// Uma aba aberta com a versão antiga do jogo recebe o pedido de recarregar.
export async function PUT() {
  return NextResponse.json({ error: "O jogo foi atualizado. Recarregue a página.", reload: true }, { status: 409 });
}

export async function DELETE() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  await ensureSchema();
  let lock = await getLock(s.uid);
  if (lock.locked && !ENFORCE) {
    await liftLock(s.uid);
    lock = await getLock(s.uid);
  }
  if (lock.locked) return NextResponse.json(lockBody(lock), { status: 423 });
  await sql()`DELETE FROM rm_saves WHERE user_id = ${s.uid}`;
  return NextResponse.json({ ok: true });
}
