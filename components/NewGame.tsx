"use client";
import { useMemo, useState } from "react";
import { cat, PALETTE, PATHS } from "@/game/data";
import { Logo } from "@/game/logo";
import type { LogoSpec, World } from "@/game/types";
import { Suit } from "./Livery";
import { CarSprite } from "./CarSprite";
import { EmblemEditorModal } from "./EmblemEditor";
import { emblemSvg, TEMPLATES, type EmblemLayer } from "@/game/emblem";

const SHAPES: { v: LogoSpec["shape"]; l: string }[] = [
  { v: "shield", l: "Escudo" },
  { v: "circle", l: "Círculo" },
  { v: "chevron", l: "Divisa" },
  { v: "diamond", l: "Losango" },
  { v: "hex", l: "Hexágono" },
  { v: "wing", l: "Asa" },
  { v: "bolt", l: "Placa" },
  { v: "stripe", l: "Selo" },
];
const EXTRA = ["#FFFFFF", "#14181F", "#C0C7D1", "#FFD60A"];
const NATS = ["BRA", "ARG", "POR", "URU", "COL", "MEX", "ITA", "GBR", "FRA", "GER", "ESP", "USA", "JPN"];

function ColorPick({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="swatches">
        {[...PALETTE.slice(0, 18), ...EXTRA].map((c) => (
          <button key={c} type="button" style={{ background: c }} aria-pressed={value.toLowerCase() === c.toLowerCase()} aria-label={c} onClick={() => onChange(c)} />
        ))}
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: cor personalizada`} style={{ width: 34, height: 28, background: "none", border: 0, padding: 0 }} />
      </div>
    </div>
  );
}

export default function NewGame({ manager, onCreate }: { manager: string; onCreate: (w: World, version: number) => void }) {
  const [mgr, setMgr] = useState(manager);
  const [name, setName] = useState("Equipe Carcará");
  const [short, setShort] = useState("CRC");
  const [colors, setColors] = useState({ primary: "#0B6E4F", secondary: "#FFD60A", accent: "#14181F" });
  const [shape, setShape] = useState<LogoSpec["shape"]>("shield");
  const [nat, setNat] = useState("BRA");
  const [pathId, setPathId] = useState("estrategista");
  const [family, setFamily] = useState<"formula" | "endurance">("formula");
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 30));
  const [custom, setCustom] = useState<EmblemLayer[] | null>(null);
  const [tplId, setTplId] = useState(TEMPLATES[0].id);
  const [editing, setEditing] = useState(false);
  const pal = { p: colors.primary, s: colors.secondary, a: colors.accent };
  const layers = custom ?? TEMPLATES.find((t) => t.id === tplId)!.make(pal, short || "?");
  const logo = useMemo(() => ({ shape, seed, mono: short || "?", layers }), [shape, seed, short, layers]);
  const valid = mgr.trim().length >= 2 && name.trim().length >= 3 && short.trim().length >= 2;

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function create() {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/newgame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manager: mgr.trim(), teamName: name.trim(), short: short.trim(), colors, shape, pathId, nat, family, logoSeed: seed, layers }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.save) throw new Error(j?.error || "Não foi possível criar o jogo. Tente de novo.");
      onCreate(j.save, Number(j.version) || 0);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="main" style={{ margin: "0 auto", ["--team" as any]: colors.primary, ["--team2" as any]: colors.secondary, ["--team3" as any]: colors.accent }}>
      <div className="page-head">
        <div>
          <h1>Nova equipe</h1>
          <p>Você começa na {cat(family === "endurance" ? 20 : 10).name}, sem pilotos e sem contratos. A janela de dezembro e janeiro é para montar tudo antes da primeira etapa.</p>
        </div>
      </div>
      <div className="grid g-main">
        <div className="stack" style={{ gap: 16 }}>
          <section className="panel">
            <h3>Identidade</h3>
            <div className="grid g2">
              <div className="field">
                <label htmlFor="mgr">Chefe de equipe</label>
                <input id="mgr" className="input" value={mgr} onChange={(e) => setMgr(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="nat">Sede</label>
                <select id="nat" className="input" value={nat} onChange={(e) => setNat(e.target.value)}>
                  {NATS.map((n) => <option key={n}>{n}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="tn">Nome da equipe</label>
                <input id="tn" className="input" value={name} maxLength={28} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="sg">Sigla (2–3 letras)</label>
                <input id="sg" className="input" value={short} maxLength={3} onChange={(e) => setShort(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
              </div>
            </div>
            <ColorPick label="Cor principal" value={colors.primary} onChange={(v) => setColors({ ...colors, primary: v })} />
            <ColorPick label="Cor secundária" value={colors.secondary} onChange={(v) => setColors({ ...colors, secondary: v })} />
            <ColorPick label="Cor de detalhe" value={colors.accent} onChange={(v) => setColors({ ...colors, accent: v })} />
            <div className="field">
              <label>Emblema <span className="dim">— escolha um modelo ou abra o editor para montar camada por camada</span></label>
              <div className="row wrap" style={{ gap: 8 }}>
                {TEMPLATES.map((t) => (
                  <button key={t.id} type="button" className="pathcard" style={{ padding: 6 }} aria-pressed={!custom && tplId === t.id} aria-label={t.name} title={t.name} onClick={() => { setCustom(null); setTplId(t.id); }}>
                    <span style={{ display: "inline-block", width: 52, height: 52, lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: emblemSvg(t.make(pal, short || "?"), 52) }} />
                  </button>
                ))}
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <button type="button" className="btn primary" onClick={() => setEditing(true)}>Abrir editor de emblema</button>
                {custom && <span className="good" style={{ fontSize: 14 }}>Emblema personalizado</span>}
              </div>
            </div>
          </section>
          <section className="panel">
            <h3>Modalidade <span className="muted">dá para migrar depois, por convite</span></h3>
            <div className="pathgrid fam">
              <button type="button" className="pathcard" aria-pressed={family === "formula"} onClick={() => setFamily("formula")}>
                <img src="/cars/formula-1.png" alt="" className="famcar" />
                <div className="n">Monopostos</div>
                <div className="p">Dois carros, um piloto em cada. Corridas curtas, da Fórmula Base Regional à elite.</div>
                <div className="c">Começa em: {cat(10).name}</div>
              </button>
              <button type="button" className="pathcard" aria-pressed={family === "endurance"} onClick={() => setFamily("endurance")}>
                <img src="/cars/touring-2.png" alt="" className="famcar" />
                <div className="n">Turismo e endurance</div>
                <div className="p">Um carro com três pilotos que se revezam. Provas de 4 a 24 horas com várias classes na pista, do turismo ao Hypercar.</div>
                <div className="c">Começa em: {cat(20).name}</div>
              </button>
            </div>
          </section>
          <section className="panel">
            <h3>Perfil de gestão <span className="muted">cada perfil tem um ponto forte e um custo</span></h3>
            <div className="pathgrid">
              {PATHS.map((p) => (
                <button key={p.id} type="button" className="pathcard" aria-pressed={pathId === p.id} onClick={() => setPathId(p.id)}>
                  <div className="n">{p.name}</div>
                  <div className="p">{p.pro}</div>
                  <div className="c">{p.con}</div>
                </button>
              ))}
            </div>
          </section>
        </div>
        <aside className="panel" style={{ alignSelf: "start", position: "sticky", top: 16 }}>
          <div className="livery" style={{ margin: "-16px -16px 16px", borderRadius: "8px 8px 0 0" }} />
          <div className="row" style={{ gap: 14 }}>
            <Logo spec={logo} colors={colors} size={84} />
            <div>
              <h2>{name || "Sua equipe"}</h2>
              <div className="muted">{nat} · {cat(family === "endurance" ? 20 : 10).name}</div>
            </div>
          </div>
          <div className="row" style={{ justifyContent: "center", gap: 28, margin: "18px 0", alignItems: "flex-end" }}>
            <CarSprite colors={colors} tier={family === "endurance" ? 20 : 10} width={96} />
            <Suit colors={colors} width={66} />
          </div>
          <p className="muted" style={{ fontSize: 14 }}>
            As cores aparecem no carro, nos macacões, no painel e na pista durante as corridas.
          </p>
          <button className="btn primary big" style={{ width: "100%", ["--on-team" as any]: "#fff" }} disabled={!valid || busy} onClick={create}>
            {busy ? "Fundando a equipe…" : "Fundar a equipe"}
          </button>
          {err && <p className="bad" role="alert" style={{ marginTop: 8 }}>{err}</p>}
        </aside>
      </div>
      {editing && (
        <EmblemEditorModal
          initial={layers}
          team={pal}
          mono={short || "?"}
          onClose={() => setEditing(false)}
          onSave={(l) => {
            setCustom(l);
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
