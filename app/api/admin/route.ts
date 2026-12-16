import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isAdmin, pardon, punish } from "@/lib/guard";
import { absoluteChecks } from "@/game/audit";

export const runtime = "nodejs";
export const maxDuration = 60;

async function admin() {
  const s = await getSession();
  return s && isAdmin(s.email) ? s : null;
}

/** Painel: jogadores com punição, incidentes recentes. */
export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  await ensureSchema();
  const players = (await sql()`SELECT u.id, u.name, u.email, s.strikes, s.locked_until, s.permanent, s.reason, sv.updated_at AS saved_at
    FROM rm_users u LEFT JOIN rm_strikes s ON s.user_id = u.id LEFT JOIN rm_saves sv ON sv.user_id = u.id ORDER BY COALESCE(s.strikes, 0) DESC, u.id`) as any[];
  const incidents = (await sql()`SELECT i.id, i.user_id, u.name, i.at, i.kind, i.details FROM rm_incidents i JOIN rm_users u ON u.id = i.user_id ORDER BY i.at DESC LIMIT 150`) as any[];
  return NextResponse.json({ players, incidents });
}

/** Ações: perdoar, suspender agora, resetar o save, auditar todos os saves guardados. */
export async function POST(req: Request) {
  if (!(await admin())) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  await ensureSchema();
  const { action, uid } = await req.json().catch(() => ({}));
  if (action === "pardon" && uid) {
    await pardon(Number(uid));
    return NextResponse.json({ ok: true, message: "Punições zeradas." });
  }
  if (action === "suspend" && uid) {
    const l = await punish(Number(uid), "admin", "Suspensão aplicada pelo administrador.", {});
    return NextResponse.json({ ok: true, message: l.permanent ? "Bloqueio permanente." : `Suspenso até ${l.until}.` });
  }
  if (action === "reset" && uid) {
    await sql()`DELETE FROM rm_saves WHERE user_id = ${Number(uid)}`;
    await sql()`INSERT INTO rm_incidents (user_id, kind, details) VALUES (${Number(uid)}, 'reset', '{}'::jsonb)`;
    return NextResponse.json({ ok: true, message: "Save apagado. O jogador começa uma carreira nova." });
  }
  if (action === "scan") {
    const rows = (await sql()`SELECT s.user_id, u.name, s.data FROM rm_saves s JOIN rm_users u ON u.id = s.user_id`) as any[];
    const suspects = rows
      .map((r) => {
        let v: { what: string }[] = [];
        try {
          v = absoluteChecks(r.data);
        } catch {
          v = [{ what: "Save ilegível." }];
        }
        return { uid: r.user_id, name: r.name, problems: v.slice(0, 8).map((x) => x.what), total: v.length };
      })
      .filter((x) => x.total > 0);
    return NextResponse.json({ ok: true, scanned: rows.length, suspects });
  }
  return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
}
