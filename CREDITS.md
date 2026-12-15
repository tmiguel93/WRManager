# Créditos e decisões de bibliotecas

## Em uso
- **FastNoiseLite** (Jordan Peck / Auburn, MIT), port oficial em JavaScript (`fastnoise-lite` 1.1.1): relevo da grama, grupos de árvores, lagos, textura do asfalto e da brita. https://github.com/Auburn/FastNoiseLite

## Efeitos visuais
- **Effekseer** — sprites de partícula das amostras oficiais (CC-0; contribuidores AndrewFM, Pierre e NextSoft), em `public/fx/`: brilho, atlas de fumaça, névoa, faísca, estrela, explosão, halo e linhas de velocidade. Usados nas partículas da corrida, no bloom, nas vinhetas de transição e no pódio. https://github.com/effekseer/Effekseer
- **Material Maker** (MIT, Rodolphe Suescun e colaboradores) — funções GLSL dos nós "fbm" (Perlin) e "beehive" adaptadas para WebGL 1 no fundo animado (`components/ShaderBackdrop.tsx`). https://github.com/RodZill4/material-maker
- **bgfx** (BSD-2) — a técnica do exemplo 38-bloom (camada emissiva reduzida, desfocada e somada) serviu de referência para o bloom em Canvas 2D; nenhum código copiado.
- **Claude-Code-Game-Studios** (MIT) — guia de navegação e feedback usado nas durações das transições (troca 200+200 ms, empilhar 250 ms, movimento reduzido = fade de 100 ms).

## Carros (sprites)
- **2D Race Cars**, de looneybits — https://looneybits.itch.io/2d-race-cars — CC0. Monopostos (`public/cars/formula-*.png`), reduzidos, girados e recoloridos em tempo real com as cores de cada equipe.
- **2D Sport Cars**, de looneybits — https://looneybits.itch.io/2d-sport-cars — Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Protótipos, GT e turismo (`public/cars/proto-*.png`, `gt-*.png`, `touring-*.png`). Alterações: recorte, redução, recoloração da lataria nas cores da equipe e faixas de corrida desenhadas por cima. A atribuição também aparece na tela de entrada e na barra lateral do jogo.

## Fontes (SIL Open Font License, embutidas em `public/fonts/`)
Kanit, Barlow, Barlow Semi Condensed, Black Ops One, Racing Sans One, Russo One, Bungee e Abril Fatface, baixadas do repositório google/fonts e reduzidas ao alfabeto latino.

## Texturas do editor de emblemas
22 texturas PNG em tons de cinza e emendáveis (`public/emblem/textures/`), geradas proceduralmente para este projeto com NumPy e Pillow. Formas e modelos de emblema desenhados em código (`game/emblem.ts`). 

## Avaliadas e não usadas nesta versão (jogo web 2D em Next.js)
| Biblioteca | Motivo |
|---|---|
| Jolt Physics | Física de corpos rígidos em C++; a corrida é simulada por tempo de volta, não por física. Existe JoltPhysics.js (WASM) se um dia houver modo 3D. |
| Recast/Detour | Navmesh para NPCs; os carros seguem a spline da pista. |
| Terrain3D, Material Maker | Ferramentas para Godot. |
| ozz-animation, meshoptimizer, runtime do bgfx | Engine/renderização nativa em C++ ou malhas 3D; o jogo usa Canvas 2D. |
| voxelized_geometry_tools | Pacote de robótica (ROS). |
