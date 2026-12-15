// Desenho da pista e dos carros em Canvas 2D. Cenário usa FastNoiseLite (MIT, Jordan Peck).
import FastNoiseLite from "fastnoise-lite";
import { RNG } from "./rng";
import { pointAt, type P, type TrackGeo } from "./track";

export interface SceneOpts {
  seed: number;
  night?: boolean;
  wet?: boolean;
  water?: boolean;
  desert?: boolean;
  city?: boolean;
  scale: number; // pixels por unidade de mundo
  garageColors?: string[];
}

const hex = (h: string) => {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function offsetLine(g: TrackGeo, off: number, from = 0, to = g.pts.length - 1, close = true): P[] {
  const out: P[] = [];
  const n = g.pts.length;
  let i = from;
  while (true) {
    const p = g.pts[i];
    const q = g.nrm[i];
    out.push({ x: p.x + q.x * off, y: p.y + q.y * off });
    if (i === to) break;
    i = (i + 1) % n;
    if (out.length > n) break;
  }
  if (close && from === 0 && to === n - 1) out.push(out[0]);
  return out;
}

function pathOf(ctx: CanvasRenderingContext2D, pts: P[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
}

function band(ctx: CanvasRenderingContext2D, g: TrackGeo, from: number, to: number, o1: number, o2: number) {
  const a = offsetLine(g, o1, from, to, false);
  const b = offsetLine(g, o2, from, to, false).reverse();
  pathOf(ctx, a.concat(b));
  ctx.closePath();
}

function distToTrack(g: TrackGeo, x: number, y: number) {
  let m = Infinity;
  for (let i = 0; i < g.pts.length; i += 6) {
    const p = g.pts[i];
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < m) m = d;
  }
  return Math.sqrt(m);
}

function noisePattern(ctx: CanvasRenderingContext2D, seed: number, base: number[], amp: number, size = 96) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  const img = x.createImageData(size, size);
  const fn = new FastNoiseLite(seed);
  fn.SetNoiseType(FastNoiseLite.NoiseType.Value);
  fn.SetFrequency(0.45);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      // ruído periódico simples: média de 4 amostras deslocadas para fechar a borda
      const v = fn.GetNoise(i, j) * 0.6 + fn.GetNoise(i + size, j + 0.5) * 0.4;
      const k = (j * size + i) * 4;
      img.data[k] = base[0] + v * amp;
      img.data[k + 1] = base[1] + v * amp;
      img.data[k + 2] = base[2] + v * amp;
      img.data[k + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  return ctx.createPattern(c, "repeat")!;
}

export function drawScene(canvas: HTMLCanvasElement, g: TrackGeo, o: SceneOpts) {
  const S = o.scale;
  canvas.width = Math.round(g.W * S);
  canvas.height = Math.round(g.H * S);
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  const rng = new RNG(o.seed + 17);

  // ——— terreno (FastNoiseLite fBm) ———
  const lowW = Math.ceil(g.W / 4),
    lowH = Math.ceil(g.H / 4);
  const low = document.createElement("canvas");
  low.width = lowW;
  low.height = lowH;
  const lctx = low.getContext("2d")!;
  const img = lctx.createImageData(lowW, lowH);
  const terr = new FastNoiseLite(o.seed);
  terr.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2);
  terr.SetFractalType(FastNoiseLite.FractalType.FBm);
  terr.SetFractalOctaves(4);
  terr.SetFrequency(0.012);
  const water = new FastNoiseLite(o.seed + 3);
  water.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2);
  water.SetFrequency(0.0045);
  const g1 = o.desert ? hex("#c9a46a") : o.city ? hex("#6f7a6a") : hex("#3d6a34");
  const g2 = o.desert ? hex("#e0c38c") : o.city ? hex("#8a9384") : hex("#5f8f45");
  const waterMask: boolean[] = [];
  for (let j = 0; j < lowH; j++)
    for (let i = 0; i < lowW; i++) {
      const wx = i * 4,
        wy = j * 4;
      const v = (terr.GetNoise(wx, wy) + 1) / 2;
      const stripe = o.desert || o.city ? 0 : Math.floor(wx / 26 + wy / 70) % 2 === 0 ? 0.04 : -0.02;
      let r = g1[0] + (g2[0] - g1[0]) * v,
        gg = g1[1] + (g2[1] - g1[1]) * v,
        b = g1[2] + (g2[2] - g1[2]) * v;
      r *= 1 + stripe;
      gg *= 1 + stripe;
      b *= 1 + stripe;
      let isW = false;
      if (o.water) {
        const wv = water.GetNoise(wx, wy);
        if (wv < -0.38) {
          isW = true;
          const depth = Math.min(1, (-0.38 - wv) * 4);
          r = 38 - depth * 14;
          gg = 92 - depth * 30;
          b = 128 - depth * 20;
        } else if (wv < -0.33) {
          r = 196;
          gg = 184;
          b = 140;
        }
      }
      waterMask.push(isW);
      const k = (j * lowW + i) * 4;
      img.data[k] = r;
      img.data[k + 1] = gg;
      img.data[k + 2] = b;
      img.data[k + 3] = 255;
    }
  lctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
  ctx.scale(S, S);
  const isWater = (x: number, y: number) => {
    const i = Math.floor(x / 4),
      j = Math.floor(y / 4);
    return waterMask[j * lowW + i] === true;
  };

  // cidade: quarteirões ao redor
  if (o.city) {
    const r2 = new RNG(o.seed + 9);
    const roofs = ["#8a8f96", "#a9a39a", "#b8664a", "#d9d4c7", "#6c7a89", "#9c5a3c", "#c9c2b2"];
    for (let y = 8; y < g.H; y += 46)
      for (let x = 8; x < g.W; x += 46) {
        if (distToTrack(g, x + 19, y + 19) < 58) continue;
        if (isWater(x + 4, y + 4) || isWater(x + 34, y + 34) || isWater(x + 34, y + 4) || isWater(x + 4, y + 34)) continue;
        // quarteirão dividido em prédios
        const parts = r2.int(1, 4);
        for (let k = 0; k < parts; k++) {
          const bw = parts === 1 ? 38 : parts === 2 ? 18 : 18;
          const bh = parts <= 2 ? 38 : 18;
          const bx = x + (k % 2) * 20;
          const by = y + (parts > 2 ? Math.floor(k / 2) * 20 : 0);
          const isPark = r2.chance(0.08);
          ctx.fillStyle = "rgba(0,0,0,.3)";
          ctx.fillRect(bx + 3, by + 3, bw, bh);
          ctx.fillStyle = isPark ? "#4f7a3e" : r2.pick(roofs);
          ctx.fillRect(bx, by, bw, bh);
          if (!isPark) {
            ctx.fillStyle = "rgba(255,255,255,.12)";
            ctx.fillRect(bx + 2, by + 2, bw - 4, 2);
            if (r2.chance(0.25)) {
              ctx.fillStyle = r2.chance(0.3) ? "#5fb6d8" : "rgba(0,0,0,.18)";
              ctx.fillRect(bx + bw / 2 - 3, by + bh / 2 - 3, 6, 6);
            }
          }
        }
      }
  }

  const W = g.width;
  const tw = W / 2;

  // ——— áreas de escape: brita em curvas lentas, asfalto em curvas rápidas ———
  const gravel = noisePattern(ctx, o.seed + 5, hex(o.desert ? "#d8b678" : "#cbb589"), 26);
  for (const c of g.corners) {
    const span = (c.to - c.from + g.pts.length) % g.pts.length;
    const from = (c.from - 6 + g.pts.length) % g.pts.length;
    const to = (c.to + Math.min(30, span) + g.pts.length) % g.pts.length;
    const outside = -c.dir; // lado de fora da curva
    const slow = c.radius < 75;
    ctx.fillStyle = slow ? gravel : "#70767e";
    band(ctx, g, from, to, outside * (tw + 3), outside * (tw + (slow ? 30 : 22)));
    ctx.fill();
    if (slow) {
      ctx.strokeStyle = "rgba(255,255,255,.65)";
      ctx.lineWidth = 0.8;
      pathOf(ctx, offsetLine(g, outside * (tw + 30), from, to, false));
      ctx.stroke();
    }
  }

  // ——— árvores em grupos (FastNoiseLite) ———
  const forest = new FastNoiseLite(o.seed + 1);
  forest.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2);
  forest.SetFrequency(0.009);
  forest.SetFractalType(FastNoiseLite.FractalType.FBm);
  forest.SetFractalOctaves(2);
  if (!o.desert && !o.city) {
    const trees: { x: number; y: number; r: number; c: number }[] = [];
    for (let y = 6; y < g.H; y += 11)
      for (let x = 6; x < g.W; x += 11) {
        const jx = x + rng.range(-5, 5),
          jy = y + rng.range(-5, 5);
        const v = forest.GetNoise(jx, jy);
        if (v < 0.18) continue;
        if (isWater(jx, jy)) continue;
        if (distToTrack(g, jx, jy) < 62) continue;
        trees.push({ x: jx, y: jy, r: rng.range(5, 9) * (0.8 + v), c: rng.range(0, 1) });
      }
    for (const t of trees) {
      ctx.fillStyle = "rgba(10,25,10,.35)";
      ctx.beginPath();
      ctx.ellipse(t.x + 3, t.y + 4, t.r, t.r * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const t of trees) {
      const gr = ctx.createRadialGradient(t.x - t.r * 0.35, t.y - t.r * 0.35, 1, t.x, t.y, t.r);
      const base = t.c > 0.5 ? [46, 92, 40] : [34, 78, 44];
      gr.addColorStop(0, `rgb(${base[0] + 40},${base[1] + 45},${base[2] + 20})`);
      gr.addColorStop(1, `rgb(${base[0]},${base[1]},${base[2]})`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (o.desert) {
    // palmeiras e pedras
    for (let k = 0; k < 140; k++) {
      const x = rng.range(10, g.W - 10),
        y = rng.range(10, g.H - 10);
      if (distToTrack(g, x, y) < 60) continue;
      ctx.fillStyle = "rgba(90,60,30,.35)";
      ctx.beginPath();
      ctx.arc(x + 2, y + 3, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = forest.GetNoise(x, y) > 0 ? "#6f8f3e" : "#a8865a";
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ——— pit lane, prédio dos boxes e arquibancadas ———
  const st = g.straight;
  const ps = g.pitSide;
  const nP = g.pts.length;
  const sLen = (st.to - st.from + nP) % nP;
  const pitFrom = (st.from + Math.floor(sLen * 0.08)) % nP;
  const pitTo = (st.to - Math.floor(sLen * 0.08) + nP) % nP;
  ctx.fillStyle = "#4a4e55";
  band(ctx, g, pitFrom, pitTo, ps * (tw + 6), ps * (tw + 20));
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.7)";
  ctx.lineWidth = 0.7;
  ctx.setLineDash([3, 3]);
  pathOf(ctx, offsetLine(g, ps * (tw + 6), pitFrom, pitTo, false));
  ctx.stroke();
  ctx.setLineDash([]);
  // prédio
  const gFrom = (pitFrom + Math.floor(sLen * 0.08)) % nP;
  const gTo = (pitTo - Math.floor(sLen * 0.08) + nP) % nP;
  ctx.fillStyle = "#dfe3e8";
  band(ctx, g, gFrom, gTo, ps * (tw + 21), ps * (tw + 40));
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,.25)";
  band(ctx, g, gFrom, gTo, ps * (tw + 40), ps * (tw + 44));
  ctx.fill();
  const gc = o.garageColors && o.garageColors.length ? o.garageColors : ["#d7263d", "#2e86ab", "#f2c230", "#1b998b", "#f46036"];
  const gl = (gTo - gFrom + nP) % nP;
  const slots = gc.length;
  for (let k = 0; k < slots; k++) {
    const a = (gFrom + Math.floor((gl * k) / slots)) % nP;
    const b = (gFrom + Math.floor((gl * (k + 1)) / slots) - 2 + nP) % nP;
    ctx.fillStyle = gc[k];
    band(ctx, g, a, b, ps * (tw + 21), ps * (tw + 26));
    ctx.fill();
  }
  // arquibancada principal do outro lado
  const grand = (from: number, to: number, side: number, depth = 20) => {
    ctx.fillStyle = "#5b636e";
    band(ctx, g, from, to, side * (tw + 10), side * (tw + 10 + depth));
    ctx.fill();
    const cr = new RNG(from * 13 + o.seed);
    const crowdColors = ["#f2c230", "#e5484d", "#ffffff", "#4aa3ff", "#35d07f", "#ff8a3d", "#b26bff"];
    for (let i = from; i !== to; i = (i + 1) % nP) {
      for (let d = 2; d < depth - 2; d += 2.4) {
        if (cr.chance(0.55)) {
          const p = g.pts[i],
            q = g.nrm[i];
          ctx.fillStyle = cr.pick(crowdColors);
          ctx.globalAlpha = 0.85;
          ctx.fillRect(p.x + q.x * side * (tw + 10 + d) + cr.range(-1, 1), p.y + q.y * side * (tw + 10 + d), 1.4, 1.4);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(255,255,255,.5)";
    ctx.lineWidth = 0.8;
    pathOf(ctx, offsetLine(g, side * (tw + 10 + depth), from, to, false));
    ctx.stroke();
  };
  grand((st.from + Math.floor(sLen * 0.25)) % nP, (st.from + Math.floor(sLen * 0.85)) % nP, -ps, 22);
  const slowCorners = g.corners.filter((c) => c.radius < 60).slice(0, 2);
  for (const c of slowCorners) {
    grand((c.from - 4 + nP) % nP, (c.to + 4) % nP, -c.dir, 12);
  }

  // ——— asfalto ———
  const asphalt = noisePattern(ctx, o.seed + 2, o.wet ? [44, 47, 54] : [58, 61, 67], o.wet ? 10 : 16);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // sombra suave
  ctx.strokeStyle = "rgba(0,0,0,.28)";
  ctx.lineWidth = W + 6;
  pathOf(ctx, g.pts.concat([g.pts[0]]));
  ctx.stroke();
  ctx.strokeStyle = asphalt;
  ctx.lineWidth = W;
  ctx.stroke();
  // linha de corrida mais escura (borracha)
  ctx.strokeStyle = o.wet ? "rgba(255,255,255,.05)" : "rgba(20,20,24,.28)";
  ctx.lineWidth = 6;
  const rl: P[] = g.pts.map((p, i) => {
    const c = g.curv[(i + 4) % nP];
    const off = Math.max(-6, Math.min(6, -c * 900));
    return { x: p.x + g.nrm[i].x * off, y: p.y + g.nrm[i].y * off };
  });
  pathOf(ctx, rl.concat([rl[0]]));
  ctx.stroke();
  // bordas brancas
  ctx.strokeStyle = "rgba(240,240,240,.9)";
  ctx.lineWidth = 0.9;
  pathOf(ctx, offsetLine(g, tw - 0.8));
  ctx.stroke();
  pathOf(ctx, offsetLine(g, -tw + 0.8));
  ctx.stroke();

  // ——— zebras ———
  for (const c of g.corners) {
    const zone = (a: number, b: number, side: number) => {
      let k = 0;
      for (let i = a; i !== b; i = (i + 2) % nP) {
        const j = (i + 2) % nP;
        ctx.fillStyle = k++ % 2 ? "#f4f4f4" : "#d6262f";
        band(ctx, g, i, j, side * (tw - 0.5), side * (tw + 3.5));
        ctx.fill();
      }
    };
    const inside = c.dir;
    zone((c.apex - 8 + nP) % nP, (c.apex + 8) % nP, inside);
    zone((c.to - 4 + nP) % nP, (c.to + 12) % nP, -inside);
  }

  // ——— largada: quadriculado e grid ———
  const s = g.startIdx;
  const sp = g.pts[s],
    sn = g.nrm[s],
    stn = g.tan[s];
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 ? "#111" : "#f5f5f5";
      const off = -tw + (col * W) / 8;
      const along = row * 2.5 - 2.5;
      const cx = sp.x + sn.x * off + stn.x * along,
        cy = sp.y + sn.y * off + stn.y * along;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(stn.y, stn.x));
      ctx.fillRect(0, 0, 2.5, W / 8);
      ctx.restore();
    }
  ctx.strokeStyle = "rgba(255,255,255,.75)";
  ctx.lineWidth = 0.6;
  for (let k = 0; k < 10; k++) {
    const f = -(k + 1) * 0.0052;
    const lat = k % 2 ? -4.5 : 4.5;
    const p = pointAt(g, f, lat);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.ang);
    ctx.beginPath();
    ctx.moveTo(3, -3);
    ctx.lineTo(3, 3);
    ctx.moveTo(3, -3);
    ctx.lineTo(-1, -3);
    ctx.moveTo(3, 3);
    ctx.lineTo(-1, 3);
    ctx.stroke();
    ctx.restore();
  }

  // ——— setores ———
  const secCol = ["#e5484d", "#4aa3ff", "#f2c230"];
  [g.startIdx, g.sectors[0], g.sectors[1]].forEach((i, k) => {
    const p = g.pts[i],
      q = g.nrm[i];
    ctx.strokeStyle = secCol[k];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + q.x * (tw + 4), p.y + q.y * (tw + 4));
    ctx.lineTo(p.x + q.x * (tw + 10), p.y + q.y * (tw + 10));
    ctx.stroke();
  });

  // ——— número das curvas ———
  ctx.font = "700 9px 'Barlow Semi Condensed', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  g.corners
    .slice()
    .sort((a, b) => ((a.apex - g.startIdx + nP) % nP) - ((b.apex - g.startIdx + nP) % nP))
    .forEach((c, k) => {
      const p = g.pts[c.apex],
        q = g.nrm[c.apex];
      const off = -c.dir * (tw + 40);
      const x = p.x + q.x * off,
        y = p.y + q.y * off;
      if (x < 8 || y < 8 || x > g.W - 8 || y > g.H - 8) return;
      ctx.fillStyle = "rgba(17,21,27,.72)";
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e8ecf1";
      ctx.fillText(String(k + 1), x, y + 0.5);
    });

  // ——— chuva: pista espelhada e poças ———
  if (o.wet) {
    ctx.globalCompositeOperation = "source-atop";
    const pr = new RNG(o.seed + 44);
    for (let k = 0; k < 90; k++) {
      const p = g.pts[pr.int(0, nP - 1)];
      ctx.fillStyle = "rgba(160,190,220,.10)";
      ctx.beginPath();
      ctx.ellipse(p.x + pr.range(-6, 6), p.y + pr.range(-6, 6), pr.range(2, 6), pr.range(1, 3), pr.range(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(20,30,45,.18)";
    ctx.fillRect(0, 0, g.W, g.H);
  }

  // ——— noite: escurece e acende os postes ———
  if (o.night) {
    ctx.fillStyle = "rgba(6,10,24,.62)";
    ctx.fillRect(0, 0, g.W, g.H);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < nP; i += 14) {
      const p = g.pts[i],
        q = g.nrm[i];
      const side = (i / 14) % 2 ? 1 : -1;
      const x = p.x + q.x * side * (tw + 6),
        y = p.y + q.y * side * (tw + 6);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, 26);
      gr.addColorStop(0, "rgba(255,226,170,.22)");
      gr.addColorStop(1, "rgba(255,226,170,0)");
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(x, y, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // vinheta
  const vg = ctx.createRadialGradient(g.W / 2, g.H / 2, g.H * 0.35, g.W / 2, g.H / 2, g.W * 0.7);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,.38)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, g.W, g.H);
  ctx.restore();
  return canvas;
}

// ——— carro visto de cima, 14 × 6 unidades ———
export function drawCar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ang: number,
  colors: { primary: string; secondary: string; accent: string },
  o: { player?: boolean; brake?: number; night?: boolean; scale?: number; number?: number } = {},
) {
  const k = o.scale ?? 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.scale(k, k);
  // sombra
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.ellipse(0.8, 1.2, 7.6, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  if (o.player) {
    ctx.strokeStyle = "rgba(255,255,255,.9)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // pneus
  ctx.fillStyle = "#0d0f12";
  ctx.fillRect(3.4, -3.6, 2.6, 1.5);
  ctx.fillRect(3.4, 2.1, 2.6, 1.5);
  ctx.fillRect(-5.6, -3.8, 3, 1.7);
  ctx.fillRect(-5.6, 2.1, 3, 1.7);
  // asa traseira
  ctx.fillStyle = colors.accent;
  ctx.fillRect(-7, -2.9, 1.6, 5.8);
  // corpo
  ctx.fillStyle = colors.primary;
  ctx.beginPath();
  ctx.moveTo(7.2, 0);
  ctx.lineTo(4, -0.9);
  ctx.lineTo(1, -1.4);
  ctx.lineTo(-1, -2.4);
  ctx.lineTo(-4.8, -2.2);
  ctx.lineTo(-5.6, -1);
  ctx.lineTo(-5.6, 1);
  ctx.lineTo(-4.8, 2.2);
  ctx.lineTo(-1, 2.4);
  ctx.lineTo(1, 1.4);
  ctx.lineTo(4, 0.9);
  ctx.closePath();
  ctx.fill();
  // faixa
  ctx.fillStyle = colors.secondary;
  ctx.fillRect(-4.6, -0.35, 11, 0.7);
  // asa dianteira
  ctx.fillStyle = colors.accent;
  ctx.fillRect(6.4, -3.2, 1, 6.4);
  // capacete
  ctx.fillStyle = colors.secondary;
  ctx.beginPath();
  ctx.arc(-0.6, 0, 0.95, 0, Math.PI * 2);
  ctx.fill();
  // luz de freio / chuva
  if (o.brake && o.brake > 0) {
    ctx.globalCompositeOperation = "lighter";
    const gr = ctx.createRadialGradient(-7.2, 0, 0, -7.2, 0, 4);
    gr.addColorStop(0, `rgba(255,40,40,${0.9 * o.brake})`);
    gr.addColorStop(1, "rgba(255,40,40,0)");
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(-7.2, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.restore();
}

// ——— partículas ———
export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  kind: "spark" | "smoke" | "spray" | "confetti" | "rain" | "burst" | "flare";
  rot?: number;
  frame?: number;
}

// Sprites de partícula (amostras CC-0 do Effekseer) e brilho para o bloom.
export type Sprites = Partial<Record<"glow" | "smoke" | "fog" | "spark" | "star" | "burst", HTMLImageElement>>;
let SPR: Sprites | null = null;
export function loadSprites(): Sprites {
  if (SPR) return SPR;
  SPR = {};
  if (typeof Image === "undefined") return SPR;
  for (const [k, f] of [["glow", "glow"], ["smoke", "smoke-atlas"], ["fog", "fog"], ["spark", "spark"], ["star", "star"], ["burst", "burst"]] as const) {
    const im = new Image();
    im.src = `/fx/${f}.png`;
    SPR[k] = im;
  }
  return SPR;
}
const tintCache = new Map<string, HTMLCanvasElement>();
export function tinted(img: HTMLImageElement, color: string) {
  const key = img.src + color;
  let c = tintCache.get(key);
  if (c) return c;
  if (!img.complete || !img.naturalWidth) return null;
  c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext("2d")!;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  tintCache.set(key, c);
  return c;
}
const ok = (im?: HTMLImageElement) => !!im && im.complete && im.naturalWidth > 0;

export function stepParticles(ps: Particle[], dt: number) {
  for (const p of ps) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === "smoke" || p.kind === "spray") {
      // por segundo, não por quadro: o tamanho final não depende da taxa de quadros do monitor
      const damp = Math.pow(0.1, dt);
      p.vx *= damp;
      p.vy *= damp;
      p.size *= 1 + dt * 0.45;
    }
    if (p.kind === "spark") {
      p.vx *= 0.9;
      p.vy *= 0.9;
    }
    if (p.kind === "burst" || p.kind === "flare") {
      p.size *= 1 + dt * (p.kind === "burst" ? 2.2 : 0.6);
    }
    if (p.kind === "confetti") {
      p.vy += 18 * dt;
      p.vx *= 0.99;
      p.rot = (p.rot || 0) + dt * 6;
    }
  }
  let w = 0;
  for (const p of ps) if (p.life > 0) ps[w++] = p;
  ps.length = w;
}

export function drawParticles(ctx: CanvasRenderingContext2D, ps: Particle[], spr: Sprites = {}) {
  for (const p of ps) {
    const a = Math.max(0, p.life / p.max);
    if (p.kind === "spark") {
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(255,${160 + Math.floor(80 * a)},60,${a})`;
      ctx.lineWidth = p.size;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
      ctx.stroke();
      if (ok(spr.spark) && a > 0.5) {
        ctx.globalAlpha = a * 0.8;
        ctx.drawImage(spr.spark!, p.x - 2, p.y - 2, 4, 4);
        ctx.globalAlpha = 1;
      }
      ctx.globalCompositeOperation = "source-over";
    } else if (p.kind === "confetti") {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.min(1, a * 2);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    } else if ((p.kind === "burst" || p.kind === "flare") && ok(p.kind === "burst" ? spr.burst : spr.star)) {
      const img = p.kind === "burst" ? tinted(spr.burst!, p.color || "#ffb060") : spr.star!;
      if (!img) continue;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      ctx.drawImage(img, -p.size, -p.size, p.size * 2, p.size * 2);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    } else if (p.kind === "smoke" && ok(spr.smoke)) {
      const fr = p.frame ?? 0;
      const sw = spr.smoke!.naturalWidth / 2;
      ctx.globalAlpha = a * 0.55;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      const sz = p.size * 3.2;
      ctx.drawImage(spr.smoke!, (fr % 2) * sw, Math.floor(fr / 2) * sw, sw, sw, -sz, -sz, sz * 2, sz * 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    } else if (p.kind === "spray" && ok(spr.fog)) {
      ctx.globalAlpha = a * 0.28;
      const sz = p.size * 2.6;
      ctx.drawImage(spr.fog!, p.x - sz, p.y - sz, sz * 2, sz * 2);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = p.color.replace("A", String(a * (p.kind === "spray" ? 0.35 : 0.5)));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

import type { Track } from "./types";
export function sceneFlags(t: Pick<Track, "id" | "kind">, wet = false) {
  return {
    night: t.id === "sin" || t.id === "bah",
    water: ["sp", "aus", "can", "mon", "sin", "cur"].includes(t.id),
    desert: t.id === "bah",
    city: t.kind === "rua",
    wet,
  };
}
