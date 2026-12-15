"use client";
import { useEffect, useRef } from "react";
import { carSprite, preloadCars } from "@/game/carSprites";

type Colors = { primary: string; secondary: string; accent: string };

/** Carro da equipe (sprite pintado nas cores), de pé com o bico para cima, como nas telas de garagem. */
export function CarSprite({ colors, tier, seed = "preview", width = 110 }: { colors: Colors; tier: number; seed?: string; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    preloadCars();
    let raf = 0;
    let tries = 0;
    const draw = () => {
      const cv = ref.current;
      if (!cv) return;
      const spr = carSprite(seed, tier, colors);
      if (!spr) {
        if (tries++ < 240) raf = requestAnimationFrame(draw);
        return;
      }
      const img = spr.img;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = width;
      const h = Math.round((width * img.width) / img.height);
      cv.width = w * dpr;
      cv.height = h * dpr;
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      const x = cv.getContext("2d")!;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, w, h);
      x.imageSmoothingQuality = "high";
      x.translate(w / 2, h / 2);
      x.rotate(-Math.PI / 2);
      x.drawImage(img, -h / 2, -w / 2, h, w);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [colors.primary, colors.secondary, colors.accent, tier, seed, width]);
  return <canvas ref={ref} role="img" aria-label="Carro nas cores da equipe" style={{ display: "block", margin: "0 auto", filter: "drop-shadow(0 10px 14px rgba(0,0,0,.45))" }} />;
}
