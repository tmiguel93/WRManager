import type { LogoSpec } from "./types";
import { RNG } from "./rng";
import { emblemSvg } from "./emblem";

type Colors = { primary: string; secondary: string; accent: string };

function shapePath(shape: LogoSpec["shape"]): string {
  switch (shape) {
    case "shield":
      return "M50 4 L92 16 L88 58 Q80 84 50 96 Q20 84 12 58 L8 16 Z";
    case "circle":
      return "M50 4 A46 46 0 1 1 49.9 4 Z";
    case "chevron":
      return "M8 14 L50 30 L92 14 L92 62 L50 94 L8 62 Z";
    case "diamond":
      return "M50 2 L98 50 L50 98 L2 50 Z";
    case "hex":
      return "M28 6 L72 6 L96 50 L72 94 L28 94 L4 50 Z";
    case "wing":
      return "M4 34 Q30 14 50 26 Q70 14 96 34 L86 72 Q50 96 14 72 Z";
    case "bolt":
      return "M14 8 L86 8 L94 30 L74 92 L26 92 L6 30 Z";
    case "stripe":
    default:
      return "M6 18 Q6 8 16 8 L84 8 Q94 8 94 18 L94 82 Q94 92 84 92 L16 92 Q6 92 6 82 Z";
  }
}

function lum(hex: string) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function logoSvg(spec: LogoSpec, c: Colors, size = 64): string {
  if (spec.layers && spec.layers.length) return emblemSvg(spec.layers, size);
  const rng = new RNG(spec.seed);
  const p = shapePath(spec.shape);
  const id = "l" + spec.seed.toString(36) + spec.shape + (c.primary + c.secondary + c.accent).replace(/#/g, "");
  const deco = rng.int(0, 4);
  const angle = rng.int(-35, 35);
  const text = spec.mono.slice(0, 3).toUpperCase();
  const fs = text.length >= 3 ? 30 : text.length === 2 ? 38 : 48;
  const textColor = lum(c.primary) > 0.6 ? "#14181F" : "#FFFFFF";
  let decoSvg = "";
  if (deco === 0) {
    decoSvg = `<rect x="-20" y="40" width="140" height="14" fill="${c.secondary}" transform="rotate(${angle} 50 50)"/><rect x="-20" y="57" width="140" height="5" fill="${c.accent}" transform="rotate(${angle} 50 50)"/>`;
  } else if (deco === 1) {
    decoSvg = `<path d="M0 100 L100 0 L100 30 L30 100 Z" fill="${c.secondary}"/><path d="M40 100 L100 40 L100 50 L50 100 Z" fill="${c.accent}"/>`;
  } else if (deco === 2) {
    decoSvg = `<circle cx="50" cy="50" r="34" fill="none" stroke="${c.secondary}" stroke-width="7"/><circle cx="50" cy="50" r="25" fill="none" stroke="${c.accent}" stroke-width="2"/>`;
  } else if (deco === 3) {
    const chk: string[] = [];
    for (let i = 0; i < 6; i++) chk.push(`<rect x="${i * 16 + (i % 2) * 0}" y="${i % 2 ? 78 : 86}" width="8" height="8" fill="${c.secondary}"/>`);
    decoSvg = `<rect x="0" y="0" width="100" height="22" fill="${c.secondary}"/><rect x="0" y="22" width="100" height="4" fill="${c.accent}"/>${chk.join("")}`;
  } else {
    decoSvg = `<path d="M50 10 L62 50 L50 90 L38 50 Z" fill="${c.secondary}" opacity="0.9"/><path d="M10 50 L50 42 L90 50 L50 58 Z" fill="${c.accent}" opacity="0.8"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}"><defs><clipPath id="${id}"><path d="${p}"/></clipPath></defs><g clip-path="url(#${id})"><rect width="100" height="100" fill="${c.primary}"/>${decoSvg}</g><path d="${p}" fill="none" stroke="${c.accent}" stroke-width="3"/><text x="50" y="${50 + fs * 0.36}" text-anchor="middle" font-family="Kanit, Arial Narrow, sans-serif" font-style="italic" font-weight="900" font-size="${fs}" fill="${textColor}" stroke="${lum(textColor) > 0.5 ? "#14181F" : "#FFFFFF"}" stroke-width="0.8" paint-order="stroke" letter-spacing="1">${escapeXml(text)}</text></svg>`;
}

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[ch] as string);
}

export function Logo({ spec, colors, size = 40, title }: { spec: LogoSpec; colors: Colors; size?: number; title?: string }) {
  const svg = logoSvg(spec, colors, size);
  return (
    <span
      className="logo"
      role="img"
      aria-label={title || spec.mono}
      title={title}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function monoColors(color: string): Colors {
  return { primary: color, secondary: lum(color) > 0.55 ? "#1B2230" : "#F4F6F8", accent: lum(color) > 0.55 ? "#3A4458" : "#C9D1DC" };
}
