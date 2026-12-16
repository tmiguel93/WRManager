"use client";
import { useMemo, useState } from "react";
import { ovr } from "@/game/generate";
import { canNegotiate, driverDemand, money, negotiate, wantsNum1, type Offer, type OfferResult } from "@/game/market";
import { playerTeam } from "@/game/season";
import type { Driver } from "@/game/types";
import { useGame } from "./ctx";
import { DriverCard } from "./DriverCard";
import { Modal, Money, Seg } from "./ui";
import { MAX_PAY_RESERVES, payFee, payReserves, signPayDriver } from "@/game/paydrivers";
import { seatsFor } from "@/game/data";

function Slider({ label, value, min, max, step, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; hint?: string }) {
  return (
    <div className="field">
      <label className="row between">
        <span>{label}</span>
        <span className="num" style={{ color: "var(--paper)", fontSize: 16 }}>{money(value)}</span>
      </label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      {hint && <span className="dim" style={{ fontSize: 12 }}>{hint}</span>}
    </div>
  );
}

export function potentialRange(world: ReturnType<typeof useGame>["world"], d: Driver) {
  if (d.academy) return [d.scoutLo, d.scoutHi] as const;
  const width = Math.max(4, 30 - world.player.facilities.scouting.level * 4);
  let h = 0;
  for (const ch of d.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const o = ovr(d);
  const lo = Math.max(o, d.potential - (h % (width + 1)));
  return [lo, Math.min(99, lo + width)] as const;
}

export default function Negotiation({ driver, onClose }: { driver: Driver; onClose: () => void }) {
  const { world, act, toast } = useGame();
  const team = playerTeam(world);
  const d = world.drivers[driver.id];
  const demand = useMemo(() => driverDemand(world, d, team), [world, d, team]);
  const step = Math.max(1, Math.round(demand / 40));
  const renewing = d.teamId === team.id;
  const [offer, setOffer] = useState<Offer>({
    salary: Math.round(demand * 0.9),
    years: d.age <= 23 ? 2 : d.age >= 33 ? 1 : 2,
    signingBonus: 0,
    winBonus: 0,
    podiumBonus: 0,
    pointsBonus: 0,
    releaseClause: Math.round(demand * 3),
    status: wantsNum1(d, team) && !team.driverIds.some((id) => id !== driver.id && world.drivers[id]?.contract?.status === "num1") ? "num1" : "equal",
    untilYear: 0,
  });
  const [result, setResult] = useState<OfferResult | null>(null);
  const otherNum1 = team.driverIds.some((id) => id !== d.id && world.drivers[id]?.contract?.status === "num1");
  const blocked = canNegotiate(world, d, team);
  const fromRival = d.teamId && d.teamId !== team.id ? world.teams[d.teamId] : null;
  const totalUpfront = offer.signingBonus + (fromRival && d.contract ? d.contract.releaseClause : 0);
  const set = (k: keyof Offer) => (v: any) => setOffer((o) => ({ ...o, [k]: v }));
  const [lo, hi] = potentialRange(world, d);
  const expect = [Math.round(demand * 0.85), Math.round(demand * 1.2)];

  function submit(o: Offer) {
    if (world.player.money < totalUpfront) {
      toast("Caixa insuficiente para luvas e multa.", "bad");
      return;
    }
    const r = act((w) => negotiate(w, w.drivers[d.id], w.teams[team.id], o));
    setResult(r);
    if (r.result === "accept") {
      toast(r.message, "good");
      onClose();
    }
  }

  return (
    <Modal label={`Negociação com ${d.first} ${d.last}`} onClose={onClose} wide>
      <div className="modal-head">
        <div>
          <h2>{renewing ? "Renovação" : "Proposta"}: {d.first} {d.last}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {fromRival ? `Contrato com ${fromRival.name} até ${d.contract?.untilYear}. Multa rescisória de ${money(d.contract!.releaseClause)} paga na assinatura.` : renewing ? `Contrato atual até ${d.contract?.untilYear}.` : "Agente livre."}
            {" "}Tentativas restantes nesta janela: {d.negotiationsLeft ?? 3}.
          </p>
        </div>
        <button className="btn ghost" onClick={onClose} aria-label="Fechar">Fechar</button>
      </div>
      <div className="row" style={{ alignItems: "flex-start", gap: 22, flexWrap: "wrap" }}>
        <div className="stack">
          <DriverCard d={{ ...d, scoutLo: lo, scoutHi: hi }} team={d.teamId ? world.teams[d.teamId] : null} />
          <div className="panel" style={{ width: 196, fontSize: 13 }}>
            <div className="muted">Expectativa de ganhos</div>
            <div className="num" style={{ fontSize: 17 }}>{money(expect[0])} a {money(expect[1])}</div>
            <div className="muted" style={{ marginTop: 6 }}>Por temporada, somando salário, luvas diluídas e bônus prováveis.</div>
            {wantsNum1(d, team) && <div className="warn" style={{ marginTop: 6 }}>Quer ser primeiro piloto.</div>}
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 300 }}>
          {(d.wealth ?? 0) > 0 && !d.teamId && <PayDriverPanel d={d} onDone={onClose} />}
          {blocked && <div className="notice" style={{ marginBottom: 12 }}>{blocked}</div>}
          <Slider label="Salário por temporada" value={offer.salary} min={Math.round(demand * 0.4)} max={Math.round(demand * 2.2)} step={step} onChange={set("salary")} />
          <Slider label="Luvas (pagas na assinatura)" value={offer.signingBonus} min={0} max={Math.round(demand * 2)} step={step} onChange={set("signingBonus")} hint="Pesa bastante na decisão e sai do caixa na hora." />
          <div className="grid g3">
            <Slider label="Bônus por vitória" value={offer.winBonus} min={0} max={Math.round(demand * 0.3)} step={Math.max(1, Math.round(step / 4))} onChange={set("winBonus")} />
            <Slider label="Bônus por pódio" value={offer.podiumBonus} min={0} max={Math.round(demand * 0.15)} step={Math.max(1, Math.round(step / 6))} onChange={set("podiumBonus")} />
            <Slider label="Bônus por ponto" value={offer.pointsBonus} min={0} max={Math.max(2, Math.round(demand * 0.02))} step={Math.max(0.5, Math.round(step / 20))} onChange={set("pointsBonus")} />
          </div>
          <Slider label="Multa rescisória" value={offer.releaseClause} min={Math.round(demand * 0.5)} max={Math.round(demand * 8)} step={step} onChange={set("releaseClause")} hint="Valor que outra equipe paga para levá-lo. Multa alta protege você, mas o piloto prefere baixa." />
          <div className="row wrap" style={{ gap: 18, marginBottom: 14 }}>
            <div className="field" style={{ margin: 0 }}>
              <label>Duração</label>
              <Seg label="Duração" value={String(offer.years) as any} options={[1, 2, 3, 4].map((y) => ({ v: String(y), l: `${y} ${y > 1 ? "anos" : "ano"}` }))} onChange={(v) => set("years")(Number(v))} />
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label>Status na equipe</label>
              <Seg label="Status" value={offer.status} options={[...(otherNum1 ? [] : [{ v: "num1" as const, l: "1º piloto" }]), { v: "equal" as const, l: "Igualdade" }, { v: "num2" as const, l: "2º piloto" }]} onChange={set("status")} />
            </div>
          </div>
          {result && result.result !== "accept" && (
            <div className={"negres " + result.result} role="status">
              <div className="row between wrap" style={{ gap: 8 }}>
                <b>{result.result === "counter" ? "Contraproposta" : result.result === "walkaway" ? "Ele encerrou as conversas" : "Proposta recusada"}</b>
                <span className="negmeter" title="Quanto da expectativa dele a proposta cobre">
                  <i style={{ width: `${Math.min(100, Math.round(result.score * 100))}%` }} />
                  <span>{Math.round(result.score * 100)}% do que ele acha justo</span>
                </span>
              </div>
              <p style={{ margin: "6px 0" }}>{result.message}</p>
              {result.reasons && result.reasons.length > 0 && (
                <ul className="negreasons">
                  {result.reasons.map((r, i) => (
                    <li key={i} className={r.tone}>
                      <span aria-hidden="true">{r.tone === "good" ? "✓" : r.tone === "bad" ? "✗" : "·"}</span> {r.text}
                    </li>
                  ))}
                </ul>
              )}
              {result.counters && result.counters.length > 0 && (
                <div className="counters">
                  {result.counters.map((c, i) => {
                    const up = c.offer.signingBonus + (fromRival && d.contract ? d.contract.releaseClause : 0);
                    const noCash = world.player.money < up;
                    const num1Clash = otherNum1 && c.offer.status === "num1";
                    return (
                      <div key={i} className="counter">
                        <b>{c.label}</b>
                        <span className="dim" style={{ fontSize: 13 }}>{c.why}</span>
                        <span className="dim" style={{ fontSize: 12 }}>
                          {c.offer.years} {c.offer.years > 1 ? "anos" : "ano"} · salário {money(c.offer.salary)} · luvas {money(c.offer.signingBonus)} · {c.offer.status === "num1" ? "1º piloto" : c.offer.status === "num2" ? "2º piloto" : "igualdade"}
                        </span>
                        <button className="btn small primary" disabled={!!blocked || noCash || num1Clash} title={noCash ? "Caixa insuficiente para as luvas" : num1Clash ? "Sua equipe já tem um 1º piloto" : "Ele já topou: assina na hora"} onClick={() => { setOffer(c.offer); submit(c.offer); }}>
                          Aceitar esta
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <div className="row between wrap">
            <div className="muted" style={{ fontSize: 14 }}>
              Sai do caixa agora: <Money v={-totalUpfront} />
            </div>
            <div className="row">
              <button className="btn primary" disabled={!!blocked} onClick={() => submit(offer)}>Enviar proposta</button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Piloto pagante: contrata direto, sem salário. Ele paga por corrida disputada. */
function PayDriverPanel({ d, onDone }: { d: Driver; onDone: () => void }) {
  const { world, act, toast } = useGame();
  const team = playerTeam(world);
  const fee = payFee(d, team.tier);
  const left = world.calendar.filter((e) => !e.done).length || world.calendar.length;
  const seatFree = team.driverIds.length < seatsFor(team.tier);
  const resFull = payReserves(world, team).length >= MAX_PAY_RESERVES;
  const sign = (role: "titular" | "reserva") => {
    const err = act((w) => signPayDriver(w, w.drivers[d.id], w.teams[team.id], role));
    toast(err || `${d.last} assinou como ${role === "titular" ? "titular" : "reserva"} pagante.`, err ? "bad" : "good");
    if (!err) onDone();
  };
  return (
    <div className="panel paypanel">
      <b>Piloto pagante</b>
      <p className="muted" style={{ margin: "4px 0 8px", fontSize: 14 }}>
        Não recebe salário: paga <b className="num">{money(fee)}</b> à equipe por corrida que disputar (cerca de {money(fee * left)} nas {left} corridas restantes). O valor cresce conforme a categoria sobe.
      </p>
      <div className="row wrap" style={{ gap: 8 }}>
        <span data-tip={seatFree ? undefined : "Sem vaga de titular agora."}>
          <button className="btn primary" disabled={!seatFree} onClick={() => sign("titular")}>Contratar como titular</button>
        </span>
        <span data-tip={resFull ? `Limite de ${MAX_PAY_RESERVES} reservas pagantes.` : "Fica no banco. Antes de cada corrida você decide se ele entra no lugar de um titular (nunca do 1º piloto)."}>
          <button className="btn" disabled={resFull} onClick={() => sign("reserva")}>Contratar como reserva pagante</button>
        </span>
      </div>
    </div>
  );
}
