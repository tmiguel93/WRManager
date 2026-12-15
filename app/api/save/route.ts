import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  await ensureSchema();
  const rows = (await sql()`SELECT data, updated_at FROM rm_saves WHERE user_id = ${s.uid}`) as any[];
  return NextResponse.json({ save: rows[0]?.data ?? null, updatedAt: rows[0]?.updated_at ?? null });
}

export async function PUT(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  const body = await req.text();
  if (body.length > 4_000_000) return NextResponse.json({ error: "Save grande demais." }, { status: 413 });
  JSON.parse(body);
  await ensureSchema();
  await sql()`INSERT INTO rm_saves (user_id, data, updated_at) VALUES (${s.uid}, ${body}::jsonb, now())
    ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  await ensureSchema();
  await sql()`DELETE FROM rm_saves WHERE user_id = ${s.uid}`;
  return NextResponse.json({ ok: true });
}
