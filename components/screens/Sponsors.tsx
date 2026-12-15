"use client";
import { acceptSponsor, money, negotiateSponsor, objectiveText, sponsorSlots } from "@/game/market";
import { playerTeam, rngFor } from "@/game/season";
import { useGame } from "../ctx";
import { CarLivery } from "../Livery";
import { SponsorLogo } from "../ui";

export default function Sponsors() {
  const { world, act, toast } = useGame();
  const p = world.player;
  const team = playerTeam(world);
  const slots = sponsorSlots(world);
  const used = { principal: p.sponsors.filter((s) => s.slot === "principal").length, secundário: p.sponsors.filter((s) => s.slot === "secundário").length };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Patrocínios</h1>
          <p>
            Vagas: principal {used.principal}/{slots.principal} · secundários {used.secundário}/{slots.secundário}. Os valores crescem com a reputação da equipe e o setor Comercial. Novas ofertas chegam na virada do ano e quando o Comercial sobe de nível.
          </p>
        </div>
      </div>
      <div className="grid g-main">
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel">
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
                          <b>{s.name}</b> <span className="chip">{o.slot}</span>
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
            <CarLivery colors={team.colors} number={world.drivers[team.driverIds[0]]?.number ?? 1} width={110} />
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
