"use client";
import { useEffect, useRef, useState } from "react";
import { buildTrack, pointAt } from "@/game/track";
import { drawCar, drawParticles, loadSprites, stepParticles, tinted, type Particle } from "@/game/render";
import type { RaceState } from "@/game/sim";
import type { Track, World } from "@/game/types";
import { getScene } from "./TrackCanvas";
import { carSprite, DIMS, preloadCars } from "@/game/carSprites";
import { isEndurance } from "@/game/data";
import { flagNow } from "@/game/sim";

export interface RaceView {
  st: RaceState | null;
  lapMs: number;
  paused: boolean;
  lapStart: number; // performance.now() do início da volta atual
  follow: string | null;
  lights: boolean; // largada ainda não aconteceu
  celebrate: string[] | null; // cores para confete
  night?: number; // 0..1: escuridão (endurance atravessa a noite)
}

type CarVis = {
  dg: number; g0: number; g1: number; p0: number; lap: number; lat: number; x: number; y: number; ang: number;
  parked?: { x: number; y: number; ang: number; side: number }; parkedAt?: number; goneAt?: number; pit: number;
  // parada no box: pend = parada a fazer; mode = entrando, parado, saindo
  pitsSeen?: number; pend?: boolean; mode?: "in" | "stop" | "out"; lastP?: number; lastLap?: number; pendRoll?: number;
};

function drawSpriteCar(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, type: string, x: number, y: number, ang: number, o: { player: boolean; scale: number; ring: string }) {
  const [L] = DIMS[type] || DIMS.formula;
  const len = L * o.scale;
  const wid = (len * img.height) / img.width;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = "rgba(0,0,0,.38)";
  ctx.beginPath();
  ctx.ellipse(1, 1.4, len * 0.5, wid * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  if (o.player) {
    ctx.strokeStyle = o.ring;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, len * 0.66, wid * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, -len / 2, -wid / 2, len, wid);
  ctx.restore();
}

export default function RaceCanvas({
  track,
  wet,
  world,
  view,
  demo,
  label,
}: {
  track: Pick<Track, "id" | "kind" | "seed">;
  wet: boolean;
  world?: World;
  view?: React.MutableRefObject<RaceView>;
  demo?: { colors: { primary: string; secondary: string; accent: string }[] };
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const worldRef = useRef(world);
  worldRef.current = world;
  useEffect(() => {
    const canvas = ref.current!;
    const world0 = worldRef.current;
    const g = buildTrack(track.seed, track.kind);
    const night = track.id === "sin" || track.id === "bah";
    const garageTeams = world0 ? Object.values(world0.teams).filter((t) => t.tier === world0.teams[world0.player.teamId].tier) : [];
    const garage = world0 ? garageTeams.map((t) => t.colors.primary) : undefined;
    // geometria do pit lane, igual à do desenho da pista (render.ts)
    const nPts = g.pts.length;
    const sLen = (g.straight.to - g.straight.from + nPts) % nPts;
    const pitFromI = (g.straight.from + Math.floor(sLen * 0.08)) % nPts;
    const pitToI = (g.straight.to - Math.floor(sLen * 0.08) + nPts) % nPts;
    const gFromI = (pitFromI + Math.floor(sLen * 0.08)) % nPts;
    const gToI = (pitToI - Math.floor(sLen * 0.08) + nPts) % nPts;
    const fOf = (i: number) => ((((i - g.startIdx) % nPts) + nPts) % nPts) / nPts;
    const rel = (f: number, a: number) => (((f - a) % 1) + 1) % 1;
    const pitIn = fOf(pitFromI);
    const pitSpan = rel(fOf(pitToI), pitIn);
    const garStart = fOf(gFromI);
    const garLen = ((gToI - gFromI + nPts) % nPts) / nPts;
    const nBox = Math.max(1, garageTeams.length || 5);
    const boxIdx = new Map(garageTeams.map((t, i) => [t.id, i]));
    const boxOf = (teamId: string) => {
      let i = boxIdx.get(teamId);
      if (i === undefined) {
        let h = 0;
        for (const ch of teamId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
        i = h % nBox;
      }
      return (garStart + (garLen * (i + 0.5)) / nBox) % 1;
    };
    const LANE = 0.5; // velocidade no pit lane, fração da velocidade de pista
    const big = track.kind === "endurance";
    // pista seca e molhada pré-desenhadas; na corrida, a molhada entra conforme a umidade
    const scene = getScene(track, demo ? wet : false, big ? 1.2 : 2, garage);
    const sceneWet = demo ? null : getScene(track, true, big ? 1.2 : 2, garage);
    preloadCars();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vis = new Map<string, CarVis>();
    const ps: Particle[] = [];
    const spr = loadSprites();
    const glow = document.createElement("canvas");
    const gctx = glow.getContext("2d")!;
    let cam = { x: g.W / 2, y: g.H / 2, z: 1 };
    let raf = 0;
    let last = performance.now();
    let seenLog = 0;
    let celebrated = false;
    let lastPhase = 0;
    // ——— zoom do usuário (roda do mouse, arrastar, botões) ———
    const ZMAX = 6 * (g.W / 1000);
    const user = { z: 1, x: g.W / 2, y: g.H / 2 };
    let camS = { cx: g.W / 2, cy: g.H / 2, z: 1, S: 1 };
    const clampUser = () => {
      const hw = g.W / 2 / user.z,
        hh = g.H / 2 / user.z;
      user.x = Math.max(hw, Math.min(g.W - hw, user.x));
      user.y = Math.max(hh, Math.min(g.H - hh, user.y));
    };
    const zoomAt = (factor: number, mx?: number, my?: number) => {
      const nz = Math.max(1, Math.min(ZMAX, user.z * factor));
      if (mx != null && my != null) {
        // mantém o ponto sob o cursor no lugar
        const wx = camS.cx + (mx - canvas.width / 2) / (camS.S * camS.z);
        const wy = camS.cy + (my - canvas.height / 2) / (camS.S * camS.z);
        user.x = wx - (mx - canvas.width / 2) / (camS.S * nz);
        user.y = wy - (my - canvas.height / 2) / (camS.S * nz);
      } else if (user.z <= 1.01) {
        user.x = camS.cx;
        user.y = camS.cy;
      }
      user.z = nz;
      clampUser();
      setZoomed(nz > 1.05);
    };
    api.current = {
      zoom: (f) => zoomAt(f),
      reset: () => {
        user.z = 1;
        user.x = g.W / 2;
        user.y = g.H / 2;
        setZoomed(false);
      },
    };
    const devXY = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
    };
    const onWheel = (e: WheelEvent) => {
      if (demo) return;
      e.preventDefault();
      const p = devXY(e);
      zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, p.x, p.y);
    };
    let drag: { x: number; y: number } | null = null;
    // dedos na tela: um dedo arrasta (com zoom), dois dedos fazem pinça
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { d: number } | null = null;
    const dist = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const onDown = (e: PointerEvent) => {
      if (demo) return;
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, devXY(e));
        if (touches.size === 2) {
          pinch = { d: dist() };
          drag = null;
          canvas.setPointerCapture(e.pointerId);
          return;
        }
      }
      if (user.z <= 1.01) return;
      drag = devXY(e);
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, devXY(e));
      if (pinch && touches.size === 2) {
        const d = dist();
        if (pinch.d > 0 && d > 0) {
          const [a, b] = [...touches.values()];
          zoomAt(d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
        pinch.d = d;
        return;
      }
      if (!drag) return;
      const p = devXY(e);
      user.x -= (p.x - drag.x) / (camS.S * user.z);
      user.y -= (p.y - drag.y) / (camS.S * user.z);
      clampUser();
      drag = p;
    };
    const onUp = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) pinch = null;
      drag = null;
    };
    const onDbl = () => api.current?.reset();
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("dblclick", onDbl);

    // ——— feedback dos acontecimentos: placas no mapa (com zoom) e feed no canto ———
    type Mark = { x: number; y: number; id: string; text: string; color: string; icon: string; born: number; mine: boolean };
    const marks: Mark[] = [];
    const feed: { a: string; b?: string; icon: string; color: string; text?: string; born: number; mineA: boolean; mineB: boolean }[] = [];
    let seenFx = 0;
    let fxRace: unknown = null;
    const code = (id?: string) => {
      const d = id ? worldRef.current?.drivers[id] : null;
      return d ? d.last.normalize("NFD").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() : "";
    };
    const FX: Record<string, { icon: string; color: string }> = {
      pass: { icon: "⇄", color: "#3fd17a" },
      contact: { icon: "✕", color: "#ff9a3c" },
      crash: { icon: "✖", color: "#ff4d4f" },
      fail: { icon: "⚙", color: "#ff9a3c" },
      pit: { icon: "P", color: "#47a3ff" },
      pen: { icon: "⚑", color: "#f0b429" },
      fast: { icon: "⏱", color: "#b57bff" },
      injury: { icon: "✚", color: "#ff4d4f" },
    };
    const rainDrops: { x: number; y: number; l: number }[] = [];
    for (let i = 0; i < 160; i++) rainDrops.push({ x: Math.random() * g.W, y: Math.random() * g.H, l: 6 + Math.random() * 8 });

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(((r.width * g.H) / g.W) * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const emit = (x: number, y: number, kind: Particle["kind"], n: number, color: string, speed = 40, life = 0.8, size = 1.2) => {
      if (reduce) return;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.4 + Math.random());
        ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.6), max: life, size: size * (0.6 + Math.random()), color, kind, frame: Math.floor(Math.random() * 4), rot: Math.random() * 6.28 });
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const ctx = canvas.getContext("2d")!;
      const v = view?.current;
      const world = worldRef.current;
      const st = v?.st || null;
      const wetness = st ? (st.wetness ?? (st.wet ? 0.7 : 0)) : wet ? 0.7 : 0;
      const rainNow = st ? (st.rain ?? (st.wet ? 0.7 : 0)) : wet ? 0.7 : 0;
      const wetLook = wetness > 0.3;
      // ——— posições ———
      type Pos = { id: string; x: number; y: number; ang: number; colors: any; player: boolean; brake: number; dnf: boolean; label?: string; teamId: string; tier: number; alpha?: number; tow?: number; side?: number };
      let sc: { x: number; y: number; ang: number; lights: boolean } | null = null;
      let zone: { from: number; to: number; color: string } | null = null;
      const cars: Pos[] = [];
      if (demo) {
        const t = now / 1000;
        demo.colors.forEach((c, i) => {
          const f = t * (0.035 + (i % 5) * 0.0011) - i * 0.012;
          const lat = Math.sin(t * 0.7 + i) * 3;
          const p = pointAt(g, f, lat);
          const ahead = pointAt(g, f + 0.012, 0);
          cars.push({ id: String(i), x: p.x, y: p.y, ang: p.ang, colors: c, player: i === 0, brake: Math.abs(ahead.curv) > 0.012 && Math.abs(p.curv) < 0.008 ? 1 : 0, dnf: false, teamId: "demo" + i, tier: 10 });
        });
      } else if (st && world && v) {
        const running = st.cars.filter((c) => !c.dnf);
        const leader = running.reduce((a, c) => (c.pos < a.pos ? c : a), running[0]);
        const phase = v.lights || st.lap === 0 ? 0 : st.finished ? 1 : v.paused ? lastPhase : Math.min(1, (now - v.lapStart) / v.lapMs);
        lastPhase = phase;
        const sorted = st.cars.slice().sort((a, b) => a.pos - b.pos);
        sorted.forEach((c, idx) => {
          const t = world.teams[c.teamId];
          let s = vis.get(c.driverId);
          const gap = leader ? c.total - leader.total : 0;
          if (!s) {
            s = { dg: gap, g0: gap, g1: gap, p0: 0, lap: st.lap, lat: 0, x: 0, y: 0, ang: 0, pit: 0, pitsSeen: c.pitLaps.length };
            vis.set(c.driverId, s);
          }
          // a diferença para o líder muda uma vez por volta; anda com ela ao longo da volta
          if (s.lap !== st.lap) {
            s.g0 = s.dg;
            s.g1 = gap;
            s.p0 = 0;
            s.lap = st.lap;
            if (s.pend && !s.mode) s.pendRoll = (s.pendRoll || 0) + 1;
          }
          if (c.dnf) {
            // carro já retirado antes de a tela abrir (ou abandonou há muito): não aparece
            if (!s.parked && c.removed) return;
            if (!s.parked) {
              const side = s.lat >= 0 ? 1 : -1;
              const p = pointAt(g, (st.lap === 0 ? 0 : phase) - s.dg / st.baseLap, side * 18);
              s.parked = { x: p.x, y: p.y, ang: p.ang + 0.6 * side, side };
              s.parkedAt = now;
              emit(p.x, p.y, "smoke", 6, "rgba(220,220,220,A)", 12, 1.6, 1.6);
            }
            // os fiscais retiram o carro quando a bandeira acaba: some aos poucos
            if (c.removed && !s.goneAt) s.goneAt = now;
            const alpha = s.goneAt ? 1 - (now - s.goneAt) / 1500 : 1;
            if (alpha <= 0) return;
            const since = now - (s.parkedAt || now);
            // fumaça só nos primeiros segundos de uma quebra mecânica
            if (!s.goneAt && c.dnf !== "Acidente" && since < 4000 && Math.random() < 0.06) emit(s.parked.x, s.parked.y, "smoke", 1, "rgba(150,150,150,A)", 5, 1.4, 1.3);
            cars.push({ id: c.driverId, x: s.parked.x, y: s.parked.y, ang: s.parked.ang, colors: t.colors, player: c.player, brake: Math.floor(now / 350) % 2 ? 1 : 0, dnf: true, teamId: t.id, tier: t.tier, alpha, tow: Math.min(1, Math.max(0, (since - 1500) / 1200)), side: s.parked.side });
            return;
          }
          // posição: interpola a diferença ao longo da volta; quem parou nessa volta passa pela pit lane
          const fl = flagNow(st);
          const B = st.baseLap;
          // parada nova no box?
          if (c.pitLaps.length > (s.pitsSeen ?? 0)) {
            s.pitsSeen = c.pitLaps.length;
            if (!st.finished && fl !== "red" && !v.lights && st.lap > 0) {
              s.pend = true;
              s.mode = undefined;
              s.pendRoll = 0;
            }
          }
          // quanto a volta andou desde o quadro anterior; trocar a velocidade pode fazer a fase recuar, e isso não é virada de volta
          const turned = s.lastLap !== undefined && s.lastLap !== st.lap;
          const dp = s.lastP === undefined ? 0 : turned ? phase + Math.max(0, 1 - s.lastP) : Math.max(0, phase - s.lastP);
          s.lastP = phase;
          s.lastLap = st.lap;
          if (st.finished) {
            s.dg = gap;
            s.pend = false;
            s.mode = undefined;
          } else if (s.pend && !v.lights && st.lap > 0 && !v.paused) {
            // a perda do pit fica concentrada no box: anda sem perder até a entrada,
            // vai devagar pelo pit lane, para na garagem da equipe e sai devagar
            const box = boxOf(c.teamId);
            const rBox = rel(box, pitIn);
            const rNow = () => rel(phase - s!.dg / B, pitIn);
            if (!s.mode) {
              const r = rNow();
              if (r < pitSpan && r < rBox) s.mode = "in";
              else if ((s.pendRoll || 0) >= 2) s.pend = false; // segurança: nunca prende o carro
            }
            if (s.mode === "in") {
              s.dg += (1 - LANE) * B * dp;
              if (rNow() >= rBox) s.mode = "stop";
            }
            if (s.mode === "stop") {
              s.dg += B * dp; // parado: a posição não muda enquanto o tempo passa
              const outLoss = (1 - LANE) * B * rel(fOf(pitToI), box) / LANE;
              if (s.dg >= s.g1 - outLoss) s.mode = "out";
            }
            if (s.mode === "out") {
              s.dg += (1 - LANE) * B * dp;
              const r = rNow();
              if (r >= pitSpan || r < rBox * 0.5) {
                s.pend = false;
                s.mode = undefined;
                s.g0 = s.dg;
                s.p0 = phase;
              }
            }
          } else if (!s.pend) {
            const k = s.p0 >= 0.999 ? 1 : Math.max(0, Math.min(1, (phase - s.p0) / (1 - s.p0)));
            s.dg = s.g0 + (s.g1 - s.g0) * k;
          }
          const inLane = s.pend && !!s.mode;
          s.pit = inLane || (fl === "red" && phase > 0.82 && !st.finished) ? Math.min(1, s.pit + dt * 3) : Math.max(0, s.pit - dt * 2);
          let f: number;
          let targetLat: number;
          if (v.lights || st.lap === 0) {
            f = -(c.grid) * 0.0052;
            targetLat = c.grid % 2 ? 4.5 : -4.5;
            s.lat = targetLat;
          } else {
            f = phase - s.dg / st.baseLap;
            const ahead = sorted[idx - 1];
            const close = ahead && !ahead.dnf && Math.abs((vis.get(ahead.driverId)?.dg ?? 0) - s.dg) < 0.35;
            const pp = pointAt(g, f, 0);
            const raceLine = Math.max(-6, Math.min(6, -pointAt(g, f + 0.006, 0).curv * 900));
            targetLat = close ? (idx % 2 ? 5 : -5) : raceLine;
            targetLat = targetLat * (1 - s.pit) + g.pitSide * (s.mode === "stop" ? 27 : 23) * s.pit;
            s.lat += (targetLat - s.lat) * Math.min(1, dt * 4);
            void pp;
          }
          const p = pointAt(g, f, s.lat);
          const aheadP = pointAt(g, f + 0.01, 0);
          const brake = Math.abs(aheadP.curv) > 0.011 && Math.abs(p.curv) < 0.009 ? 1 : 0;
          s.x = p.x;
          s.y = p.y;
          s.ang = p.ang;
          // efeitos contínuos
          if (wetness > 0.25 && !v.lights && st.lap > 0 && Math.random() < 0.15 + wetness * 0.6) {
            ps.push({ x: p.x - Math.cos(p.ang) * 7, y: p.y - Math.sin(p.ang) * 7, vx: -Math.cos(p.ang) * 30 + (Math.random() - 0.5) * 12, vy: -Math.sin(p.ang) * 30 + (Math.random() - 0.5) * 12, life: 0.5, max: 0.5, size: 1.6, color: "rgba(220,230,240,A)", kind: "spray" });
          }
          if (brake && wetness < 0.2 && Math.random() < 0.03 && !reduce) {
            for (let k = 0; k < 3; k++) ps.push({ x: p.x - Math.cos(p.ang) * 6, y: p.y - Math.sin(p.ang) * 6, vx: -Math.cos(p.ang + (Math.random() - 0.5) * 0.6) * 90, vy: -Math.sin(p.ang + (Math.random() - 0.5) * 0.6) * 90, life: 0.25, max: 0.25, size: 0.6, color: "", kind: "spark" });
          }
          const d = world.drivers[c.driverId];
          const atw = world.drivers[c.drv || c.driverId] || d;
          cars.push({ id: c.driverId, x: p.x, y: p.y, ang: p.ang, colors: t.colors, player: c.player, brake, dnf: false, label: c.player ? atw.last.slice(0, 3).toUpperCase() : undefined, teamId: t.id, tier: t.tier });
        });
        // novos acontecimentos para placas e feed
        if (fxRace !== st.eventIndex + ":" + st.trackId || (st.fx?.length ?? 0) < seenFx) {
          fxRace = st.eventIndex + ":" + st.trackId;
          seenFx = st.fx?.length ?? 0; // não repete o passado ao abrir
        }
        for (; st.fx && seenFx < st.fx.length; seenFx++) {
          const e = st.fx[seenFx];
          const s = vis.get(e.a);
          const k = FX[e.kind];
          if (!k) continue;
          const ca = st.cars.find((c) => c.driverId === e.a);
          const cb = e.b ? st.cars.find((c) => c.driverId === e.b) : undefined;
          const label =
            e.kind === "pass" ? `${code(e.a)} ▸ ${code(e.b)}` :
            e.kind === "contact" ? `${code(e.a)} × ${code(e.b)}` :
            e.kind === "crash" ? `${code(e.a)} bateu` :
            e.kind === "fail" ? `${code(e.a)} ${(e.text || "quebra").toLowerCase()}` :
            e.kind === "pit" ? `${code(e.a)} pit ${e.text}` :
            e.kind === "pen" ? `${code(e.a)} ${e.text}` :
            e.kind === "fast" ? `${code(e.a)} ${e.text}` :
            `${code(e.a)} atendimento médico`;
          if (s) marks.push({ x: s.x, y: s.y, id: e.a, text: label, color: k.color, icon: k.icon, born: now, mine: !!ca?.player || !!cb?.player });
          feed.push({ a: code(e.a), b: e.b ? code(e.b) : undefined, icon: k.icon, color: k.color, text: e.kind === "pass" || e.kind === "contact" ? undefined : e.kind === "pit" ? `pit ${e.text}` : e.kind === "pen" ? e.text : e.kind === "fast" ? e.text : e.kind === "crash" ? "batida" : e.kind === "injury" ? "médico" : (e.text || "quebra").toLowerCase(), born: now, mineA: !!ca?.player, mineB: !!cb?.player });
        }
        if (marks.length > 40) marks.splice(0, marks.length - 40);
        if (feed.length > 12) feed.splice(0, feed.length - 12);
        // placas acompanham o carro enquanto vivem
        for (const m of marks) {
          const s = vis.get(m.id);
          if (s && now - m.born < 1200) {
            m.x = s.x;
            m.y = s.y;
          }
        }
        // bandeiras: trecho amarelo e safety car à frente do líder
        const fl = flagNow(st);
        const rc = st.rc;
        if (!v.lights && st.lap > 0 && !st.finished && rc && rc.at != null && (fl === "yellow" || fl === "dyellow" || fl === "slow")) {
          const w = fl === "slow" ? 0.07 : 0.045;
          zone = { from: rc.at - w, to: rc.at + w, color: fl === "slow" ? "255,140,30" : "255,214,0" };
        }
        if (!v.lights && st.lap > 0 && !st.finished && fl === "sc" && leader) {
          const lf = phase - (vis.get(leader.driverId)?.dg ?? 0) / st.baseLap;
          const goingIn = rc && st.lap === rc.until && phase > 0.78;
          const lat = goingIn ? g.pitSide * 23 * Math.min(1, (phase - 0.78) / 0.15) : 0;
          const p = pointAt(g, lf + 0.018, lat);
          sc = { x: p.x, y: p.y, ang: p.ang, lights: !(rc && st.lap === rc.until) };
        }
        // eventos novos do rádio
        for (; seenLog < st.log.length; seenLog++) {
          const e = st.log[seenLog];
          const s = e.driverId ? vis.get(e.driverId) : null;
          if (!s) continue;
          if (e.kind === "pass") {
            emit(s.x, s.y, "spark", 22, "", 110, 0.35, 0.8);
            if (!reduce) ps.push({ x: s.x, y: s.y, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 9, color: "", kind: "flare", rot: Math.random() });
          }
          if (e.kind === "error") emit(s.x, s.y, "smoke", 7, "rgba(235,235,235,A)", 16, 1.1, 1.5);
          if (e.kind === "crash") {
            emit(s.x, s.y, "spark", 40, "", 150, 0.5, 1);
            if (!reduce) ps.push({ x: s.x, y: s.y, vx: 0, vy: 0, life: 0.6, max: 0.6, size: 8, color: "#ffb060", kind: "burst", rot: Math.random() * 6.28 });
          }
          if (e.kind === "fail") emit(s.x, s.y, "smoke", 9, "rgba(90,90,90,A)", 14, 1.6, 1.7);
        }
        if (v.celebrate && !celebrated && !reduce) {
          celebrated = true;
          for (let i = 0; i < 160; i++) {
            const sp = g.pts[g.startIdx];
            ps.push({ x: sp.x + (Math.random() - 0.5) * 80, y: sp.y - 40 + (Math.random() - 0.5) * 40, vx: (Math.random() - 0.5) * 140, vy: -Math.random() * 120, life: 3, max: 3, size: 3, color: v.celebrate[i % v.celebrate.length], kind: "confetti" });
          }
        }
      }
      stepParticles(ps, dt);

      // ——— câmera ———
      const followId = v?.follow;
      const fc = followId ? cars.find((c) => c.id === followId) : null;
      const target = fc ? { x: fc.x, y: fc.y, z: Math.max(3.4 * (g.W / 1000), user.z) } : { x: user.x, y: user.y, z: user.z };
      const k = reduce ? 1 : Math.min(1, dt * 3);
      cam = { x: cam.x + (target.x - cam.x) * k, y: cam.y + (target.y - cam.y) * k, z: cam.z + (target.z - cam.z) * k };
      const S = canvas.width / g.W;
      // limita a câmera às bordas
      const halfW = g.W / 2 / cam.z,
        halfH = g.H / 2 / cam.z;
      const cx = Math.max(halfW, Math.min(g.W - halfW, cam.x));
      const cy = Math.max(halfH, Math.min(g.H - halfH, cam.y));
      camS = { cx, cy, z: cam.z, S };
      if (process.env.NODE_ENV !== "production") {
        // atalho de teste: carros no pit lane e onde aparecem na tela
        const r = canvas.getBoundingClientRect();
        const k = r.width / canvas.width;
        (window as any).__pit = [...vis.entries()].filter(([, v]) => v.mode).map(([id, v]) => ({ id, mode: v.mode, x: r.left + (canvas.width / 2 + (v.x - cx) * S * cam.z) * k, y: r.top + (canvas.height / 2 + (v.y - cy) * S * cam.z) * k }));
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(S * cam.z, 0, 0, S * cam.z, canvas.width / 2 - cx * S * cam.z, canvas.height / 2 - cy * S * cam.z);
      ctx.drawImage(scene, 0, 0, g.W, g.H);
      if (sceneWet && wetness > 0.02) {
        ctx.globalAlpha = Math.min(1, wetness * 1.4);
        ctx.drawImage(sceneWet, 0, 0, g.W, g.H);
        ctx.globalAlpha = 1;
      }
      if (zone) {
        // trecho com amarela / slow zone: faixa pulsando sobre a pista
        const pulse = 0.42 + 0.16 * Math.sin(now / 180);
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = `rgba(${zone.color},${pulse.toFixed(3)})`;
        ctx.lineWidth = 30;
        ctx.beginPath();
        for (let k = 0; k <= 24; k++) {
          const q = pointAt(g, zone.from + ((zone.to - zone.from) * k) / 24, 0);
          if (k) ctx.lineTo(q.x, q.y);
          else ctx.moveTo(q.x, q.y);
        }
        ctx.stroke();
        ctx.restore();
      }
      drawParticles(ctx, ps.filter((p) => p.kind === "smoke" || p.kind === "spray"), spr);
      // carros: jogador por cima
      const dark = v?.night ?? 0;
      if (dark > 0.02) {
        // noite no endurance: escurece a pista; faróis entram no bloom
        ctx.fillStyle = `rgba(6,10,28,${(dark * 0.62).toFixed(3)})`;
        ctx.fillRect(0, 0, g.W, g.H);
      }
      for (const c of cars.slice().sort((a, b) => Number(a.player) - Number(b.player))) {
        const spr2 = carSprite(c.teamId, c.tier, c.colors);
        ctx.globalAlpha = c.alpha ?? 1;
        if (c.dnf && c.tow) {
          // caminhão de resgate chegando ao lado do carro parado
          const side = c.side || 1;
          const tx = c.x + Math.cos(c.ang + Math.PI / 2) * 11 * side * (2 - c.tow),
            ty = c.y + Math.sin(c.ang + Math.PI / 2) * 11 * side * (2 - c.tow);
          ctx.save();
          ctx.translate(tx, ty);
          ctx.rotate(c.ang);
          ctx.fillStyle = "rgba(0,0,0,.35)";
          ctx.fillRect(-8, -3.4, 17, 8);
          ctx.fillStyle = "#e8a317";
          ctx.fillRect(-9, -4, 17, 8);
          ctx.fillStyle = "#2a2f38";
          ctx.fillRect(3, -3.2, 4.5, 6.4);
          ctx.restore();
        }
        if (spr2) drawSpriteCar(ctx, spr2.img, spr2.type, c.x, c.y, c.ang, { player: c.player, scale: c.player ? 1.12 : 1, ring: "rgba(255,255,255,.9)" });
        else drawCar(ctx, c.x, c.y, c.ang, c.colors, { player: c.player, brake: c.dnf ? c.brake * 0.9 : c.brake || ((wetLook && Math.floor(now / 250) % 2 === 0) || night ? 0.35 : 0), scale: c.player ? 1.15 : 1 });
        if (c.dnf && c.brake) {
          ctx.fillStyle = "rgba(255,170,40,.9)";
          ctx.beginPath();
          ctx.arc(c.x, c.y - 7, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        if (c.label) {
          ctx.font = "700 8px 'Barlow Semi Condensed', sans-serif";
          ctx.textAlign = "center";
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = "rgba(14,17,22,.9)";
          ctx.strokeText(c.label, c.x, c.y - 10);
          ctx.fillStyle = "#fff";
          ctx.fillText(c.label, c.x, c.y - 10);
        }
      }
      if (sc) {
        const scs = carSprite("safety-car", 15, { primary: "#d6dbe2", secondary: "#1b2433", accent: "#ffb300" });
        if (scs) drawSpriteCar(ctx, scs.img, scs.type, sc.x, sc.y, sc.ang, { player: false, scale: 1, ring: "" });
        ctx.font = "800 7px 'Barlow Semi Condensed', sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "rgba(14,17,22,.9)";
        ctx.strokeText("SAFETY CAR", sc.x, sc.y - 11);
        ctx.fillStyle = "#ffd23f";
        ctx.fillText("SAFETY CAR", sc.x, sc.y - 11);
      }
      drawParticles(ctx, ps.filter((p) => p.kind === "spark" || p.kind === "confetti" || p.kind === "burst" || p.kind === "flare"), spr);

      // ——— bloom: emissivos numa camada de 1/3 de resolução, desfocada e somada (técnica do exemplo 38-bloom do bgfx) ———
      const gw = Math.max(2, Math.round(canvas.width / 3)),
        gh = Math.max(2, Math.round(canvas.height / 3));
      if (glow.width !== gw || glow.height !== gh) {
        glow.width = gw;
        glow.height = gh;
      }
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      gctx.clearRect(0, 0, gw, gh);
      const gs = (S * cam.z) / 3;
      gctx.setTransform(gs, 0, 0, gs, gw / 2 - cx * gs, gh / 2 - cy * gs);
      gctx.globalCompositeOperation = "lighter";
      const gimg = spr.glow && spr.glow.complete && spr.glow.naturalWidth ? spr.glow : null;
      if (gimg && !reduce) {
        const red = tinted(gimg, "#ff2a2a");
        const warm = tinted(gimg, "#ffe2a8");
        const amber = tinted(gimg, "#ffa020");
        for (const c of cars) {
          const bx = c.x - Math.cos(c.ang) * 9,
            by = c.y - Math.sin(c.ang) * 9;
          if (c.brake && red && !c.dnf) {
            gctx.globalAlpha = 0.55;
            gctx.drawImage(red, bx - 5, by - 5, 10, 10);
            gctx.globalAlpha = 1;
          }
          if (c.dnf && c.brake && amber && (c.alpha ?? 1) > 0.3) gctx.drawImage(amber, c.x - 6, c.y - 12, 12, 12);
          // faróis só nos carros de endurance (fórmula não tem farol)
          if (isEndurance(c.tier) && !c.dnf && dark > 0.2 && warm) {
            const fx = c.x + Math.cos(c.ang) * 10,
              fy = c.y + Math.sin(c.ang) * 10;
            gctx.globalAlpha = Math.min(1, dark);
            gctx.drawImage(warm, fx - 7, fy - 7, 14, 14);
            gctx.globalAlpha = Math.min(1, dark) * 0.35;
            gctx.drawImage(warm, fx + Math.cos(c.ang) * 12 - 14, fy + Math.sin(c.ang) * 12 - 14, 28, 28);
            gctx.globalAlpha = 1;
          }
          // luz de chuva traseira: acesa à noite, piscando na chuva
          const rainLight = !c.dnf && ((wetLook && Math.floor(now / 250) % 2 === 0) || ((night || dark > 0.3) && !wetLook));
          if (rainLight && red) {
            gctx.globalAlpha = 0.6;
            gctx.drawImage(red, bx - 4, by - 4, 8, 8);
            gctx.globalAlpha = 1;
          }
          if (c.player) {
            const tc = tinted(gimg, c.colors.primary);
            if (tc) {
              gctx.globalAlpha = 0.5;
              gctx.drawImage(tc, c.x - 16, c.y - 16, 32, 32);
              gctx.globalAlpha = 1;
            }
          }
        }
        if (sc && sc.lights && amber) {
          // barra de luz do safety car piscando
          const on = Math.floor(now / 260) % 2;
          const nx = Math.cos(sc.ang + Math.PI / 2) * 2.4,
            ny = Math.sin(sc.ang + Math.PI / 2) * 2.4;
          gctx.drawImage(amber, sc.x + (on ? nx : -nx) - 6, sc.y + (on ? ny : -ny) - 6, 12, 12);
        }
        for (const p of ps) {
          if (p.kind === "spark" && amber) gctx.drawImage(amber, p.x - 4, p.y - 4, 8, 8);
          if ((p.kind === "burst" || p.kind === "flare") && warm) gctx.drawImage(warm, p.x - p.size * 1.5, p.y - p.size * 1.5, p.size * 3, p.size * 3);
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = "blur(5px)";
        ctx.globalAlpha = 0.9;
        ctx.drawImage(glow, 0, 0, canvas.width, canvas.height);
        ctx.filter = "none";
        ctx.globalAlpha = 0.55;
        ctx.drawImage(glow, 0, 0, canvas.width, canvas.height);
        ctx.restore();
      }
      // chuva caindo
      if (rainNow > 0 && !reduce) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.strokeStyle = `rgba(190,210,235,${(0.18 + rainNow * 0.3).toFixed(2)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const sx = canvas.width / g.W;
        const n = Math.round(rainDrops.length * Math.min(1, 0.25 + rainNow));
        for (let i = 0; i < n; i++) {
          const r = rainDrops[i];
          r.y += dt * 520;
          r.x += dt * 120;
          if (r.y > g.H) {
            r.y = -10;
            r.x = Math.random() * g.W;
          }
          ctx.moveTo(r.x * sx, r.y * sx);
          ctx.lineTo((r.x - r.l * 0.23) * sx, (r.y - r.l) * sx);
        }
        ctx.stroke();
      }
      // ——— placas no mapa (só com zoom) e feed no canto, em coordenadas de tela ———
      if (!demo) {
        const dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const toScreen = (x: number, y: number) => ({ x: (x - cx) * S * cam.z + canvas.width / 2, y: (y - cy) * S * cam.z + canvas.height / 2 });
        const pill = (x: number, y: number, icon: string, text: string, color: string, alpha: number, strong: boolean) => {
          ctx.font = `700 ${Math.round(12 * dpr)}px 'Barlow Semi Condensed', sans-serif`;
          const tw = ctx.measureText(text).width;
          const iw = 16 * dpr;
          const h = 20 * dpr,
            w = tw + iw + 14 * dpr;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = "rgba(12,15,20,.86)";
          ctx.beginPath();
          ctx.roundRect(x - w / 2, y - h / 2, w, h, 4 * dpr);
          ctx.fill();
          ctx.fillStyle = color;
          ctx.fillRect(x - w / 2, y - h / 2, 3 * dpr, h);
          if (strong) {
            ctx.strokeStyle = "rgba(255,255,255,.85)";
            ctx.lineWidth = 1 * dpr;
            ctx.stroke();
          }
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillStyle = color;
          ctx.fillText(icon, x - w / 2 + 7 * dpr, y + 0.5 * dpr);
          ctx.fillStyle = "#fff";
          ctx.fillText(text, x - w / 2 + 7 * dpr + iw, y + 0.5 * dpr);
          ctx.globalAlpha = 1;
        };
        const zoomOn = cam.z > 1.35;
        if (zoomOn) {
          for (const m of marks) {
            const age = (now - m.born) / 1000;
            if (age > 3.4) continue;
            const p = toScreen(m.x, m.y);
            const rise = Math.min(1, age / 0.35) * 26 * dpr + age * 6 * dpr;
            const a = age < 0.2 ? age / 0.2 : age > 2.6 ? Math.max(0, (3.4 - age) / 0.8) : 1;
            // pino no ponto do acontecimento
            ctx.globalAlpha = a;
            ctx.strokeStyle = m.color;
            ctx.lineWidth = 1.5 * dpr;
            ctx.beginPath();
            ctx.arc(p.x, p.y, (6 + age * 4) * dpr, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
            pill(p.x, p.y - rise, m.icon, m.text, m.color, a, m.mine);
          }
        }
        // feed no canto superior direito (estilo kill feed)
        let row = 0;
        const top = 54 * dpr,
          right = canvas.width - 10 * dpr;
        for (const f of feed.slice().reverse()) {
          const age = (now - f.born) / 1000;
          if (age > 7 || row >= 5) continue;
          const a = age > 6 ? 7 - age : 1;
          ctx.font = `700 ${Math.round(12 * dpr)}px 'Barlow Semi Condensed', sans-serif`;
          const parts = [f.a, f.icon, f.b || "", f.text || ""].filter(Boolean);
          const text = parts.join("  ");
          const w = ctx.measureText(text).width + 16 * dpr;
          const h = 20 * dpr;
          const y = top + row * (h + 4 * dpr);
          ctx.globalAlpha = a;
          ctx.fillStyle = "rgba(12,15,20,.78)";
          ctx.beginPath();
          ctx.roundRect(right - w, y, w, h, 3 * dpr);
          ctx.fill();
          if (f.mineA || f.mineB) {
            ctx.strokeStyle = "rgba(255,255,255,.8)";
            ctx.lineWidth = 1 * dpr;
            ctx.stroke();
          }
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          let x = right - w + 8 * dpr;
          for (const [i, part] of parts.entries()) {
            ctx.fillStyle = part === f.icon ? f.color : i === 0 && f.mineA ? "#ffd23f" : part === f.b && f.mineB ? "#ffd23f" : "#e8edf2";
            ctx.fillText(part, x, y + h / 2 + 0.5 * dpr);
            x += ctx.measureText(part + "  ").width;
          }
          ctx.globalAlpha = 1;
          row++;
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("dblclick", onDbl);
      api.current = null;
    };
  }, [track, wet, view, demo]);
  return (
    <>
      <canvas ref={ref} className={"racecanvas" + (zoomed ? " zoomed" : "")} role="img" aria-label={label} />
      {!demo && (
        <div className="zoomctl" role="group" aria-label="Zoom do mapa">
          <button type="button" className="btn small" aria-label="Aproximar" title="Aproximar (ou role o mouse sobre o mapa)" onClick={() => api.current?.zoom(1.5)}>+</button>
          <button type="button" className="btn small" aria-label="Afastar" title="Afastar" onClick={() => api.current?.zoom(1 / 1.5)}>−</button>
          {zoomed && <button type="button" className="btn small" title="Ver a pista inteira (ou duplo clique)" onClick={() => api.current?.reset()}>Ver tudo</button>}
        </div>
      )}
    </>
  );
}
