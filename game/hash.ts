// Carimbo do estado do jogo: o mesmo mundo dá o mesmo carimbo no navegador e no servidor.
// Ignora a ordem das chaves (o banco reordena) e arredonda números para não depender
// de diferenças mínimas de ponto flutuante entre navegadores.

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function feed(h: number, s: string) {
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h;
}

function num(n: number) {
  if (!Number.isFinite(n)) return String(n);
  if (Number.isInteger(n)) return String(n);
  return Number(n.toPrecision(9)).toString();
}

function walk(h: number, v: unknown): number {
  if (v === null || v === undefined) return feed(h, "n");
  switch (typeof v) {
    case "number":
      // NaN/Infinity viram null quando o save passa pelo banco
      return Number.isFinite(v) ? feed(h, "#" + num(v)) : feed(h, "n");
    case "string":
      return feed(h, '"' + v.length + ":" + v);
    case "boolean":
      return feed(h, v ? "t" : "f");
    case "object": {
      if (Array.isArray(v)) {
        h = feed(h, "[" + v.length);
        for (const x of v) h = walk(h, x);
        return feed(h, "]");
      }
      const o = v as Record<string, unknown>;
      const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
      h = feed(h, "{" + keys.length);
      for (const k of keys) {
        h = feed(h, k + "=");
        h = walk(h, o[k]);
      }
      return feed(h, "}");
    }
    default:
      return h;
  }
}

/** Carimbo (hash) do estado inteiro do jogo. */
export function stateHash(v: unknown): string {
  return (walk(FNV_OFFSET, v) >>> 0).toString(36);
}

// O banco (jsonb) guarda as chaves de cada objeto em outra ordem: primeiro as mais curtas, depois em ordem de bytes.
// A ordem das chaves muda a ordem em que o jogo percorre pilotos e equipes, então o navegador
// copia o mundo nessa mesma ordem antes de cada ação: assim os dois lados fazem exatamente o mesmo caminho.
const enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
const ASCII = /^[\x00-\x7f]*$/;
function keyBytes(k: string): Uint8Array | string {
  return ASCII.test(k) || !enc ? k : enc.encode(k);
}
function keyCmp(a: string, b: string) {
  const ba = keyBytes(a);
  const bb = keyBytes(b);
  if (ba.length !== bb.length) return ba.length - bb.length;
  if (typeof ba === "string" && typeof bb === "string") return ba < bb ? -1 : ba > bb ? 1 : 0;
  const ua = typeof ba === "string" ? enc!.encode(ba) : ba;
  const ub = typeof bb === "string" ? enc!.encode(bb) : bb;
  for (let i = 0; i < ua.length; i++) if (ua[i] !== ub[i]) return ua[i] - ub[i];
  return 0;
}

/** Cópia profunda igual à que sai do banco (mesma ordem de chaves, sem undefined, NaN vira null). */
export function canonicalClone<T>(v: T): T {
  return cc(v) as T;
}
function cc(v: unknown): unknown {
  if (v === null) return null;
  switch (typeof v) {
    case "number":
      return Number.isFinite(v) ? (v === 0 ? 0 : v) : null;
    case "string":
    case "boolean":
      return v;
    case "object": {
      if (Array.isArray(v)) return v.map((x) => (x === undefined || typeof x === "function" ? null : cc(x)));
      const o = v as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      const keys = Object.keys(o).sort(keyCmp);
      for (const k of keys) {
        const x = o[k];
        if (x === undefined || typeof x === "function") continue;
        out[k] = cc(x);
      }
      return out;
    }
    default:
      return undefined;
  }
}
