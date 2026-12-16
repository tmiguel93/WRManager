"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { logoSvg } from "@/game/logo";
import { Stinger, useStinger } from "./Stinger";
import ShaderBackdrop from "./ShaderBackdrop";
import MoneyTicker from "./MoneyTicker";
import { cat, isWindow, weekLabel, VOTE_WEEK } from "@/game/data";
import { freeSponsorSlots } from "@/game/market";
import { TitleCelebration } from "./Celebrate";
import WeekRecap, { type Recap } from "./WeekRecap";
import TipLayer from "./TipLayer";
import CashBox from "./CashBox";
import { advanceWeek, answerFamily, answerPromotion, blockers, currentRace, nextRace, playerTeam, vote } from "@/game/season";
import { isEndurance, seatsFor } from "@/game/data";
import { useGame } from "./ctx";
import { Modal, Money, onTeamColor, TeamLogo } from "./ui";
import Dashboard from "./screens/Dashboard";
import Drivers from "./screens/Drivers";
import Market from "./screens/Market";
import Car from "./screens/Car";
import Sponsors from "./screens/Sponsors";
import Facilities from "./screens/Facilities";
import Academy from "./screens/Academy";
import Season from "./screens/Season";
import Finance from "./screens/Finance";
import TeamScreen from "./screens/TeamScreen";
import RaceWeekend from "./RaceWeekend";

const NAV = [
  { id: "painel", l: "Painel" },
  { id: "pilotos", l: "Pilotos" },
  { id: "mercado", l: "Mercado de pilotos" },
  { id: "carro", l: "Carro e fornecedores" },
  { id: "patrocinios", l: "Patrocínios" },
  { id: "instalacoes", l: "Instalações" },
  { id: "academy", l: "Academy" },
  { id: "temporada", l: "Temporada" },
  { id: "financas", l: "Finanças" },
  { id: "equipe", l: "Equipe" },
];

export default function Shell({ screen, setScreen, onLogout, onReset, registerGo }: { screen: string; setScreen: (s: string) => void; onLogout: () => void; onReset: () => void; registerGo: (fn: (s: string) => void) => void }) {
  const { world, act, toast, saveState } = useGame();
  // lesionado sem substituto: não dá para abrir a corrida com um carro a menos
  const openRace = (idx: number | null) => {
    if (idx === null) return;
    const t = playerTeam(world);
    if ((t.injured || []).length && t.driverIds.length < seatsFor(t.tier)) {
      toast("Piloto lesionado sem substituto. Escale alguém na tela de Pilotos.", "bad");
      setScreen("pilotos");
      return;
    }
    setRacing(idx);
  };
  const team = playerTeam(world);
  const [racing, setRacingRaw] = useState<number | null>(null);
  const { state: sting, run } = useStinger();
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const go = (s: string) => {
    if (s === screenRef.current) return;
    run("page", () => {
      setScreen(s);
      globalThis.scrollTo?.({ top: 0 });
    });
  };
  registerGo(go);
  const setRacing = (v: number | null) => run("race", () => setRacingRaw(v));
  const navRef = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ top: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = navRef.current?.querySelector('[aria-current="page"]') as HTMLElement | null;
    if (el) setInd({ top: el.offsetTop, h: el.offsetHeight });
  }, [screen]);
  const emblem = logoSvg(team.logo, team.colors, 120);
  const block = blockers(world);
  const raceIdx = currentRace(world);
  const nr = nextRace(world);
  const window = isWindow(world.week);
  const phaseLabel = window ? "Janela de negociações" : world.phase === "season" ? "Temporada" : world.phase === "preseason" ? "Pré-temporada" : "Fim de temporada";
  const [recap, setRecap] = useState<Recap | null>(null);
  const titles = (world.player.celebrations || []).filter((c) => c.kind === "driverTitle" || c.kind === "teamTitle");
  // patrocínios: ofertas que cabem numa vaga livre
  const freeSlots = freeSponsorSlots(world);
  const offersBadge = world.player.sponsorOffers.filter((o) => freeSlots[o.slot] > 0).length;

  function advance(untilEvent: boolean) {
    if (raceIdx !== null) {
      openRace(raceIdx);
      return;
    }
    const res = act((w) => {
      const before = { week: w.week, money: w.player.money, news: new Set(w.news.map((x) => x.id)) };
      let msgs: string[] = [];
      let n = 0;
      let moved = 0;
      do {
        const wk = w.week;
        msgs = advanceWeek(w);
        if (w.week !== wk) moved++;
        n++;
        if (msgs.length) break;
        if (!untilEvent) break;
        if (blockers(w).length) break;
        if (n > 60) break;
      } while (true);
      const nr = nextRace(w);
      const until = nr ? nr.week - w.week : 0;
      const recap: Recap | null = moved
        ? {
            key: Date.now(),
            weeks: moved,
            from: weekLabel(before.week),
            to: weekLabel(w.week),
            money: Math.round((w.player.money - before.money) * 10) / 10,
            items: w.news.filter((x) => !before.news.has(x.id)).map((x) => ({ title: x.title, tone: x.tone })),
            next: nr ? (until <= 0 ? "Semana de corrida!" : `Próxima etapa em ${until} semana${until > 1 ? "s" : ""}: ${w.tracks.find((t) => t.id === nr.trackId)?.country}`) : undefined,
          }
        : null;
      return { msgs, n, recap };
    });
    if (res.recap) setRecap(res.recap);
    if (res.msgs.length && res.n <= 1 && !res.recap) toast(res.msgs[0], "bad");
  }

  const style: any = {
    "--team": team.colors.primary,
    "--team2": team.colors.secondary,
    "--team3": team.colors.accent,
    "--on-team": onTeamColor(team.colors.primary),
  };

  return (
    <div className="shell" style={style}>
      <ShaderBackdrop color={team.colors.primary} />
      <Stinger state={sting} emblem={emblem} />
      <aside className="side">
        <div className="livery" />
        <div className="side-team">
          <TeamLogo team={team} size={46} />
          <div>
            <div className="name">{team.name}</div>
            <div className="cat">{cat(team.tier).name}</div>
          </div>
        </div>
        <nav className="nav" aria-label="Seções" ref={navRef}>
          {ind && <span className="nav-ind" style={{ transform: `translateY(${ind.top}px)`, height: ind.h }} aria-hidden="true" />}
          {NAV.map((n) => (
            <button key={n.id} aria-current={screen === n.id ? "page" : undefined} onClick={() => go(n.id)}>
              {n.l}
              {n.id === "patrocinios" && offersBadge > 0 && <span className="badge">{offersBadge}</span>}
              {n.id === "pilotos" && team.driverIds.length < seatsFor(team.tier) && <span className="badge">{seatsFor(team.tier) - team.driverIds.length}</span>}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <span title="Estado do salvamento na nuvem">{saveState === "salvo" ? "Salvo na nuvem" : saveState === "salvando" ? "Salvando…" : "Falha ao salvar"}</span>
          <button className="btn small ghost" onClick={onLogout}>Sair</button>
        </div>
        <p className="credit"><a href="https://looneybits.itch.io/2d-race-cars" target="_blank" rel="noreferrer">Carros: looneybits</a> (2D Race Cars, CC0; <a href="https://looneybits.itch.io/2d-sport-cars" target="_blank" rel="noreferrer">2D Sport Cars</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, recoloridos)</p>
      </aside>

      <div className="main-col">
        <header className="top">
          <div className="date">
            <span key={world.week} className="datepulse">{weekLabel(world.week)}</span> {world.week >= 47 ? world.year : world.year}
            <small>Semana {world.week} · temporada {world.week >= 47 ? world.year + 1 : world.year}</small>
          </div>
          <span className={"phase " + (window ? "window" : world.phase === "season" ? "season" : "")}>{phaseLabel}</span>
          <div className="kv">
            Caixa
            <CashBox />
          </div>
          <div className="kv">
            Próxima etapa
            <b>{nr ? `${world.tracks.find((t) => t.id === nr.trackId)!.country} · ${weekLabel(nr.week)}` : "—"}</b>
          </div>
          <div className="spacer" />
          {raceIdx !== null ? (
            <button className="btn primary big pulse" onClick={() => openRace(raceIdx)}>Ir para o fim de semana</button>
          ) : (
            <>
              <button className="btn" onClick={() => advance(true)} disabled={block.length > 0} title="Avança semanas até a próxima corrida ou decisão">
                Avançar até o próximo evento
              </button>
              <button className="btn primary big" onClick={() => advance(false)}>Avançar semana</button>
            </>
          )}
        </header>
        <main className="main" key={screen}>
          <div className="page-enter">
          {screen === "painel" && <Dashboard onRace={() => openRace(raceIdx)} />}
          {screen === "pilotos" && <Drivers />}
          {screen === "mercado" && <Market />}
          {screen === "carro" && <Car />}
          {screen === "patrocinios" && <Sponsors />}
          {screen === "instalacoes" && <Facilities />}
          {screen === "academy" && <Academy />}
          {screen === "temporada" && <Season />}
          {screen === "financas" && <Finance />}
          {screen === "equipe" && <TeamScreen onReset={onReset} />}
          </div>
        </main>
      </div>

      {world.week === VOTE_WEEK && !world.rules.voted && (
        <Modal label="Votação do regulamento">
          <h2>Votação do regulamento {world.year}</h2>
          <p className="muted">As equipes votam uma mudança para a temporada. Seu voto vale 1,5; as outras nove equipes votam livremente.</p>
          <div className="stack" style={{ marginTop: 12 }}>
            {world.rules.proposals.map((p) => (
              <button
                key={p.id}
                className="pathcard"
                onClick={() => {
                  const r = act((w) => vote(w, p.id));
                  toast(`Aprovado: ${r.winner.name}`, r.winner.id === p.id ? "good" : "info");
                }}
              >
                <div className="n">{p.name}</div>
                <div className="muted" style={{ fontSize: 14 }}>{p.desc}</div>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {titles.length > 0 && <TitleCelebration items={titles} team={team} world={world} onClose={() => act((w) => { w.player.celebrations = (w.player.celebrations || []).filter((x) => x.kind !== "driverTitle" && x.kind !== "teamTitle"); })} />}
      {!titles.length && world.player.promotionOffer && (
        <Modal label="Convite de promoção">
          <h2>Subir para a {cat(world.player.promotionOffer).name} ou ficar mais um ano?</h2>
          <p className="muted" style={{ marginTop: 8 }}>
            O pódio no campeonato de equipes abriu a porta para a categoria de cima. Lá, patrocínios e premiações são maiores, mas
            salários, fornecedores e obras também custam mais. O carro perde cerca de 18% de rendimento relativo ao subir, e fornecedores que não atendem a nova categoria precisam ser trocados.
          </p>
          <p className="muted" style={{ marginTop: 8 }}>
            Ficar mais um ano na {cat(team.tier).name} é uma escolha válida: a equipe chega mais forte e o convite pode voltar na próxima temporada.
          </p>
          <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
            <button className="btn" onClick={() => act((w) => answerPromotion(w, false))}>Ficar mais um ano</button>
            <button className="btn primary" onClick={() => act((w) => answerPromotion(w, true))}>Subir de categoria</button>
          </div>
        </Modal>
      )}

      {!titles.length && !world.player.promotionOffer && world.player.familyOffer && (
        <Modal label="Convite de outra modalidade">
          <h2>Convite da {cat(world.player.familyOffer).name}</h2>
          <p className="muted" style={{ marginTop: 8 }}>
            {isEndurance(world.player.familyOffer)
              ? "Os organizadores do endurance querem a sua equipe. Um carro, três pilotos que se revezam e provas de várias horas com outras classes na pista. Contrate o terceiro piloto na janela."
              : "Uma vaga nos monopostos está aberta para a sua equipe. Dois carros, um piloto em cada, corridas curtas. O piloto de menor nível deixa a equipe em comum acordo."}
          </p>
          <p className="muted" style={{ marginTop: 8 }}>O carro perde cerca de 15% de rendimento na mudança, e fornecedores que não atendem a nova categoria precisam ser trocados.</p>
          <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
            <button className="btn" onClick={() => act((w) => answerFamily(w, false))}>Continuar onde estou</button>
            <button className="btn primary" onClick={() => act((w) => answerFamily(w, true))}>Aceitar e mudar</button>
          </div>
        </Modal>
      )}

      <WeekRecap recap={recap} onDone={() => setRecap(null)} />
      <TipLayer />
      {racing !== null && <RaceWeekend eventIndex={racing} onClose={() => setRacing(null)} />}
    </div>
  );
}
