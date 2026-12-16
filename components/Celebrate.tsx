"use client";
import type { Celebration, Team, World } from "@/game/types";
import { TeamLogo } from "./ui";

/** Troféu desenhado (sem imagem externa). */
export function Trophy({ size = 64, tone = "#f5c542" }: { size?: number; tone?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="tg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6cf" />
          <stop offset=".45" stopColor={tone} />
          <stop offset="1" stopColor="#a8741a" />
        </linearGradient>
      </defs>
      <path d="M18 8h28v10c0 9-6 16-14 16S18 27 18 18z" fill="url(#tg)" />
      <path d="M18 12H9c0 8 4 13 10 14M46 12h9c0 8-4 13-10 14" fill="none" stroke={tone} strokeWidth="3.5" strokeLinecap="round" />
      <rect x="29" y="33" width="6" height="11" fill={tone} />
      <path d="M22 44h20l3 8H19z" fill="url(#tg)" />
      <rect x="16" y="52" width="32" height="5" rx="1.5" fill="#5b4316" />
      <path d="M26 13l2 5 5 .4-4 3.2 1.4 5-4.4-2.8-4.4 2.8 1.4-5-4-3.2 5-.4z" transform="translate(6 0)" fill="#fffbe8" opacity=".85" />
    </svg>
  );
}

/** Confete em CSS: some quando o sistema pede menos movimento. */
export function Confetti({ colors, n = 36 }: { colors: string[]; n?: number }) {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: n }).map((_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 97) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${((i * 37) % 100) / 60}s`,
            animationDuration: `${2.6 + ((i * 13) % 10) / 6}s`,
            transform: `rotate(${(i * 47) % 360}deg)`,
          }}
        />
      ))}
    </div>
  );
}

/** Faixa de vitória/pódio no painel. */
export function WinBanner({ c, team, world, onClose }: { c: Celebration; team: Team; world: World; onClose: () => void }) {
  const win = c.kind === "win";
  const ds = (c.driverIds || []).map((id) => world.drivers[id]).filter(Boolean);
  return (
    <section className={"winbanner" + (win ? " gold" : "")} style={{ ["--c1" as any]: team.colors.primary, ["--c2" as any]: team.colors.secondary }} role="status">
      {win && <Confetti colors={[team.colors.primary, team.colors.secondary, team.colors.accent, "#ffffff", "#f5c542"]} n={28} />}
      <Trophy size={win ? 76 : 58} tone={win ? "#f5c542" : "#c9d1d9"} />
      <div className="wb-text">
        <span className="wb-kicker">{win ? "Vitória da equipe" : "Pódio da equipe"}</span>
        <h2>{c.title}</h2>
        <p>{c.body}</p>
        {ds.length > 0 && <p className="dim" style={{ fontSize: 13 }}>Moral: {ds.map((d) => `${d.last} ${d.morale}`).join(" · ")}</p>}
      </div>
      <button className="btn small ghost" onClick={onClose} aria-label="Dispensar comemoração">Fechar</button>
    </section>
  );
}

/** Tela de título (pilotos ou equipes). */
export function TitleCelebration({ items, team, world, onClose }: { items: Celebration[]; team: Team; world: World; onClose: () => void }) {
  const both = items.some((i) => i.kind === "driverTitle") && items.some((i) => i.kind === "teamTitle");
  const champ = items.find((i) => i.kind === "driverTitle")?.driverIds?.[0];
  const d = champ ? world.drivers[champ] : null;
  return (
    <div className="titlecel" role="dialog" aria-modal="true" aria-label="Comemoração de título" style={{ ["--c1" as any]: team.colors.primary, ["--c2" as any]: team.colors.secondary }}>
      <Confetti colors={[team.colors.primary, team.colors.secondary, team.colors.accent, "#ffffff", "#f5c542"]} n={70} />
      <div className="tc-card">
        <Trophy size={120} />
        <span className="wb-kicker">{both ? "Temporada perfeita" : items[0].kind === "teamTitle" ? "Campeonato de equipes" : "Campeonato de pilotos"} · {items[0].year}</span>
        {items.map((i) => (
          <div key={i.id}>
            <h1>{i.title}</h1>
            <p>{i.body}</p>
          </div>
        ))}
        <div className="row" style={{ justifyContent: "center", gap: 14, marginTop: 8 }}>
          <TeamLogo team={team} size={54} />
          {d && (
            <div style={{ textAlign: "left" }}>
              <b>{d.first} {d.last}</b>
              <div className="dim" style={{ fontSize: 13 }}>{d.stats.titles} título{d.stats.titles > 1 ? "s" : ""} na carreira · reputação {d.reputation}</div>
            </div>
          )}
        </div>
        <button className="btn primary big" style={{ marginTop: 18 }} onClick={onClose} autoFocus>
          Comemorar e seguir
        </button>
      </div>
    </div>
  );
}
