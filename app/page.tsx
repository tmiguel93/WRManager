"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import RaceCanvas from "@/components/RaceCanvas";
import ShaderBackdrop from "@/components/ShaderBackdrop";
import { CATEGORIES } from "@/game/data";

const HERO_TRACK = { id: "sp", kind: "mista" as const, seed: 912367 };
const HERO_COLORS = [
  { primary: "#0B6E4F", secondary: "#FFD60A", accent: "#14181F" },
  { primary: "#FF8000", secondary: "#1B1F2B", accent: "#47C7FC" },
  { primary: "#DC0000", secondary: "#F5D000", accent: "#FFFFFF" },
  { primary: "#A8B3BD", secondary: "#00A19C", accent: "#111827" },
  { primary: "#1E2A5A", secondary: "#D7263D", accent: "#F2C230" },
  { primary: "#005AFF", secondary: "#0A1A3A", accent: "#FFFFFF" },
  { primary: "#00594F", secondary: "#CEDC00", accent: "#FFFFFF" },
  { primary: "#0B2D72", secondary: "#FF87BC", accent: "#FFFFFF" },
];
const DEMO = { colors: HERO_COLORS };

export default function Landing() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((j) => {
        if (j.user) router.replace("/game");
      })
      .catch(() => {});
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha");
      router.push("/game");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="landing">
      <ShaderBackdrop color="#ff8000" strength={0.9} />
      <section className="landing-hero">
        <div className="landing-track"><RaceCanvas track={HERO_TRACK} wet={false} demo={DEMO} label="Corrida de demonstração no Circuito da Represa" /></div>
        <div style={{ position: "relative", zIndex: 1 }}>
          <div className="row" style={{ gap: 8, marginBottom: 28 }}>
            <span style={{ width: 28, height: 6, background: "#ff8000", display: "inline-block" }} />
            <span style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 18 }}>Racing Manager</span>
          </div>
          <h1>Da Fórmula Base ao grid mundial.</h1>
        </div>
        <div style={{ position: "relative", zIndex: 1 }}>
          <p>
            Monte sua equipe do zero, negocie pilotos, motores e patrocínios, invista na fábrica e na academy, e dê as ordens
            do muro dos boxes volta a volta. Termine entre os três primeiros e receba o convite para subir de categoria.
          </p>
          <div className="ladder" aria-label="Categorias, da base à elite">
            {CATEGORIES.slice().reverse().map((c, i) => (
              <span key={c.tier} style={{ marginBottom: i * 3 }}>{c.short}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-form">
        <h2 style={{ fontSize: 32, marginBottom: 6 }}>Seu paddock</h2>
        <p className="muted" style={{ marginBottom: 22 }}>Entre para continuar a carreira ou crie uma conta para fundar sua equipe.</p>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}>Entrar</button>
          <button role="tab" aria-selected={mode === "register"} onClick={() => setMode("register")}>Criar conta</button>
        </div>
        <form onSubmit={submit}>
          {error && <div className="error" role="alert">{error}</div>}
          {mode === "register" && (
            <div className="field">
              <label htmlFor="name">Seu nome de chefe de equipe</label>
              <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" required />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </div>
          <div className="field">
            <label htmlFor="pw">Senha</label>
            <input id="pw" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} required />
          </div>
          <button className="btn primary big" style={{ width: "100%", marginTop: 6, ["--team" as any]: "#ff8000" }} disabled={busy}>
            {busy ? "Aguarde…" : mode === "login" ? "Entrar no paddock" : "Criar conta e começar"}
          </button>
          <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>
            Sua carreira fica salva na nuvem e continua de qualquer navegador.
          </p>
          <p className="credit"><a href="https://looneybits.itch.io/2d-race-cars" target="_blank" rel="noreferrer">Carros: looneybits</a> (2D Race Cars, CC0; <a href="https://looneybits.itch.io/2d-sport-cars" target="_blank" rel="noreferrer">2D Sport Cars</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, recoloridos)</p>
        </form>
      </section>
    </main>
  );
}
