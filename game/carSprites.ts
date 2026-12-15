// Carros do looneybits ("2D Race Cars", CC0; "2D Sport Cars", CC BY 4.0) pintados nas cores de cada equipe.
// A pintura troca só a lataria e preserva sombras, reflexos e partes pretas.
import { carTypeOf } from "./data";

type Colors = { primary: string; secondary: string; accent: string };
export const MODELS: Record<string, string[]> = {
  formula: ["formula-1", "formula-2", "formula-3", "formula-4"],
  proto: ["proto-1"],
  gt: ["gt-1", "gt-2", "gt-3"],
  touring: ["touring-2"],
};
// comprimento × largura em unidades do mundo
export const DIMS: Record<string, [number, number]> = { formula: [17.5, 7.6], proto: [18, 7], gt: [17.5, 7], touring: [16.5, 7] };

const imgs = new Map<string, HTMLImageElement>();
const painted = new Map<string, HTMLCanvasElement | null>();

function load(name: string) {
  let im = imgs.get(name);
  if (!im && typeof Image !== "undefined") {
    im = new Image();
    im.src = `/cars/${name}.png`;
    imgs.set(name, im);
  }
  return im;
}

export function preloadCars() {
  for (const list of Object.values(MODELS)) list.forEach(load);
}

const rgb = (h: string) => {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function paint(im: HTMLImageElement, type: string, c: Colors): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = im.naturalWidth;
  cv.height = im.naturalHeight;
  const x = cv.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(im, 0, 0);
  const data = x.getImageData(0, 0, cv.width, cv.height);
  const d = data.data;
  const P = rgb(c.primary),
    S = rgb(c.secondary),
    A = rgb(c.accent);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 10) continue;
    const r = d[i] / 255,
      g = d[i + 1] / 255,
      b = d[i + 2] / 255;
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    let target: number[] | null = null;
    let shade = 1;
    if (type === "formula") {
      // carros brancos/cinza: branco → cor principal, cinza → secundária, detalhes coloridos → detalhe
      if (sat < 0.16 && mx > 0.74) {
        target = P;
        shade = 0.62 + 0.38 * ((mx - 0.74) / 0.26);
      } else if (sat < 0.16 && mx > 0.42) {
        target = S;
        shade = 0.6 + 0.4 * ((mx - 0.42) / 0.32);
      } else if (sat > 0.45 && mx > 0.35) {
        target = A;
        shade = 0.55 + 0.45 * mx;
      }
    } else {
      // esportivos coloridos (vermelho/azul) ou brancos: a lataria vira a cor principal
      // lataria = pixels puxados para a cor de base do modelo (azul no turismo, vermelho nos outros),
      // incluindo reflexos claros; vidros e pneus (cinza/preto) ficam como estão
      const baseCh = type === "touring" ? b - Math.max(r, g) : r - Math.max(g, b);
      if ((sat > 0.38 && mx > 0.25) || (baseCh > 0.06 && mx > 0.35)) {
        target = P;
        shade = Math.min(1.12, 0.35 + 0.75 * mx);
      }
    }
    if (!target) continue;
    const hl = Math.max(0, (mx - 0.93) / 0.07) * 0.5; // preserva reflexos fortes
    d[i] = Math.min(255, target[0] * shade * (1 - hl) + 255 * hl);
    d[i + 1] = Math.min(255, target[1] * shade * (1 - hl) + 255 * hl);
    d[i + 2] = Math.min(255, target[2] * shade * (1 - hl) + 255 * hl);
  }
  x.putImageData(data, 0, 0);
  if (type !== "formula") {
    // faixas de corrida na cor secundária e número em círculo branco
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = c.secondary;
    const h = cv.height;
    x.globalAlpha = 0.9;
    x.fillRect(0, h * 0.4, cv.width, h * 0.07);
    x.fillRect(0, h * 0.53, cv.width, h * 0.07);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
  }
  return cv;
}

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export function carSprite(teamId: string, tier: number, colors: Colors): { img: HTMLCanvasElement; type: string } | null {
  const type = carTypeOf(tier);
  const list = MODELS[type];
  const model = list[hash(teamId) % list.length];
  const key = `${model}|${colors.primary}|${colors.secondary}|${colors.accent}`;
  if (painted.has(key)) {
    const c = painted.get(key);
    return c ? { img: c, type } : null;
  }
  const im = load(model);
  if (!im || !im.complete || !im.naturalWidth) return null;
  const c = paint(im, type, colors);
  painted.set(key, c);
  return { img: c, type };
}
