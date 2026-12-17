// Leitura e gravação do save oficial (o do servidor), com número de versão.
import { sql } from "@/lib/db";
import { upgradeWorld } from "@/game/season";
import { stateHash } from "@/game/hash";
import { SAVE_VERSION } from "@/game/audit";
import type { World } from "@/game/types";

export async function loadSave(uid: number): Promise<{ w: World | null; version: number }> {
  const rows = (await sql()`SELECT data, version FROM rm_saves WHERE user_id = ${uid}`) as any[];
  if (!rows[0]) return { w: null, version: 0 };
  return { w: rows[0].data as World, version: Number(rows[0].version) || 0 };
}

/** Grava só se ninguém gravou no meio do caminho. Devolve a nova versão, ou null se a versão mudou. */
export async function storeSave(uid: number, w: World, base: number): Promise<number | null> {
  const rows = (await sql()`UPDATE rm_saves SET data = ${JSON.stringify(w)}::jsonb, version = version + 1, updated_at = now()
    WHERE user_id = ${uid} AND version = ${base} RETURNING version`) as any[];
  return rows[0] ? Number(rows[0].version) : null;
}

/** Save novo (jogo novo): substitui o que houver. */
export async function createSave(uid: number, w: World): Promise<number> {
  const rows = (await sql()`INSERT INTO rm_saves (user_id, data, version, updated_at) VALUES (${uid}, ${JSON.stringify(w)}::jsonb, 1, now())
    ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, version = rm_saves.version + 1, updated_at = now() RETURNING version`) as any[];
  return Number(rows[0].version);
}

/** Abre o save e aplica as atualizações de formato do jogo no próprio servidor. */
export async function openSave(uid: number): Promise<{ w: World | null; version: number }> {
  let { w, version } = await loadSave(uid);
  // só atualiza saves de uma versão antiga do jogo (uma vez por versão)
  if (!w || (w.saveFormat ?? 0) >= SAVE_VERSION) return { w, version };
  const before = stateHash(w);
  upgradeWorld(w);
  if (stateHash(w) !== before) {
    const v = await storeSave(uid, w, version);
    if (v === null) return loadSave(uid);
    version = v;
  }
  return { w, version };
}
