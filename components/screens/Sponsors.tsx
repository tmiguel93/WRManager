"use client";
import { acceptSponsor, freeSponsorSlots, money, negotiateSponsor, objectiveText, sponsorSlots } from "@/game/market";
import { playerTeam, rngFor } from "@/game/season";
import { useGame } from "../ctx";
import { CarSprite } from "../CarSprite";
import { SponsorLogo } from "../ui";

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
  const goOffers = () => document.getElementById("ofertas")?.scrollIntoView({ behavior: "smooth", block: "start" });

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
              <button key={"p" + i} className="slot main open" onClick={goOffers}><span className="slot-kind">Principal</span><b>Vaga livre</b><span>{fits("principal") ? `${fits("principal")} oferta${fits("principal") > 1 ? "s" : ""} cabe${fits("principal") > 1 ? "m" : ""} aqui` : "sem oferta agora"}</span></button>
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
              <button key={"s" + i} className="slot open" onClick={goOffers}><span className="slot-kind">Secundário</span><b>Vaga livre</b><span>{fits("secundário") ? `${fits("secundário")} oferta${fits("secundário") > 1 ? "s" : ""} na mesa` : "sem oferta agora"}</span></button>
            );
          })}
        </div>
      </section>
      <div className="grid g-main">
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel" id="ofertas">
            <h3>Ofertas na mesa</h3>
            {p.sponsorOffers.length === 0 && <p className="muted">Nenhuma oferta aberta agora.</p>}
            <div className="stack">
              {p.sponsorOffers.map((o) => {
                const s = world.sponsors.find((x) => x.id === o.sponsorId)!;
                const full = used[o.slot] >= slots[o.slot];
                return (
                  <div key={o.id} className="panel" style={{ background: "var(--asphalt)" }}>
                    <div className="row between wrap">
                      <div className="row">
                        <SponsorLogo s={s} size={48} />
                        <div>
                          <b>{s.name}</b> <span className="chip">{o.slot}</span> <span className={"chip " + (full ? "bad" : "good")}>{full ? "sem vaga livre" : "cabe numa vaga livre"}</span>
                          <div className="muted" style={{ fontSize: 13 }}>{s.industry} · contrato até {o.untilYear} · paciência {"●".repeat(o.patience)}</div>
                        </div>
                      </div>
                      <div className="num" style={{ fontSize: 22 }}>{money(o.base)}<span className="muted" style={{ fontSize: 13 }}> /temporada</span></div>
                    </div>
                    <ul style={{ margin: "8px 0", paddingLeft: 18, fontSize: 14 }}>
                      {o.objectives.map((ob, i) => <li key={i}>{objectiveText(ob)}: <b className="num">+{money(ob.bonus)}</b></li>)}
                    </ul>
                    <div className="row wrap">
                      {[0.05, 0.1, 0.2].map((pct) => (
                        <button key={pct} className="btn small" onClick={() => { const r = act((w) => negotiateSponsor(w, o.id, pct, rngFor(w, Math.round(pct * 100) + o.patience * 7 + o.base))); toast(r.message, r.ok ? "good" : "bad"); }}>
                          Pedir +{Math.round(pct * 100)}%
                        </button>
                      ))}
                      <span style={{ flex: 1 }} />
                      <button className="btn small primary" disabled={full} title={full ? "Sem vaga para esse tipo de patrocinador" : ""} onClick={() => { const err = act((w) => acceptSponsor(w, o.id)); toast(err || `Contrato com ${s.name} assinado.`, err ? "bad" : "good"); }}>
                        Assinar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
        <div className="stack" style={{ gap: 16, alignContent: "start" }}>
          <section className="panel">
            <h3>Contratos ativos</h3>
            {p.sponsors.length === 0 && <p className="muted">Nenhum patrocinador ainda.</p>}
            <div className="stack">
              {p.sponsors.map((d) => {
                const s = world.sponsors.find((x) => x.id === d.sponsorId)!;
                return (
                  <div key={d.sponsorId} className="row" style={{ alignItems: "flex-start" }}>
                    <SponsorLogo s={s} size={40} />
                    <div style={{ fontSize: 14, flex: 1 }}>
                      <div className="row between"><b>{s.name}</b><span className="num">{money(d.base)}</span></div>
                      <div className="muted">{d.slot} · até {d.untilYear} · bônus já recebidos {money(d.earned)}</div>
                      <div className="dim" style={{ fontSize: 13 }}>{d.objectives.map(objectiveText).join(" · ")}</div>
                    </div>
                  </div>
                );
              })}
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
