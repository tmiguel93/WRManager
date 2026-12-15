"use client";
import { useEffect, useRef } from "react";

// Fundo animado em WebGL. Ruído e colmeia adaptados dos nós "fbm" (Perlin) e "beehive"
// do Material Maker (MIT, Rodolphe Suescun e colaboradores).
const FRAG = `
precision mediump float;
uniform vec2 res;
uniform float t;
uniform vec3 tint;
uniform float strength;

float rand(vec2 x) { return fract(cos(mod(dot(x, vec2(13.9898, 8.141)), 3.14)) * 43758.5453); }
vec2 rand2(vec2 x) { return fract(cos(mod(vec2(dot(x, vec2(13.9898, 8.141)), dot(x, vec2(3.4562, 17.398))), vec2(3.14))) * 43758.5453); }

float perlin(vec2 coord, vec2 size, float offset) {
  vec2 o = floor(coord) + size;
  vec2 f = fract(coord);
  float a00 = rand(mod(o, size)) * 6.28318530718 + offset * 6.28318530718;
  float a01 = rand(mod(o + vec2(0.0, 1.0), size)) * 6.28318530718 + offset * 6.28318530718;
  float a10 = rand(mod(o + vec2(1.0, 0.0), size)) * 6.28318530718 + offset * 6.28318530718;
  float a11 = rand(mod(o + vec2(1.0, 1.0), size)) * 6.28318530718 + offset * 6.28318530718;
  float p00 = dot(vec2(cos(a00), sin(a00)), f);
  float p01 = dot(vec2(cos(a01), sin(a01)), f - vec2(0.0, 1.0));
  float p10 = dot(vec2(cos(a10), sin(a10)), f - vec2(1.0, 0.0));
  float p11 = dot(vec2(cos(a11), sin(a11)), f - vec2(1.0, 1.0));
  vec2 k = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 0.5 + mix(mix(p00, p10, k.x), mix(p01, p11, k.x), k.y);
}
float fbm(vec2 coord, vec2 size, float offset) {
  float v = 0.0; float n = 0.0; float s = 1.0;
  for (int i = 0; i < 4; i++) {
    v += perlin(coord * size, size, offset) * s;
    n += s; size *= 2.0; s *= 0.5;
  }
  return v / n;
}
float beehive_dist(vec2 p) { vec2 s = vec2(1.0, 1.73205080757); p = abs(p); return max(dot(p, s * 0.5), p.x); }
vec4 beehive_center(vec2 p) {
  vec2 s = vec2(1.0, 1.73205080757);
  vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / vec4(s, s)) + 0.5;
  vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hC.xy) : vec4(h.zw, hC.zw + 9.73);
}
void main() {
  vec2 uv = gl_FragCoord.xy / res.y;
  vec4 c = beehive_center(uv * vec2(18.0, 18.0 * 1.73205080757));
  float d = 1.0 - 2.0 * beehive_dist(c.xy);
  float edge = 1.0 - smoothstep(0.0, 0.09, d);
  float n = fbm(c.zw * 0.045 + vec2(t * 0.012, t * 0.004), vec2(6.0), t * 0.025);
  float glow = smoothstep(0.56, 0.8, n);
  float sweep = smoothstep(0.0, 0.35, sin(uv.x * 2.2 - t * 0.35 + uv.y * 1.4) * 0.5 + 0.5) * 0.35;
  vec3 base = vec3(0.075, 0.09, 0.115);
  vec3 col = base + tint * glow * 0.22 * d + tint * edge * (0.05 + glow * 0.22 + sweep * 0.06);
  float vig = smoothstep(1.4, 0.2, length(gl_FragCoord.xy / res - vec2(0.6, 0.35)));
  gl_FragColor = vec4(col * (0.55 + 0.45 * vig) * strength + base * (1.0 - strength), 1.0);
}`;

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

function hexToRgb(h: string) {
  const n = parseInt(h.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export default function ShaderBackdrop({ color, strength = 1, className }: { color: string; strength?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const colorRef = useRef(color);
  colorRef.current = color;
  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, "res");
    const uT = gl.getUniformLocation(prog, "t");
    const uTint = gl.getUniformLocation(prog, "tint");
    const uStr = gl.getUniformLocation(prog, "strength");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    const t0 = performance.now();
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const k = 0.5; // meia resolução: barato e suave
      canvas.width = Math.max(2, Math.round(r.width * k));
      canvas.height = Math.max(2, Math.round(r.height * k));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden || now - last < 33) return; // ~30 fps
      last = now;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uT, reduce ? 12 : (now - t0) / 1000);
      const [r, g, b] = hexToRgb(colorRef.current);
      gl.uniform3f(uTint, r, g, b);
      gl.uniform1f(uStr, strength);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (reduce) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [strength]);
  return <canvas ref={ref} className={"shader-bg " + (className || "")} aria-hidden="true" />;
}
