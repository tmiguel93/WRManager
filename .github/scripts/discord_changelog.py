"""Posta no Discord as versões novas do CHANGELOG.md.

Uso:
  python discord_changelog.py --old ARQUIVO_ANTIGO --new CHANGELOG.md   # só as versões que não existiam antes
  python discord_changelog.py --new CHANGELOG.md --all                   # histórico inteiro (da mais antiga à mais nova)
  python discord_changelog.py --new CHANGELOG.md --latest                # só a versão do topo
  --dry-run imprime o que seria enviado, sem postar.

O link do webhook vem da variável de ambiente DISCORD_WEBHOOK_URL (segredo do GitHub).
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

GAME_URL = "https://racing-manager-pi.vercel.app"
COLOR = 0x1F8A5B
HEAD = re.compile(r"^## +(?P<ver>\S+) +— +(?P<date>[^—]+?) +— +(?P<title>.+?)\s*$")


def parse(text: str):
    """Lista de versões na ordem do arquivo (mais nova primeiro)."""
    out, cur = [], None
    for line in text.splitlines():
        m = HEAD.match(line)
        if m:
            cur = {**m.groupdict(), "items": []}
            out.append(cur)
        elif cur and line.startswith("- "):
            cur["items"].append(line[2:].strip())
    return out


def embed(v):
    desc = "\n".join(f"• {it}" for it in v["items"])
    if len(desc) > 3900:
        desc = desc[:3890].rsplit("\n", 1)[0] + "\n…"
    return {
        "title": f"Versão {v['ver']}: {v['title']}",
        "url": GAME_URL,
        "description": desc,
        "color": COLOR,
        "footer": {"text": f"Racing Manager · {v['date'].strip()}"},
    }


def post(url: str, payload: dict):
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json", "User-Agent": "RacingManagerChangelog/1.0"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status
        except urllib.error.HTTPError as e:
            if e.code == 429:  # limite do Discord: espera e tenta de novo
                wait = float(json.loads(e.read() or b"{}").get("retry_after", 2))
                time.sleep(min(wait, 30))
                continue
            raise
    raise RuntimeError("Discord recusou por limite de envio repetidas vezes.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--new", required=True)
    ap.add_argument("--old")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--latest", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    new = parse(open(a.new, encoding="utf-8").read())
    if not new:
        print("CHANGELOG sem versões; nada a postar.")
        return
    if a.all:
        todo = list(reversed(new))
    elif a.latest:
        todo = [new[0]]
    else:
        old_text = open(a.old, encoding="utf-8").read() if a.old and os.path.exists(a.old) else ""
        known = {v["ver"] for v in parse(old_text)}
        todo = [v for v in reversed(new) if v["ver"] not in known]
        if not old_text:  # primeira vez que o arquivo existe: posta só a mais nova
            todo = [new[0]]
    if not todo:
        print("Nenhuma versão nova no CHANGELOG; nada a postar.")
        return

    url = os.environ.get("DISCORD_WEBHOOK_URL", "").strip()
    if not url and not a.dry_run:
        print("::warning::Segredo DISCORD_WEBHOOK_URL não configurado; postagem pulada.")
        return
    for v in todo:
        payload = {"username": "Racing Manager", "embeds": [embed(v)]}
        if a.dry_run:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
            continue
        status = post(url, payload)
        print(f"Postado {v['ver']} (HTTP {status})")
        time.sleep(1.2)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # mensagem clara no log do GitHub, sem expor o link
        print(f"::error::Falha ao postar no Discord: {type(e).__name__}: {str(e)[:200]}")
        sys.exit(1)
