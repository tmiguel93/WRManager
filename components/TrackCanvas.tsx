"use client";
import { useEffect, useRef } from "react";
import { buildTrack } from "@/game/track";
import { drawScene, sceneFlags } from "@/game/render";
import type { Track } from "@/game/types";

const sceneCache = new Map<string, HTMLCanvasElement>();

export function getScene(track: Pick<Track, "id" | "kind" | "seed">, wet: boolean, scale: number, garageColors?: string[]) {
  const key = `${track.id}-${track.seed}-${wet}-${scale}-${(garageColors || []).join("")}`;
  let c = sceneCache.get(key);
  if (!c) {
    const g = buildTrack(track.seed, track.kind);
    c = document.createElement("canvas");
    drawScene(c, g, { seed: track.seed, scale, garageColors, ...sceneFlags(track, wet) });
    sceneCache.set(key, c);
    if (sceneCache.size > 14) sceneCache.delete(sceneCache.keys().next().value!);
  }
  return c;
}

export default function TrackCanvas({ track, wet = false, label, garageColors, className }: { track: Pick<Track, "id" | "kind" | "seed">; wet?: boolean; label: string; garageColors?: string[]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const scene = getScene(track, wet, 1.2, garageColors);
    c.width = scene.width;
    c.height = scene.height;
    c.getContext("2d")!.drawImage(scene, 0, 0);
  }, [track, wet, garageColors]);
  return <canvas ref={ref} className={"trackcanvas " + (className || "")} role="img" aria-label={label} />;
}
