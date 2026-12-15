// Gerador de circuitos: polígono de controle (casco convexo + pontos médios deslocados),
// cantos arredondados por arcos tangentes (retas + curvas, como um autódromo de verdade)
// e checagem de auto-interseção. Determinístico pela seed da pista.
import { RNG } from "./rng";

export type P = { x: number; y: number };
export type TrackKind = "rápida" | "travada" | "mista" | "rua" | "endurance";

export interface Corner {
  from: number; // índice de amostra
  to: number;
  apex: number;
  dir: 1 | -1; // 1 = esquerda, -1 = direita
  radius: number;
}

export interface TrackGeo {
  W: number;
  H: number;
  pts: P[]; // amostras uniformes por comprimento
  tan: P[];
  nrm: P[]; // normal à esquerda
  curv: number[]; // curvatura com sinal
  len: number;
  width: number;
  startIdx: number;
  sectors: [number, number];
  corners: Corner[];
  straight: { from: number; to: number };
  pitSide: 1 | -1;
  centroid: P;
}

export const TW = 1000;
export const TH = 620;
const N = 900;

const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: P, k: number): P => ({ x: a.x * k, y: a.y * k });
const len = (a: P) => Math.hypot(a.x, a.y);
const norm = (a: P): P => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
};
const cross = (a: P, b: P) => a.x * b.y - a.y * b.x;
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y;

function hull(points: P[]): P[] {
  const p = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: P[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(sub(lower[lower.length - 1], lower[lower.length - 2]), sub(q, lower[lower.length - 2])) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: P[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(sub(upper[upper.length - 1], upper[upper.length - 2]), sub(q, upper[upper.length - 2])) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

const PROFILE: Record<TrackKind, { n: [number, number]; disp: number; r: [number, number]; mid: number }> = {
  rápida: { n: [7, 10], disp: 0.22, r: [38, 120], mid: 170 },
  mista: { n: [9, 13], disp: 0.36, r: [20, 85], mid: 130 },
  travada: { n: [11, 15], disp: 0.46, r: [14, 52], mid: 105 },
  rua: { n: [8, 11], disp: 0.3, r: [9, 22], mid: 120 },
  endurance: { n: [14, 20], disp: 0.32, r: [22, 120], mid: 200 },
};
const worldOf = (kind: TrackKind) => (kind === "endurance" ? { W: 1800, H: 1116 } : { W: TW, H: TH });

function controlPolygon(rng: RNG, kind: TrackKind): P[] {
  const pr = PROFILE[kind];
  const { W: TW, H: TH } = worldOf(kind);
  const n = rng.int(pr.n[0], pr.n[1]);
  const raw: P[] = [];
  for (let i = 0; i < n; i++) raw.push({ x: rng.range(0.06, 0.94) * TW, y: rng.range(0.08, 0.92) * TH });
  let poly = hull(raw);
  if (poly.length < 4) return [];
  // pontos médios deslocados → curvas para dentro (grampos, chicanes)
  const out: P[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    out.push(a);
    const L = len(sub(b, a));
    if (L > pr.mid) {
      const m = mul(add(a, b), 0.5);
      const perp = norm({ x: -(b.y - a.y), y: b.x - a.x });
      // viés para dentro do traçado (o casco é anti-horário → normal à esquerda aponta para dentro)
      const k = rng.range(-0.35, 1) * pr.disp * L;
      out.push(add(m, mul(perp, k)));
      if (L > pr.mid * 2.2 && rng.chance(0.45)) {
        const m2 = add(a, mul(sub(b, a), 0.78));
        out.splice(out.length, 0, add(m2, mul(perp, rng.range(-0.15, 0.4) * pr.disp * L)));
      }
    }
  }
  poly = out;
  if (kind === "rua") {
    // cidade: ângulos retos
    const g = 46;
    const snapped = poly.map((p) => ({ x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g }));
    const l: P[] = [];
    for (let i = 0; i < snapped.length; i++) {
      const a = snapped[i];
      const b = snapped[(i + 1) % snapped.length];
      l.push(a);
      if (a.x !== b.x && a.y !== b.y) l.push(rng.chance(0.5) ? { x: b.x, y: a.y } : { x: a.x, y: b.y });
    }
    poly = l.filter((p, i) => {
      const q = l[(i + 1) % l.length];
      return p.x !== q.x || p.y !== q.y;
    });
  }
  // afasta pontos muito próximos
  for (let it = 0; it < 4; it++) {
    for (let i = 0; i < poly.length; i++) {
      for (let j = i + 1; j < poly.length; j++) {
        const d = sub(poly[j], poly[i]);
        const L = len(d);
        if (L < 52 && kind !== "rua") {
          const push = mul(norm(d), (52 - L) / 2);
          poly[i] = sub(poly[i], push);
          poly[j] = add(poly[j], push);
        }
      }
    }
  }
  // remove pontos quase colineares
  return poly.filter((p, i) => {
    const a = poly[(i - 1 + poly.length) % poly.length];
    const b = poly[(i + 1) % poly.length];
    return Math.abs(cross(norm(sub(p, a)), norm(sub(b, p)))) > 0.02 || kind !== "rua";
  });
}

type Seg = { kind: "line"; a: P; b: P } | { kind: "arc"; c: P; r: number; a0: number; a1: number; dir: 1 | -1 };

function fillet(poly: P[], rng: RNG, kind: TrackKind): Seg[] | null {
  const pr = PROFILE[kind];
  const n = poly.length;
  const T1: P[] = [];
  const T2: P[] = [];
  const arcs: (Seg | null)[] = [];
  for (let i = 0; i < n; i++) {
    const A = poly[(i - 1 + n) % n];
    const V = poly[i];
    const B = poly[(i + 1) % n];
    const u1 = norm(sub(A, V));
    const u2 = norm(sub(B, V));
    const th = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
    if (th > Math.PI - 0.04 || th < 0.12) {
      if (th < 0.12) return null; // volta impossível
      T1.push(V);
      T2.push(V);
      arcs.push(null);
      continue;
    }
    let r = rng.range(pr.r[0], pr.r[1]);
    let t = r / Math.tan(th / 2);
    const maxT = Math.min(len(sub(A, V)), len(sub(B, V))) * 0.46;
    if (t > maxT) {
      t = maxT;
      r = t * Math.tan(th / 2);
    }
    if (r < 7) return null;
    const p1 = add(V, mul(u1, t));
    const p2 = add(V, mul(u2, t));
    const bis = norm(add(u1, u2));
    const C = add(V, mul(bis, r / Math.sin(th / 2)));
    const dir: 1 | -1 = cross(sub(V, A), sub(B, V)) > 0 ? 1 : -1;
    const a0 = Math.atan2(p1.y - C.y, p1.x - C.x);
    let a1 = Math.atan2(p2.y - C.y, p2.x - C.x);
    // arco curto entre os pontos de tangência
    let dA = a1 - a0;
    while (dA > Math.PI) dA -= Math.PI * 2;
    while (dA < -Math.PI) dA += Math.PI * 2;
    a1 = a0 + dA;
    T1.push(p1);
    T2.push(p2);
    arcs.push({ kind: "arc", c: C, r, a0, a1, dir });
  }
  const segs: Seg[] = [];
  for (let i = 0; i < n; i++) {
    if (arcs[i]) segs.push(arcs[i]!);
    const nx = (i + 1) % n;
    segs.push({ kind: "line", a: T2[i], b: T1[nx] });
  }
  return segs;
}

function sampleSegs(segs: Seg[]): P[] {
  const out: P[] = [];
  for (const s of segs) {
    if (s.kind === "line") {
      const L = len(sub(s.b, s.a));
      const k = Math.max(1, Math.ceil(L / 2));
      for (let i = 0; i < k; i++) out.push(add(s.a, mul(sub(s.b, s.a), i / k)));
    } else {
      const L = Math.abs(s.a1 - s.a0) * s.r;
      const k = Math.max(2, Math.ceil(L / 2));
      for (let i = 0; i < k; i++) {
        const a = s.a0 + ((s.a1 - s.a0) * i) / k;
        out.push({ x: s.c.x + Math.cos(a) * s.r, y: s.c.y + Math.sin(a) * s.r });
      }
    }
  }
  return out;
}

function resample(raw: P[], n: number): { pts: P[]; total: number } {
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) cum.push(cum[i - 1] + len(sub(raw[i % raw.length], raw[i - 1])));
  const total = cum[cum.length - 1];
  const pts: P[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (total * i) / n;
    while (cum[j + 1] < d) j++;
    const t = (d - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    const a = raw[j];
    const b = raw[(j + 1) % raw.length];
    pts.push(add(a, mul(sub(b, a), t)));
  }
  return { pts, total };
}

function segDist(p: P, a: P, b: P) {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / Math.max(1e-6, dot(ab, ab))));
  return len(sub(p, add(a, mul(ab, t))));
}

function tooClose(pts: P[], minD: number) {
  const s = pts.filter((_, i) => i % 6 === 0);
  const n = s.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const gap = Math.min(Math.abs(i - j), n - Math.abs(i - j));
      if (gap < 9) continue;
      if (segDist(s[i], s[j], s[(j + 1) % n]) < minD) return true;
    }
  }
  return false;
}

const cache = new Map<string, TrackGeo>();

export function buildTrack(seed: number, kind: TrackKind): TrackGeo {
  const key = seed + kind;
  const hit = cache.get(key);
  if (hit) return hit;
  let raw: P[] | null = null;
  const { W: TW, H: TH } = worldOf(kind);
  const big = kind === "endurance";
  for (let attempt = 0; attempt < 80 && !raw; attempt++) {
    const rng = new RNG(seed * 31 + attempt * 7919);
    const poly = controlPolygon(rng, kind);
    if (poly.length < 4) continue;
    const segs = fillet(poly, rng, kind);
    if (!segs) continue;
    const r = sampleSegs(segs);
    // normaliza no quadro
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of r) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const m = 70;
    const sc = Math.min((TW - 2 * m) / (maxX - minX), (TH - 2 * m) / (maxY - minY));
    const ox = (TW - (maxX - minX) * sc) / 2;
    const oy = (TH - (maxY - minY) * sc) / 2;
    const norm2 = r.map((p) => ({ x: ox + (p.x - minX) * sc, y: oy + (p.y - minY) * sc }));
    const { pts, total } = resample(norm2, N);
    if (total < (big ? 3600 : 1500) || tooClose(pts, 46)) continue;
    raw = norm2;
  }
  if (!raw) {
    // fallback seguro: oval
    raw = [];
    for (let i = 0; i < 400; i++) {
      const a = (i / 400) * Math.PI * 2;
      raw.push({ x: TW / 2 + Math.cos(a) * 380, y: TH / 2 + Math.sin(a) * 200 });
    }
  }
  const NN = big ? 1600 : N;
  const { pts, total } = resample(raw, NN);
  const N3 = NN;
  // garante sentido anti-horário na tela (normal à esquerda aponta para dentro)
  let area = 0;
  for (let i = 0; i < N3; i++) area += cross(pts[i], pts[(i + 1) % N3]);
  if (area < 0) pts.reverse();

  const tan: P[] = [];
  const nrm: P[] = [];
  for (let i = 0; i < N3; i++) {
    const t = norm(sub(pts[(i + 1) % N3], pts[(i - 1 + N3) % N3]));
    tan.push(t);
    nrm.push({ x: t.y, y: -t.x });
  }
  const step = total / N3;
  const curv: number[] = [];
  for (let i = 0; i < N3; i++) {
    const a = tan[(i - 2 + N3) % N3];
    const b = tan[(i + 2) % N3];
    curv.push(cross(a, b) / (4 * step));
  }
  // suaviza curvatura
  const cs = curv.map((_, i) => {
    let s = 0;
    for (let k = -3; k <= 3; k++) s += curv[(i + k + N3) % N3];
    return s / 7;
  });

  // maior reta
  let best = { from: 0, to: 0, l: 0 };
  let i0 = -1;
  const straightK = 0.0025;
  const startScan = cs.findIndex((c) => Math.abs(c) > straightK);
  for (let k = 0; k <= N3; k++) {
    const i = (startScan + k) % N3;
    const isS = Math.abs(cs[i]) < straightK;
    if (isS && i0 < 0) i0 = k;
    if ((!isS || k === N3) && i0 >= 0) {
      const l = k - i0;
      if (l > best.l) best = { from: (startScan + i0) % N3, to: (startScan + k - 1) % N3, l };
      i0 = -1;
    }
  }
  const startIdx = (best.from + Math.floor(best.l * 0.62)) % N3;

  // curvas
  const corners: Corner[] = [];
  let inC = -1;
  for (let k = 0; k <= N3; k++) {
    const i = (startScan + k) % N3;
    const isC = Math.abs(cs[i]) > 0.006;
    if (isC && inC < 0) inC = k;
    if ((!isC || k === N3) && inC >= 0) {
      const from = (startScan + inC) % N3;
      const to = (startScan + k - 1) % N3;
      let apex = from;
      let mx = 0;
      for (let q = inC; q < k; q++) {
        const ii = (startScan + q) % N3;
        if (Math.abs(cs[ii]) > mx) {
          mx = Math.abs(cs[ii]);
          apex = ii;
        }
      }
      if (k - inC >= 3) corners.push({ from, to, apex, dir: cs[apex] > 0 ? 1 : -1, radius: 1 / Math.max(mx, 1e-4) });
      inC = -1;
    }
  }
  let cx = 0, cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  const centroid = { x: cx / N3, y: cy / N3 };
  const sp = pts[startIdx];
  const pitSide: 1 | -1 = dot(sub(centroid, sp), nrm[startIdx]) > 0 ? 1 : -1;
  const geo: TrackGeo = {
    W: TW,
    H: TH,
    pts,
    tan,
    nrm,
    curv: cs,
    len: total,
    width: 20,
    startIdx,
    sectors: [(startIdx + Math.floor(N3 / 3)) % N3, (startIdx + Math.floor((2 * N3) / 3)) % N3],
    corners,
    straight: { from: best.from, to: best.to },
    pitSide,
    centroid,
  };
  cache.set(key, geo);
  return geo;
}

// posição na pista: f = fração da volta a partir da linha de chegada
export function pointAt(g: TrackGeo, f: number, lateral = 0) {
  const N2 = g.pts.length;
  const x = ((((f % 1) + 1) % 1) * N2 + g.startIdx) % N2;
  const i = Math.floor(x);
  const t = x - i;
  const a = g.pts[i];
  const b = g.pts[(i + 1) % N2];
  const ta = g.tan[i];
  const na = g.nrm[i];
  return {
    x: a.x + (b.x - a.x) * t + na.x * lateral,
    y: a.y + (b.y - a.y) * t + na.y * lateral,
    ang: Math.atan2(ta.y, ta.x),
    curv: g.curv[i],
    idx: i,
  };
}

export function trackSvgPath(g: TrackGeo, stepN = 3) {
  let d = "";
  for (let i = 0; i < g.pts.length; i += stepN) {
    const p = g.pts[i];
    d += (i === 0 ? "M" : "L") + p.x.toFixed(1) + " " + p.y.toFixed(1);
  }
  return d + "Z";
}
