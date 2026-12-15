import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ensureSchema, sql } from "@/lib/db";
import { createSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { email, password, name } = await req.json();
    const e = String(email || "").trim().toLowerCase();
    const n = String(name || "").trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return NextResponse.json({ error: "Digite um e-mail válido." }, { status: 400 });
    if (n.length < 2) return NextResponse.json({ error: "Digite seu nome de chefe de equipe." }, { status: 400 });
    if (String(password || "").length < 6) return NextResponse.json({ error: "A senha precisa ter pelo menos 6 caracteres." }, { status: 400 });
    await ensureSchema();
    const q = sql();
    const exists = (await q`SELECT id FROM rm_users WHERE email = ${e}`) as any[];
    if (exists.length) return NextResponse.json({ error: "Este e-mail já tem conta. Entre com ele." }, { status: 409 });
    const hash = await bcrypt.hash(String(password), 10);
    const rows = (await q`INSERT INTO rm_users (email, name, pass_hash) VALUES (${e}, ${n}, ${hash}) RETURNING id`) as any[];
    await createSession({ uid: rows[0].id, name: n, email: e });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: "Não foi possível criar a conta: " + (err?.message || "erro") }, { status: 500 });
  }
}
