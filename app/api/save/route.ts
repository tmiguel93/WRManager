import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ENFORCE, getLock, isAdmin, liftLock, lockBody, logSuspicion, oneTimePardon, punish } from "@/lib/guard";
import { auditSave, SAVE_VERSION } from "@/game/audit";
import { upgradeWorld } from "@/game/season";
import type { World } from "@/game/types";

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
  const rows = (await sql()`SELECT data, updated_at FROM rm_saves WHERE user_id = ${s.uid}`) as any[];
  return NextResponse.json({ save: rows[0]?.data ?? null, updatedAt: rows[0]?.updated_at ?? null });
}

export async function PUT(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  const body = await req.text();
  if (body.length > 4_000_000) return NextResponse.json({ error: "Save grande demais." }, { status: 413 });
  let next: World;
  try {
    next = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Save inválido." }, { status: 400 });
  }
  await ensureSchema();
  let lock = await getLock(s.uid);
  if (lock.locked && !ENFORCE) {
    await liftLock(s.uid);
    lock = await getLock(s.uid);
  }
  if (lock.locked) return NextResponse.json(lockBody(lock), { status: 423 });

  // juiz: compara com o último save aprovado
  const rows = (await sql()`SELECT data FROM rm_saves WHERE user_id = ${s.uid}`) as any[];
  const prev: World | null = rows[0]?.data ?? null;
  if (prev && (prev.saveFormat ?? 0) < SAVE_VERSION) upgradeWorld(prev); // mesma atualização que o jogo aplica ao abrir
  let verdict;
  try {
    verdict = auditSave(prev, next);
  } catch (e) {
    verdict = { violations: [{ code: "formato", what: "Save em formato inválido." }], legacy: [] };
  }
  // aba aberta com a versão antiga do jogo durante a atualização: recusa sem punir e pede para recarregar
  const oldClient = (next?.saveFormat ?? 0) < SAVE_VERSION && (!prev || (prev.saveFormat ?? 0) < SAVE_VERSION);
  if (verdict.violations.length && oldClient && ENFORCE && !isAdmin(s.email)) {
    return NextResponse.json({ error: "O jogo foi atualizado. Recarregue a página.", reload: true }, { status: 409 });
  }
  if (verdict.violations.length && !ENFORCE) {
    // modo só-registro: salva normalmente e anota a suspeita para análise
    console.warn("[auditoria] suspeita", s.uid, JSON.stringify(verdict.violations.slice(0, 6)));
    await logSuspicion(s.uid, { violations: verdict.violations.slice(0, 20), year: next?.year, week: next?.week });
  } else if (verdict.violations.length && !isAdmin(s.email)) {
    const reason = verdict.violations[0].what;
    const l = await punish(s.uid, "save", reason, { violations: verdict.violations.slice(0, 20), year: next?.year, week: next?.week });
    return NextResponse.json({ ...lockBody(l), rejected: true, violations: verdict.violations.slice(0, 5) }, { status: 409 });
  }
  await sql()`INSERT INTO rm_saves (user_id, data, updated_at) VALUES (${s.uid}, ${body}::jsonb, now())
    ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  return NextResponse.json({ ok: true });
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
