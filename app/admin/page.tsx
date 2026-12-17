"use client";
import { useCallback, useEffect, useState } from "react";

type Player = { id: number; name: string; email: string; strikes: number | null; locked_until: string | null; permanent: boolean | null; reason: string | null; saved_at: string | null };
type Incident = { id: number; user_id: number; name: string; at: string; kind: string; details: any };
type Suspect = { uid: number; name: string; problems: string[]; total: number };

const KIND: Record<string, string> = { save: "Save alterado", console: "Console aberto", admin: "Suspensão manual", perdao: "Perdoado", reset: "Save resetado", "zerar-dinheiro": "Dinheiro zerado", "perdao-unico": "Perdão único (dinheiro zerado)", suspeita: "Suspeita (sem punição)", "suspensao-retirada": "Suspensão retirada" };
const fmt = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

export default function AdminPage() {
  const [data, setData] = useState<{ players: Player[]; incidents: Incident[]; role: "admin" | "mod" } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [scan, setScan] = useState<{ scanned: number; suspects: Suspect[] } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin");
    if (!r.ok) {
      setErr(r.status === 403 ? "Sem acesso: entre com uma conta de administrador." : "Não foi possível carregar.");
      return;
    }
    setData(await r.json());
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (action: string, uid?: number) => {
    setConfirm(null);
    const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, uid }) });
    const j = await r.json();
    if (action === "scan") setScan(j);
    setMsg(j.message || j.error || (action === "scan" ? `${j.scanned} saves auditados.` : "Feito."));
    load();
  };

  if (err) return <main className="main"><h1>Painel do administrador</h1><p className="notice">{err}</p></main>;
  if (!data) return <main className="main"><p className="muted">Carregando…</p></main>;
  const now = Date.now();
  return (
    <main className="main admin">
      <div className="page-head">
        <div>
          <h1>Painel do administrador</h1>
          <p>Suspensões em escada: 4h, 8h, 12h, 24h, 3 dias, 7 dias e depois permanente. {data.role === "mod" ? "Você é moderador: pode perdoar e zerar o dinheiro de um save." : "Administradores não são punidos."}</p>
          <p className="dim" style={{ fontSize: 13 }}>Para limpar um trapaceiro: zere o dinheiro primeiro, depois perdoe.</p>
        </div>
        <a className="btn" href="/game">Voltar ao jogo</a>
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}

      <section className="panel">
        <div className="row between wrap">
          <h3 style={{ margin: 0 }}>Jogadores</h3>
          <button className="btn small" onClick={() => act("scan")}>Auditar todos os saves guardados</button>
        </div>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Jogador</th><th>Punições</th><th>Situação</th><th>Motivo</th><th>Último save</th><th></th></tr></thead>
            <tbody>
              {data.players.map((p) => {
                const locked = p.permanent || (p.locked_until && new Date(p.locked_until).getTime() > now);
                const key = (a: string) => `${a}:${p.id}`;
                return (
                  <tr key={p.id}>
                    <td><b>{p.name}</b><div className="dim" style={{ fontSize: 12 }}>{p.email}</div></td>
                    <td className="num">{p.strikes ?? 0}</td>
                    <td>{p.permanent ? <span className="bad">Bloqueio permanente</span> : locked ? <span className="warn">Suspenso até {fmt(p.locked_until)}</span> : <span className="good">Liberado</span>}</td>
                    <td style={{ fontSize: 13, maxWidth: 320 }}>{p.reason ?? "—"}</td>
                    <td style={{ fontSize: 13 }}>{fmt(p.saved_at)}</td>
                    <td>
                      <div className="row wrap" style={{ gap: 4 }}>
                        {(p.strikes ?? 0) > 0 && <button className="btn small" onClick={() => act("pardon", p.id)}>Perdoar</button>}
                        {confirm === key("zero") ? (
                          <button className="btn small danger" onClick={() => act("zeromoney", p.id)}>Confirmar: zerar dinheiro</button>
                        ) : (
                          <button className="btn small ghost" onClick={() => setConfirm(key("zero"))} disabled={!p.saved_at}>Zerar dinheiro</button>
                        )}
                        {data.role === "admin" && (
                          <>
                            {confirm === key("suspend") ? (
                              <button className="btn small danger" onClick={() => act("suspend", p.id)}>Confirmar suspensão</button>
                            ) : (
                              <button className="btn small ghost" onClick={() => setConfirm(key("suspend"))}>Suspender</button>
                            )}
                            {confirm === key("reset") ? (
                              <button className="btn small danger" onClick={() => act("reset", p.id)}>Apagar save de vez</button>
                            ) : (
                              <button className="btn small ghost" onClick={() => setConfirm(key("reset"))} disabled={!p.saved_at}>Resetar save</button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {scan && (
        <section className="panel" style={{ marginTop: 16 }}>
          <h3>Auditoria dos saves guardados</h3>
          <p className="muted" style={{ marginTop: 0 }}>{scan.scanned} saves conferidos. {scan.suspects.length ? `${scan.suspects.length} com valores impossíveis:` : "Nenhum valor impossível encontrado."}</p>
          {scan.suspects.map((s) => (
            <div key={s.uid} className="suspect">
              <b>{s.name}</b> <span className="dim">· {s.total} problema(s)</span>
              <ul>{s.problems.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ))}
        </section>
      )}

      <section className="panel" style={{ marginTop: 16 }}>
        <h3>Incidentes recentes</h3>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>Quando</th><th>Jogador</th><th>Tipo</th><th>Detalhe</th></tr></thead>
            <tbody>
              {data.incidents.map((i) => (
                <tr key={i.id}>
                  <td style={{ fontSize: 13, whiteSpace: "nowrap" }}>{fmt(i.at)}</td>
                  <td>{i.name}</td>
                  <td>{KIND[i.kind] ?? i.kind}</td>
                  <td style={{ fontSize: 13 }}>
                    {i.details?.violations ? (
                      <ul className="vlist">{i.details.violations.slice(0, 4).map((v: any, k: number) => <li key={k}>{v.what}</li>)}</ul>
                    ) : i.details?.signal ? (
                      `Sinal: ${i.details.signal}`
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
              {!data.incidents.length && <tr><td colSpan={4} className="muted">Nenhum incidente ainda.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
