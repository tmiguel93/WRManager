import { sql } from "./db";

/**
 * Punição automática só com ANTICHEAT_MODE=enforce. Sem isso (padrão), o juiz apenas registra suspeitas,
 * ninguém é suspenso e suspensões antigas são retiradas na próxima visita.
 */
export const ENFORCE = process.env.ANTICHEAT_MODE === "enforce";

/** Retira a suspensão (modo só-registro): zera a escada e anota no histórico. */
export async function liftLock(uid: number) {
  await sql()`UPDATE rm_strikes SET strikes = 0, locked_until = NULL, permanent = false, reason = NULL, updated_at = now() WHERE user_id = ${uid}`;
  await sql()`INSERT INTO rm_incidents (user_id, kind, details) VALUES (${uid}, 'suspensao-retirada', '{}'::jsonb)`;
}

/** Anota uma suspeita sem punir (no máximo uma a cada 10 minutos por conta). */
export async function logSuspicion(uid: number, details: unknown) {
  const recent = (await sql()`SELECT 1 FROM rm_incidents WHERE user_id = ${uid} AND kind = 'suspeita' AND at > now() - interval '10 minutes' LIMIT 1`) as any[];
  if (recent.length) return;
  await sql()`INSERT INTO rm_incidents (user_id, kind, details) VALUES (${uid}, 'suspeita', ${JSON.stringify(details)}::jsonb)`;
}

/** Escada de suspensão, em horas: 4h, 8h, 12h, 24h, 3 dias, 7 dias; depois, permanente. */
export const LADDER_HOURS = [4, 8, 12, 24, 72, 168];

export type Lock = { locked: boolean; until: string | null; permanent: boolean; strikes: number; reason: string | null };

const listOf = (v?: string) => (v || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

/** Administrador: tudo. Não é punido. */
export function isAdmin(email?: string | null) {
  return !!email && listOf(process.env.ADMIN_EMAILS).includes(email.toLowerCase());
}

/** Moderador: vê o painel, perdoa e zera dinheiro. Não reseta save, não suspende e segue sujeito às regras. */
export function isMod(email?: string | null) {
  return !!email && listOf(process.env.MOD_EMAILS).includes(email.toLowerCase());
}

export function roleOf(email?: string | null): "admin" | "mod" | null {
  return isAdmin(email) ? "admin" : isMod(email) ? "mod" : null;
}

/** Zera o caixa do save guardado, com lançamento no extrato (o juiz segue batendo extrato e caixa). */
export async function zeroMoney(uid: number, by: string) {
  const rows = (await sql()`SELECT data FROM rm_saves WHERE user_id = ${uid}`) as any[];
  const w = rows[0]?.data;
  if (!w?.player) return null;
  const before = Number(w.player.money) || 0;
  w.player.finance = [{ year: w.year, week: w.week, label: "Ajuste da administração: dinheiro zerado", amount: Math.round(-before) }, ...(w.player.finance || [])].slice(0, 160);
  w.player.money = 0;
  await sql()`UPDATE rm_saves SET data = ${JSON.stringify(w)}::jsonb, version = version + 1, updated_at = now() WHERE user_id = ${uid}`;
  await sql()`INSERT INTO rm_incidents (user_id, kind, details) VALUES (${uid}, 'zerar-dinheiro', ${JSON.stringify({ before, by })}::jsonb)`;
  return before;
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

/**
 * Perdão único pedido pelo dono do jogo (configuração PARDON_ZERO_EMAILS): na próxima vez que o jogador abrir o jogo,
 * zera o dinheiro do save e retira a suspensão. Acontece uma vez só por conta; reincidência volta a ser punida.
 */
export async function oneTimePardon(uid: number, email: string) {
  if (!listOf(process.env.PARDON_ZERO_EMAILS).includes(email.toLowerCase())) return false;
  const done = (await sql()`SELECT 1 FROM rm_incidents WHERE user_id = ${uid} AND kind = 'perdao-unico' LIMIT 1`) as any[];
  if (done.length) return false;
  const cur = await getLock(uid);
  if (!cur.locked && cur.strikes === 0) return false;
  await zeroMoney(uid, "perdão único");
  await sql()`UPDATE rm_strikes SET strikes = 0, locked_until = NULL, permanent = false, reason = NULL, updated_at = now() WHERE user_id = ${uid}`;
  await sql()`INSERT INTO rm_incidents (user_id, kind, details) VALUES (${uid}, 'perdao-unico', '{}'::jsonb)`;
  return true;
}
