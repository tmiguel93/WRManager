"use client";
import { useState } from "react";
import { acceptSponsor, breakSponsorDeal, sponsorBreakFee, freeSponsorSlots, money, negotiateSponsor, objectiveText, sponsorAskChance, sponsorSlots, takeSponsorCounter } from "@/game/market";
import type { SponsorDeal, SponsorOffer } from "@/game/types";
import { playerTeam, rngFor } from "@/game/season";
import { useGame } from "../ctx";
import { CarSprite } from "../CarSprite";
import { Seg, SponsorLogo } from "../ui";

type OfferFilter = "todas" | "principal" | "secundário" | "cabem";

export default function Sponsors() {
  const { world, act, toast } = useGame();
  const p = world.player;
  const team = playerTeam(world);
  const slots = sponsorSlots(world);
  const used = { principal: p.sponsors.filter((s) => s.slot === "principal").length, secundário: p.sponsors.filter((s) => s.slot === "secundário").length };
  const free = freeSponsorSlots(world);
  const lvl = p.facilities.commercial.level;
  // nível do Comercial que libera cada vaga secundária (2ª no nível 1, 3ª no 3, 4ª, 5ª e 6ª no 5)
  const SEC_UNLOCK = [0, 1, 3, 5, 5, 5];
  const secTotal = SEC_UNLOCK.length;
  const fits = (slot: "principal" | "secundário") => p.sponsorOffers.filter((o) => o.slot === slot).length;
  const [filter, setFilter] = useState<OfferFilter>("todas");
  const goOffers = (slot?: "principal" | "secundário") => {
    if (slot) setFilter(slot);
    document.getElementById("ofertas")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const fitsSlot = (o: SponsorOffer) => used[o.slot] < slots[o.slot];
  const shown = p.sponsorOffers
    .filter((o) => (filter === "todas" ? true : filter === "cabem" ? fitsSlot(o) : o.slot === filter))
    .sort((a, b) => Number(fitsSlot(b)) - Number(fitsSlot(a)) || b.base - a.base);
  const count = (f: OfferFilter) => p.sponsorOffers.filter((o) => (f === "todas" ? true : f === "cabem" ? fitsSlot(o) : o.slot === f)).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Patrocínios</h1>
          <p>
            Os valores crescem com a reputação da equipe e o setor Comercial. Novas ofertas chegam na virada do ano, quando o Comercial sobe de nível e quando há vaga livre no carro.
          </p>
        </div>
      </div>
      <section className="panel slotboard" aria-label="Vagas de patrocínio no carro">
        <div className="row between wrap">
          <h3 style={{ margin: 0 }}>Vagas no carro</h3>
          <span className={free.principal + free.secundário > 0 ? "good" : "muted"}>
            {free.principal + free.secundário > 0 ? `${free.principal + free.secundário} vaga${free.principal + free.secundário > 1 ? "s" : ""} livre${free.principal + free.secundário > 1 ? "s" : ""}` : "Todas as vagas ocupadas"} · Comercial nível {lvl}
          </span>
        </div>
        <div className="slotgrid">
          {Array.from({ length: slots.principal }).map((_, i) => {
            const d = p.sponsors.filter((s) => s.slot === "principal")[i];
            const s = d && world.sponsors.find((x) => x.id === d.sponsorId)!;
            return s ? (
              <div key={"p" + i} className="slot main filled"><span className="slot-kind">Principal</span><SponsorLogo s={s} size={36} /><b>{s.name}</b><span className="num">{money(d.base)}</span></div>
            ) : (
              <button key={"p" + i} className="slot main open" onClick={() => goOffers("principal")}><span className="slot-kind">Principal</span><b>Vaga livre</b><span>{fits("principal") ? `${fits("principal")} oferta${fits("principal") > 1 ? "s" : ""} cabe${fits("principal") > 1 ? "m" : ""} aqui` : "sem oferta agora"}</span></button>
            );
          })}
          {Array.from({ length: secTotal }).map((_, i) => {
            const d = p.sponsors.filter((s) => s.slot === "secundário")[i];
            const s = d && world.sponsors.find((x) => x.id === d.sponsorId)!;
            if (i >= slots.secundário)
              return (
                <div key={"s" + i} className={"slot locked" + (i >= 4 ? " bonus" : "")} title={`Libera no Comercial nível ${SEC_UNLOCK[i]}`}>
                  <span className="slot-kind">Secundário</span>
                  <b>Bloqueada</b>
                  <span>{i >= 4 ? "Vaga extra do " : ""}Comercial nível {SEC_UNLOCK[i]}</span>
                </div>
              );
            return s ? (
              <div key={"s" + i} className="slot filled"><span className="slot-kind">Secundário</span><SponsorLogo s={s} size={30} /><b>{s.name}</b><span className="num">{money(d.base)}</span></div>
            ) : (
              <button key={"s" + i} className="slot open" onClick={() => goOffers("secundário")}><span className="slot-kind">Secundário</span><b>Vaga livre</b><span>{fits("secundário") ? `${fits("secundário")} oferta${fits("secundário") > 1 ? "s" : ""} na mesa` : "sem oferta agora"}</span></button>
            );
          })}
        </div>
      </section>
      <div className="grid g-main">
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel" id="ofertas">
            <div className="row between wrap" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Ofertas na mesa</h3>
              <Seg
                label="Filtrar ofertas"
                value={filter}
                onChange={setFilter}
                options={[
                  { v: "todas", l: `Todas (${count("todas")})` },
                  { v: "principal", l: `Principal (${count("principal")})` },
                  { v: "secundário", l: `Secundário (${count("secundário")})` },
                  { v: "cabem", l: `Cabem numa vaga (${count("cabem")})` },
                ]}
              />
            </div>
            {p.sponsorOffers.length === 0 && <p className="muted">Nenhuma oferta aberta agora. Vagas livres atraem propostas todo mês.</p>}
            {p.sponsorOffers.length > 0 && shown.length === 0 && <p className="muted">Nenhuma oferta com esse filtro.</p>}
            <div className="stack">
              {shown.map((o) => (
                <OfferCard key={o.id} o={o} full={!fitsSlot(o)} />
              ))}
            </div>
          </section>
        </div>
        <div className="stack" style={{ gap: 16, alignContent: "start" }}>
          <section className="panel">
            <h3>Contratos ativos</h3>
            {p.sponsors.length === 0 && <p className="muted">Nenhum patrocinador ainda.</p>}
            <div className="stack">
              {p.sponsors.map((d) => <ActiveDeal key={d.sponsorId} d={d} />)}
            </div>
          </section>
          <section className="panel" style={{ display: "grid", placeItems: "center", gap: 10 }}>
            <CarSprite colors={team.colors} tier={team.tier} seed={team.id} width={96} />
            <div className="row wrap" style={{ justifyContent: "center" }}>
              {p.sponsors.map((d) => {
                const s = world.sponsors.find((x) => x.id === d.sponsorId)!;
                return <SponsorLogo key={s.id} s={s} size={30} />;
              })}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function OfferCard({ o, full }: { o: SponsorOffer; full: boolean }) {
  const { world, act, toast } = useGame();
  const s = world.sponsors.find((x) => x.id === o.sponsorId)!;
  const [pct, setPct] = useState(10);
  const chance = sponsorAskChance(world, o.id, pct / 100);
  const newBase = Math.round(o.base * (1 + pct / 100));
  const risk = chance >= 0.7 ? "good" : chance >= 0.4 ? "warn" : "bad";
  return (
    <div className="panel offer" style={{ background: "var(--asphalt)" }}>
      <div className="row between wrap">
        <div className="row">
          <SponsorLogo s={s} size={48} />
          <div>
            <b>{s.name}</b> <span className="chip">{o.slot}</span> <span className={"chip " + (full ? "bad" : "good")}>{full ? "sem vaga livre" : "cabe numa vaga livre"}</span>
            <div className="muted" style={{ fontSize: 13 }}>
              {s.industry} · contrato até {o.untilYear} · <span data-tip="Se a equipe passar esse número de corridas seguidas sem cumprir nenhuma meta, o patrocinador pode romper.">tolera {o.tolerance ?? 5} corridas sem meta</span> · <span data-tip="Cada pedido recusado gasta paciência. Sem paciência, eles retiram a oferta.">paciência {"●".repeat(Math.max(0, o.patience))}</span> · <span className={(o.weeksLeft ?? 6) <= 2 ? "bad" : ""}>vence em {o.weeksLeft ?? 6} semana{(o.weeksLeft ?? 6) === 1 ? "" : "s"}</span>
              {o.asked ? <> · já subiu {o.asked}%</> : null}
            </div>
          </div>
        </div>
        <div className="num" style={{ fontSize: 22 }}>{money(o.base)}<span className="muted" style={{ fontSize: 13 }}> /temporada</span></div>
      </div>
      <ul style={{ margin: "8px 0", paddingLeft: 18, fontSize: 14 }}>
        {o.objectives.map((ob, i) => <li key={i}>{objectiveText(ob)}: <b className="num">+{money(ob.bonus)}</b></li>)}
      </ul>
      <div className="askrow">
        <label>
          <span>Pedir aumento de <b className="num">{pct}%</b></span>
          <input type="range" min={1} max={40} value={pct} onChange={(e) => setPct(Number(e.target.value))} aria-label="Porcentagem de aumento a pedir" />
        </label>
        <div className="askinfo">
          <span>Novo valor <b className="num">{money(newBase)}</b></span>
          <span className={"chance " + risk} data-tip="Estimativa: cresce com a reputação da equipe e cai com o prestígio da marca e com pedidos já aceitos.">chance ~{Math.round(chance * 100)}%</span>
        </div>
        <button className="btn small" onClick={() => { const r = act((w) => negotiateSponsor(w, o.id, pct / 100, rngFor(w, pct + o.patience * 7 + o.base))); toast(r.message, r.ok ? "good" : "bad"); }}>
          Pedir +{pct}%
        </button>
        {o.counterPct ? (
          <button className="btn small" onClick={() => { const m = act((w) => takeSponsorCounter(w, o.id)); if (m) toast(m, "good"); }}>
            Aceitar meio-termo +{o.counterPct}%
          </button>
        ) : null}
        <span style={{ flex: 1 }} />
        <span data-tip={full ? "Sem vaga para esse tipo de patrocinador. Encerre um contrato ou suba o Comercial." : undefined}>
          <button className="btn small primary" disabled={full} onClick={() => { const err = act((w) => acceptSponsor(w, o.id)); toast(err || `Contrato com ${s.name} assinado.`, err ? "bad" : "good"); }}>
            Assinar
          </button>
        </span>
      </div>
    </div>
  );
}

function ActiveDeal({ d }: { d: SponsorDeal }) {
  const { world, act, toast } = useGame();
  const [confirm, setConfirm] = useState(false);
  const s = world.sponsors.find((x) => x.id === d.sponsorId)!;
  const tol = d.tolerance ?? 5;
  const miss = d.misses ?? 0;
  const fee = sponsorBreakFee(d);
  const state = miss === 0 ? "good" : miss >= tol - 1 ? "bad" : "warn";
  return (
    <div className="row deal" style={{ alignItems: "flex-start" }}>
      <SponsorLogo s={s} size={40} />
      <div style={{ fontSize: 14, flex: 1, minWidth: 0 }}>
        <div className="row between"><b>{s.name}</b><span className="num">{money(d.base)}</span></div>
        <div className="muted">{d.slot} · até {d.untilYear} · recebido {money((d.paid || 0) + (d.earned || 0))}</div>
        <div className="dim" style={{ fontSize: 13 }}>{d.objectives.map(objectiveText).join(" · ")}</div>
        <div className={"patience " + state} data-tip="Conta as corridas seguidas sem cumprir nenhuma meta. Cumprir uma meta zera a contagem.">
          <span className="pips" aria-hidden="true">{Array.from({ length: tol }, (_, i) => <i key={i} className={i < miss ? "on" : ""} />)}</span>
          {miss === 0 ? "Satisfeito com os resultados" : `${miss} de ${tol} corridas sem cumprir meta${miss >= tol ? ": pode romper a qualquer momento" : ""}`}
        </div>
        <div className="row" style={{ gap: 6, marginTop: 6 }}>
          {!confirm ? (
            <button className="btn small ghost" onClick={() => setConfirm(true)}>Romper contrato</button>
          ) : (
            <>
              <span style={{ fontSize: 13 }}>Multa de <b className="num">{money(fee)}</b> (40% do que já foi liberado). Não dá para desfazer.</span>
              <button className="btn small danger" onClick={() => { const r = act((w) => breakSponsorDeal(w, d.sponsorId)); toast(r.message, r.ok ? "info" : "bad"); setConfirm(false); }}>Confirmar rompimento</button>
              <button className="btn small ghost" onClick={() => setConfirm(false)}>Cancelar</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
