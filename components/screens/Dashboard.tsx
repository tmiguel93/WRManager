"use client";
import { cat, isEndurance, isWindow, seatsFor, weekLabel } from "@/game/data";
import { ovr } from "@/game/generate";
import TrackCanvas from "../TrackCanvas";
import { CarSprite } from "../CarSprite";
import { WinBanner } from "../Celebrate";
import { freeSponsorSlots } from "@/game/market";
import { blockers, currentRace, nextRace, playerTeam, SUPPLIED, teamStandings } from "@/game/season";
import { carRating, forecast, weightsFor } from "@/game/sim";
import { useGame } from "../ctx";
import { Bar, Money, Nat, TeamLogo } from "../ui";

export function carSummary(world: ReturnType<typeof useGame>["world"]) {
  const team = playerTeam(world);
  const neutral = { kind: "mista" } as any;
  const wts = weightsFor(world, neutral);
  const all = Object.values(world.teams).filter((t) => t.tier === team.tier).map((t) => ({ t, r: carRating(t, wts) }));
  all.sort((a, b) => b.r - a.r);
  const mine = all.find((x) => x.t.id === team.id)!;
  const avg = all.reduce((a, x) => a + x.r, 0) / all.length;
  return { rating: mine.r, avg, best: all[0].r, rank: all.findIndex((x) => x.t.id === team.id) + 1 };
}

export default function Dashboard({ onRace }: { onRace: () => void }) {
  const { world, go, act } = useGame();
  const banner = (world.player.celebrations || []).filter((c) => c.kind === "win" || c.kind === "podium").slice(-1)[0];
  const team = playerTeam(world);
  const p = world.player;
  const block = blockers(world);
  const nr = nextRace(world);
  const raceIdx = currentRace(world);
  const window = isWindow(world.week);
  const track = nr ? world.tracks.find((t) => t.id === nr.trackId)! : null;
  const fc = nr && world.phase === "season" ? forecast(world, world.calendar.indexOf(nr)) : null;
  const standings = teamStandings(world, team.tier);
  const car = carSummary(world);
  const monthlyIn = p.sponsors.reduce((a, s) => a + s.base, 0);
  const monthlyOut =
    team.driverIds.reduce((a, id) => a + (world.drivers[id]?.contract?.salary || 0), 0) +
    Object.values(p.suppliers).reduce((a, d) => a + (d?.cost || 0), 0);

  const tasks: { ok: boolean; text: string; go?: string }[] = [];
  {
    const fr = freeSponsorSlots(world);
    const n = fr.principal + fr.secundário;
    const offers = world.player.sponsorOffers.filter((o) => fr[o.slot] > 0).length;
    if (n > 0) tasks.push({ ok: false, text: `${n} vaga${n > 1 ? "s" : ""} de patrocínio livre${n > 1 ? "s" : ""}${offers ? ` · ${offers} oferta${offers > 1 ? "s" : ""} cabe${offers > 1 ? "m" : ""} agora` : ""}`, go: "patrocinios" });
  }
  if (window || world.week <= 5) {
    tasks.push({ ok: team.driverIds.length >= seatsFor(team.tier), text: `Pilotos contratados: ${team.driverIds.length} de ${seatsFor(team.tier)}`, go: "mercado" });
    const sup = SUPPLIED.filter((k) => p.suppliers[k]).length;
    tasks.push({ ok: sup === 4, text: `Fornecedores fechados: ${sup} de 4 (motor, câmbio, embreagem, combustível)`, go: "carro" });
    tasks.push({ ok: p.sponsors.some((s) => s.slot === "principal"), text: "Patrocinador principal", go: "patrocinios" });
    tasks.push({ ok: p.academy.length > 0, text: "Opcional: um jovem na Academy", go: "academy" });
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Painel</h1>
          <p>{cat(team.tier).name} · temporada {world.week >= 47 ? world.year + 1 : world.year} · chefe {p.manager}</p>
        </div>
      </div>
      {banner && <WinBanner c={banner} team={playerTeam(world)} world={world} onClose={() => act((w) => { w.player.celebrations = (w.player.celebrations || []).filter((x) => x.id !== banner.id); })} />}
      {nr && track && (
        <section className="hero">
          <TrackCanvas track={track} label={`Traçado de ${track.name}`} />
          <div className="copy">
            <div className="round">Etapa {nr.round} de {world.calendar.length} · {weekLabel(nr.week)}</div>
            <h2>{isEndurance(team.tier) ? `${cat(team.tier).hours} Horas de ${track.country}` : `GP de ${track.country}`}</h2>
            <div className="muted">{track.name}</div>
            <div className="countdown">{raceIdx !== null ? "É nesta semana" : `Em ${nr.week - world.week} ${nr.week - world.week === 1 ? "semana" : "semanas"}`}</div>
            <div className="facts">
              <div><span className="muted">Tipo</span><b>{track.kind}</b></div>
              <div><span className="muted">Ultrapassar</span><b>{track.overtaking > 0.6 ? "fácil" : track.overtaking > 0.35 ? "médio" : "difícil"}</b></div>
              <div><span className="muted">Pneus</span><b>{track.deg > 1.15 ? "sofrem" : track.deg < 0.9 ? "duram" : "normal"}</b></div>
              {fc && <div><span className="muted">Chuva</span><b>{fc.chance}%</b></div>}
            </div>
            {raceIdx !== null && <button className="btn primary big" style={{ alignSelf: "start", marginTop: 6 }} onClick={onRace}>Abrir o fim de semana</button>}
          </div>
        </section>
      )}
      {!nr && (
        <section className="hero" style={{ gridTemplateColumns: "auto 1fr" }}>
          <div style={{ padding: 18 }}><CarSprite colors={team.colors} tier={team.tier} seed={team.id} width={80} /></div>
          <div className="copy">
            <h2>{window ? "Janela de negociações" : "Fim de temporada"}</h2>
            <div className="muted">O calendário da próxima temporada sai na virada do ano. Use as semanas para montar a equipe.</div>
          </div>
        </section>
      )}
      <div className="grid g-main">
        <div className="stack" style={{ gap: 16 }}>
          {(block.length > 0 || tasks.length > 0) && (
            <section className="panel">
              <h3>O que falta fazer</h3>
              <div className="checklist">
                {tasks.map((t) => (
                  <div key={t.text}>
                    <span className={"dot" + (t.ok ? " ok" : "")} />
                    <span style={{ flex: 1 }}>{t.text}</span>
                    {!t.ok && t.go && <button className="btn small" onClick={() => go(t.go!)}>Resolver</button>}
                  </div>
                ))}
                {block.filter((b) => !tasks.length || !b.startsWith("Contrate") && !b.startsWith("Feche")).map((b) => (
                  <div key={b}>
                    <span className="dot" />
                    <span style={{ flex: 1 }}>{b}</span>
                    {raceIdx !== null && b.startsWith("Há uma corrida") && <button className="btn small primary" onClick={onRace}>Abrir fim de semana</button>}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="panel">
            <h3>Notícias</h3>
            <div className="news">
              {world.news.slice(0, 12).map((n) => (
                <div key={n.id} className={"news-item " + n.tone}>
                  <div className="when">{weekLabel(n.week)} {n.year}</div>
                  <div className="title">{n.title}</div>
                  {n.body && <div className="body">{n.body}</div>}
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="stack" style={{ gap: 16, alignContent: "start" }}>
          <section className="panel">
            <h3>Seus pilotos</h3>
            {team.driverIds.length === 0 && <p className="muted">Nenhum piloto ainda. <button className="btn small" onClick={() => go("mercado")}>Abrir mercado</button></p>}
            {team.driverIds.map((id) => {
              const d = world.drivers[id];
              return (
                <div key={id} className="row between" style={{ padding: "6px 0" }}>
                  <div className="row">
                    <span className="num" style={{ fontSize: 22, width: 32 }}>{ovr(d)}</span>
                    <div>
                      <div><Nat code={d.nat} /> {d.first} <b>{d.last}</b></div>
                      <div className="muted" style={{ fontSize: 13 }}>{d.season.points} pts · moral {d.morale}</div>
                    </div>
                  </div>
                  <span className="num muted">#{d.number}</span>
                </div>
              );
            })}
          </section>

          <section className="panel">
            <h3>Carro <span className="muted">{car.rank}º de 10 na categoria</span></h3>
            <div className="stack" style={{ fontSize: 14 }}>
              <div className="row between"><span>Seu carro</span><span className="num">{car.rating.toFixed(1)}</span></div>
              <Bar v={car.rating} mark={car.avg} />
              <div className="muted" style={{ fontSize: 13 }}>A marca mostra a média do grid ({car.avg.toFixed(1)}). Melhor carro: {car.best.toFixed(1)}.</div>
            </div>
          </section>

          <section className="panel">
            <h3>Campeonato de equipes</h3>
            <table className="t">
              <tbody>
                {standings.slice(0, 10).map((t, i) => (
                  <tr key={t.id} className={t.isPlayer ? "me" : ""}>
                    <td className="num" style={{ width: 28 }}>{i + 1}</td>
                    <td><div className="row" style={{ gap: 8 }}><TeamLogo team={t} size={22} />{t.name}</div></td>
                    <td className="r num">{t.season.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <h3>Dinheiro</h3>
            <div className="stack" style={{ fontSize: 14 }}>
              <div className="row between"><span>Caixa</span><Money v={p.money} /></div>
              <div className="row between"><span>Patrocínios por temporada</span><Money v={monthlyIn} /></div>
              <div className="row between"><span>Salários e fornecedores por temporada</span><Money v={-monthlyOut} /></div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
