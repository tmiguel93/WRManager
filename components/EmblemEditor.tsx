"use client";
import { useMemo, useRef, useState } from "react";
import { ASSET_CATS, ASSETS, ASSET_MAP, emblemSvg, FONTS, L, randomEmblem, TEMPLATES, TEXTURES, type EmblemLayer, type Pal } from "@/game/emblem";
import { PALETTE } from "@/game/data";
import { Modal, Seg } from "./ui";

const MAX_LAYERS = 16;
const METALS = ["#E6C25A", "#C0C7D1", "#B87333", "#FFFFFF", "#14181F", "#2B2F35"];

function Svg({ html, size, className }: { html: string; size: number; className?: string }) {
  return <span className={className} style={{ width: size, height: size, display: "inline-block", lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Swatches({ value, onChange, team, allowNone }: { value: string; onChange: (c: string) => void; team: Pal; allowNone?: boolean }) {
  const list = [team.p, team.s, team.a, ...METALS, ...PALETTE.slice(0, 20)];
  return (
    <div className="swatches">
      {allowNone && (
        <button type="button" aria-pressed={value === "none"} aria-label="Sem preenchimento" title="Sem preenchimento" onClick={() => onChange("none")} style={{ background: "repeating-linear-gradient(45deg,#fff 0 3px,#e5484d 3px 6px)" }} />
      )}
      {list.map((c, i) => (
        <button key={c + i} type="button" style={{ background: c }} aria-pressed={value.toLowerCase() === c.toLowerCase()} aria-label={c} onClick={() => onChange(c)} />
      ))}
      <input type="color" value={value === "none" ? "#ffffff" : value} onChange={(e) => onChange(e.target.value)} aria-label="Cor personalizada" style={{ width: 34, height: 28, background: "none", border: 0, padding: 0 }} />
    </div>
  );
}

function Range({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <div className="field" style={{ marginBottom: 8 }}>
      <label className="row between"><span>{label}</span><span className="num" style={{ color: "var(--paper)" }}>{fmt ? fmt(value) : value}</span></label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
    </div>
  );
}

export function EmblemEditor({ value, onChange, team, mono }: { value: EmblemLayer[]; onChange: (l: EmblemLayer[]) => void; team: Pal; mono: string }) {
  const [sel, setSel] = useState<string>(value[value.length - 1]?.id || "");
  const [tab, setTab] = useState<"forma" | "cor" | "textura" | "posicao">("forma");
  const [cat, setCat] = useState<(typeof ASSET_CATS)[number]>("Bases");
  const [picker, setPicker] = useState<"add" | "templates" | null>(null);
  const [history, setHistory] = useState<EmblemLayer[][]>([]);
  const previewRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; ox: number; oy: number } | null>(null);
  const layer = value.find((l) => l.id === sel) || null;
  const isBase = layer && value[0]?.id === layer.id;

  function commit(next: EmblemLayer[], keepHistory = true) {
    if (keepHistory) setHistory((h) => [...h.slice(-29), value]);
    onChange(next);
  }
  function patch(p: Partial<EmblemLayer>, keepHistory = true) {
    if (!layer) return;
    commit(value.map((l) => (l.id === layer.id ? { ...l, ...p } : l)), keepHistory);
  }
  function move(id: string, dir: -1 | 1) {
    const i = value.findIndex((l) => l.id === id);
    const j = i + dir;
    if (j < 0 || j >= value.length) return;
    const next = value.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  }
  function add(asset: string) {
    if (value.length >= MAX_LAYERS) return;
    const l = L(asset, asset === "texto" ? { text: mono, color: "#ffffff", s: 0.8 } : { color: team.s, s: value.length ? 0.6 : 1 });
    commit([...value, l]);
    setSel(l.id);
    setPicker(null);
    setTab(asset === "texto" ? "forma" : "cor");
  }

  const full = useMemo(() => emblemSvg(value, 320), [value]);
  const small = useMemo(() => [64, 36, 22].map((s) => emblemSvg(value, s)), [value]);

  function toLocal(e: React.PointerEvent) {
    const r = previewRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  }

  return (
    <div className="emb">
      <div className="emb-preview-col">
        <div
          ref={previewRef}
          className="emb-preview"
          onPointerDown={(e) => {
            if (!layer) return;
            (e.target as Element).setPointerCapture?.(e.pointerId);
            const p = toLocal(e);
            drag.current = { id: layer.id, ox: p.x - layer.x, oy: p.y - layer.y };
            setHistory((h) => [...h.slice(-29), value]);
          }}
          onPointerMove={(e) => {
            if (!drag.current || !layer) return;
            const p = toLocal(e);
            patch({ x: Math.round(Math.max(-20, Math.min(120, p.x - drag.current.ox)) * 2) / 2, y: Math.round(Math.max(-20, Math.min(120, p.y - drag.current.oy)) * 2) / 2 }, false);
          }}
          onPointerUp={() => (drag.current = null)}
          onWheel={(e) => {
            if (!layer) return;
            patch({ s: Math.max(0.1, Math.min(2.5, Math.round((layer.s - e.deltaY * 0.0015) * 100) / 100)) }, false);
          }}
          role="img"
          aria-label="Prévia do emblema. Arraste para mover a camada selecionada; role para mudar o tamanho."
        >
          <Svg html={full} size={320} />
        </div>
        <div className="row" style={{ gap: 14, alignItems: "flex-end", marginTop: 10 }}>
          {small.map((h, i) => <Svg key={i} html={h} size={[64, 36, 22][i]} />)}
          <span className="dim" style={{ fontSize: 12 }}>Como aparece no grid e na torre de tempos</span>
        </div>
        <div className="row wrap" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => setPicker("templates")}>Modelos</button>
          <button className="btn" onClick={() => { const n = randomEmblem(team, mono); commit(n); setSel(n[n.length - 1].id); }}>Aleatório</button>
          <button className="btn" disabled={!history.length} onClick={() => { const prev = history[history.length - 1]; setHistory((h) => h.slice(0, -1)); onChange(prev); }}>Desfazer</button>
        </div>
      </div>

      <div className="emb-layers">
        <div className="row between" style={{ marginBottom: 8 }}>
          <h3>Camadas <span className="muted" style={{ fontSize: 13 }}>{value.length}/{MAX_LAYERS}</span></h3>
          <button className="btn small primary" disabled={value.length >= MAX_LAYERS} onClick={() => setPicker("add")}>Adicionar</button>
        </div>
        <ol className="layer-list">
          {value.slice().reverse().map((l) => {
            const idx = value.indexOf(l);
            const a = ASSET_MAP[l.asset];
            return (
              <li key={l.id} className={l.id === sel ? "on" : ""}>
                <button className="layer-main" onClick={() => setSel(l.id)} aria-pressed={l.id === sel}>
                  <Svg html={emblemSvg([{ ...l, x: 50, y: 50, s: 0.9, r: 0, clip: false, hidden: false }], 30)} size={30} />
                  <span>
                    {l.asset === "texto" ? `Texto “${l.text || ""}”` : a?.name}
                    <span className="dim" style={{ display: "block", fontSize: 11 }}>{idx === 0 ? "base" : l.clip ? "recortada na base" : `camada ${idx + 1}`}{l.tex ? ` · ${TEXTURES.find((t) => t.id === l.tex)?.name}` : ""}</span>
                  </span>
                </button>
                <div className="layer-tools">
                  <button title={l.hidden ? "Mostrar" : "Esconder"} aria-label={l.hidden ? "Mostrar camada" : "Esconder camada"} onClick={() => commit(value.map((x) => (x.id === l.id ? { ...x, hidden: !x.hidden } : x)))}>{l.hidden ? "◌" : "●"}</button>
                  <button title="Trazer para frente" aria-label="Trazer para frente" onClick={() => move(l.id, 1)}>↑</button>
                  <button title="Mandar para trás" aria-label="Mandar para trás" onClick={() => move(l.id, -1)}>↓</button>
                  <button title="Duplicar" aria-label="Duplicar camada" disabled={value.length >= MAX_LAYERS} onClick={() => { const c = { ...l, id: L(l.asset).id, x: l.x + 4, y: l.y + 4 }; const n = value.slice(); n.splice(idx + 1, 0, c); commit(n); setSel(c.id); }}>⧉</button>
                  <button title="Apagar" aria-label="Apagar camada" disabled={value.length <= 1} onClick={() => { commit(value.filter((x) => x.id !== l.id)); setSel(value[Math.max(0, idx - 1)]?.id || ""); }}>✕</button>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="emb-props">
        {!layer ? (
          <p className="muted">Selecione uma camada.</p>
        ) : (
          <>
            <Seg label="Propriedades" value={tab} onChange={setTab} options={[{ v: "forma", l: l(layer) }, { v: "cor", l: "Cor" }, { v: "textura", l: "Textura" }, { v: "posicao", l: "Posição" }]} />
            <div style={{ marginTop: 12 }}>
              {tab === "forma" && layer.asset === "texto" && (
                <>
                  <div className="field">
                    <label htmlFor="emb-text">Texto</label>
                    <input id="emb-text" className="input" maxLength={14} value={layer.text || ""} onChange={(e) => patch({ text: e.target.value.toUpperCase() }, false)} />
                  </div>
                  <div className="field">
                    <label>Fonte</label>
                    <div className="font-grid">
                      {FONTS.map((f) => (
                        <button key={f.id} type="button" aria-pressed={(layer.font || "titillium") === f.id} onClick={() => patch({ font: f.id })} style={{ fontFamily: f.css, fontWeight: f.weight, fontStyle: f.italic ? "italic" : undefined }}>
                          {layer.text || "ABC"}
                          <small>{f.name}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {tab === "forma" && layer.asset !== "texto" && (
                <>
                  <div className="row wrap" style={{ gap: 4, marginBottom: 8 }}>
                    {ASSET_CATS.filter((c) => c !== "Texto").map((c) => (
                      <button key={c} className={"chip" + (cat === c ? " good" : "")} onClick={() => setCat(c)} aria-pressed={cat === c}>{c}</button>
                    ))}
                  </div>
                  <div className="asset-grid">
                    {ASSETS.filter((a) => a.cat === cat).map((a) => (
                      <button key={a.id} type="button" title={a.name} aria-label={a.name} aria-pressed={layer.asset === a.id} onClick={() => patch({ asset: a.id })}>
                        <Svg html={emblemSvg([L(a.id, { color: "#e8ecf1", s: 0.9 })], 40)} size={40} />
                      </button>
                    ))}
                  </div>
                </>
              )}
              {tab === "cor" && (
                <>
                  <div className="field"><label>Preenchimento</label><Swatches value={layer.color} onChange={(c) => patch({ color: c })} team={team} allowNone /></div>
                  <Range label="Opacidade" value={Math.round((layer.opacity ?? 1) * 100)} min={10} max={100} step={1} onChange={(v) => patch({ opacity: v / 100 }, false)} fmt={(v) => v + "%"} />
                  <div className="field"><label>Contorno</label><Swatches value={layer.stroke || "#14181F"} onChange={(c) => patch({ stroke: c, strokeW: layer.strokeW || 2 })} team={team} /></div>
                  <Range label="Espessura do contorno" value={layer.strokeW ?? 0} min={0} max={8} step={0.5} onChange={(v) => patch({ strokeW: v, stroke: layer.stroke || "#14181F" }, false)} />
                </>
              )}
              {tab === "textura" && (
                <>
                  <div className="tex-grid">
                    <button type="button" aria-pressed={!layer.tex} onClick={() => patch({ tex: undefined })} className="tex-none">Nenhuma</button>
                    {TEXTURES.map((t) => (
                      <button key={t.id} type="button" aria-pressed={layer.tex === t.id} title={t.name} onClick={() => patch({ tex: t.id, texOpacity: layer.texOpacity ?? 0.65 })} style={{ backgroundImage: `url(/emblem/textures/${t.id}.png)`, backgroundSize: "120px auto" }}>
                        <span>{t.name}</span>
                      </button>
                    ))}
                  </div>
                  {layer.tex && (
                    <div style={{ marginTop: 10 }}>
                      <Range label="Intensidade" value={Math.round((layer.texOpacity ?? 0.7) * 100)} min={5} max={100} step={1} onChange={(v) => patch({ texOpacity: v / 100 }, false)} fmt={(v) => v + "%"} />
                      <Range label="Escala da textura" value={layer.texScale ?? 1} min={0.3} max={3} step={0.05} onChange={(v) => patch({ texScale: v }, false)} fmt={(v) => v.toFixed(2) + "×"} />
                      <div className="field">
                        <label>Mistura</label>
                        <Seg label="Mistura" value={layer.texMode || "overlay"} onChange={(v) => patch({ texMode: v })} options={[{ v: "overlay", l: "Sobrepor" }, { v: "multiply", l: "Escurecer" }, { v: "screen", l: "Clarear" }, { v: "soft-light", l: "Suave" }]} />
                      </div>
                    </div>
                  )}
                </>
              )}
              {tab === "posicao" && (
                <>
                  <Range label="Horizontal" value={layer.x} min={-20} max={120} step={0.5} onChange={(v) => patch({ x: v }, false)} />
                  <Range label="Vertical" value={layer.y} min={-20} max={120} step={0.5} onChange={(v) => patch({ y: v }, false)} />
                  <Range label="Tamanho" value={layer.s} min={0.1} max={2.5} step={0.01} onChange={(v) => patch({ s: v }, false)} fmt={(v) => Math.round(v * 100) + "%"} />
                  <Range label="Rotação" value={layer.r} min={-180} max={180} step={1} onChange={(v) => patch({ r: v }, false)} fmt={(v) => v + "°"} />
                  <div className="row wrap" style={{ gap: 14, marginTop: 6 }}>
                    <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="checkbox" checked={!!layer.flip} onChange={(e) => patch({ flip: e.target.checked })} /> Espelhar</label>
                    {!isBase && <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="checkbox" checked={!!layer.clip} onChange={(e) => patch({ clip: e.target.checked })} /> Recortar no formato da base</label>}
                    <button className="btn small" onClick={() => patch({ x: 50, y: 50, r: 0 })}>Centralizar</button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {picker === "add" && (
        <Modal label="Adicionar camada" onClose={() => setPicker(null)}>
          <div className="modal-head"><h2>Adicionar camada</h2><button className="btn ghost" onClick={() => setPicker(null)}>Fechar</button></div>
          {ASSET_CATS.map((c) => (
            <div key={c} style={{ marginBottom: 12 }}>
              <h3 style={{ fontSize: 15, marginBottom: 6 }}>{c}</h3>
              <div className="asset-grid">
                {ASSETS.filter((a) => a.cat === c).map((a) => (
                  <button key={a.id} type="button" title={a.name} aria-label={a.name} onClick={() => add(a.id)}>
                    {a.id === "texto" ? <span style={{ fontWeight: 900, fontStyle: "italic", fontSize: 18 }}>Aa</span> : <Svg html={emblemSvg([L(a.id, { color: "#e8ecf1", s: 0.9 })], 40)} size={40} />}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Modal>
      )}
      {picker === "templates" && (
        <Modal label="Modelos de emblema" onClose={() => setPicker(null)} wide>
          <div className="modal-head"><h2>Modelos</h2><button className="btn ghost" onClick={() => setPicker(null)}>Fechar</button></div>
          <p className="muted">Escolha um ponto de partida. Ele substitui as camadas atuais, mas dá para desfazer.</p>
          <div className="tpl-grid">
            {TEMPLATES.map((t) => (
              <button key={t.id} type="button" onClick={() => { const n = t.make(team, mono); commit(n); setSel(n[n.length - 1].id); setPicker(null); }}>
                <Svg html={emblemSvg(t.make(team, mono), 110)} size={110} />
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function l(layer: EmblemLayer) {
  return layer.asset === "texto" ? "Texto" : "Forma";
}

export function EmblemEditorModal({ initial, team, mono, onSave, onClose }: { initial: EmblemLayer[]; team: Pal; mono: string; onSave: (l: EmblemLayer[]) => void; onClose: () => void }) {
  const [layers, setLayers] = useState(initial);
  return (
    <Modal label="Editor de emblema" onClose={onClose} wide>
      <div className="modal-head">
        <div>
          <h2>Editor de emblema</h2>
          <p className="muted" style={{ margin: 0 }}>Até {MAX_LAYERS} camadas. Arraste na prévia para mover; role o mouse para mudar o tamanho.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => onSave(layers)}>Salvar emblema</button>
        </div>
      </div>
      <EmblemEditor value={layers} onChange={setLayers} team={team} mono={mono} />
    </Modal>
  );
}
