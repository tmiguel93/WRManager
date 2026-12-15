"use client";
import { weekLabel } from "@/game/data";
import { useGame } from "../ctx";
import { Money } from "../ui";

function group(label: string) {
  if (label.startsWith("Patrocínio") || label.startsWith("Bônus ") && !label.includes(":") || label.startsWith("Meta")) return "Patrocínios";
  if (label.startsWith("Premiação")) return "Premiações";
  if (label.startsWith("Salários") || label.startsWith("Luvas") || label.startsWith("Bônus de") || label.startsWith("Bônus por") || label.startsWith("Multa") || label.startsWith("Rescisão")) return "Pilotos";
  if (label.startsWith("Fornecedores")) return "Fornecedores";
  if (label.startsWith("Projeto")) return "Desenvolvimento";
  if (label.startsWith("Obra") || label.startsWith("Operação")) return "Instalações e operação";
  if (label.startsWith("Academy")) return "Academy";
  return "Outros";
}

export default function Finance() {
  const { world } = useGame();
  const f = world.player.finance;
  const seasonYear = world.week >= 47 ? world.year + 1 : world.year;
  const thisSeason = f.filter((x) => (x.week >= 47 ? x.year + 1 : x.year) === seasonYear);
  const totals: Record<string, number> = {};
  for (const x of thisSeason) totals[group(x.label)] = (totals[group(x.label)] || 0) + x.amount;
  const net = thisSeason.reduce((a, x) => a + x.amount, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Finanças</h1>
          <p>Patrocínios entram em 13 parcelas por ano; salários, fornecedores e operação saem a cada quatro semanas.</p>
        </div>
        <div className="num" style={{ fontSize: 30 }}><Money v={world.player.money} /></div>
      </div>
      <div className="grid g-main">
        <section className="panel scroll">
          <h3>Lançamentos</h3>
          <table className="t">
            <thead><tr><th>Data</th><th>Descrição</th><th className="r">Valor</th></tr></thead>
            <tbody>
              {f.slice(0, 120).map((x, i) => (
                <tr key={i}>
                  <td className="num muted">{weekLabel(x.week)} {x.year}</td>
                  <td>{x.label}</td>
                  <td className="r"><Money v={x.amount} signed /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="panel" style={{ alignSelf: "start" }}>
          <h3>Temporada {seasonYear}</h3>
          <table className="t">
            <tbody>
              {Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                <tr key={k}><td>{k}</td><td className="r"><Money v={v} signed /></td></tr>
              ))}
              <tr><td><b>Saldo da temporada</b></td><td className="r"><Money v={net} signed /></td></tr>
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
