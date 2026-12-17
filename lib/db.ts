import { neon } from "@neondatabase/serverless";

let _sql: ReturnType<typeof neon> | null = null;
let schemaReady: Promise<void> | null = null;

export function sql() {
  if (!_sql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error("DATABASE_URL não configurada");
    _sql = neon(url);
  }
  return _sql;
}

export async function ensureSchema() {
  if (!schemaReady) {
    const q = sql();
    schemaReady = (async () => {
      await q`CREATE TABLE IF NOT EXISTS rm_users (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        pass_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      )`;
      await q`CREATE TABLE IF NOT EXISTS rm_saves (
        user_id INTEGER PRIMARY KEY REFERENCES rm_users(id) ON DELETE CASCADE,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`;
      // número da versão do save: cada ação aprovada pelo servidor soma 1 (duas abas não se atropelam)
      await q`ALTER TABLE rm_saves ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 0`;
      // punições por trapaça: contagem, suspensão atual e histórico
      await q`CREATE TABLE IF NOT EXISTS rm_strikes (
        user_id INTEGER PRIMARY KEY REFERENCES rm_users(id) ON DELETE CASCADE,
        strikes INTEGER NOT NULL DEFAULT 0,
        locked_until TIMESTAMPTZ,
        permanent BOOLEAN NOT NULL DEFAULT false,
        reason TEXT,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`;
      await q`CREATE TABLE IF NOT EXISTS rm_incidents (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES rm_users(id) ON DELETE CASCADE,
        at TIMESTAMPTZ DEFAULT now(),
        kind TEXT NOT NULL,
        details JSONB
      )`;
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}
