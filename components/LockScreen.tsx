"use client";
import { useEffect, useState } from "react";

export type Lock = { locked: boolean; until: string | null; permanent: boolean; strikes: number; reason: string | null };

const LADDER = ["4 h", "8 h", "12 h", "24 h", "3 dias", "7 dias", "Permanente"];

function left(until: string) {
  const ms = new Date(until).getTime() - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return h >= 48 ? `${Math.floor(h / 24)} dias e ${h % 24} h` : `${h} h ${String(m).padStart(2, "0")} min`;
}

export default function LockScreen({ lock, onLogout }: { lock: Lock; onLogout: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  const rest = lock.until && !lock.permanent ? left(lock.until) : null;
  const over = !lock.permanent && !rest;
  return (
    <main className="lockscreen">
      <section className="lockcard" role="alert">
        <div className="muted">Racing Manager</div>
        <h1>{lock.permanent ? "Conta bloqueada" : over ? "Suspensão encerrada" : "Conta suspensa"}</h1>
        <p>
          {over
            ? "Pode voltar a jogar. O jogo segue do último save limpo."
            : lock.permanent
              ? "Esta conta foi bloqueada de vez depois de repetidas alterações no jogo. Fale com o administrador."
              : "Detectamos alteração no jogo. O save alterado foi descartado e o jogo volta do último save limpo quando a suspensão acabar."}
        </p>
        {lock.reason && !over && <p className="muted" style={{ fontSize: 14 }}>Motivo: {lock.reason}</p>}
        {rest && (
          <p>
            Volta em <span className="when">{rest}</span>
            <br />
            <span className="muted" style={{ fontSize: 13 }}>{new Date(lock.until!).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
          </p>
        )}
        <div className="ladder" aria-label="Escada de suspensões">
          {LADDER.map((l, i) => (
            <span key={l} className={i < lock.strikes - 1 ? "on" : i === lock.strikes - 1 || (lock.permanent && i === LADDER.length - 1) ? "now" : ""}>{l}</span>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>Cada nova alteração sobe um degrau. Abrir o console do navegador durante o jogo também conta.</p>
        <div className="row" style={{ gap: 8 }}>
          {over && <button className="btn primary" onClick={() => location.reload()}>Voltar a jogar</button>}
          <button className="btn ghost" onClick={onLogout}>Sair</button>
        </div>
      </section>
    </main>
  );
}
