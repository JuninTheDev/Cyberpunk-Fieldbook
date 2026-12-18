# O motor da mesa e o do Foundry 14

Comparação de 2026-12-16. O lado do Foundry saiu do código do cliente dele instalado neste PC (14, só lido, nada copiado).
O nosso saiu de medida: `node Tabletop/medir.js` (o servidor) e `node Tabletop/medir.js --tela` (o navegador).
**O Foundry não foi medido com a mesma cena:** a comparação com ele é de como cada um faz, não de velocidade.

## Onde a nossa base é melhor

| | Foundry 14 | A nossa mesa |
|---|---|---|
| **Segredo** | O navegador do jogador recebe o token escondido e decide não desenhar (`Token#isVisible`): quem abre o console vê. | O servidor só manda o que cada um pode ver: o escondido, o atrás da parede e a porta secreta não saem dele. |
| **Parede** | Quem confere o passo contra a parede é o navegador (`checkCollision`). | O servidor confere cada passo. |
| **Compra na wiki** | Só entra com o mundo aberto e o mestre conectado. | Entra na hora, com a mesa fechada (parte 2). |
| **Mesas ao mesmo tempo** | Uma por licença. | Uma por campanha, todas juntas. |
| **Entrar** | Baixa o mundo inteiro. | Baixa a cena: 107 KB para o jogador, com 1.000 paredes. |

## O que estava pior e mudou agora

A cena da medida: 1.000 paredes, 40 luzes, 40 tokens, 7 pessoas ao vivo, 13 cenas no mundo. Antes e depois, um logo em
seguida do outro, no mesmo PC:

| | Antes | Agora |
|---|---|---|
| O mestre muda uma luz (para todos) | 809 KB | 15 KB |
| Uma porta abre (para todos) | 703 KB | 1,1 KB |
| Gravar um passo no disco | 3.707 KB | 178 KB |
| Responder a um passo | 7,8 ms | 4,8 ms |
| 100 passos ao mesmo tempo | 603 ms | 296 ms |
| Uma mensagem no chat | 3,1 ms | 1,2 ms |

- **A gravação (`mesa-guarda.js`):** um arquivo por cena, só o que mudou, com a wiki atendendo entre uma cena e outra. No
  Foundry também vai só o documento que mudou.
- **Arquivo estragado:** antes, um `mesa.json` ilegível virava uma mesa vazia, que gravava por cima. Agora ele fica de
  lado e o resto abre.
- **O envio:** paredes, luzes, tiles e notas vão por diferença. Antes a cena toda ia de novo, e mexer numa luz cancelava o
  arrasto de token que um jogador estivesse fazendo.
- **O disco:** a lista de campanhas era lida do disco várias vezes a cada passo de cada token.

## O que ainda perde para o Foundry

| | Foundry 14 | A nossa mesa hoje | Quem faz |
|---|---|---|---|
| **Luz** | 23 animações | Soma e multiplica como ele, com cor, cone e sombra de borda suave; 3 animações | Parte 3, feita |
| **Explorado** | Guardado no servidor, por pessoa | Igual | Parte 3, feito |
| **Caminho** | Paradas no meio, e o token anda por elas | Igual, e a linha muda de cor ao passar do MOVE | Parte 3, feito |
| **Modos de visão** | Uns dez | Dois: a normal e a no escuro | Parte 3, feito |
| **Desfazer** | Ctrl+Z em cada camada | Só no ataque | Parte 6, começada |
| **Vários tokens juntos** | Laço, mover e apagar em grupo | Um por vez | Parte 6, começada |
| **Escuridão como fonte** | Área de trevas (2 animações) | Não tem | Depois da fase 1 |
| **Regiões** | Teleporte, terreno difícil, gatilho ao entrar | Não tem | Depois da fase 1 |
| **Andares** | Níveis na mesma cena | Uma cena por andar | Depois da fase 1 |
| **Som com lugar** | Ouve mais perto da fonte, a parede abafa | Som igual para todos | Depois da fase 1 |
| **Grade hexagonal** | Sim | Só quadrada | Não precisa: o Cyberpunk RED usa quadrado |

## A tela

O trabalho de cada quadro com a cena da medida, sem contar a placa de vídeo. O monitor do PC pede um quadro a cada 8,3 ms; um
celular comum, a cada 16,7 ms. "Lento" é este PC imitando um 6 vezes mais devagar (`CPU=6 node Tabletop/medir.js --tela`).

| O jogador | Neste PC | Lento |
|---|---|---|
| Parado | 0,1 ms | 1,0 ms |
| Zoom e arrasto do mapa | 0,7 ms | 6,7 ms |
| O token dele andando | 1,0 ms | 8,6 ms |
| Uma porta abrindo | 1,0 ms | 8,7 ms (o pior quadro, 25 ms; antes, 75) |

- O mestre, no lento: 6,4 ms no zoom (eram 10,9) e 6,2 ms na porta. Com 4.000 paredes, neste PC, tudo fica abaixo de 2 ms.
- O canvas 2D basta para esta carga: trocar para WebGL, como o PIXI do Foundry, não se paga agora.
- **O que deixou leve (a parte 3):**
  - cada luz guarda a figura dela. A porta que abre só refaz as luzes que a têm no alcance, e no máximo 6 ms por quadro;
  - o corpo do token e cada rótulo ficam prontos numa tela à parte, e o que está fora da tela não é desenhado;
  - no servidor, a vista de cada token anda pelas células sem criar nada: 0,3 µs por vista (eram 3), e 100 passos ao mesmo
    tempo levam 194 ms (eram 296).
- Não medido: um celular de verdade e um mapa grande de vídeo.
