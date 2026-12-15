# Racing Manager

Jogo de gestão de automobilismo no navegador (Next.js 16 + Neon). Fatia vertical: família Fórmulas, 10 categorias, da Fórmula Base Regional à Fórmula Mundial.

## Publicar na Vercel (projeto `racing-manager`, time Godlike Enterprises)

As variáveis do Neon (`DATABASE_URL` etc.) e o `AUTH_SECRET` já estão configurados no projeto da Vercel.

```bash
npm install
npx vercel link      # escolha o time Godlike Enterprises e o projeto racing-manager
npx vercel --prod
```

As tabelas `rm_users` e `rm_saves` são criadas sozinhas no primeiro login.

## Rodar local

Crie `.env.local` com `DATABASE_URL=...` (copie da Vercel com `npx vercel env pull .env.local`) e rode `npm run dev`.

## Estrutura

- `game/` — motor do jogo (sem React): geração do mundo, simulação de corrida, temporada, negociações.
- `game/track.ts` — gerador de circuitos (casco convexo, curvas por arcos tangentes, sem cruzamentos).
- `game/render.ts` — cenário em Canvas com FastNoiseLite, carros e partículas.
- `components/` — interface (painel, mercado, carro, patrocínios, instalações, academy, temporada, finanças, fim de semana de corrida).
- `app/api/` — login (bcrypt + JWT em cookie) e save em `jsonb` no Neon.
