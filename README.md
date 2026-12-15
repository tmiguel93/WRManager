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

## Modalidades
- **Monopostos**: 10 categorias, da Fórmula Base Regional à elite. Dois carros, um piloto em cada.
- **Turismo e endurance**: 10 categorias, do Turismo Regional ao Hypercar. Um carro com três pilotos que se revezam, provas de 4 a 24 horas e várias classes na mesma pista (tráfego multiclasse, pontos por classe). Combustível, cansaço dos pilotos, duplo stint, reparos nos boxes e noite com faróis. Em 1×, uma prova dura de 45 min a 2 h.
- No fim da temporada, quem termina no pódio pode subir ou ficar mais um ano. Com reputação, chega convite para trocar de modalidade.

## Velocidade das corridas
1× é 1,5 vez o tempo real nos monopostos; 2× e 4× dobram e quadruplicam. No endurance, 1× comprime a prova para 45 min (4 h) até 2 h (24 h).
