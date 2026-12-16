import { sql } from "./db";

/** Escada de suspensão, em horas: 4h, 8h, 12h, 24h, 3 dias, 7 dias; depois, permanente. */
export const LADDER_HOURS = [4, 8, 12, 24, 72, 168];

export type Lock = { locked: boolean; until: string | null; permanent: boolean; strikes: number; reason: string | null };

export function isAdmin(email?: string | null) {
  const list = (process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !!email && list.includes(email.toLowerCase());
}

export async function getLock(uid: number): Promise<Lock> {
  const rows = (await sql()`SELECT strikes, locked_until, permanent, reason FROM rm_strikes WHERE user_id = ${uid}`) as any[];
  const r = rows[0];
  if (!r) return { locked: false, until: null, permanent: false, strikes: 0, reason: null };
  const until = r.locked_until ? new Date(r.locked_until) : null;
  const locked = !!r.permanent || (!!until && until.getTime() > Date.now());
  return { locked, until: until ? until.toISOString() : null, permanent: !!r.permanent, strikes: r.strikes, reason: r.reason };
}

/** Registra o incidente e aplica o próximo degrau da escada. Se já estiver suspenso, só registra. */
export async function punish(uid: number, kind: string, reason: string, details: unknown): Promise<Lock> {
  await sql()`INSERT INTO rm_incidents (user_id, kind, details) VALUES (${uid}, ${kind}, ${JSON.stringify(details)}::jsonb)`;
  const cur = await getLock(uid);
  if (cur.locked) return cur;
  const strikes = cur.strikes + 1;
  const permanent = strikes > LADDER_HOURS.length;
  const hours = permanent ? null : LADDER_HOURS[strikes - 1];
  const until = hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null;
  await sql()`INSERT INTO rm_strikes (user_id, strikes, locked_until, permanent, reason, updated_at)
    VALUES (${uid}, ${strikes}, ${until}, ${permanent}, ${reason}, now())
    ON CONFLICT (user_id) DO UPDATE SET strikes = EXCLUDED.strikes, locked_until = EXCLUDED.locked_until, permanent = EXCLUDED.permanent, reason = EXCLUDED.reason, updated_at = now()`;
  return { locked: true, until, permanent, strikes, reason };
}

export async function pardon(uid: number) {
  await sql()`UPDATE rm_strikes SET strikes = 0, locked_until = NULL, permanent = false, reason = NULL, updated_at = now() WHERE user_id = ${uid}`;
  await sql()`INSERT INTO rm_incidents (user_id, kind, details) VALUES (${uid}, 'perdao', '{}'::jsonb)`;
}

export function lockBody(l: Lock) {
  return { error: "Conta suspensa.", lock: l };
}
