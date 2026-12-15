import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { ensureSchema, sql } from "@/lib/db";
import { createSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();
    const e = String(email || "").trim().toLowerCase();
    await ensureSchema();
    const rows = (await sql()`SELECT id, name, pass_hash FROM rm_users WHERE email = ${e}`) as any[];
    if (!rows.length || !(await bcrypt.compare(String(password || ""), rows[0].pass_hash))) {
      return NextResponse.json({ error: "E-mail ou senha incorretos." }, { status: 401 });
    }
    await createSession({ uid: rows[0].id, name: rows[0].name, email: e });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: "Falha ao entrar: " + (err?.message || "erro") }, { status: 500 });
  }
}
