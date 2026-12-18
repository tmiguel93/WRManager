# Novidades do Racing Manager

Cada versão nova entra no topo. A automação do repositório posta a versão do topo no Discord quando ela é publicada.
Formato de cada entrada: `## versão — data — título`, seguido de tópicos começando com `- `.

## 0.15.0 — 18/12/2026 — Estrutura, bastidores e motor próprio
- Acerto pode cair: a pista muda durante o fim de semana (temperatura, borracha, vento), e mesmo um acerto em 100% pode piorar do nada a cada saída ou da última saída até a classificação. Novo botão "Travar acerto": o acerto fica fechado e não corre mais esse risco.
- Bastidores da votação do regulamento: mande representantes para até 5 equipes da sua categoria para comprar o voto delas. Custa caro, equipes grandes resistem mais, e cada representante a mais aumenta a chance de a federação descobrir (multa de 1,5 vez o valor e reputação em queda). Aparece na tela Equipe durante a janela e na votação.
- Agora cada equipe da categoria tem seu voto, e são 4 propostas por ano. Regras novas: volta do reabastecimento, limite de jogos de pneus, novos fabricantes de motor, motor único, uma marca de pneu, guerra de pneus com 2 ou 3 marcas, peças com uso limitado, fim de semana compacto (2 treinos) e classificação de volta única.
- Fornecedores rebalanceados: quem anda mais quebra mais e cobra mais. Quebras ficaram bem mais frequentes, a diferença entre marcas pesa mais nas categorias de cima, e os fornecedores evoluem (ou pioram) de uma temporada para a outra.
- Instalações vão até o nível 10, com custo e prazo em escala Fibonacci. Setores que dão mais desempenho custam mais: o túnel de vento custa bem mais que a Academy. Quem já tinha instalações não perde nada: o nível antigo vira o novo equivalente (o 5 virou 9).
- Novo setor: Desenvolvimento de Equipe. Ele faz todos os projetos do carro renderem mais, e no nível 10 a equipe pode fabricar o próprio motor. O motor próprio nasce bem atrás dos fornecedores e pouco confiável, tem custo de programa a cada 4 semanas e é desenvolvido na tela do Carro como as outras peças.

## 0.14.0 — 17/12/2026 — Fim de semana de verdade
- Fórmula: três treinos livres antes da classificação. Você mexe em 5 ajustes do carro (asa, suspensão, altura, marchas e balanço de freio) e o piloto diz no rádio o que sentiu. A pista não vem com o acerto pronto.
- Cada piloto tem seu estilo de acerto e seu nível de feedback. Piloto com pouco feedback pode ler errado e piorar o carro. O acerto vale de 0% a 100% e muda o tempo de volta na classificação e na corrida.
- Classificação em Q1, Q2 e Q3 com eliminação. Você escolhe pneu, voltas lançadas e abordagem em cada sessão.
- Parc fermé: o piloto larga com o pneu da última sessão que disputou, já gasto pelas voltas que deu nele.
- Parada obrigatória em todas as categorias de fórmula: na pista seca é preciso usar dois compostos diferentes, ou o piloto é desclassificado. Você monta o plano de paradas pneu por pneu.
- Endurance: sessão adaptativa de 30 minutos (mande um, dois ou os três pilotos; quem tem mais feedback lê melhor o carro) e classificação de 1 hora com todos na pista, volta de aquecimento e combustível escolhido por saída.
- Endurance: o combustível agora pesa. Escolha quanto colocar na largada e em cada reabastecimento, e mude isso durante a corrida.
- Clique no card de qualquer piloto para abrir a ficha completa: gráfico de atributos em hexágono, números da carreira, estilo de acerto, características e contrato.

## 0.13.0 — 17/12/2026 — O servidor manda no jogo
- Toda ação do jogo agora é executada pelo servidor: contratar, negociar, avançar semana, desenvolver o carro, patrocínios, dilemas e o resto. O navegador só diz o que você fez.
- O save não vem mais do navegador. Mexer no jogo pelo console do navegador não muda nada no jogo salvo.
- As corridas são refeitas pelo servidor com as suas decisões (classificação, estratégia, ritmo, box, rádio e ordens de equipe), e o resultado oficial é o do servidor. Para quem joga limpo, o resultado é o mesmo que aparece na tela.
- Jogo aberto em duas abas: se uma aba ficar para trás, ela recarrega o jogo do servidor e avisa, em vez de apagar o progresso da outra.
- Ninguém é mais suspenso automaticamente.
- Correção: elogiar ou criticar um piloto na imprensa vale uma vez por corrida.

## 0.12.0 — 16/12/2026 — Jogo limpo
- O servidor agora confere cada save: dinheiro, atributos, peças, resultados e contratos precisam bater com o que é possível jogando.
- Save alterado é descartado e o jogo volta do último save limpo.
- Quem alterar o jogo ou abrir o console do navegador durante a partida é suspenso em escada: 4h, 8h, 12h, 24h, 3 dias, 7 dias e depois bloqueio permanente.
- Correção: alguns pilotos mudavam de nome sozinhos ao abrir o jogo. Agora todo nome é único e fixo.

## 0.11.0 — 16/12/2026 — Contratos que se rompem, dilemas e pilotos pagantes
- Patrocinadores agora cobram resultado: cada contrato tolera 3 ou 5 corridas seguidas sem cumprir meta. Passou disso, ele pode romper e a vaga fica livre.
- A equipe também pode romper um patrocínio, pagando 40% do que já recebeu (mínimo de 10% do valor anual).
- Pilotos com moral abaixo de 20 por duas semanas podem romper o contrato e pagar metade da multa à equipe.
- Piloto em boa fase pode receber proposta de uma equipe da categoria de cima: liberar e receber a multa, ou segurar e lidar com a moral baixa.
- 17 dilemas da semana: número do carro, status de 1º piloto, aumento, evento do patrocinador, pintura, mecânicos, investidor, simulador e outros. Cada escolha mexe em dinheiro, desenvolvimento, patrocínio ou moral.
- Pilotos pagantes: trazem dinheiro a cada corrida que disputam, e o valor cresce com a categoria. Contrate como titular ou como reserva que entra antes da corrida, nunca no lugar do 1º piloto.

## 0.10.0 — 16/12/2026 — Jogo no celular
- Menu fixo embaixo, com Painel, Pilotos, Mercado, Patrocínio e Mais.
- Tudo cabe na tela do celular: tabelas e filtros rolam de lado dentro do próprio quadro.
- Dicas das siglas abrem com um toque.
- Pinça com dois dedos para dar zoom na pista durante a corrida.
- Página inicial mais legível.

## 0.9.0 — 15/12/2026 — Patrocínios, estrelas e grids cheios
- Ofertas de patrocínio agora vencem, há mais empresas e os valores subiram.
- Peça aumento por porcentagem; se recusarem, às vezes voltam com um meio-termo.
- Filtro de ofertas: Principal, Secundário e Cabem numa vaga.
- Novos perfis de piloto: Superstar (atrai patrocínio, mas cai na noitada) e Encrenqueiro (briga, leva multa, se envolve em toques).
- Endurance com 24 equipes por categoria e 3 classes no Turismo Regional.
- O carro agora para de verdade na garagem da equipe no pit stop.
- Pilotos não repetem nome, e os da sua Academy negociam sem exigir categoria superior.

## 0.8.0 — 15/12/2026 — Mercado mais completo
- Dicas explicando cada sigla de atributo.
- Filtros no mercado: idade, geral, potencial, salário, multa, nacionalidade, característica e atributo mínimo.
- Pilotos de fórmula, de endurance e polivalentes; fora da especialidade rendem um pouco menos.
- Mais pilotos livres no endurance.
- Extrato do caixa: o que entrou e saiu, item por item.
- Classificação mostra a posição geral e na classe.

## 0.7.0 — 15/12/2026 — Negociação transparente
- O piloto explica por que recusou, fator a fator.
- Contrapropostas: salário menor com luvas maiores, contrato mais longo, 1º piloto, multa menor.
- Resumo animado ao passar a semana: caixa, notícias e próxima corrida.

## 0.6.0 — 15/12/2026 — Comemorações e conversa com o piloto
- Festa no Painel a cada vitória e tela de campeão (piloto ou equipe).
- Elogie ou cobre o piloto no rádio e na imprensa: mexe na moral, e moral baixa faz errar mais.
- Contagem de paradas de cada piloto na corrida.

## 0.5.0 — 15/12/2026 — Lesões, zoom e desenvolvimento
- Vagas de patrocínio visíveis no carro; o Comercial nível 5 abre mais 2.
- Zoom no mapa da corrida com os acontecimentos marcados na pista.
- Acidentes podem causar lesão de 2 a 4 semanas: suba alguém da Academy ou contrate um reserva.
- A linha Engenheiro desenvolve duas peças ao mesmo tempo.

## 0.4.0 — 15/12/2026 — Punições, chuva e ordens de equipe
- Punições reais: limites de pista, toques, largada queimada, velocidade no pit.
- Chuva que começa, para e volta, com pneu intermediário.
- Ordens de equipe que mexem na relação entre os pilotos.

## 0.3.0 — 15/12/2026 — Bandeiras e safety car
- Bandeira amarela, VSC, safety car, vermelha, FCY e slow zone, como nas corridas de verdade.
- Tempos de box mais realistas; carro batido é retirado da pista.

## 0.2.0 — 15/12/2026 — Endurance e turismo
- Nova carreira de endurance e turismo: 3 pilotos por carro, várias classes na pista e provas de até 24 horas.
- Carros novos e velocidades 1×, 2× e 4×.

## 0.1.0 — 15/12/2026 — Lançamento
- Monte sua equipe do zero: pilotos, fornecedores, patrocínios, fábrica e Academy.
- Da Fórmula Base ao grid mundial, com promoção ao terminar entre os três primeiros.
