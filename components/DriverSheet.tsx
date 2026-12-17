"use client";
// Ficha completa do piloto: gráfico em losango (hexágono) dos atributos, números da carreira e contrato.
import { disciplineOf, ovr, SKILLS } from "@/game/generate";
import { money } from "@/game/market";
import { DISCIPLINE_LABEL, SKILL_DESC, SKILL_LABEL, TRAITS } from "@/game/data";
import { styleText } from "@/game/weekend";
import type { Driver, Team } from "@/game/types";
import { Modal } from "./ui";

export function Radar({ d, color, size = 260 }: { d: Driver; color: string; size?: number }) {
  const c = size / 2;
  const R = size / 2 - 42;
  const n = SKILLS.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v] as const;
  };
  const ring = (v: number) => SKILLS.map((_, i) => pt(i, v).join(",")).join(" ");
  const poly = SKILLS.map((k, i) => pt(i, Math.max(0.04, Math.min(1, d.skills[k] / 100))).join(",")).join(" ");
  return (
    <svg className="radar" viewBox={`0 0 ${size} ${size}`} width="100%" role="img" aria-label={`Atributos: ${SKILLS.map((k) => `${SKILL_LABEL[k]} ${Math.round(d.skills[k])}`).join(", ")}`}>
      {[0.2, 0.4, 0.6, 0.8, 1].map((v) => (
        <polygon key={v} points={ring(v)} className={"radar-ring" + (v === 1 ? " outer" : "")} />
      ))}
      {SKILLS.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} className="radar-axis" />;
      })}
      <polygon points={poly} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
      {SKILLS.map((k, i) => {
        const [x, y] = pt(i, Math.max(0.04, d.skills[k] / 100));
        return <circle key={k} cx={x} cy={y} r={3.5} fill={color} />;
      })}
      {SKILLS.map((k, i) => {
        const [x, y] = pt(i, 1.2);
        return (
          <text key={k} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="radar-label">
            <tspan x={x} dy="-0.45em">{SKILL_LABEL[k]}</tspan>
            <tspan x={x} dy="1.15em" className="radar-val">{Math.round(d.skills[k])}</tspan>
          </text>
        );
      })}
    </svg>
  );
}

export function DriverSheet({ d, team, onClose }: { d: Driver; team?: Team | null; onClose: () => void }) {
  const color = team?.colors.primary ?? "#4aa3ff";
  const s = d.stats;
  const k = d.contract;
  return (
    <Modal label={`Ficha de ${d.first} ${d.last}`} onClose={onClose} wide>
      <div className="sheet" style={{ ["--c1" as any]: color }}>
        <header className="sheet-head">
          <div>
            <div className="muted">{d.nat} · {d.age} anos · #{d.number}{team ? ` · ${team.name}` : " · sem equipe"}</div>
            <h2>{d.first} {d.last}</h2>
          </div>
          <div className="sheet-ovr num">{ovr(d)}<small>geral</small></div>
          <button className="btn ghost" onClick={onClose}>Fechar</button>
        </header>
        <div className="sheet-body">
          <div className="sheet-radar">
            <Radar d={d} color={color} />
            <p className="dim" style={{ fontSize: 13, textAlign: "center" }}>Potencial {d.scoutLo === d.scoutHi ? d.scoutLo : `${d.scoutLo}–${d.scoutHi}`} · {DISCIPLINE_LABEL[disciplineOf(d)]}</p>
          </div>
          <div className="stack" style={{ gap: 14 }}>
            <section>
              <h3>Atributos</h3>
              <ul className="sheet-skills">
                {SKILLS.map((sk) => (
                  <li key={sk}>
                    <span>{SKILL_LABEL[sk]}</span>
                    <i><b style={{ width: `${Math.round(d.skills[sk])}%` }} /></i>
                    <b className="num">{Math.round(d.skills[sk])}</b>
                    <small className="dim">{SKILL_DESC[sk]}</small>
                  </li>
                ))}
              </ul>
            </section>
            <section className="sheet-grid">
              <div><span className="dim">Moral</span><b className="num">{d.morale}</b></div>
              <div><span className="dim">Reputação</span><b className="num">{d.reputation}</b></div>
              <div><span className="dim">Corridas</span><b className="num">{s.races}</b></div>
              <div><span className="dim">Vitórias</span><b className="num">{s.wins}</b></div>
              <div><span className="dim">Pódios</span><b className="num">{s.podiums}</b></div>
              <div><span className="dim">Poles</span><b className="num">{s.poles}</b></div>
              <div><span className="dim">Pontos</span><b className="num">{Math.round(s.points)}</b></div>
              <div><span className="dim">Títulos</span><b className="num">{s.titles}</b></div>
              <div><span className="dim">Vitórias na chuva</span><b className="num">{s.wetWins}</b></div>
              <div><span className="dim">Temporada</span><b className="num">{d.season.points} pts</b></div>
              <div><span className="dim">Vitórias no ano</span><b className="num">{d.season.wins}</b></div>
              <div><span className="dim">Melhor no ano</span><b className="num">{d.season.best ? `${d.season.best}º` : "—"}</b></div>
            </section>
            <section>
              <h3>Acerto</h3>
              <p style={{ margin: "4px 0" }}>{styleText(d)}</p>
              <p className="dim" style={{ fontSize: 13, margin: 0 }}>
                {d.skills.feedback >= 78 ? "Feedback excelente: nos treinos diz exatamente o que o carro precisa." : d.skills.feedback >= 60 ? "Feedback bom: costuma acertar o que falta no carro." : "Pouco feedback: nos treinos pode pedir a mudança errada."}
              </p>
            </section>
            {d.traits.length > 0 && (
              <section>
                <h3>Características</h3>
                <ul className="sheet-traits">
                  {d.traits.map((t) => (
                    <li key={t}><b>{t}</b> <span className="dim">{TRAITS[t]}</span></li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3>Contrato</h3>
              {k ? (
                <p style={{ margin: 0 }}>
                  {money(k.salary)} por temporada até {k.untilYear} · {k.status === "num1" ? "1º piloto" : k.status === "num2" ? "2º piloto" : "status igual"} · multa {money(k.releaseClause)}
                  {k.pays ? ` · paga ${money(k.pays)} por corrida` : ""}
                </p>
              ) : (
                <p className="dim" style={{ margin: 0 }}>{d.academy ? "Na academia de pilotos." : "Livre no mercado."}</p>
              )}
              {d.injury && <p className="bad" style={{ margin: "4px 0 0" }}>Lesionado: {d.injury.what}, {d.injury.weeksLeft} semana{d.injury.weeksLeft > 1 ? "s" : ""} fora.</p>}
            </section>
          </div>
        </div>
      </div>
    </Modal>
  );
}
