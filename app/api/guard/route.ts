import { NextResponse } from "next/server";
import { ensureSchema } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ENFORCE, isAdmin, lockBody, punish } from "@/lib/guard";

export const runtime = "nodejs";

/** O jogo avisa que o console do navegador foi aberto: aplica o próximo degrau da suspensão. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  if (isAdmin(s.email) || !ENFORCE) return NextResponse.json({ ok: true });
  let info: any = {};
  try {
    info = JSON.parse((await req.text()).slice(0, 2000));
  } catch {}
  await ensureSchema();
  const l = await punish(s.uid, "console", "Console do navegador aberto durante o jogo.", { signal: String(info.signal ?? "").slice(0, 60), ua: (req.headers.get("user-agent") || "").slice(0, 200) });
  return NextResponse.json(lockBody(l), { status: 423 });
}
