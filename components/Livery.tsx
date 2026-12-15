"use client";
// Carro de fórmula visto de cima + macacão, pintados com as cores da equipe
export function CarLivery({ colors, number = 7, width = 120 }: { colors: { primary: string; secondary: string; accent: string }; number?: number; width?: number }) {
  const { primary: p, secondary: s, accent: a } = colors;
  return (
    <svg viewBox="0 0 120 260" width={width} height={(width * 260) / 120} role="img" aria-label="Pintura do carro">
      {/* rodas */}
      {[[14, 40], [92, 40], [10, 190], [94, 190]].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="16" height={i < 2 ? 30 : 38} rx="4" fill="#0f1217" />
      ))}
      {/* asa dianteira */}
      <rect x="8" y="12" width="104" height="12" rx="3" fill={a} />
      <rect x="8" y="22" width="104" height="3" fill={s} />
      {/* bico */}
      <path d="M52 22 L68 22 L72 90 L48 90 Z" fill={p} />
      <path d="M58 22 L62 22 L63 90 L57 90 Z" fill={s} />
      {/* suspensão */}
      <path d="M30 55 L50 70 M90 55 L70 70 M26 205 L44 190 M94 205 L76 190" stroke="#0f1217" strokeWidth="3" />
      {/* cockpit e laterais */}
      <path d="M44 88 L76 88 L88 120 L92 200 L80 228 L40 228 L28 200 L32 120 Z" fill={p} />
      <path d="M34 130 L46 118 L46 200 L34 200 Z" fill={s} />
      <path d="M86 130 L74 118 L74 200 L86 200 Z" fill={s} />
      <ellipse cx="60" cy="118" rx="10" ry="16" fill="#0f1217" />
      <circle cx="60" cy="112" r="7" fill={a} />
      <path d="M48 104 Q60 94 72 104" stroke={s} strokeWidth="3" fill="none" />
      {/* número */}
      <text x="60" y="170" textAnchor="middle" fontFamily="Kanit, sans-serif" fontStyle="italic" fontWeight="900" fontSize="26" fill={s} stroke="#0f1217" strokeWidth="0.6" paintOrder="stroke">{number}</text>
      {/* asa traseira */}
      <rect x="16" y="232" width="88" height="18" rx="3" fill={a} />
      <rect x="16" y="244" width="88" height="6" fill={s} />
    </svg>
  );
}

export function Suit({ colors, width = 70 }: { colors: { primary: string; secondary: string; accent: string }; width?: number }) {
  const { primary: p, secondary: s, accent: a } = colors;
  return (
    <svg viewBox="0 0 70 130" width={width} height={(width * 130) / 70} role="img" aria-label="Macacão da equipe">
      <circle cx="35" cy="16" r="13" fill={p} />
      <path d="M22 16 A13 13 0 0 1 48 16 L48 20 L22 20 Z" fill={a} />
      <rect x="25" y="13" width="20" height="6" rx="2" fill="#0f1217" />
      <path d="M18 34 Q35 26 52 34 L60 72 L52 74 L48 54 L48 126 L37 126 L35 84 L33 126 L22 126 L22 54 L18 74 L10 72 Z" fill={p} />
      <path d="M33 32 L37 32 L37 84 L33 84 Z" fill={s} />
      <path d="M18 34 L22 54 L22 60 L14 56 Z M52 34 L48 54 L48 60 L56 56 Z" fill={s} />
      <rect x="22" y="78" width="26" height="5" fill={a} />
    </svg>
  );
}
