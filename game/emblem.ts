// Emblemas em camadas (estilo editor de emblemas de jogos de corrida e de tiro).
// Todas as formas vivem numa caixa 100×100 centrada em (50,50).

export interface EmblemLayer {
  id: string;
  asset: string;
  x: number;
  y: number;
  s: number; // escala
  r: number; // rotação em graus
  flip?: boolean;
  color: string; // "none" = só contorno
  opacity?: number;
  tex?: string;
  texMode?: "overlay" | "multiply" | "screen" | "soft-light";
  texOpacity?: number;
  texScale?: number;
  stroke?: string;
  strokeW?: number;
  clip?: boolean; // recorta pelo formato da primeira camada
  text?: string;
  font?: string;
  hidden?: boolean;
}

export interface EmblemAsset {
  id: string;
  name: string;
  cat: "Bases" | "Formas" | "Automobilismo" | "Símbolos" | "Animais" | "Detalhes" | "Texto";
  d: string;
  evenodd?: boolean;
}

export const TEXTURES: { id: string; name: string; w: number; h: number }[] = [
  { id: "carbono", name: "Fibra de carbono", w: 256, h: 256 },
  { id: "metal-escovado", name: "Metal escovado", w: 256, h: 256 },
  { id: "colmeia", name: "Colmeia", w: 208, h: 225 },
  { id: "chapa-xadrez", name: "Chapa xadrez", w: 256, h: 256 },
  { id: "perfurado", name: "Chapa perfurada", w: 256, h: 256 },
  { id: "camuflagem", name: "Camuflagem", w: 256, h: 256 },
  { id: "camuflagem-digital", name: "Camuflagem digital", w: 256, h: 256 },
  { id: "grunge", name: "Desgastado", w: 256, h: 256 },
  { id: "arranhoes", name: "Arranhões", w: 256, h: 256 },
  { id: "respingos", name: "Respingos", w: 256, h: 256 },
  { id: "xadrez", name: "Quadriculado", w: 256, h: 256 },
  { id: "listras", name: "Listras", w: 256, h: 256 },
  { id: "pinstripe", name: "Frisos", w: 256, h: 256 },
  { id: "reticula", name: "Retícula", w: 256, h: 256 },
  { id: "escamas", name: "Escamas", w: 256, h: 256 },
  { id: "banda-pneu", name: "Banda de pneu", w: 256, h: 256 },
  { id: "topografico", name: "Topográfico", w: 256, h: 256 },
  { id: "marmore", name: "Mármore", w: 256, h: 256 },
  { id: "mosaico", name: "Mosaico", w: 256, h: 256 },
  { id: "rachado", name: "Rachado", w: 256, h: 256 },
  { id: "ondas", name: "Ondas", w: 256, h: 256 },
  { id: "flocado", name: "Pintura flocada", w: 256, h: 256 },
];

export const FONTS: { id: string; name: string; css: string; weight: number; italic?: boolean }[] = [
  { id: "titillium", name: "Corrida", css: "'Kanit', sans-serif", weight: 900, italic: true },
  { id: "blackops", name: "Tático", css: "'Black Ops One', sans-serif", weight: 400 },
  { id: "racing", name: "Velocidade", css: "'Racing Sans One', sans-serif", weight: 400 },
  { id: "russo", name: "Industrial", css: "'Russo One', sans-serif", weight: 400 },
  { id: "bungee", name: "Bloco", css: "'Bungee', sans-serif", weight: 400 },
  { id: "serif", name: "Clássico", css: "'Abril Fatface', serif", weight: 400 },
];

// ——— geradores de caminho ———
const f = (n: number) => +n.toFixed(2);
function poly(pts: [number, number][]) {
  return "M" + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L") + " Z";
}
function circle(cx: number, cy: number, r: number, ccw = false) {
  const s = ccw ? 0 : 1;
  return `M${f(cx - r)} ${f(cy)} a${f(r)} ${f(r)} 0 1 ${s} ${f(2 * r)} 0 a${f(r)} ${f(r)} 0 1 ${s} ${f(-2 * r)} 0 Z`;
}
function ngon(n: number, r: number, rot = -90, cx = 50, cy = 50): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = ((rot + (360 * i) / n) * Math.PI) / 180;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
function star(n: number, r1: number, r2: number, rot = -90, cx = 50, cy = 50) {
  const out: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (180 * i) / n) * Math.PI) / 180;
    const r = i % 2 ? r2 : r1;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return poly(out);
}
function rect(x: number, y: number, w: number, h: number, rot = 0, cx = 50, cy = 50) {
  const pts: [number, number][] = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const a = (rot * Math.PI) / 180;
  return poly(pts.map(([px, py]) => [cx + (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a), cy + (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a)]));
}
function gear(teeth: number, r1: number, r2: number, hole: number) {
  const pts: [number, number][] = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const w = (Math.PI * 2) / teeth;
    for (const [t, r] of [
      [0, r1],
      [0.18, r1],
      [0.28, r2],
      [0.72, r2],
      [0.82, r1],
    ] as [number, number][]) {
      const a = a0 + t * w;
      pts.push([50 + Math.cos(a) * r, 50 + Math.sin(a) * r]);
    }
  }
  return poly(pts) + " " + circle(50, 50, hole, true);
}
function ellipseLeaf(cx: number, cy: number, len: number, wid: number, ang: number) {
  const a = (ang * Math.PI) / 180;
  const x1 = cx - Math.cos(a) * len,
    y1 = cy - Math.sin(a) * len;
  const x2 = cx + Math.cos(a) * len,
    y2 = cy + Math.sin(a) * len;
  return `M${f(x1)} ${f(y1)} A${f(len)} ${f(wid)} ${f(ang)} 0 1 ${f(x2)} ${f(y2)} A${f(len)} ${f(wid)} ${f(ang)} 0 1 ${f(x1)} ${f(y1)} Z`;
}
function laurel() {
  let d = "";
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      // de baixo (ângulo 100°) até o alto (240°) pelo lado esquerdo; o direito é espelhado
      const th = 102 + i * 15;
      const a = (th * Math.PI) / 180;
      let cx = 50 + Math.cos(a) * 38,
        cy = 50 + Math.sin(a) * 38;
      let ang = th + 90 + (i % 2 ? 28 : -28);
      if (side === 1) {
        cx = 100 - cx;
        ang = 180 - ang;
      }
      d += ellipseLeaf(cx, cy, 7, 2.8, ang) + " ";
    }
  }
  return d + " " + rect(48, 86, 4, 8);
}
function wing(left = false) {
  // asa com 5 penas, ombro em (50,48)
  let d = "";
  for (let i = 0; i < 5; i++) {
    const a0 = (-60 + i * 22) * (Math.PI / 180);
    const L = 44 - i * 5;
    const w = 6.5;
    const ox = 50,
      oy = 48 + i * 2;
    const dx = Math.cos(a0),
      dy = Math.sin(a0);
    const nx = -dy,
      ny = dx;
    const tip: [number, number] = [ox + dx * L, oy + dy * L];
    const pts: [number, number][] = [
      [ox + nx * w * 0.3, oy + ny * w * 0.3],
      [ox + dx * L * 0.8 + nx * w, oy + dy * L * 0.8 + ny * w],
      tip,
      [ox + dx * L * 0.75 - nx * w * 0.4, oy + dy * L * 0.75 - ny * w * 0.4],
      [ox - nx * w * 0.3, oy - ny * w * 0.3],
    ];
    d += poly(left ? pts.map(([x, y]) => [100 - x, y]) : pts) + " ";
  }
  return d;
}
function sunburst(n: number) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = a + Math.PI / n;
    d += poly([
      [50, 50],
      [50 + Math.cos(a) * 60, 50 + Math.sin(a) * 60],
      [50 + Math.cos(b) * 60, 50 + Math.sin(b) * 60],
    ]) + " ";
  }
  return d;
}
function wheelRim(spokes: number) {
  let d = circle(50, 50, 46) + " " + circle(50, 50, 38, true) + " ";
  for (let i = 0; i < spokes; i++) d += rect(47, 12, 6, 30, (360 * i) / spokes) + " ";
  d += circle(50, 50, 10);
  return d;
}
function checkerFlag() {
  let d = rect(16, 14, 4, 76);
  const cols = 5,
    rows = 4;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2) continue;
      const x0 = 20 + c * 13,
        y0 = 16 + r * 10;
      const wv = (x: number) => Math.sin((x - 20) / 12) * 4;
      d +=
        " " +
        poly([
          [x0, y0 + wv(x0)],
          [x0 + 13, y0 + wv(x0 + 13)],
          [x0 + 13, y0 + 10 + wv(x0 + 13)],
          [x0, y0 + 10 + wv(x0)],
        ]);
    }
  // contorno do pano
  return d;
}
function tyre() {
  let d = circle(50, 50, 46) + " " + circle(50, 50, 30, true) + " ";
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 360;
    d += rect(48.5, 2, 3, 7, a) + " ";
  }
  return d + circle(50, 50, 22) + " " + circle(50, 50, 8, true);
}

export const ASSETS: EmblemAsset[] = [
  // Bases
  { id: "escudo", name: "Escudo", cat: "Bases", d: "M50 4 L92 14 L90 52 Q84 80 50 96 Q16 80 10 52 L8 14 Z" },
  { id: "escudo-frances", name: "Escudo francês", cat: "Bases", d: "M10 8 L90 8 L90 58 Q90 92 50 96 Q10 92 10 58 Z" },
  { id: "escudo-suico", name: "Escudo pontudo", cat: "Bases", d: "M12 6 L88 6 L88 50 Q80 76 50 96 Q20 76 12 50 Z" },
  { id: "escudo-pipa", name: "Escudo pipa", cat: "Bases", d: "M50 2 Q86 10 86 34 Q86 64 50 98 Q14 64 14 34 Q14 10 50 2 Z" },
  { id: "circulo", name: "Círculo", cat: "Bases", d: circle(50, 50, 47) },
  { id: "anel", name: "Anel", cat: "Bases", d: circle(50, 50, 47) + " " + circle(50, 50, 39, true) },
  { id: "hexagono", name: "Hexágono", cat: "Bases", d: poly(ngon(6, 48, 0)) },
  { id: "octogono", name: "Octógono", cat: "Bases", d: poly(ngon(8, 48, 22.5)) },
  { id: "losango", name: "Losango", cat: "Bases", d: poly(ngon(4, 49, -90)) },
  { id: "quadrado", name: "Placa", cat: "Bases", d: "M14 6 L86 6 Q94 6 94 14 L94 86 Q94 94 86 94 L14 94 Q6 94 6 86 L6 14 Q6 6 14 6 Z" },
  { id: "pentagono", name: "Pentágono", cat: "Bases", d: poly(ngon(5, 49)) },
  { id: "distintivo", name: "Distintivo", cat: "Bases", d: star(12, 48, 40, -90) },
  { id: "estrela-xerife", name: "Estrela de xerife", cat: "Bases", d: star(6, 48, 28, -90) },
  // Formas
  { id: "estrela", name: "Estrela", cat: "Formas", d: star(5, 46, 19) },
  { id: "estrela-4", name: "Brilho", cat: "Formas", d: star(4, 46, 10) },
  { id: "triangulo", name: "Triângulo", cat: "Formas", d: poly(ngon(3, 46)) },
  { id: "divisa", name: "Divisa", cat: "Formas", d: "M6 30 L50 58 L94 30 L94 48 L50 76 L6 48 Z" },
  { id: "divisas", name: "Divisas triplas", cat: "Formas", d: "M10 18 L50 38 L90 18 L90 30 L50 50 L10 30 Z M10 38 L50 58 L90 38 L90 50 L50 70 L10 50 Z M10 58 L50 78 L90 58 L90 70 L50 90 L10 70 Z" },
  { id: "seta", name: "Seta", cat: "Formas", d: "M8 40 L60 40 L60 22 L94 50 L60 78 L60 60 L8 60 Z" },
  { id: "barra", name: "Faixa", cat: "Formas", d: "M2 42 L98 42 L98 58 L2 58 Z" },
  { id: "faixas", name: "Faixas de corrida", cat: "Formas", d: "M30 2 L42 2 L42 98 L30 98 Z M58 2 L70 2 L70 98 L58 98 Z" },
  { id: "diagonais", name: "Diagonais", cat: "Formas", d: "M10 90 L58 10 L72 10 L24 90 Z M36 90 L84 10 L98 10 L50 90 Z" },
  { id: "cruz", name: "Cruz", cat: "Formas", d: "M38 6 L62 6 L62 38 L94 38 L94 62 L62 62 L62 94 L38 94 L38 62 L6 62 L6 38 L38 38 Z" },
  { id: "meia-lua", name: "Meia-lua", cat: "Formas", d: "M4 50 A46 46 0 0 1 96 50 Z" },
  { id: "raios", name: "Raios de sol", cat: "Formas", d: sunburst(16) },
  { id: "faixa-nome", name: "Faixa de nome", cat: "Formas", d: "M2 36 L16 42 L16 30 L84 30 L84 42 L98 36 L90 54 L98 72 L84 66 L84 70 L16 70 L16 66 L2 72 L10 54 Z" },
  // Automobilismo
  { id: "roda", name: "Roda", cat: "Automobilismo", d: wheelRim(5) },
  { id: "pneu", name: "Pneu", cat: "Automobilismo", d: tyre(), evenodd: true },
  { id: "volante", name: "Volante", cat: "Automobilismo", d: circle(50, 50, 44) + " " + circle(50, 50, 36, true) + " " + rect(14, 46, 72, 9) + " " + rect(46, 50, 8, 34) + " " + circle(50, 50, 11) },
  { id: "bandeira", name: "Bandeira quadriculada", cat: "Automobilismo", d: checkerFlag() },
  { id: "capacete", name: "Capacete", cat: "Automobilismo", d: "M18 60 Q14 22 52 16 Q88 14 90 50 L90 62 Q90 74 78 76 L30 80 Q20 80 18 70 Z M48 40 L86 40 L88 56 L46 58 Q42 48 48 40 Z", evenodd: true },
  { id: "pistao", name: "Pistão", cat: "Automobilismo", d: "M28 8 L72 8 Q76 8 76 12 L76 40 L24 40 L24 12 Q24 8 28 8 Z M24 16 L76 16 L76 18 L24 18 Z M24 24 L76 24 L76 26 L24 26 Z M42 40 L58 40 L56 80 L44 80 Z" + " " + circle(50, 84, 10) + " " + circle(50, 84, 5, true), evenodd: true },
  { id: "chave", name: "Chave de boca", cat: "Automobilismo", d: rect(44, 26, 12, 56, 0) + " M34 6 L44 18 L56 18 L66 6 L74 14 L68 30 L32 30 L26 14 Z" },
  { id: "velocimetro", name: "Velocímetro", cat: "Automobilismo", d: "M6 70 A44 44 0 0 1 94 70 L84 70 A34 34 0 0 0 16 70 Z " + rect(48, 26, 4, 40, 38) + " " + circle(50, 68, 7) },
  { id: "engrenagem", name: "Engrenagem", cat: "Automobilismo", d: gear(12, 38, 47, 16) },
  { id: "carro", name: "Carro de fórmula", cat: "Automobilismo", d: "M6 40 L14 40 L14 34 L24 34 L24 44 L40 42 L46 34 L58 34 L62 42 L82 44 L96 48 L96 54 L82 56 L62 58 L58 66 L46 66 L40 58 L24 56 L24 66 L14 66 L14 60 L6 60 Z" },
  // Símbolos
  { id: "raio", name: "Raio", cat: "Símbolos", d: "M58 2 L20 56 L46 56 L36 98 L80 38 L52 38 Z" },
  { id: "chama", name: "Chama", cat: "Símbolos", d: "M50 98 Q16 92 18 62 Q20 44 34 30 Q32 46 42 50 Q38 24 58 4 Q56 28 72 40 Q86 52 82 70 Q78 94 50 98 Z M50 90 Q36 86 38 72 Q40 62 48 56 Q48 68 56 70 Q64 74 62 82 Q60 90 50 90 Z", evenodd: true },
  { id: "coroa", name: "Coroa", cat: "Símbolos", d: "M10 76 L6 28 L28 48 L50 16 L72 48 L94 28 L90 76 Z M10 82 L90 82 L90 92 L10 92 Z" },
  { id: "louros", name: "Louros", cat: "Símbolos", d: laurel() },
  { id: "asa", name: "Asa", cat: "Símbolos", d: wing(false) },
  { id: "asas", name: "Par de asas", cat: "Símbolos", d: wing(false).replace(/(\d+\.?\d*) (\d+\.?\d*)/g, (_m, x, y) => `${f(50 + (Number(x) - 50) * 1)} ${y}`) + " " + wing(true) },
  { id: "caveira", name: "Caveira", cat: "Símbolos", d: "M50 6 Q86 6 86 42 Q86 58 74 64 L74 78 L26 78 L26 64 Q14 58 14 42 Q14 6 50 6 Z " + circle(36, 42, 9, true) + " " + circle(64, 42, 9, true) + " M50 54 L44 64 L56 64 Z M34 78 L34 90 L42 90 L42 78 Z M46 78 L46 92 L54 92 L54 78 Z M58 78 L58 90 L66 90 L66 78 Z", evenodd: true },
  { id: "alvo", name: "Mira", cat: "Símbolos", d: circle(50, 50, 40) + " " + circle(50, 50, 34, true) + " " + rect(48, 2, 4, 30) + " " + rect(48, 68, 4, 30) + " " + rect(2, 48, 30, 4) + " " + rect(68, 48, 30, 4) + " " + circle(50, 50, 5) },
  { id: "trofeu", name: "Troféu", cat: "Símbolos", d: "M28 10 L72 10 L72 30 Q72 52 54 58 L54 72 L66 72 L68 86 L32 86 L34 72 L46 72 L46 58 Q28 52 28 30 Z M28 16 Q12 16 14 32 Q16 44 30 46 L30 40 Q20 38 20 30 Q20 22 28 22 Z M72 16 Q88 16 86 32 Q84 44 70 46 L70 40 Q80 38 80 30 Q80 22 72 22 Z" },
  { id: "numero-1", name: "Número 1", cat: "Símbolos", d: "M40 14 L62 8 L62 84 L74 84 L74 94 L30 94 L30 84 L44 84 L44 26 L34 30 Z" },
  // Animais
  { id: "touro", name: "Touro", cat: "Animais", d: "M6 18 Q14 40 34 40 L38 34 L62 34 L66 40 Q86 40 94 18 Q92 46 72 50 L70 68 Q66 88 50 94 Q34 88 30 68 L28 50 Q8 46 6 18 Z " + circle(40, 56, 4, true) + " " + circle(60, 56, 4, true) + " " + circle(44, 82, 3, true) + " " + circle(56, 82, 3, true), evenodd: true },
  { id: "falcao", name: "Falcão", cat: "Animais", d: "M50 30 Q56 22 62 26 L58 34 L68 32 L96 20 Q86 40 70 48 L84 48 Q72 60 58 58 L54 74 L62 92 L50 84 L38 92 L46 74 L42 58 Q28 60 16 48 L30 48 Q14 40 4 20 L32 32 L42 34 L40 26 Q44 22 50 30 Z" },
  { id: "cavalo", name: "Cavalo empinado", cat: "Animais", d: "M58 8 L66 12 L72 22 L68 30 L60 28 L62 40 L74 46 L82 62 L76 64 L70 52 L62 54 L64 72 L72 92 L64 94 L56 74 L46 72 L40 92 L32 92 L38 70 L34 52 L24 46 L18 28 L26 30 L30 40 L40 36 L46 22 L50 12 Z" },
  { id: "lobo", name: "Lobo", cat: "Animais", d: "M22 6 L36 26 L64 26 L78 6 L80 36 L92 50 L70 62 L62 86 L50 94 L38 86 L30 62 L8 50 L20 36 Z M34 44 L44 48 L40 52 Z M66 44 L56 48 L60 52 Z", evenodd: true },
  { id: "cobra", name: "Cobra", cat: "Animais", d: "M70 14 Q88 16 86 30 Q84 40 72 40 L66 38 Q60 52 72 62 Q86 74 70 88 Q56 98 38 90 Q22 82 30 68 Q38 58 50 64 Q40 70 44 78 Q50 84 60 80 Q70 74 62 66 Q46 54 54 34 Q58 18 70 14 Z " + circle(76, 26, 3, true), evenodd: true },
  // Detalhes
  { id: "pontos", name: "Rebites", cat: "Detalhes", d: [circle(14, 14, 4), circle(86, 14, 4), circle(14, 86, 4), circle(86, 86, 4)].join(" ") },
  { id: "estrelas-3", name: "Três estrelas", cat: "Detalhes", d: star(5, 9, 4, -90, 30, 50) + " " + star(5, 12, 5, -90, 50, 46) + " " + star(5, 9, 4, -90, 70, 50) },
  { id: "circulo-fino", name: "Aro fino", cat: "Detalhes", d: circle(50, 50, 47) + " " + circle(50, 50, 44, true) },
  { id: "texto", name: "Texto", cat: "Texto", d: "" },
];
export const ASSET_MAP: Record<string, EmblemAsset> = Object.fromEntries(ASSETS.map((a) => [a.id, a]));
export const ASSET_CATS = ["Bases", "Formas", "Automobilismo", "Símbolos", "Animais", "Detalhes", "Texto"] as const;

// ——— SVG ———
let uid = 0;
const esc = (s: string) => s.replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[ch] as string);

function layerTransform(l: EmblemLayer) {
  return `translate(${f(l.x)} ${f(l.y)}) rotate(${f(l.r)}) scale(${f(l.s * (l.flip ? -1 : 1))} ${f(l.s)}) translate(-50 -50)`;
}

function layerShape(l: EmblemLayer, fill: string, extra = "") {
  if (l.asset === "texto") {
    const font = FONTS.find((x) => x.id === l.font) || FONTS[0];
    const txt = esc((l.text || "").slice(0, 14));
    const size = txt.length <= 2 ? 46 : txt.length <= 3 ? 36 : txt.length <= 5 ? 26 : 18;
    return `<text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-family="${esc(font.css)}" font-weight="${font.weight}"${font.italic ? ' font-style="italic"' : ""} font-size="${size}" fill="${fill}" ${extra}>${txt}</text>`;
  }
  const a = ASSET_MAP[l.asset];
  if (!a) return "";
  return `<path d="${a.d}" fill="${fill}"${a.evenodd ? ' fill-rule="evenodd"' : ""} ${extra}/>`;
}

export function emblemSvg(layers: EmblemLayer[], size = 64, opts: { base?: string } = {}): string {
  const id = "e" + (uid++).toString(36);
  const vis = layers.filter((l) => !l.hidden);
  const base = vis[0];
  let defs = "";
  let body = "";
  const usedTex = new Set<string>();
  vis.forEach((l, i) => {
    if (l.tex) {
      const t = TEXTURES.find((x) => x.id === l.tex);
      if (t) {
        const key = `${l.tex}-${l.texScale ?? 1}`;
        const pid = `${id}t${key.replace(/[^a-z0-9]/gi, "")}`;
        if (!usedTex.has(key)) {
          usedTex.add(key);
          const k = 0.16 * (l.texScale ?? 1);
          defs += `<pattern id="${pid}" patternUnits="userSpaceOnUse" width="${f(t.w * k)}" height="${f(t.h * k)}"><image href="${opts.base ?? ""}/emblem/textures/${t.id}.png" width="${f(t.w * k)}" height="${f(t.h * k)}" preserveAspectRatio="none"/></pattern>`;
        }
      }
    }
    void i;
  });
  if (base && vis.some((l, i) => i > 0 && l.clip)) {
    defs += `<clipPath id="${id}c"><g transform="${layerTransform(base)}">${layerShape(base, "#000")}</g></clipPath>`;
  }
  for (const l of vis) {
    const clip = l !== base && l.clip ? ` clip-path="url(#${id}c)"` : "";
    const op = l.opacity !== undefined && l.opacity < 1 ? ` opacity="${f(l.opacity)}"` : "";
    const stroke = l.stroke && (l.strokeW ?? 0) > 0 ? `stroke="${l.stroke}" stroke-width="${f(l.strokeW! / Math.max(0.2, l.s))}" stroke-linejoin="round" paint-order="stroke"` : "";
    let inner = layerShape(l, l.color === "none" ? "none" : l.color, stroke);
    if (l.tex && l.color !== "none") {
      const pid = `${id}t${`${l.tex}-${l.texScale ?? 1}`.replace(/[^a-z0-9]/gi, "")}`;
      inner += layerShape(l, `url(#${pid})`, `style="mix-blend-mode:${l.texMode || "overlay"}" opacity="${f(l.texOpacity ?? 0.7)}"`);
    }
    body += `<g${clip}${op}><g transform="${layerTransform(l)}" style="isolation:isolate">${inner}</g></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}"><defs>${defs}</defs>${body}</svg>`;
}

// ——— modelos ———
export type Pal = { p: string; s: string; a: string };
let lid = 0;
export const L = (asset: string, o: Partial<EmblemLayer> = {}): EmblemLayer => ({ id: "l" + Date.now().toString(36) + (lid++).toString(36), asset, x: 50, y: 50, s: 1, r: 0, color: "#ffffff", ...o });

const GOLD = "#E6C25A";
export const TEMPLATES: { id: string; name: string; make: (c: Pal, mono: string) => EmblemLayer[] }[] = [
  { id: "classico", name: "Escudo clássico", make: (c, m) => [L("escudo", { color: c.p, tex: "carbono", texOpacity: 0.55, stroke: c.a, strokeW: 3 }), L("escudo", { s: 0.8, color: "none", stroke: c.s, strokeW: 2 }), L("diagonais", { s: 1.1, color: c.s, opacity: 0.9, clip: true }), L("texto", { text: m, color: "#ffffff", stroke: c.a, strokeW: 2, y: 46 })] },
  { id: "asas-ouro", name: "Asas de ouro", make: (c, m) => [L("asas", { color: GOLD, y: 46, s: 1.05, tex: "metal-escovado", texOpacity: 0.6 }), L("circulo", { s: 0.46, color: c.p, stroke: GOLD, strokeW: 2.5, tex: "carbono", texOpacity: 0.5 }), L("texto", { text: m, s: 0.5, color: "#ffffff" }), L("estrelas-3", { y: 86, s: 0.7, color: GOLD })] },
  { id: "roda-alada", name: "Roda alada", make: (c, m) => [L("asas", { color: c.s, y: 46, s: 1.1 }), L("roda", { s: 0.5, color: c.p, stroke: c.a, strokeW: 2, tex: "metal-escovado", texOpacity: 0.5 }), L("faixa-nome", { y: 84, s: 0.7, color: c.a }), L("texto", { text: m, y: 84, s: 0.42, color: c.s })] },
  { id: "pistoes", name: "Pistões cruzados", make: (c, m) => [L("circulo", { color: c.p, tex: "chapa-xadrez", texOpacity: 0.55, stroke: c.s, strokeW: 3 }), L("pistao", { r: -32, s: 0.56, x: 40, y: 44, color: c.s, stroke: "#14181F", strokeW: 1.5 }), L("pistao", { r: 32, s: 0.56, x: 60, y: 44, color: c.s, stroke: "#14181F", strokeW: 1.5 }), L("faixa-nome", { y: 82, s: 0.78, color: c.a, stroke: c.s, strokeW: 1 }), L("texto", { text: m, y: 82, s: 0.46, color: "#ffffff" })] },
  { id: "raio", name: "Raio tático", make: (c, m) => [L("hexagono", { color: c.p, tex: "camuflagem-digital", texOpacity: 0.65, stroke: c.a, strokeW: 3 }), L("raio", { s: 0.78, color: c.s, stroke: "#14181F", strokeW: 2 }), L("texto", { text: m, font: "blackops", y: 86, s: 0.5, color: "#ffffff", stroke: "#14181F", strokeW: 2 })] },
  { id: "coroa-louros", name: "Coroa e louros", make: (c, m) => [L("circulo", { color: c.p, tex: "marmore", texOpacity: 0.4 }), L("louros", { color: GOLD, s: 0.98 }), L("coroa", { s: 0.34, y: 26, color: GOLD }), L("texto", { text: m, font: "serif", s: 0.8, y: 54, color: "#ffffff" })] },
  { id: "capacete", name: "Capacete", make: (c, m) => [L("escudo-pipa", { color: c.p, tex: "metal-escovado", texOpacity: 0.5, stroke: c.s, strokeW: 3 }), L("faixas", { color: c.a, opacity: 0.9, clip: true }), L("capacete", { s: 0.62, y: 44, color: c.s, stroke: "#14181F", strokeW: 1.5 }), L("texto", { text: m, y: 80, s: 0.45, color: "#ffffff" })] },
  { id: "bandeira", name: "Bandeirada", make: (c, m) => [L("losango", { color: c.p, tex: "grunge", texOpacity: 0.6, stroke: c.s, strokeW: 3 }), L("bandeira", { s: 0.62, x: 52, y: 44, color: "#ffffff" }), L("texto", { text: m, y: 76, s: 0.42, color: c.s, stroke: "#14181F", strokeW: 1.5 })] },
  { id: "chamas", name: "Chamas", make: (c, m) => [L("escudo-suico", { color: "#14181F", tex: "escamas", texOpacity: 0.35, stroke: c.p, strokeW: 3 }), L("chama", { s: 0.82, y: 46, color: c.p }), L("chama", { s: 0.45, y: 62, color: c.s }), L("texto", { text: m, font: "racing", y: 84, s: 0.42, color: "#ffffff" })] },
  { id: "caveira", name: "Esquadrão", make: (c, m) => [L("octogono", { color: "#2b2f35", tex: "camuflagem", texOpacity: 0.7, stroke: c.p, strokeW: 3 }), L("alvo", { s: 0.95, color: c.p, opacity: 0.5 }), L("caveira", { s: 0.55, color: "#e8e2d0", stroke: "#14181F", strokeW: 1.5 }), L("texto", { text: m, font: "blackops", y: 88, s: 0.42, color: c.s })] },
  { id: "engrenagem", name: "Engenharia", make: (c, m) => [L("engrenagem", { color: c.s, tex: "metal-escovado", texOpacity: 0.6 }), L("circulo", { s: 0.62, color: c.p, tex: "colmeia", texOpacity: 0.5 }), L("texto", { text: m, font: "russo", s: 0.62, color: "#ffffff" })] },
  { id: "touro", name: "Touro", make: (c, m) => [L("escudo-frances", { color: c.p, tex: "grunge", texOpacity: 0.5, stroke: GOLD, strokeW: 3 }), L("touro", { s: 0.72, y: 42, color: GOLD }), L("texto", { text: m, font: "serif", y: 84, s: 0.42, color: GOLD })] },
  { id: "falcao", name: "Falcão", make: (c, m) => [L("circulo", { color: c.s, stroke: c.p, strokeW: 4 }), L("raios", { color: c.p, opacity: 0.18, clip: true }), L("falcao", { s: 0.8, y: 46, color: c.p }), L("texto", { text: m, y: 84, s: 0.4, color: c.p })] },
  { id: "velocimetro", name: "Velocímetro", make: (c, m) => [L("quadrado", { color: "#14181F", tex: "carbono", texOpacity: 0.7, stroke: c.p, strokeW: 3 }), L("velocimetro", { s: 0.86, y: 44, color: c.p }), L("texto", { text: m, y: 80, s: 0.48, color: "#ffffff" })] },
  { id: "xerife", name: "Estrela de xerife", make: (c, m) => [L("estrela-xerife", { color: GOLD, tex: "metal-escovado", texOpacity: 0.55, stroke: "#8a6a20", strokeW: 2 }), L("circulo", { s: 0.4, color: c.p }), L("texto", { text: m, s: 0.4, color: "#ffffff" })] },
  { id: "corrida", name: "Faixas de corrida", make: (c, m) => [L("quadrado", { color: c.p, tex: "flocado", texOpacity: 0.5 }), L("faixas", { color: c.s, clip: true }), L("circulo", { s: 0.42, y: 58, color: "#ffffff", stroke: "#14181F", strokeW: 1.5 }), L("texto", { text: m.slice(0, 2), y: 58, s: 0.5, color: "#14181F" })] },
  { id: "lobo", name: "Matilha", make: (c, m) => [L("escudo", { color: c.p, tex: "topografico", texOpacity: 0.45, stroke: c.s, strokeW: 3 }), L("lobo", { s: 0.7, y: 46, color: c.s }), L("texto", { text: m, font: "bungee", y: 84, s: 0.4, color: "#ffffff" })] },
  { id: "trofeu", name: "Campeões", make: (c, m) => [L("distintivo", { color: c.p, tex: "reticula", texOpacity: 0.4, stroke: GOLD, strokeW: 2 }), L("trofeu", { s: 0.6, y: 46, color: GOLD }), L("faixa-nome", { y: 80, s: 0.74, color: c.s }), L("texto", { text: m, y: 80, s: 0.42, color: c.p })] },
];

export function randomEmblem(c: Pal, mono: string, rnd: () => number = Math.random): EmblemLayer[] {
  const t = TEMPLATES[Math.floor(rnd() * TEMPLATES.length)];
  const layers = t.make(c, mono);
  const texs = TEXTURES.map((x) => x.id);
  layers[0].tex = texs[Math.floor(rnd() * texs.length)];
  return layers;
}
