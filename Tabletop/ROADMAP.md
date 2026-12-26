# Mesa da wiki: o caminho para substituir o Foundry

**Decisão do usuário (2026-10-20):** a mesa da wiki vai **substituir o Foundry completamente**. O HP mexido na mesa volta para a ficha, e as cenas do Foundry vêm para a mesa.

**Como usar este arquivo:**

- Cada item tem um código (M1, M2…).
- `[x]` é feito; `[~] (sessão)` é reservado, com push antes de começar; `[ ]` está livre.
- A ordem é a recomendada: a Fase 1 é o mínimo para jogar uma sessão sem o Foundry.
- Cada item fecha com teste em `mesa.test.js` (ou na suíte do projeto) e mutações que caem.

**A ordem combinada (2026-10-21):**
1. M9 (feito);
2. M7 (feito);
3. M11 (feito em paralelo, pela sessão tabletop-a9);
4. M23, a mesa limpa (feito; pedido do usuário em 2026-10-21: "antes do M12");
5. M12 (feito);
6. um ensaio no teste, num PC e num celular (o usuário, enquanto a Fase 2 anda: "Fase 2 enquanto você ensaia");
7. o M4, quando o usuário aprovar.

Para desligar o Foundry, da Fase 2 só são obrigatórios o M15, o M16 e o M18 (e o M13, se o grupo tiver netrunner). Os três estão feitos.

## Fase 0: feito

- [x] **M1 · Mesa básica:** cenas com mapa e grade, tokens, névoa pintada pelo mestre, régua com DV por alcance, ping, cursores, rolagens do RED pelo servidor, iniciativa. O servidor filtra o que cada um recebe.
- [x] **M2 · HP do personagem ↔ ficha:**
  - **Onde fica:** o HP da mesa fica em `doc.jogo` (`personagem-jogo.js`).
  - **Até a virada:** vale o mais recente entre a mesa e o Foundry (`doc.mesa`).
  - **Quem mostra:** a ficha, a lista de Personagens e a mesa mostram o mesmo número.
  - **Ficha → mesa:** a mesa confere as fichas a cada 4 segundos.
- [x] **M3 · Importar as cenas do Foundry** (`importar-foundry.js`):
  - **O que vem:** o mapa (imagem ou vídeo), a grade (com o deslocamento), os tiles, os tokens, as paredes com as portas (e a visão ligada, se a cena tinha) e as luzes (guardadas).
  - **Tokens:** o personagem da wiki, a ficha de NPC da wiki ou um token livre com a imagem e o HP do ator.
  - **Testado** com as 13 cenas do backup de 12/10.

## Fase 1: jogar uma sessão sem o Foundry

- [ ] **M4 · Entrar no projeto:**
  - a rota `/mesa` e a API no `server.js`;
  - **Mesa da wiki** na barra lateral (quantos estão nela);
  - o `mesa.test.js` no `tests/validar.js`;
  - o caminho do `require` de `personagem-jogo.js`;
  - os dados em `/srv/fieldbook/dados/mesa/` conferidos no backup.
- [x] **M5 · Editar tiles e tokens no mapa:**
  - **Tiles (mestre, ferramenta T):** pôr (imagem ou vídeo), mover e mudar o tamanho (encaixa na grade; Shift solta), girar, esconder, mudar a transparência, a ordem e apagar.
  - **Tokens:** nome, tamanho, cor e imagem (de NPC e token livre) pelo cartão, em **Aparência**.
  - **Margem:** em volta do mapa, como o padding do Foundry. O token pode esperar ali, fora do mapa; a do Foundry vem na importação.
  - **Testado:** 2 testes e 11 mutações que caem.
- [x] **M6 · Visão pelas paredes** (`mesa-visao.js`, a mesma conta no servidor e no navegador):
  - **Paredes e portas:** o mestre desenha (ferramenta Paredes, W) parede, porta, porta secreta e janela; as do Foundry vêm com o tipo de lá.
  - **Portas:** o jogador abre e fecha a porta que um token dele vê; a trancada e a secreta são do mestre.
  - **Linha de visão:** com a visão ligada, cada jogador vê o que os tokens dele veem. **O servidor nem manda os outros tokens.**
  - **Explorado:** o que o jogador já viu fica na penumbra, guardado no navegador dele; o mestre manda esquecer.
  - **Passo:** parede e porta fechada param o token do jogador (com a visão ligada ou não).
  - **Testado:** 4 testes, 22 mutações que caem, e as 3 cenas com paredes do backup (até 3 ms por cálculo).
  - **Rápido com muitas paredes:** um índice das paredes por célula do mapa; cada raio só olha as paredes perto dele. Com 4000 paredes, o cálculo caiu de 1,1 s para 14 ms; conferido contra a conta antiga em cenas aleatórias.
- [x] **M7 · Ficha de jogo na wiki** (tudo que muda na mesa, em `doc.jogo`, pela regra do `personagem-jogo.js`):
  - **Vai para a ficha:** HP, SP (com a ablação), Sorte, a munição no pente (e qual), as lesões críticas, o Death Save, e agora a Humanidade (o EMP cai junto), o dinheiro, o IP e a reputação.
  - **O mestre muda os números** (aba Fichas → **Ficha**): soma ou tira, com o motivo. Vai para o extrato da ficha (as últimas 30) e para o registro, que só o mestre e o dono veem. O IP dado pela wiki soma no da mesa.
  - **O equipamento:** cada item equipado, carregando ou guardado (o dono e o mestre mudam).
    - A armadura vestida dá o SP e a penalidade (−REF, DEX e MOVE).
    - Uma armadura por local, e quem sai guarda a própria ablação.
    - A arma guardada sai da mesa.
  - **A munição da ficha:**
    - a do pente da montagem sai da caixa (como o Foundry na importação);
    - recarregar gasta a caixa;
    - dá para escolher a munição: o balote tira o cartucho da espingarda, e o que estava no pente volta para a caixa.
    - O mestre acerta a quantidade da munição e do equipamento.
  - **Ao vivo:** a ficha muda na tela do dono e do mestre (evento `fichas`); a ficha da wiki confere a cada 30 segundos e mostra "Na mesa da wiki".
  - **Personagem sem Foundry:** entra na mesa direto da criação (os de teste são assim).
  - **Testado:** 8 testes e 39 mutações que caem, mais a conferência no Edge (mestre, jogadora, cartão, celular e a ficha da wiki).
  - **Depois:** a compra pela loja (M15) e a instalação de cyberware (M16) também mexem na ficha da mesa.
- [x] **M8 · Combate** (o Fluxo de Combate, em `mesa-combate.js` e `mesa-regras.js`):
  - **Ataque:** com a arma da ficha (STAT + perícia + 1d10, e a Sorte), contra a DV pelo alcance medido ou contra a esquiva às cegas do alvo. Tiro, só com REF 8+; corpo a corpo, sempre.
  - **Dano:** com a armadura (SP, ablação; faca e artes marciais com metade do SP), cabeça ×2 e a lesão crítica com dois 6.
  - **Tipos de ataque:** tiro, mirado (−8), autofogo, fogo supressivo (Suprimido), corpo a corpo, briga e explosivo (área de 10 × 10 m).
  - **Mortalmente Ferido:** lesão a cada acerto, Death Save no começo da vez, a morte e a vez pulada.
  - **Desfazer** (o mestre): volta o HP, o SP, as lesões e a bala.
  - **Falta:** a espingarda com cartucho (passou para o M9).
- [x] **M9 · Armas de 2077 e a espingarda com cartucho** (`mesa-2077.js`, `mesa-regras.js`, `mesa-combate.js`), como o `armas2077.mjs` e o Fluxo de Combate do Foundry:
  - **O perfil:** a classe e as regras de cada arma vêm do `system-2077.js` (a mesma lista do build do Foundry). Da ficha vêm o Rebuild instalado, a munição carregada, a qualidade e o cromo.
  - **Power:** o modo Ricochete (−4; −2 com o Ballistic Coprocessor) e a lesão crítica com 10 de dano bônus.
  - **Smart:** +1, a trava sem a conexão, e a segunda chance da munição Smart melhorada (14 + 1d10, com as penalidades do tiro).
  - **Tech:** carregar (no cartão), a metade do SP no tiro carregado e a carga que sai no tiro ou em 20 rodadas (a Omaha fica até o fim do turno).
  - **Cada arma:** balas por tiro e o dano com menos balas, a trava de balas mínimas, o dano fixo e o do tiro mirado, os dois canos, os dois alvos, o ferrolho, a coronha, só Smart melhorada e a lesão de quem não aguenta o coice.
  - **Qualidade excelente:** +1 em qualquer arma.
  - **Cartucho:** DV 13 e 3d6 (rolado uma vez) em todos à frente até 6 m e à vista. "À frente": 45° para cada lado do alvo escolhido.
  - **Desfazer:** volta também a carga e o ferrolho.
  - **Testado:** 11 testes e 75 mutações que caem, mais a conferência no Edge (o cartão e o ataque do Jax e da Nyx de teste, que agora têm armas de 2077).
  - **Falta:** o autofogo com −2 da Pozhar (a regra está só no texto) e a cobertura com HP (hoje é nota no cartão).
- [x] **M9b · Agarrar, arremessar e Artes Marciais** (`mesa-luta.js`; as regras em `mesa-regras.js`; o ataque, o escudo humano e o registro do turno em `mesa-combate.js`), como o C10 e o agarrão da `sistema-v14`:
  - **Agarrar:** DEX + Briga contra DEX + Briga (o empate é de quem resiste, que rola na hora). Agarrados, −2 em tudo para os dois (o ataque, a defesa, o teste pelo token); quem é agarrado não anda e é arrastado; ninguém usa arma de duas mãos.
  - **Agarrando:** Estrangular (o BODY direto no HP; abaixo de 0, fica com 1 e desmaia; três rodadas seguidas, desmaia), Derrubar (o BODY no HP, cai, acaba), Soltar e o **Escudo humano** (os tiros vão no agarrado, que não esquiva; o corpo a corpo e o mirado na cabeça não; morto, é um escudo com HP igual ao BODY). Agarrado: Escapar (o empate é de quem segura).
  - **Caído e inconsciente:** caído não anda até Levantar-se; inconsciente não age nem esquiva. Quem agarra e morre ou desmaia solta.
  - **Arremessar:** a arma branca e as de arremesso do Black Chrome (DEX + Atletismo, a DV do lança-granadas, até 25 m; a branca não ignora metade do SP). A arma fica no chão até pegar (`largada` na ficha).
  - **Artes Marciais:** a arma de cada forma (o dano pelo BODY, metade do SP) e os 8 movimentos: os golpes (Quebra-ossos, Ponto de pressão, Voadora) pelo ataque; Desarme combinado (a arma fica com quem desarmou, marcada na ficha de quem perdeu, ou cai), Aperto de ferro, Combinação quebra-armadura, Contra-queda, Escape de agarrão e Recuperação contra a DV.
  - **O registro do turno:** cada ataque resolvido no combate (quem, em quem, a classe da arma, se pegou, se desviou), a vez de cada um e os metros andados. Os requisitos "neste turno" e "desde o seu último turno" saem dali; o mestre confirma por cima, e fora do combate quem age confirma.
  - **Fica de fora:** a arma tomada não passa para a ficha de quem desarmou (o mestre decide); a mesa não conta as Ações (o golpe no lugar dos 2 ataques); o Braço quebrado não larga a arma sozinho; agarrar com as mãos ocupadas só avisa.
  - **Testado:** 10 testes, 93 mutações que caem, os cenários criador, cyberware, economia, Foundry e contas, e a conferência no Edge (a jogadora agarrando com o escudo humano, o cartão, o chat, o ataque com Arremessar e Agarrar; o mestre com o monge de Karatê e Judô; o celular agarrado).
- [x] **M26 · As regras de combate que faltavam, como o sistema do Foundry 14** (sessão KouArt, 2026-12-20). O pedido do usuário: "Regras de combate", da comparação da mesa com o Foundry. Em ondas:
  - [x] **Onda 1 · As munições especiais e os efeitos que duram** (`mesa-regras.js` `MUNICOES`, `mesa-2077.js` `municaoDe`, `mesa-combate.js`; a regra na wiki, Equipamento → Munição, p. 344–347, e o código do sistema, `foundry-sistema/scripts/municoes.mjs`):
    - **O tipo da munição** vem da caixa carregada (o catálogo), do nome (a ficha do Foundry) ou do nome da granada do NPC. Recarregar com outra caixa troca o tipo.
    - **Perfurante:** 2 de SP. **Borracha:** sem lesão, sem ablação, e não deixa abaixo de 1 HP quem tinha mais de 1. **Expansiva:** o Objeto estranho alojado traz outra lesão, sem o segundo +5.
    - **Incendiária:** o dano que passa põe fogo (não acumula): 2 direto no HP no fim de cada turno dele, até **Apagar o fogo** (o dono ou o mestre).
    - **Inteligente:** só dispara com a Luneta de Mira (quando a ficha diz o cromo); o tiro único, o mirado e o míssil que erram por até 4 tentam de novo com 10 + 1d10.
    - **Sem dano:** biotoxina e venenosa (3d6 e 2d6 direto no HP), sonífera (dorme e cai; o dano ou a Ação de outro acorda), flashbang (Olho e Ouvido danificados, sem o +5), gás (só olhos de carne: dois cyberolhos não pegam) e EMP (o mestre escolhe as 2 peças). O alvo rola o teste na hora (Resistir Tortura/Drogas, ou Cybertecnologia no EMP; o empate falha), sem a Sorte. A fumaça só fica como nota.
    - **1 minuto = 20 rodadas:** o efeito acaba sozinho na rodada dele (as lesões do efeito saem; as de antes ficam). Fora do combate, o mestre encerra no cartão.
    - **Na tela:** o cartão do ataque diz a munição, o teste e o efeito; o token mostra Em chamas, Dormindo, Ofuscado e EMP (no mapa e no HUD); o HP do NPC não vai aos jogadores, nem pelo dano direto. O desfazer volta o fogo e os efeitos.
    - **Testado:** 10 testes (`mesa-municoes.test.js`), 27 mutações que caem, e a prova no navegador (o tiro incendiário, o fogo no fim do turno, Apagar o fogo, a flashbang e Encerrar).
  - [x] **Onda 2 · Os perigos do ambiente, Correr, Reconhecimento, a luneta e a Pozhar** (`mesa-regras.js` `PERIGOS`, `mesa-combate.js` a operação `perigo` e `correr`, `mesa-api.js` o modo `reconhecimento`; a regra na wiki, "Outras formas de se ferir", p. 180–181, "Seu turno", Reputação, o catálogo e o `system-2077.js`; o comportamento do sistema do Foundry 14, C38 e C41):
    - **O mestre põe o perigo** no cartão do token ("Perigo do ambiente"), com o desfazer no cartão do chat. O perigo não é ataque: não rola lesão crítica (nem a do Mortalmente Ferido).
    - **Fogo** brando 2, intenso 4, mortal 6 no fim do turno, até Apagar o fogo; não acumula, vale o maior (com o da incendiária também). **Afogamento:** o fôlego dura BODY minutos; **Sem ar**, o BODY direto no HP no começo da vez, até **Respirou**. **Eletrocução:** 6d6 (a armadura absorve) agora e no fim de cada turno, até **Afastou-se**.
    - **Queda:** 2d6 a cada 10 m (a armadura absorve) e Atletismo DV15, ou a Perna quebrada (+5); abaixo de 10 m, nada; duas cyberpernas anulam até 30 m. **Veneno:** WILL + Resistir Tortura/Drogas contra DV11, 13 ou 15, e 1d6, 2d6 ou 3d6 direto no HP; a **droga**, o mesmo teste, com o efeito do mestre. **Radiação:** alta 2, extrema 6 no fim do turno, até **Saiu da zona**; a baixa fica com o mestre.
    - **Correr** (no cartão, na vez dele): gasta a Ação, até MOVE × 4 m no turno, uma vez por turno; caído, inconsciente, agarrado ou num veículo não corre.
    - **Reconhecimento** (no cartão): 1d10 abaixo da Reputação da ficha; o empate falha.
    - **Luneta de precisão** montada na arma: +1 no tiro único ou mirado a 51 m ou mais. **TeleOptics:** +1 só no mirado, a 51 m ou mais. Não acumulam. **Pozhar:** −2 no autofogo, que gasta 6 balas (a DV pela tabela da SMG).
    - **Na tela:** o token mostra Em chamas (quanto por turno), Eletrocutado, Sem ar e Radiação (no mapa e no HUD); o HP do NPC não vai aos jogadores, nem no fim do turno.
    - **Testado:** 9 testes (`mesa-perigos.test.js`), 47 mutações que caem, e a prova no navegador.
  - [x] **Onda 3 · A cobertura com HP, a correção e o tratamento das lesões e as Ações do turno** (`mesa-regras.js` `COBERTURAS`, `tratamentoDaLesao` e `acoesUsadas`, `mesa-combate.js` as operações `cobertura`, `lesao.tratar` e `lesao.voltou`; a regra na wiki, "Cobertura", p. 182–183, a tabela de lesões críticas e "Seu turno", p. 168; o comportamento do sistema do Foundry 14):
    - **Proteger-se** (no cartão: o material e a espessura): o tiro acerta a cobertura, que tem o HP da tabela (aço 50/25, pedra 40/20, vidro blindado 30/15, concreto 25/10, madeira 20/5, gesso 15; gesso fino não é cobertura). Quebrada, o dano que sobra se perde, menos o do explosivo, que passa inteiro. Não protege do corpo a corpo nem do ricochete; a arma Tech carregada atravessa a fina (a Nekomata, as duas). Quem está em cobertura não rola contra o fogo supressivo. O HP é do token (o trecho atrás dele), e o desfazer o devolve.
    - **Correção rápida e tratamento** (no cartão, em cada lesão; "Quem trata" escolhe o token): TECH + a perícia da tabela (Primeiros Socorros, Paramédico ou Cirurgia; vale a melhor da ficha) + 1d10 contra a DV, e o empate falha. A correção tira o efeito até o **Voltou** (e a lesão não soma no Death Save); a que "a correção resolve de vez" sai. O tratamento tira a lesão da ficha e não é em si mesmo. A correção fica no token, não na ficha.
    - **As Ações do turno:** o cartão de quem tem a vez diz as Ações gastas (Atacar, Correr, Recarregar, Apagar o fogo, Correção rápida; a arma de CDT 2 dispara duas vezes com uma Ação) e quanto andou do limite (MOVE × 2; correndo, × 4). A mesa conta, não trava.
    - **O "Fim do turno" do Painel Tático** aparece de novo (a vez chegava como o id do token, e o botão nunca aparecia).
    - **Testado:** 7 testes (`mesa-cobertura.test.js` e um em `mesa-2077.test.js`), 58 mutações que caem, e a prova no navegador.
- [x] **M27 · O mapa, como o Foundry 14** (sessão KouArt, 2026-12-22; fechado com a onda 5). O pedido do usuário: "Seguir para o bloco 3", o mapa da comparação da mesa com o Foundry. Em ondas:
  - [x] **Onda 1 · A treva e a visão do cyberware, e mais animações de luz** (`mesa-luz.js`, `mesa-visao.js` `naTreva` e `pontoVisto`, `mesa-explorado.js`, `mesa-nevoa.js`, `mesa-api.js`, `mesa-2077.js`, `importar-foundry-14.js`, `mesa-luz-tela.js`; a regra na wiki: o Low Light / Infrared / UV, "ignora penalidades de escuridão", em Cyberware):
    - **A treva** (a fonte de escuridão do Foundry, a luz ao contrário): uma luz marcada "Treva" na ferramenta L, sempre um círculo e sem cor. No raio dela fica escuro mesmo de dia e com a luz global, nenhuma luz clareia, e o servidor não manda a ninguém o que está lá dentro; só a visão no escuro enxerga, no alcance dela. A parede de luz a segura. A escondida não vale, como a luz escondida. O explorado também não marca a treva, a não ser pela visão no escuro. O mestre a vê mais clara.
    - **A visão do cyberware:** o personagem com o Low Light / IR / UV na ficha enxerga no escuro sozinho (o cartão do token diz "enxerga (Low Light / IR / UV)", e o mestre não desliga). O mestre continua ligando a visão no escuro à mão em qualquer token.
    - **As animações:** além de tremular, pulsar e neon, o estroboscópio (boate), a sirene (giroflex), a faísca (curto-circuito) e a onda (respira devagar).
    - **A importação do Foundry 14:** a fonte de escuridão vem como treva (antes ficava de fora); a sirene e o giroflex do Foundry viram a sirene, a onda vira a onda e a energia vira a faísca.
    - **Fica de fora:** o −1 de "Iluminação noturna ou fraca" não é automático (o sistema do Foundry 14 também deixa na janela de rolagem); a treva não tem cone.
    - **Testado:** 7 testes novos (`mesa-luz.test.js`, `mesa-luz-tela.test.js`, `mesa-2077.test.js`) e o da importação refeito (a fonte de escuridão agora vem); 42 mutações que caem (uma equivalente saiu do código); a prova no navegador (o mestre põe a treva pela ferramenta; o Jax não vê o guarda nela, até o mestre ligar a visão no escuro dele).
  - [x] **Onda 2 · As regiões** (`mesa-regioes.js`, novo; `mesa-api.js` as operações `regiao.criar`, `regiao.editar` e `regiao.apagar` e o `token.mover`; `mesa-nevoa.js`; `importar-foundry-14.js` e `importar-foundry.js`; `mesa.js` a ferramenta E; a regra na wiki: Movimento, p. 169, "nadar, escalar e salto com corrida custam 2 m de movimento por metro"):
    - **A ferramenta Regiões** (E, no Construir ▸, só o mestre): o retângulo e o círculo arrastando, o polígono de clique em clique (o primeiro canto ou Enter fecha; Backspace tira o último; Esc desiste). Clicar numa escolhe; arrastar move; Delete apaga. No painel: o nome, se os jogadores a veem, o terreno, o teleporte e o aviso.
    - **O terreno difícil:** cada metro dentro dela custa × 2 (nadar, escalar), × 3 ou × 4; onde duas se cruzam, vale o maior. Os metros do turno no combate contam o custo, e a régua do arrasto diz "custa X m (terreno difícil)" e muda de cor pelo custo (o jogador, só nas regiões que vê).
    - **O teleporte:** quem entra numa região com destino aparece na região de destino (no centro do quadrado do meio dela), e o resto do caminho fica, como no Foundry 14; quem já está dentro e sai não vai. Na tela, o token aparece lá sem andar até lá; o explorado marca o caminho até a borda e onde chegou. Apagar a região de destino desliga o teleporte.
    - **O aviso:** o texto vai ao chat ao entrar ou ao sair, para todos ou só para o mestre; o do token escondido vai só ao mestre. (A mesa não tem a pausa do Foundry: a importada vira o aviso do mestre.)
    - **Quem vê:** o mestre vê todas com a ferramenta E (a escondida tracejada); fora dela, e os jogadores, só as visíveis, com a hachura amarela no terreno difícil. O jogador recebe só a forma e o terreno: o teleporte e o aviso ficam com o mestre.
    - **A cena copiada e a importada** trazem as regiões, com o teleporte para os ids novos. Importar de novo troca as do Foundry e mantém as que o mestre fez.
    - **A importação do Foundry 14:** o retângulo (girado vira polígono), o círculo, a elipse, o polígono, a linha, o cone e o anel (o círculo com o buraco), e o buraco; o custo do movimento (o de andar), o teleporte para outra região da mesma cena e do mesmo nível, o texto que sobe (ao entrar ou ao sair; o da vez e o da rodada ficam de fora) e a pausa. O resto (a escuridão, o efeito, a troca de nível, a macro…) fica de fora com o aviso. O comportamento, que no banco fica numa chave separada, vem junto da região.
    - **Fica de fora:** a região que barra o movimento (a mesa usa as paredes), o teleporte para outra cena e os avisos da vez e da rodada.
    - **Testado:** 5 testes novos (`mesa-regioes.test.js`) e 1 da importação (`importar-foundry-14.test.js`, e o do mundo inteiro com uma região); 72 mutações (71 mortas; a que sobrou era equivalente e a condição a mais saiu do código); a prova no navegador (o mestre põe as três formas e preenche o painel; a Ana vê só a lama, a régua diz "custa 12 m"; o aviso no chat; o Jax entra no esgoto e aparece na saída; o aviso do esgoto só para o mestre; arrastar e apagar). O passo do G4 que conta os botões do Construir ▸ foi de 7 para 8 (o botão novo).
  - [x] **Onda 3 · O desfazer e o grupo** (`mesa-gestos-servidor.js` as operações `camada.mover` e `camada.apagar` e o `mapa.desfazer`; `mesa-guarda.js` o `desfazer.json`; `mesa.js` o grupo no Construir e a pincelada da névoa; `mesa-gestos.js` os atalhos):
    - **Já existia:** o Ctrl+Z (tokens, paredes, luzes, tiles, desenhos e notas) e escolher, mover e apagar vários tokens juntos (o laço do Mover, o Ctrl+clique e o Delete). O desfazer ficava só na memória do servidor.
    - **O desfazer guardado:** a pilha de cada pessoa (a do mestre e a de cada conta, 30 passos) vai para o `desfazer.json` da campanha, fora do `mesa.json`; o servidor que reinicia continua desfazendo. Apagar uma cena tira da pilha o que se desfaria nela.
    - **O desfazer em todas as camadas:** as regiões (pôr, mover, mudar e apagar; apagar uma volta o teleporte das que iam para ela), os pontos de acesso da NET (quem estava conectado ao ponto que sai cai fora, como ao apagar) e a névoa: uma pincelada inteira é um Ctrl+Z só, mesmo quando vai ao servidor em vários pedidos; revelar tudo, cobrir tudo e ligar ou desligar também. Se a névoa mudou de novo depois (a cena importada de novo), o desfazer recusa, como nos tokens.
    - **O grupo nas camadas do Construir** (paredes, luzes, tiles, notas, regiões e áreas): Ctrl + arrastar no vazio escolhe as que têm o centro no retângulo; Ctrl + clique soma ou tira uma; arrastar uma escolhida move todas (de meio em meio quadrado; Shift solta); Delete apaga todas, com o Desfazer no aviso. Esc, um clique sem Ctrl ou trocar de ferramenta soltam. As escolhidas ficam com o contorno amarelo tracejado. Um Ctrl+Z desfaz o grupo inteiro.
    - **A pincelada da névoa:** arrastar o pincel pintava só o ponto onde começou (o gesto não tinha o ponto de início, e o movimento do mouse quebrava); agora pinta o caminho todo. A falha vinha do protótipo.
    - **Fica de fora:** refazer (o Ctrl+Y); os itens no chão e a configuração da cena (a grade, a luz, o fundo) não se desfazem; o ponto de acesso que volta começa a NET de novo (as corridas que estavam nele acabaram).
    - **Testado:** 6 testes novos (`mesa-grupo.test.js`); 39 mutações (37 mortas; as 2 que sobraram eram equivalentes, e o código a mais saiu); a prova no navegador (o mestre escolhe 3 paredes com Ctrl + arrastar, move, desfaz, apaga e volta pelo aviso; o Ctrl+clique nas luzes; duas regiões movidas juntas; uma pincelada de 11 pontos tirada num Ctrl+Z; e, depois de reiniciar o servidor, o Ctrl+Z desfaz a pincelada de antes).
  - [x] **Onda 4 · O som com lugar** (`mesa-som.js` a conta de quem ouve quanto; `mesa-som-tela.js` o que toca; `mesa-api.js` as operações `som.criar`, `som.editar` e `som.apagar` e o som da parede; `mesa.js` a ferramenta Sons; `importar-foundry-comum.js` os sons do Foundry; o comportamento dos sons ambiente do Foundry 14, no `sounds.mjs` e no `point-sound-source.mjs` dele):
    - **Já existia:** as playlists e a música da cena (o Áudio); a importação trazia os sons do lugar do Foundry só como uma playlist de ambiente, e a cena abria tocando o de maior alcance para todos.
    - **O som no mapa:** a ferramenta Sons (S) no Construir ▸ põe um som com um clique: o arquivo (um áudio da biblioteca ou um enviado ali), o nome, o raio em metros, o volume, se a parede o segura, se fica mais baixo de longe, repetir e a faixa de escuridão em que toca. Clicar escolhe, arrastar move, Delete apaga; o Desligado o cala sem apagar. O escolhido mostra até onde se ouve, recortado pelas paredes. O grupo (Ctrl + arrastar) e o Ctrl+Z valem nos sons.
    - **Quem ouve quanto, como no Foundry 14:** o volume cai na curva do Foundry até o raio (ou fica igual até lá, sem a curva); a parede que segura o som cala o som limitado por ela, e o que não é limitado passa abafado; a parede limitada deixa o som passar por uma e não por duas; a porta aberta deixa passar. O mesmo arquivo toca uma vez só, pelo ouvinte mais perto. O jogador ouve pelo token escolhido dele ou, sem escolha, por todos os dele; o mestre, pelos tokens do Ver como, pelo token escolhido ou, na ferramenta Sons, de onde está o mouse; sem nada disso, o mestre não ouve (como no Foundry). O volume é o do canal Ambiente de cada um, e a aba calada não toca.
    - **A parede e o som:** o painel da parede escolhida diz se ela segura o som, deixa passar por uma ou deixa passar. A parede sem esse número segura o som como segura o passo. O jogador recebe as paredes que seguram o som só quando a cena tem um som ligado, e o som escondido não chega a ele; o nome e o arquivo, só o mestre vê.
    - **Do Foundry:** os sons do lugar (do 12 e do 14) vêm no mapa da cena, com o raio na unidade da cena, o volume, as paredes, a curva, repetir, escondido e a escuridão; as paredes trazem o som. Importar de novo troca os sons do Foundry e mantém os que o mestre pôs. A playlist "Ambiente das cenas" continua, mas a cena não abre mais tocando o maior deles. Copiar para ▸ outra campanha leva os sons e os arquivos.
    - **Fica de fora:** o som do YouTube num lugar (só arquivos); os efeitos de som do Foundry (o tipo da base e do abafado: aqui o abafado é um filtro de graves); o mesmo ponto da música para todos (como no Foundry, cada um ouve do começo); até 100 sons por cena.
    - **Testado:** 6 testes novos (`mesa-som.test.js`), 2 nos importadores e as expectativas da importação trocadas (a parede com o som; a cena sem a música do lugar); 61 mutações, todas mortas depois de reforçar 5 testes (a que sobrou por ser equivalente saiu do código); o G4 com o Construir ▸ em 9 botões; a prova no navegador (o mestre envia um áudio e põe o som com um clique; ouve pelo mouse; a jogadora ouve pelo Jax; a parede cala, o som sem o limite passa abafado, e a parede que deixa passar nem vai à jogadora; a Nyx atrás da parede não ouve).
  - [x] **Onda 5 · Os andares** (`mesa-andares.js`, novo; `mesa-api.js` as operações `andar.criar`, `andar.editar`, `andar.apagar` e `token.andar`, a escada no `token.mover` e o andar no que cada um recebe; `mesa-nevoa.js` o explorado de cada andar; `mesa-combate.js`, `mesa-luta.js`, `mesa-netrun.js` e `mesa-itens.js` só no mesmo andar; `mesa.js` a aba Andares, o andar à vista e o andar do token; `importar-foundry-14.js` e `importar-foundry.js` os níveis; os níveis do Foundry 14, no `level.mjs` e no comportamento `changeLevel` dele):
    - **Já existia:** a cena de um andar só; um prédio era uma cena por andar, e a importação do Foundry 14 fazia uma cena para cada nível.
    - **Os andares da cena:** a aba Andares da configuração da cena cria o segundo (o mapa da cena vira o primeiro, "Térreo", com tudo o que já estava nela), dá o nome e o mapa de cada um, a ordem (o primeiro fica embaixo), o andar em que a cena abre e os andares que aparecem por baixo de cada um (o mapa de baixo, por baixo do de cima). Até 12 por cena. Apagar um andar desce os tokens ao primeiro e apaga o resto dele; o andar com item de personagem no chão não se apaga; sobrando um, a cena volta a ser de um andar só.
    - **Cada coisa no seu andar:** tokens, paredes, luzes, tiles, notas, regiões, sons, desenhos, pontos de acesso, itens no chão e a névoa. O que se cria vai para o andar à vista (o do pedido, senão o do token do pedido, senão o inicial). O mestre troca o andar à vista no alto da tela; o jogador vê o andar do token dele, e o seletor mostra só os andares onde ele tem token.
    - **A visão por andar:** o jogador não recebe o token, a nota, o ponto de acesso nem o item de outro andar; a parede, a luz e a névoa são as do andar; o explorado é de cada andar. A porta de outro andar não abre.
    - **A escada:** a região com "Escada: quem entra vai ao andar X" leva o token ao outro andar, no meio dela (sair e voltar desce); o teleporte vai à região de qualquer andar. Quem está no veículo vai junto; quem está dentro não muda de andar sozinho. O mestre leva o token a outro andar na configuração do token.
    - **As regras no mesmo andar:** o ataque, o segundo alvo, o fogo supressivo, o cartucho, a área da granada, a luta e os movimentos das Artes Marciais, o Jack In, a conexão direta e o ponto de acesso da NET (subir a escada derruba da NET), embarcar e pegar ou largar itens. O monte do chão é o do andar do token: largar no telhado, em cima do monte da rua, faz um monte novo no telhado.
    - **Do Foundry 14:** a cena com mais de um nível vira uma cena com andares (antes, uma cena por nível): o mapa e a frente de cada nível, o que aparece por baixo (`visibility.levels`), o nível inicial, cada coisa no nível dela, a troca de nível como escada (para o nível mais perto, o de cima primeiro) e o teleporte para a região de outro nível. O que vale em vários níveis vem uma vez em cada andar, com um aviso; o nível sem nada não vira andar. A cena copiada (Copiar para ▸) leva os andares e os mapas.
    - **Fica de fora:** os tokens e os tiles do andar de baixo por baixo do de cima (só o mapa aparece); a elevação em números; a janela do Foundry que pergunta a qual nível a escada vai (aqui, o mais perto); as cenas que já tinham sido importadas uma por nível continuam separadas.
    - **Testado:** 13 testes (`mesa-andares.test.js`) e 6 nos testes do combate, da luta, da NET e do Neuroport; o da importação refeito (uma cena com andares no lugar de uma por nível) e 1 novo; a expectativa das abas da configuração da cena (`tests/cenarios/mesa-janelas.js`, seis abas com Andares); 100 mutações (98 mortas depois de reforçar os testes; as 2 equivalentes, a carimbada a mais do `andar.criar` e o ambiente por andar na chave do explorado, saíram do código); o reforço achou um defeito (o item largado no telhado ia para o monte da rua, no mesmo ponto), corrigido; a prova no navegador (o mestre cria a Cobertura e põe o mapa dela por cima do térreo; a jogadora sobe a escada e passa a ver a Cobertura, com o raio de visão de lá; o mestre muda o andar da Nyx pela configuração do token e segue o token que subiu).
- [x] **M28 · A aparência e a sensação, como o Foundry 14** (sessão KouArt, 2026-12-23). O pedido do usuário: "Seguir para o bloco 4", da comparação da mesa com o Foundry. Em ondas:
  - [x] **Onda 1 · Os efeitos do ataque, com o som** (`mesa-efeitos.js` a ponte e o que cada um recebe; `mesa-efeitos-servidor.js` quem recebe; `mesa-efeitos-tela.js` o desenho e o som; `mesa-combate.js`; `pagina.js`; o comportamento e as decisões do sistema do Foundry 14: `foundry-sistema/scripts/regras-coreografia.mjs` e `regras-sons.mjs`):
    - **Uma fonte só:** o que aparece, quando e com que som é a coreografia do sistema do Foundry 14, e os sons são os que o usuário já tinha escolhido para ele. A mesa serve esses arquivos em `/mesa-efeitos/` (só eles) e desenha no canvas dela. Mudar um lá muda os dois.
    - **O que se vê:** o clarão do cano, o rastro da bala (a curva da Smart, a cor da Tech), a rajada, o cartucho, a flecha, a granada pelo ar, a explosão com a onda e o tremor (só com ela à vista), o golpe de cada arma branca; no alvo, o impacto, a armadura que segura, o escudo e a cobertura, o sangue estilizado, a esquiva, o crítico, o Flatline e o texto (−12 HP). A bala que erra para na parede.
    - **Dois tempos:** o tiro soa na hora; o que ele fez, só quando o alvo decide a defesa. O disparo não diz o resultado.
    - **Quem recebe:** o tiro, quem vê o atirador; o resultado, quem vê o cartão, e só dos tokens que vê. O escondido, o do escuro e o de outro andar não saem do servidor, nem o lugar deles. O HP não vai, só quanto perdeu.
    - **O som:** cai com a distância até o token de quem ouve, vai para o lado dele e sai abafado atrás da parede; o mestre sem token escolhido ouve por igual. Com a mesa em duas abas, só uma toca.
    - **Cada um no seu aparelho** (aba Áudio, Efeitos do combate): o volume (soltar toca uma prova) e o quanto aparece: Automático (reduz no celular e para quem pediu menos movimento), Completos, Reduzidos, Só o texto ou Desligados.
    - **Fica de fora:** o que fica na cena (a nuvem de fumaça ou de gás a rodada toda, o fogo no token), o quickhack, a NET, o Death Save, a recarga, o agarrão e os perigos (a onda 2). As armas de cyberware se reconhecem pelo nome.
    - **Testado:** 14 testes (`mesa-efeitos.test.js`), 41 mutações, todas mortas depois de reforçar 2 testes; os 7 cenários da mesa no navegador; e a prova no navegador (a folha com oito ataques em cinco instantes; um ataque de verdade com a defesa pendente; o crítico e a granada sobre o mapa).
  - [x] **Onda 2 · Os outros efeitos** (`mesa-efeitos.js` o que cada cartão vira; `mesa-efeitos-servidor.js` quem recebe; `mesa-efeitos-tela.js` o desenho; `mesa-combate.js`, `mesa-luta.js` e `mesa-netrun.js` marcam o cartão):
    - **Na hora:** o agarrão (o anel que fecha no alvo), a derrubada, o Death Save (o batimento, ou o FLATLINE), a recarga (só o som), o quickhack que passou, o Breach, o Jack In e o golpe da NET no netrunner (o glitch), e os perigos: fogo, choque, queda, sem ar, veneno, droga e radiação, também no fim da vez de quem queima.
    - **O que fica:** as labaredas no token em chamas e os raios no eletrocutado, enquanto durar; no nível Reduzido, parados.
    - **A fumaça:** a granada de fumaça que acerta deixa no mapa a área de 10 × 10 m por 1 minuto (20 rodadas). O desfazer do ataque a tira. O mestre a move ou apaga pela ferramenta das áreas (A); fora do combate, ela fica até ele apagar. O −4 de agir dentro dela continua na nota do cartão: o mestre aplica.
    - **Quem recebe:** o efeito anda junto do cartão do chat. O alvo que não percebeu o Jack In ou o quickhack não vê nada, e quem percebeu não descobre pelo efeito de onde veio.
    - **Fica de fora:** a granada de fumaça que erra (o lugar é do mestre); a nuvem dos outros gases, que pela regra age na hora e não fica; o som da recarga do NPC, que não conta bala.
    - **Testado:** 11 testes (`mesa-efeitos-outros.test.js`), 43 mutações, todas mortas depois de reforçar um teste; os 7 cenários da mesa no navegador; e a prova no navegador (seis efeitos em cinco instantes, o fogo, os raios e a fumaça sobre o mapa).
  - [x] **Onda 3 · Os tokens dinâmicos** (`mesa-arte.js` a folha, o giro e o armado; `mesa-arte-tela.js` o quadro, a janela e o cortador; `mesa-token-tela.js` o desenho; `mesa-api.js`, `mesa-combate.js`, `mesa-caminho.js`; as regras do sistema do Foundry 14: `regras-token-dinamico.mjs` e `regras-cortador.mjs`):
    - **O que muda a imagem:** a direção (8), a arma (mirando), o ferimento, inconsciente, caído e morto, com as regras que o usuário decidiu para o sistema. A arte não gira.
    - **O passo:** o token com folha anda a 3 quadrados por segundo, alterna Caminhando e Parado a cada meio quadrado e sobe até 4%. Armado, desliza mirando. A troca de pose dá um glitch curto; com menos movimento no aparelho, nem um nem outro.
    - **Uma folha só:** o navegador corta e junta os quadros numa imagem; sobe um arquivo por personagem, guardado na ficha dele ou na do NPC (todos os tokens dela). A cópia para outra campanha leva a do NPC.
    - **O giro:** quem anda olha para onde foi, e quem ataca, para o alvo; à mão, Shift e a roda ou o HUD.
    - **Armado:** o personagem, com arma equipada e na mão; o NPC não diz o que segura, e mira enquanto está no combate. Os outros veem a pose, não as armas.
    - **Fica de fora:** importar do Foundry as folhas que já existem lá; o Recarregando e as poses extras.
    - **Testado:** 8 testes (`mesa-arte.test.js`), 51 mutações, todas mortas depois de reforçar um teste; os 7 cenários da mesa; e a prova no navegador com uma folha desenhada para isso (o corte, as poses, a caminhada em oito instantes).
  - [x] **Onda 4 · Os dados 3D** (`mesa-dados.js` os dados de cada cartão, as formas e o movimento; `mesa-dados-tela.js` o desenho e o som; `mesa.js` o cartão que espera; `mesa-combate.js` manda os dados do dano no cartão):
    - **O servidor rola, a tela mostra:** o dado para na face que já saiu; nada se sorteia no navegador. O mesmo cartão rola igual para todos.
    - **O que rola:** o teste (com o segundo d10 do 10 e do 1), os dados livres, o ataque, a defesa, o dano, a lesão crítica, a luta, a NET, o Death Save, os perigos e o tratamento. O dano da área rola uma vez; o ataque resolvido só rola o que é novo; o desfeito, nada.
    - **Quem vê:** quem recebe o cartão no chat; a rolagem secreta continua secreta.
    - **As cores:** a de quem rolou, o vermelho do dano (o "Blood over Chrome" do CORE) e o escuro da defesa. O crítico brilha.
    - **Sem biblioteca:** d4, d6, d8, d10, d12 e d20 desenhados numa tela própria, que só gasta quadro com dado vivo. O d100 usa a forma do d20.
    - **Cada um no seu aparelho** (aba Áudio): de todos, só os seus ou desligados. Com menos movimento, não rolam.
    - **Fica de fora:** a iniciativa (não passa pelo chat). O efeito do tiro no mapa não espera os dados.
    - **Testado:** 7 testes (`mesa-dados.test.js`), 38 mutações, todas mortas; os 7 cenários da mesa; e a prova no navegador (as formas em cinco instantes, um ataque de verdade).
  - [x] **Onda 5 · A barra de atalhos e a interface que esmaece** (`mesa-macros.js` o que cada lugar guarda, mostra e faz; `mesa-macros-tela.js` as teclas, o editor e o arrastar; `mesa.js` as ações do Painel Tático, que a barra também usa):
    - **As teclas 1 a 9** (o 0 continua sendo a cena inteira): atacar com a arma (abre o ataque, com o último alvo), recarregar, perícia, atributo, Facedown, dados e uma frase no chat. Fora dos campos de texto e com a barra à vista.
    - **De quem:** de quem está no Painel Tático (cada personagem, cada NPC e, sem ninguém, os dados soltos). Fica no aparelho, como as favoritas.
    - **Quando aparece:** no combate ou com um token escolhido; em ≡ › Tela, sempre ou nunca. Explorando, a tela continua com até 20 controles para o mestre e 15 para a jogadora.
    - **O começo:** as armas à mão (até 4) e as favoritas, até a pessoa mexer; **Barra padrão** volta.
    - **O que não dá agora** (a arma guardada, o morto) fica apagado e diz por quê.
    - **O esmaecer** (o "interface fade" do Foundry): só com mouse; o chat fora; o painel e os atalhos inteiros na sua vez.
    - **Fica de fora:** os macros de código do Foundry e o celular (o dock faz esse papel).
    - **Testado:** 8 testes (`mesa-macros.test.js`), 40 mutações (5 na página), todas mortas; um passo novo no cenário `mesa-janelas`; e os 7 cenários da mesa.
- [ ] **M29 · O dia a dia da mesa** (sessão KouArt, 2026-12-23). O pedido do usuário: "Seguir para o bloco 5", da comparação da mesa com o Foundry. Em ondas:
  - [x] **Onda 1 · A música sem a página do mestre** (`mesa-audio.js` o relógio e a operação `audio.duracao`; `mesa-tocador.js` quem conta a duração):
    - **Quem sabe a duração:** o navegador de qualquer pessoa que abre a música conta ao servidor, que guarda na faixa. A do mestre manda; a do jogador só vale se ninguém disse ainda.
    - **O fim:** o servidor espera a duração e mais 1,5 s, e passa para a próxima. Com a página do mestre aberta, o aviso dela (`audio.fim`) chega antes, como era. Pausada ou repetindo, não passa.
    - **A mesa vazia:** a música para na que está; passa quando alguém entra, e a nova começa do começo.
    - **O vídeo do YouTube que não abre:** sem o mestre na mesa, passa para a próxima (se ninguém nunca o ouviu).
    - **Fica de fora:** a música que nenhum navegador abriu ainda (a duração só se sabe tocando).
    - **Testado:** 7 testes (`mesa-musica-sozinha.test.js`), 25 mutações, todas mortas; e um passo no cenário `mesa-janelas`: o mestre sai, e as duas músicas tocam até o fim.
  - [x] **Onda 2 · O NPC vendedor na sessão** (`mesa-banca.js` e `mesa-banca-tela.js`, novos; as contas de alcance e de ficha são as do `mesa-itens.js`):
    - **As regras** são as da banca do Foundry 14 (o C124 e as decisões 10 a 12 do usuário): a revenda paga metade do catálogo, o dinheiro do vendedor acaba e o padrão é "com o mestre".
    - **A banca** fica no token do NPC (`token.banca`). O jogador vê a prateleira só a 4 m, sem parede no meio; o dinheiro do vendedor, só o mestre vê. Escondido, morto ou inconsciente, ele não vende.
    - **O negócio:** a prateleira sai antes de esperar a ficha (dois não levam a última peça); o que falhar no meio devolve o dinheiro, os itens e a prateleira. O que ele compra vai para a prateleira.
    - **A proposta:** uma por personagem. O mestre fecha, propõe outro preço ou recusa; o jogador aceita ou desiste.
    - **Não se vende:** o cyberware instalado, o que está preso em outro item, o que tem coisas dentro e o que não tem preço no catálogo.
    - **Fica de fora:** a rolagem da pechincha do Fixer com botão (o Fixer rola pela ficha, e o mestre põe o preço), e o acréscimo de qualidade do item usado (vale o preço do catálogo).
    - **Testado:** 12 testes (`mesa-banca.test.js`), 45 mutações, todas mortas; e um passo no cenário `mesa-janelas`: montar, propor, outro preço e aceitar, no computador e no celular.
  - A virada para a mesa da wiki segue nos M20 a M22.
- [x] **M10 · Chat:** texto para todos, só para o mestre ou sussurro a um jogador (os outros nem recebem), `/r 2d6` rola, e os cartões de rolagem e de ataque no mesmo fio.
- [x] **M11 · Áudio** (`mesa-audio.js` no servidor, `mesa-tocador.js` no navegador), como as playlists do Foundry e o yt-jukebox que o mundo usa:
  - **Playlists do mestre:** música enviada (MP3, OGG, M4A, WAV, FLAC) e vídeo do YouTube (o link; a playlist ou o mix do YouTube traz todas; o título vem pelo oEmbed, sem chave).
  - **Dois canais juntos:** Música e Ambiente. Em ordem ou aleatória, repetir a playlist, repetir a música, o volume da música, pausar, ir para um ponto, próxima.
  - **Sincronia:** o servidor guarda só o que toca e desde quando; cada navegador acerta a posição pelo relógio do servidor (quem chega no meio ouve do mesmo ponto).
  - **Fim da música:** a página do mestre avisa (`audio.fim`, com a faixa e o início), e o servidor passa para a próxima; o aviso repetido não pula duas.
  - **Cada um:** o volume de cada canal fica no aparelho. **♪ Ligar o som** quando o navegador segura o som até o primeiro clique. O jogador só recebe o que toca.
  - **Música da cena:** abrir a cena toca (a que já toca continua).
  - **Importação:** as 3 playlists do Foundry (o volume convertido como o Foundry 12), os 2 grupos do yt-jukebox (51 vídeos) e a música da cena Intro.
  - **Testado:** 5 testes (e 1 no importador), 48 mutações que caem, e no Edge sem janela: o mestre e o jogador no mesmo ponto (2,5 s e 2,5 s), o fim passando para a próxima, o ambiente junto, o YouTube tocando e o celular.
  - **Falta:** os sons de efeito (a granada do mmutons, a porta, o dado) e o "tocar todas juntas" do Foundry (vira em ordem).
- [x] **M23 · A mesa limpa, como o Foundry 14:**
  - **Por quê:** o mapa ocupava 67% da tela num notebook (1366 × 768).
  - **As escolhas do usuário:**
    - o mapa na tela toda;
    - o topo vira uma pastilha no canto;
    - a barra da direita é uma faixa de ícones que recolhe e passa por cima do mapa;
    - o cartão do token vira HUD junto do token, com a ficha na barra.
  - **Fases:**
    1. moldura (feita: o mapa livre foi de 67% para 93% da tela em 1366, e de 76% para 96% em 1920);
    2. chat (feito): o registro na altura toda, a bandeja de rolagem no botão Rolar, as mensagens no canto do mapa com a barra recolhida;
    3. HUD do token (feito): o HP, Atacar, Rolar, Lanterna e o cartão na aba Token (o duplo clique também abre);
    4. ferramentas (feito): só com ícone, em grupos, e o nome, o atalho e como usar no tooltip; a dica longa saiu do canto;
    5. celular (feito): a folha de baixo abre pela metade, e a alça troca para a tela cheia ou fecha; o HUD fica acima da folha.
  - **Meta:** o mapa com 95% ou mais da tela com a barra recolhida, em 1366 × 768.
    - **Contando só a barra:** passou (96,7% em 1366 e 97,7% em 1920).
    - **Contando tudo que flutua** (a pastilha, as ferramentas e o rodapé): 93,4% em 1366 e 96,1% em 1920.
  - **Testado:** a suíte da mesa e a da wiki passam. Conferido no Edge em 1920, 1366 e no celular (mestre e jogadora), com os scripts `ver-moldura`, `ver-chat`, `ver-hud`, `ver-ferramentas` e `ver-celular`.
  - **A interface esmaecida** quando o mouse sai dela veio no M28 (onda 5).
- [x] **M12 · Notas no mapa** (como as notas do diário do Foundry), em `mesa-api.js` e `mesa.js`:
  - **O alfinete:** um ponto no mapa que abre um handout (o título, a imagem, o texto) e, se tiver, uma página da wiki (abre noutra aba).
  - **O mestre:** põe, edita, arrasta e apaga pela ferramenta Notas (J).
  - **Quem vê:**
    - só o mestre;
    - os jogadores, quando um token deles vê o ponto (a névoa e as paredes contam, como no Foundry; o servidor nem manda a que o jogador não vê);
    - os jogadores, sempre.
  - **Mostrar a todos** (o Show Players do Foundry): abre a nota na tela de todos os jogadores, mesmo a que só o mestre vê no mapa.
  - **O link:** só de página da wiki (do endereço colado, fica o #). A imagem: PNG, JPEG, WebP ou SVG.
  - **Importação:** as 13 cenas do backup do Foundry não têm nenhuma nota, e o diário tinha 3 entradas, da trama antiga (saíram com ela). O importador não traz notas.
  - **Testado:** 3 testes e 18 mutações que caem, mais a conferência no Edge (o mestre põe e abre; a jogadora recebe o Mostrar a todos).
- [~] **M24 · O visual e a organização da mesa** (sessão KouArt, 2026-12-18): o relatório da equipe mesa-* (4 especialistas e o juiz), com as telas, no artifact "Mesa da wiki: visual e organização". Três ondas:
  - [x] **Onda 1, os consertos pequenos** (branch `kouart/mesa-onda1`):
    1. o alvo padrão do ataque é do outro lado (o personagem mira o NPC, não o aliado ao lado), e o segundo tiro vai no mesmo alvo;
    2. a vez: a tecla **.** e o botão na faixa da vez (o mestre passa e fica com o token da vez escolhido; o jogador encerra a dele, também no celular);
    3. **H** esconde o token (o mestre, com um escolhido) e **Shift+H** recolhe o Painel Tático; a lista de atalhos com o **.**, o G, o O, o I e o Shift+H, e sem o C para o mestre;
    4. as cores das contas sem o vermelho, o amarelo, o laranja e o verde (as cores que querem dizer algo na mesa); o mestre em osso; o token antigo muda junto;
    5. o painel: a roda do mouse não mexe mais no HP, a Sorte e o MOVE não rolam, o DMG solto é só do mestre;
    6. a Sorte no teste de perícia: o campo na bandeja e o clique na Sorte do painel, que arma +1 para o próximo teste ou ataque;
    7. Abrir cena e Levar todos perguntam antes (com o nome das duas cenas e o combate);
    8. o aviso: o título da aba e a vibração na vez e na pergunta da defesa, o foco no botão padrão da defesa, a faixa da vez lida pelo leitor de tela, e o cartão do ataque diz por que o alvo não esquivou;
    9. a cor por função: o botão pequeno é neutro, o amarelo fica para a ação principal; a vez em amarelo e o escolhido em ciano no mapa;
    10. a barra de HP só no token ferido (e no escolhido e no do mouse); no toque, segurar o dedo no vazio abre o menu do mapa em vez do ping; o teclado do celular não cobre a mesa (`interactive-widget`);
    11. o registro do que cobre o mapa (`Mesa.obstaculo`), lido pelo `areaLivre`: as barras da onda 2 entram por ele.
    - **Testado:** a suíte da mesa (176 testes), as provas `mesa`, `sessao` e a nova `mesa-onda1` (12 passos, o mestre e uma jogadora no Edge), e 26 mutações que caem (6 nos testes do servidor e 20 na prova do navegador).
  - [ ] **Onda 2:** a barra do combate no alto, o painel compacto (96/112 px), o ataque colado ao painel, o Construir (a coluna de 13 ferramentas para 6, a Névoa fica), o celular sem a coluna, com o dock Chat/Ficha/Rolar/⋯.
  - [ ] **Onda 3:** o Ctrl+K, os testes com o grupo e o acabamento.
  - **Decidido** (o usuário deixou com a equipe, 2026-12-19): os NPCs se defendem sozinhos (esquivam se podem, senão aguentam), e o mestre passa a decidir à mão na aba Combate; a granada num ponto do chão segue o RED (a DV pela distância, e o erro desvia); o Fim da sessão fica dentro da mesa (encerra o combate, grava e põe o resumo no registro).
  - As ondas 2 e 3 viraram o M25 (a rodada 2).
- [~] **M25 · A mesa discreta e as mesas de várias campanhas** (sessão KouArt, 2026-12-19): o pedido do usuário, "algo mais discreto, que não ocupe tanto espaço e possa ser escondido facilmente", e abrir a mesa de duas campanhas ao mesmo tempo, sem uma atrapalhar a outra, com o que é de cada uma e podendo levar para a outra. O relatório da equipe mesa-* (7 especialistas e o juiz), com as telas, no artifact "Mesa da wiki: discreta e várias mesas". O usuário escolheu **uma mesa por campanha** (sem várias mesas dentro da mesma campanha). Cinco ondas:
  - [x] **Onda 0, os consertos de antes** (branch `kouart/mesa-r2-onda0`):
    1. as cores das contas: sem o ciano (o escolhido) e o violeta (o sussurro); cada conta da campanha com uma cor que ninguém dela tem, gravada na mesa (`state.cores`); o personagem sem dono em osso, como o mestre; o token gravado com uma cor da paleta ou antiga mostra a da conta;
    2. quem fica sabendo de um registro (a névoa, a visão, o escondido) é só das contas da campanha: o `contar` do `mesa-itens.js` e o `soQuemVe` do `mesa-combate.js` punham no "para" a conta que estava na mesa de outra campanha; um teste lê todos os laços pelas conexões;
    3. o escolhido em ciano: a ferramenta, a aba e a aba do celular (o amarelo fica com a vez e a ação principal);
    4. a bolinha de algo novo em osso (era vermelha, a cor do dano); amarela quando é com você agora (o sussurro do mestre, a sua vez);
    5. a tela limpa: a âncora à vista (36 px, 44 no toque, no canto de cima, o vidro a .82) com as mensagens que chegaram; furam a tela limpa as mensagens do chat (sem a caixa), as defesas que o mestre espera e, na sua vez, o Painel Tático.
    - **Testado:** a suíte da mesa (179 testes), as provas `mesa`, `sessao`, `mesa-onda1` e a nova `mesa-r2-onda0` (o mestre e duas jogadoras), e 18 mutações que caem (7 nos testes do servidor e 11 na prova do navegador).
  - [x] **Onda 1, duas campanhas abertas** (branch `kouart/mesa-r2-onda1`):
    1. a campanha e a aba da barra por aba do navegador: o endereço e o `sessionStorage`, com o `localStorage` como o padrão de uma aba nova; as pastas do diário e os grupos de NPC abertos por campanha;
    2. o título da aba com a campanha e a cena; o nome da campanha na pastilha, só para quem joga em duas ou mais, abrindo o menu;
    3. as Mesas no menu (no lugar do seletor de campanha): a desta aba marcada, as outras com Abrir aqui e ↗;
    4. o som numa aba só, pelo `BroadcastChannel`: a do último Tocar aqui, ou a que começou primeiro; a outra no volume zero, no ponto certo, com "♪ tocando em: … · Tocar aqui"; a dona que fecha passa o som; a aba que volta à vista confere quem ainda está aberto.
    - **Testado:** a suíte da mesa (179 testes), as provas `mesa`, `sessao`, `mesa-onda1`, `mesa-r2-onda0` e a nova `mesa-r2-onda1` (o mestre com duas abas no mesmo Edge e uma jogadora), e 17 mutações que caem na prova nova. A prova achou um defeito: o estado inicial da página aplicava o som sem avisar as outras abas.
  - [x] **Onda 2, a discreta** (branch `kouart/mesa-r2-onda2`):
    1. os tokens `--m-*` no `mesa.css`; o que flutua no mapa é vidro (.82, `blur(12px)`, a sombra dupla no lugar da moldura): a pastilha, as ferramentas, o rodapé, a presença, o som, o HUD do token, o chat do canto e as opções da névoa; sem `backdrop-filter`, o vidro vai a .94; a barra aberta continua opaca (.97);
    2. o vermelho só para o inimigo, o dano e o que destrói: a conexão caída e o erro em laranja, a defesa que o mestre espera em amarelo, o segredo do diário e a etiqueta "secreta" em violeta (o privado);
    3. ≡ › Tela: Barra lateral, Painel, Quem está na mesa e Chat no canto, com palavras, e Restaurar o padrão; o Painel sem personagem fica apagado e diz por quê; a vez e a defesa não entram; lembrado por pessoa e aparelho;
    4. o padrão por papel: a jogadora começa com a barra recolhida, o mestre com ela aberta (só sem uma escolha lembrada);
    5. a ordem de corte: sem lugar no rodapé, quem está na mesa vira o chip "N na mesa", que abre a lista (a barra do combate e os pips de Sorte são da onda 3);
    6. os avisos em 3 graus: o novo em osso, o que precisa de você em amarelo com um clarão de 480 ms; a âncora da tela limpa acende com o sussurro do mestre e pulsa na sua vez (parada com o movimento reduzido).
    - **Testado:** a suíte da mesa (179 testes), as provas `mesa`, `sessao`, `mesa-onda1`, `mesa-r2-onda0`, `mesa-r2-onda1` e a nova `mesa-r2-onda2` (o mestre, uma jogadora e uma terceira pessoa pelo canal de eventos), e 20 mutações que caem na prova nova.
    - **Não medido:** o custo do desfoque em quadros num notebook fraco (o relatório manda cair para 6 px ou .94 sem desfoque se pesar).
  - [x] **Onda 3, o espaço** (branch `kouart/mesa-r2-onda3`):
    1. a barra do combate na linha da pílula, com 40 px: a rodada, os retratos na ordem (o da vez com o anel amarelo), "Sua vez" ou "Vez de X", o chip "N defesas" do mestre (abre o chat) e o ◀ do mestre; sem lugar (ou encostando na pílula), os retratos saem e o "R1 ▾" abre a ordem numa lista;
    2. o painel numa linha de 56 px: o retrato (abre a ficha), o HP, o SP do corpo, os pips de Sorte, a primeira arma com o pente, Atacar, Rolar e o Fim do turno; o ▴ abre o painel inteiro que já existia (no lugar do de 112 px do relatório, para não ter três tamanhos) e o ▾ dele volta à linha; lembrado no aparelho;
    3. o Construir ▸: a coluna do mestre fica com 6 botões (Mover, Régua, Áreas, Ping, Névoa e Construir); paredes, tiles, luzes, notas, NET, itens e o Ver como abrem num 2º nível ao lado; a tecla de cada uma (W, T…) já abre nele, e fechar volta ao Mover; o zoom (−, +, a cena inteira e o seu token) embaixo, à esquerda da barra; o − e o + só para o mestre (a jogadora tem a roda e a pinça);
    4. o celular sem a coluna: o dock embaixo (60 px mais a área segura) com o seu personagem e o HP (abre a ficha), o Chat (com a bolinha), o Rolar e o ⋯ (Mover, Régua, Áreas, Ping, a cena inteira e o seu token); a vez no meio da largura toda, os avisos acima do dock;
    5. o chat fixo: "Fixar o chat" no canto deixa o registro com rolagem (as últimas 40, até 60), que não some; lembrado no aparelho, e o Restaurar o padrão solta;
    6. a defesa como cartão: embaixo, acima do painel, sem escurecer o mapa, com a moldura amarela; no celular, a largura toda com botões de 56 px.
    - **Testado:** a suíte da mesa (179 testes), as provas `mesa`, `sessao`, `mesa-onda1` (o passo do painel abre o inteiro pelo ▴ antes de conferir), `mesa-r2-onda0`, `mesa-r2-onda1`, `mesa-r2-onda2` e a nova `mesa-r2-onda3`, e 21 mutações que caem nas provas.
    - **A contagem do juiz (1366, explorando, só o mapa):** o mestre com 20 controles (a meta era 20); a jogadora com 25 (a meta era 15). A caixa do chat no canto fica para a jogadora (a barra dela começa recolhida, e sem a caixa ela não teria onde escrever).
  - [x] **A jogadora com 15 controles à vista** (branch `kouart/mesa-r2-jogadora15`; eram 25 na onda 3), sem perder função:
    1. a caixa do chat no canto mostra só a mensagem: o Rolar, o Para quem, o Enviar e o Fixar aparecem quando ela escreve (o foco na caixa) ou com a bandeja aberta; o Enter manda;
    2. as abas que só aparecem quando há o que mostrar: o Combate num combate, o Token com um token escolhido (o retrato do painel, o Atacar e o clique no token abrem o cartão); o Áudio sai da faixa e fica no ≡ (**O som e o volume**) e no ♪ do rodapé quando algo toca;
    3. sem o ⟩ da faixa (o ícone da aba aberta recolhe a barra, e o de outra abre) e sem o botão do Ping (segurar o clique faz o ping, e o P continua);
    4. o ▾ da linha do painel sai para todos (o Shift+H e o ≡ › Tela › Painel recolhem; o ▴ continua);
    5. de quebra: o painel na base sobe acima de quem está na mesa também quando alguém entra (antes, só ao abrir a página).
    - **O mestre continua como estava** (20 controles), com o ⟩, o Ping, as abas todas e o Fixar à vista.
    - **Testado:** a `mesa-r2-onda3` conta 15 e ganhou três passos (a jogadora acha o que saiu da vista; o painel sobe quando alguém entra, em 1600; a aba Combate aparece no combate), as provas da mesa e 14 mutações que caem.
  - [x] **Onda 4, Copiar para ▸ outra campanha** (branch `kouart/mesa-r2-onda4`; a cena e a ficha de NPC primeiro, como o juiz ordenou):
    1. `cena.copiarPara` ({ cena, para }) e `npc.copiarPara` ({ id, para }) no `mesa-api.js`: só o mestre, só para outra campanha dele; uma cópia independente, com ids novos e `copiadaDe` só para informar;
    2. a cena leva o mapa, os tiles, as paredes, as luzes, as notas, os desenhos do mestre, os montes do mestre e os tokens de NPC e livres com o estado zerado (o HP e a armadura cheios, sem lesão, condição, agarrão nem supressão; o veículo vazio); a névoa vai ligada, sem o que o mestre revelou;
    3. ficam na campanha de origem: os personagens dos jogadores, o explorado, os desenhos dos jogadores e o que os personagens largaram no chão;
    4. as fichas de NPC do mestre usadas pelos tokens vão junto (a que já foi antes serve, sem duplicar), e os tokens apontam para a cópia; as da wiki valem nas duas;
    5. as imagens vão em bytes (o mapa, a miniatura, os tiles, os tokens, as notas e o rosto do NPC), por um temporário, conferindo o espaço em disco;
    6. na tela: "Copiar para ▸" em cada cena da lista de Cenas e na ficha de NPC do mestre, só com duas campanhas ou mais; o aviso diz o que ficou aqui; a outra aba aberta recebe na hora.
    - **Ainda não vão junto (o aviso diz):** a música da cena (a playlist), os pontos da NET (a arquitetura) e o link das notas para o diário. O "Copiar para ▸" da playlist, da arquitetura e do handout também ficou para depois.
    - **Testado:** a suíte da mesa (181 testes, com o `mesa-copiar.test.js` novo: a original igual e o canário das fichas, nenhum arquivo de `personagens/` muda), as provas da mesa e a nova `mesa-r2-onda4` (o mestre com duas abas), e 22 mutações que caem.
  - [x] **As janelas, como no Foundry** (branch `kouart/mesa-janelas`, o pedido de 2026-12-20: a ficha e os itens numa janela, porque na barra ficava apertado de ler e de procurar):
    1. `mesa-janelas.js`: o gerente (abrir, fechar, minimizar, a da frente, o Esc fecha a da frente, o arrasto pelo título preso no mapa, o tamanho pelo canto, até 8 abertas, o lugar lembrado por tipo, a cascata de 28 px) e as contas que valem no Node (`encaixar`, `ondeAbrir`, `lerLembrada`);
    2. a ficha numa janela, no lugar da ficha aberta dentro da lista do mestre: o topo com o HP, os STATs, os números e as abas Perícias (a busca sem acento; o clique rola), Armas e armadura (o dano e o CDT do catálogo, o pente, o SP de agora), Inventário, Cyberware e Registro (o ajuste do mestre e as mudanças); a aba escolhida fica lembrada;
    3. o item numa janela: o nome do item vira botão (no inventário e nas tabelas de armas e de armadura); o catálogo da loja (`/loja-catalogo.js`) vem uma vez; o servidor passa a mandar o id do catálogo em cada item da ficha;
    4. a ficha do NPC numa janela (o mestre): a op `npc.ver` (só o mestre; local, não muda a mesa); o HP do token ao vivo; as perícias rolam pelo token; a ficha do mestre tem o Editar;
    5. as entradas: o Ficha da lista do mestre, o Abrir a ficha da jogadora, o nome do NPC na lista, o retrato do painel, o duplo clique e o menu do token ("Abrir a ficha" também no token de NPC do mestre);
    6. as janelas que já existiam (a nota, os itens, o inventário, o NPC, o retrato, o estilo e a arquitetura) se arrastam pelo título; no celular, a janela ocupa a tela acima do dock.
    - **Testado:** a suíte da mesa (186 testes, com o `mesa-janelas.test.js` novo), as provas da mesa e a nova `mesa-janelas` (a jogadora, o mestre, a tela menor e o celular), e 29 mutações que caem.
  - [x] **O visual do Foundry** (branch `kouart/mesa-visual-foundry`, o pedido de 2026-12-20: "quanto mais próximo do Foundry, melhor"; a ficha e o painel do sistema do Foundry 14, `foundry-sistema/styles/tema.css` e `templates/personagem/`, como base):
    1. a ficha na janela como a do Foundry 14: o topo (o retrato com o canto cortado, ATOR:// a Role // Rank, a busca, o nome grande, o apelido, os indicadores HP, Sorte, Humanidade, Eurodólares, IP e Reputação), as abas com ícone (a ativa em amarelo), os painéis com a borda à esquerda, os STATs em grade, as perícias em colunas (Perícia, STAT, Nív., Base) e o rodapé NIGHT CITY //; as cores e as letras do tema (Rajdhani e Share Tech Mono, da wiki);
    2. a busca do topo vale nas perícias, no inventário e nas tabelas, e continua depois de cada redesenho (a rolagem também);
    3. o item ("ITEM:// categoria") e o NPC ("NPC:// grupo // livro", HP e SP nos indicadores, Atributos, Notas, Armas e Perícias) no mesmo visual; os títulos "Personagem:", "Item:" e "NPC:", como os do Foundry;
    4. o servidor manda as Roles com o Rank na ficha (`roles`);
    5. o painel do token: como o Painel Tático, o token escolhido abre o painel inteiro embaixo (sem token, a linha de 56 px); o ▴ fixa o inteiro e o ▾ fixa a linha; os ícones do Foundry no SP, na Humanidade, na Sorte, no Death Save, na iniciativa, no Facedown, nas Perícias e no Rolar;
    6. os diálogos de antes (a nota, os itens, o inventário, o NPC, o retrato, o estilo, a arquitetura) com o topo das janelas do Foundry.
    - **Testado:** a suíte da mesa (186), as provas da mesa (`mesa-janelas` com a busca nas tabelas e a Role; `mesa-onda1` com o painel inteiro pelo token) e 36 mutações que caem.
  - [x] **A barra lateral do Foundry** (branch `kouart/mesa-barra-foundry`, o pedido de 2026-12-20, depois do visual da ficha): só o estilo, no computador (o celular fica como estava):
    1. a faixa de abas à esquerda do conteúdo, como a do Foundry 14 (recolhida, fica na beira da tela), cada aba num quadrado com borda; a aberta em ciano (a cor do escolhido da rodada 2: o amarelo é do seu turno);
    2. o conteúdo no fundo do tema do sistema (opaco, .97), o título e os títulos dos blocos como os dos painéis da ficha, a busca com a lupa;
    3. os grupos de NPC (e as pastas do diário) como as pastas do Foundry: a faixa escura com o ícone da pasta aberta ou fechada, o nome e quantos;
    4. as listas com o retrato quadrado e as linhas separadas;
    5. o chat com o cartão do sistema: a linha de cima na cor de quem rolou, o topo em letra de dados, a rolagem em maiúsculas e o total grande em vermelho.
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo novo da `mesa-janelas`) e 6 mutações que caem (42 no executor das janelas).
  - [x] **O HUD do token do Foundry** (branch `kouart/mesa-hud-foundry`, o pedido de 2026-12-20, depois da barra):
    1. o HUD em volta do token, como o Token HUD do Foundry 14: a caixa do token (96 px no mínimo), à esquerda o que o token faz (a ficha, atacar, levantar, escapar, rolar, o Death Save, o cartão), à direita o estado dele (esconder, as condições, o combate que liga e desliga, a lanterna, o ⋯), o nome em cima e o HP embaixo (o campo, como a barra do Foundry: o número, ou +5 e −5); quadrados de 35 px com o canto de 4 px, no tema do sistema;
    2. o botão direito do mouse no token abre o HUD, mesmo com o painel mostrando o mesmo token (o HUD fica por cima do painel); vários tokens escolhidos e o toque longo continuam com o menu, que também fica no ⋯ do HUD;
    3. o combate pelo HUD começa um combate quando não há; o HUD se redesenha quando o combate muda;
    4. o Esc fecha uma coisa só: primeiro o menu do token, depois o HUD, depois a escolha do token.
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo 7 novo da `mesa-janelas`, com o botão direito de verdade) e 13 mutações que caem.
  - [x] **O HUD só no botão direito** (branch `kouart/mesa-hud-direito`, o pedido de 2026-12-20, depois do HUD):
    1. o clique esquerdo no token só escolhe o token (o teclado move) e abre o painel dele embaixo, mesmo recolhido; o HUD não aparece mais com o clique, nem quando o painel mostra outro token;
    2. o clique esquerdo no token fecha o HUD aberto pelo botão direito;
    3. no toque, segurar o dedo num token abre o HUD (o botão direito do toque); com vários tokens, o menu.
    - **Testado:** as provas da mesa (o passo 8 novo da `mesa-janelas`, com os cliques e o toque de verdade) e 5 mutações que caem.
  - [x] **O painel tático do Foundry, compacto** (branch `kouart/mesa-painel-foundry`, o pedido de 2026-12-20; o desenho dos agentes mesa-layout e mesa-visual, julgado pelo mesa-juiz):
    1. numa linha só, como o Painel Tático do Foundry 14 (o print que o usuário mandou): o retrato (74 px), os vitais, os atributos, as armas e as ações lado a lado, ~1170×120 numa tela de 1920. Sem largura para isso (a barra aberta numa tela de 1366), duas linhas: em cima o retrato, os vitais e os atributos; embaixo as armas (da largura do retrato e dos vitais) e as ações (~565×210); quem escolhe é o `posicionarPainelTatico`, pela largura que sobra. Sai a quebra de linha, que deixava 1/3 vazio (o painel do NPC tinha ~1190×300);
    2. a fonte padrão é a Rajdhani, a do Foundry (quem salvou outra fica com ela);
    3. o SP, a Humanidade, a Sorte e o Death Save só com o ícone e o número (o nome na dica); a Sorte armada continua com o "Sorte +N";
    4. uma arma por linha de 28 px (o nome com reticências e a dica, o dano ao lado), cabem 3 antes de rolar;
    5. a iniciativa vira um selo no topo ("⚡ Inic. 15"), em vez de ocupar o lugar de uma ação; o Fim do turno ocupa as duas colunas;
    6. os atributos 40×34, o HP 26 px com a barra que enche a coluna, o topo 22 px, as ferramentas 22×20 no mouse; o "Numa linha" ganha um ícone (o ▾ se confundia com o ▼ de Recolher).
    - **Fora (o juiz):** a faixa de uma linha de 128 px, as ações só com ícone (no toque não há dica), tirar o LUCK e trocar sozinho para o modo em linha no tablet.
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo 9 novo da `mesa-janelas`, em 1366 e em 1920) e 10 mutações que caem. A parte do Foundry 12 da prova `painel` pulou (a mesa do servidor estava em uso); ela testa o módulo do Foundry 12, que não mudou.
  - [x] **As Fichas como os Atores do Foundry** (branch `kouart/mesa-abas-foundry`, a onda 1 do pedido de 2026-12-20 "organize as abas como no Foundry"; o desenho dos agentes mesa-organizacao e mesa-referencias, julgado pelo mesa-juiz):
    1. a aba Fichas do mestre enxuta, como o diretório de Atores do Foundry 14: no alto, **Criar NPC** e **Trazer o grupo**, a busca e o olho (os NPCs entram escondidos; a mesa lembra); embaixo, as pastas (os Personagens, o Elenco recolhido e as pastas dos NPCs do mestre), com linhas de 44 px: o avatar, o nome (o personagem com a barrinha de HP) e o ⊕ que põe no centro da vista (aparece ao passar o mouse; no toque, sempre); o personagem que já está na cena ganha o alvo, que vai até o token;
    2. os NPCs do livro (Capangas, Tenentes, Mini-chefes, Chefe, Mission Kit, Black Chrome) e o token livre saem da lista para a janela **Criar NPC**, com três abas: Do livro (um grupo por vez, e a busca procura em todos; arrastar para o mapa, o ⊕, ou **Usar**, que faz uma cópia sua com o nome do livro), Do zero (a ficha em branco) e Token livre;
    3. o clique abre a ficha; arrastar a linha para o mapa cria o token; o botão direito (no toque, segurar o dedo meio segundo) abre o menu da linha: no personagem, Abrir a ficha, Pôr no centro da vista (ou Ir até o token) e Retrato do painel; no NPC do mestre, Abrir, Pôr, Editar, Duplicar, Mover para a pasta, Copiar para ▸ e Apagar;
    4. **Trazer o grupo** põe os personagens que faltam na cena, um por quadrado livre em volta do centro da vista;
    5. o servidor: o `npc.copiar` aceita o nome da cópia (sem ele, continua "X (cópia)").
    - **Fora (o juiz):** a prévia do arraste no tamanho do token (com o Alt e o Shift), o modo de busca e o ordenar, e um "Criar pasta" vazio (a pasta é o grupo do NPC).
    - **As próximas ondas:** 2. a Cena (Criar cena numa janela, os cartões com a miniatura, a configuração em abas); 3. a configuração do token e o cartão enxuto (e a aba do jogador vira um cartão); 4. o Combate; 5. o Áudio; 6. a NET e o Diário.
    - **Testado:** a suíte da mesa (186, com o nome da cópia no `mesa-npcs.test.js`), as provas da mesa (o passo 11 novo da `mesa-janelas`, com o botão direito do mouse e o toque de verdade; os passos que usavam os botões antigos passam pela janela Criar NPC e pelo menu) e 20 mutações que caem.
  - [x] **A Cena como as Cenas do Foundry** (a onda 2 do mesmo pedido, na mesma branch):
    1. a aba Cena do mestre enxuta, como o diretório de Cenas do Foundry 14: no alto, **Criar cena**, **Configurar** (a cena que ele vê) e a busca; embaixo, um cartão de 100 px por cena, com a miniatura do mapa de fundo e o nome por cima (a que ele vê em ciano; a aberta para os jogadores com a faixa e o selo amarelos);
    2. o clique no cartão vê a cena (só o mestre); no cartão da cena vista, abre o Configurar; o ▶ abre para os jogadores (aparece ao passar o mouse; no toque, sempre); a estrela fixa no alto da tela; arrastar muda a ordem, ou vai até a cena soltando no mapa;
    3. o botão direito no cartão (no toque, segurar o dedo): Ver a cena, Abrir para os jogadores, Configurar, Fixar no alto da tela, Copiar para ▸ e Apagar a cena (o Copiar para e o apagar saem do cartão);
    4. **Criar cena** numa janela curta: o nome e o fundo (um mapa, imagem ou vídeo, ou sem mapa, só o quadriculado, com a largura e a altura em quadrados), a grade e os metros; sem o arquivo, o mapa não passa; a janela fecha e o mestre vai para a cena nova;
    5. **Configurar** numa janela com cinco abas: Básico (o nome e a margem), Grade, Luz e visão, Névoa e Som; o Salvar (no Básico e na Grade) guarda o nome, a margem e a grade, e o resto vale na hora; a janela segue a cena que o mestre vê e não apaga o que ele está digitando nem a grade que ele ainda não salvou; o Configurar de outra cena vai até ela e abre;
    6. o "Mostrar meu cursor" fica no pé da aba.
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo 12 novo da `mesa-janelas`, com o botão direito do mouse de verdade; o "Copiar para" da `mesa-r2-onda4` passa pelo menu do cartão) e 23 mutações que caem.
  - [x] **O token como a Token Config do Foundry** (a onda 3 do mesmo pedido, na mesma branch):
    1. a janela **Configurar o token** (do mestre, uma por token), com as quatro abas da Token Config do Foundry 14: Identidade (o nome, o HP máximo do NPC e do token livre, escondido e a nota do mestre), Aparência (a imagem com a prévia, o tamanho e a cor), Visão (o alcance e o enxergar no escuro) e Luz (a clara e a penumbra, com Apagada, Lanterna e Holofote);
    2. o Salvar manda tudo num `token.editar` e fecha (como o "Atualizar o token" do Foundry); o Cancelar fecha sem mudar; a imagem vai na hora; o token que sai da cena (ou a cena que troca) fecha a janela dele;
    3. abre pela engrenagem no topo do cartão e pelo ⋯ do HUD (Configurar o token…);
    4. o cartão da aba Token enxuto: a Aparência e a nota saem (a nota aparece só para ler, em violeta); à mostra, as ações de toda hora (Atacar, Rolar, a lanterna, Esconder, e as da hora: Pôr no combate, Estabilizar, Tirar Suprimido, Death Save); as do mestre de pouco uso (Atualizar da ficha, Marcar morto, as dos módulos e Tirar da cena) num "Mais" recolhido;
    - **Fora, por ora:** tirar a aba Token (ela ainda leva o ataque, a luta, o veículo e o Dano à mão); a pergunta fica para o usuário. O cartão da jogadora não muda (ela não tem as ações do mestre).
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo 13 novo da `mesa-janelas`) e 17 mutações que caem.
  - [x] **O Combate como o Combat Tracker do Foundry** (a onda 4 do mesmo pedido, na mesma branch):
    1. sem combate, a aba fica vazia: o ícone, o **Começar combate** e o "com os tokens escondidos" (a jogadora lê que não há combate);
    2. com combate, a rodada e a ordem com o retrato maior, o nome, as condições e a iniciativa (o mestre corrige no número); o olho (esconder e mostrar) e a caveira (morto) do mestre aparecem com o mouse (no toque, sempre; ligados, ficam à mostra); o morto fica apagado e riscado;
    3. no pé, ◀ (volta a vez), **Próximo ▶** e o parar (encerra, com a pergunta); o × de cada linha e a nota de ajuda saem;
    4. o botão direito na linha (no toque, segurar o dedo): Ir até o token, Esconder ou Mostrar, Marcar morto e Tirar do combate;
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo 14 novo da `mesa-janelas`, com o botão direito do mouse de verdade) e 13 mutações que caem.
  - [x] **O Áudio como as Playlists do Foundry** (a onda 5 do mesmo pedido, na mesma branch):
    1. no alto, **Criar playlist** (uma janela: o nome e o canal), **Parar tudo** e a busca (pela música ou pela playlist, sem acento; abre a playlist da música achada sem guardar como aberta);
    2. **Tocando agora** só com o canal que toca, numa linha: o rótulo, a música, ❚❚ ⏭ ■ (do mestre), o tempo e o seu volume; sem nada tocando, "Nada tocando";
    3. as playlists recolhidas, com o ▶ (■ na que toca), o nome, o canal e o número de músicas, e o ⋯; aberta, as músicas (o ▶ vira ■ na que toca) e o + do link e do arquivo;
    4. o botão direito (ou o ⋯) na música: Tocar ou Parar, Repetir, Para cima, Para baixo, **Mover para ▸**, Configurar… e Tirar da playlist; na playlist: Tocar ou Parar, Configurar… e Apagar;
    5. as janelas **Configurar a playlist** (o nome, o canal, a ordem e o repetir) e **Configurar a música** (o nome, o volume para todos e o repetir): o Salvar grava tudo de uma vez e fecha, o Cancelar não muda nada, e a janela da que sumiu fecha sozinha;
    6. a jogadora vê só o que toca e o volume dela; os seletores, o "renomear" e o "apagar" soltos de cada playlist e de cada música saem;
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo 15 novo da `mesa-janelas`, com o botão direito do mouse de verdade) e 23 mutações que caem.
  - [x] **A NET e o Diário como os diretórios do Foundry** (a onda 6 do mesmo pedido, na mesma branch):
    1. a NET do mestre: no alto, **Nova** e **Gerar** (uma janela: as tabelas do CORE ou um exemplo pronto; fecha e abre o editor); a arquitetura numa linha que abre o editor (sem o botão Editar); o botão direito: Editar, **Duplicar** e Apagar; sem netrun, uma linha só ("Ninguém na NET nesta cena");
    2. o Diário do mestre: no alto, **Nova entrada** e a busca (sempre, com entradas); a pasta sem o lápis, e o botão direito nela: **Entrada nova aqui** e Renomear a pasta; a entrada com o botão direito: Abrir, Mostrar a todos, Editar e Apagar; a nota do arrastar vira a dica da linha;
    3. o leitor: no alto, ‹ Diário, o olho (Mostrar a todos), Editar e o ⋯ (Quem lê, Quem lê esta página, Apagar); quem lê numa linha só, que abre o painel;
    4. a jogadora: o Diário como antes (o que o mestre mostrou), sem o alto do mestre;
    - **Testado:** a suíte da mesa (186), as provas da mesa (o passo 16 novo da `mesa-janelas`, com o botão direito do mouse de verdade) e 24 mutações que caem.
  - [x] **As pastas das cenas, como as do Foundry** (a onda 7 do mesmo pedido, na mesma branch):
    1. o servidor: a cena guarda a pasta (`cena.criar` com `pasta`, `cena.pasta`, e `cenas.pasta`, que renomeia ou desfaz a pasta em todas as cenas dela); a cena importada de novo fica na pasta; só o mestre;
    2. a aba Cena: as pastas no alto da lista (pelo nome), cada uma com as cenas dela e a contagem, e o ponto amarelo quando a cena aberta está nela; depois, as cenas soltas; a pasta abre e fecha e fica como estava neste aparelho; a busca abre a pasta da cena achada e esconde a que não tem nada;
    3. o botão direito na cena: **Pasta ▸** (as outras pastas, **Nova pasta…** e **Tirar da pasta**); na pasta: **Cena nova aqui**, **Renomear a pasta…** e **Desfazer a pasta** (as cenas ficam soltas); arrastar a cena para a pasta (ou para uma cena de outra pasta) muda a pasta;
    4. a janela Criar cena: o campo **Pasta**, com as que existem na lista;
    - **Testado:** a suíte da mesa (187, o teste novo das pastas no `mesa-gestos.test.js`), as provas da mesa (o passo 17 novo da `mesa-janelas`, com o botão direito do mouse de verdade) e 25 mutações que caem.
  - **Fora:** várias mesas dentro da mesma campanha (a onda 5 do relatório), pela escolha do usuário.

## Fase 2: o que os módulos fazem hoje

- [x] **M13 · A NET (o NET Architect e o Neuroport)** (fechado em 2026-12-22, na onda 5 do bloco 2) (sessão "Continue o roadmap do tabletop", 2026-10-21; retomado pela sessão KouArt em 2026-12-20, a pedido do usuário: o bloco 2 da comparação com o Foundry). As escolhas do usuário: a arquitetura **e** o Neuroport do Mission Kit; as arquiteturas pelo editor da mesa **e** pela importação do Foundry; a defesa e a velocidade do netrunner perguntadas ao jogador (com Sorte e prazo, como a esquiva). Em fases, um commit cada:
  - [x] **Fase 1, a arquitetura e o netrunner** (`mesa-net.js`, `mesa-netrun.js`): as arquiteturas da campanha em `state.arquiteturas` (linhas como as do sistema do Foundry 14: andar, ramo, tipo, DV, Black ICE, demônio, a ficha do netrunner inimigo, o nome e a descrição), só para o mestre; o editor na aba NET (a grade de andares, o +, arrastar troca); gerar pelas tabelas do CORE; os 3 exemplos do NET Architect; a importação do Foundry 12 (o netarch, com os demônios e os netrunners das flags) e do 14 (a arquitetura em linhas), dos itens e dos compêndios do mundo, com o netrunner inimigo apontando para a ficha de NPC que veio do ator. O netrunner no cartão: o rank de Interface pela Role (a principal, a segunda ou a do Foundry), as Ações NET, o deck equipado, os programas e o hardware dele (`personagem-jogo.js` `noDeck`, com a montagem do criador). Os números do Black ICE, dos demônios e dos programas são os da wiki (o teste confere o texto). Testado: 7 testes (e 1 no importador), 54 de 55 mutações que caem (a viva é equivalente: o andar 1 sai da entrada pela regra seguinte também), e a conferência no Edge (a lista com as 5 arquiteturas do Foundry deste PC, o exemplo, o editor, o +, arrastar, o Kraken, gerar a avançada, o cartão da Nyx e o celular).
  - [x] **Fase 2, o ponto de acesso e a janela da NET** (já estava no código desde o e346b1ac, com os testes do `mesa-net.test.js`; marcada em 2026-12-20): o tile vira ponto de acesso (o alcance, a parede no meio, o deck, a Interface mínima, oculto), conectar e desconectar, o token "Conectado à NET", a janela (o mapa que o netrunner vê, andar, as habilidades contra os andares, as Ações NET no combate, o registro), sair do alcance.
  - [x] **Fase 3, os inimigos** (a onda 1 do bloco 2; as regras em `mesa-net.js`, o servidor em `mesa-netrun.js`):
    - **A chegada ao andar:** o demônio detecta, o netrunner inimigo aparece e o Black ICE disputa a velocidade (Interface + o Speedy Gonzalvez + 1d10 contra a SPD + 1d10; o empate é do netrunner). Se o ICE vence, o efeito vem na hora.
    - **A reação do jogador** (como a esquiva): a velocidade e a defesa ficam em `corredor.reacoes`, uma por vez, com a Sorte e o prazo da defesa; sem resposta, o servidor rola sem a Sorte. O NPC do mestre rola na hora. Enquanto espera, o netrunner não faz outra coisa.
    - **O ataque do inimigo** (`net.inimigo.atacar`, o mestre, pela janela): o Black ICE com o ATK, o demônio e o netrunner inimigo com o Zap (Interface + 1d10), contra a Interface + 1d10 do netrunner. O Zap que acerta tira 1d6 do cérebro.
    - **O Zap e o Slide** (`net.habilidade`, por inimigo na janela): o Zap tira 1d6 da REZ (o netrunner inimigo perde o HP da ficha e cai da NET no fim); o Slide contra a PER, uma vez por turno em combate, com −2 por Skunk ativo. O driblado não segura nem ataca.
    - **Os efeitos de cada Black ICE** (a tabela da wiki): o dano no cérebro (o Armor ativo tira 4), o fogo do Hellhound (menos com o Insulated Wiring), o Kraken prende, o Wisp tira 1 Ação NET, o Skunk, o Giant derruba (menos com a KRASH Barrier), o Asp destrói um programa, o Raven desativa um defensor, os anti-programa tiram a REZ (em 0, destruído), o Liche e o Scorpion tiram 1d6 por 1 hora (`token.penalidadesNet`, que entra nos números, na iniciativa e no MOVE; o botão "passou" tira). A desconexão insegura (pelo jogador, pelo alcance ou pelo Giant) traz o Black ICE encontrado e ainda ativo.
    - **Os programas** (`net.programa`): ativar e desativar, 1 Ação NET, cada um uma vez por rodada; vão para a ficha com a REZ perdida e o destruído.
    - **O mestre:** a REZ na mão e o netrunner inimigo fora ou de volta (`net.inimigo.ajustar`).
    - **Fica de fora:** os inimigos não entram na ordem de iniciativa (o mestre faz atacar pela janela, e o "uma vez por turno" é ele quem conta); o Shield, o Flak, os programas de ataque e o Backup Drive (a fase 4).
    - **Testado:** 17 testes (`mesa-net-inimigos.test.js`) e o do Wisp reforçado no `mesa-net.test.js`; 65 mutações, todas caem; a conferência no Edge.
  - [x] **Fase 4, o deck e a cena**, em duas ondas:
    - [x] **O deck** (a onda 2 do bloco 2; as regras em `mesa-net.js`, o servidor em `mesa-netrun.js`, a ficha em `personagem-jogo.js`):
      - **Atacar com o programa** (`net.programa.atacar`, como no sistema do Foundry 14): ativo antes; o ataque é 1 Ação NET; Interface + ATK + 1d10 contra a defesa + 1d10 do inimigo; o anti-programa (o Sword, o Banhammer) na REZ do Black ICE e do demônio, o anti-pessoal no netrunner inimigo (o dano no cérebro dele e, para o mestre aplicar, o fogo do Hellbolt, a Ação NET do Vrizzbolt, o Nervescrub, o Poison Flatline e o Superglue; o DeckKRASH o tira da NET). Depois, o programa desativa. Na janela, o programa ativo vira um botão em cada inimigo que ele pode atacar.
      - **O netrunner inimigo usa programas** (`net.inimigo.atacar` com `programa`; o mestre escolhe na janela): Interface + ATK + 1d10; o Flak ativo do alvo zera o ATK; o Shield ativo para o primeiro dano no cérebro de um programa (não do Black ICE nem do Zap) e se desativa; o Armor tira 4. Os efeitos no jogador: o dano no cérebro, o fogo (menos com o Insulated Wiring), a Ação NET a menos, o Nervescrub (−1d6 em INT, REF e DEX por 1 hora, como o Liche), o Poison Flatline, o Superglue (preso por 1d6 rodadas), o DeckKRASH (a desconexão insegura, menos com a KRASH Barrier) e os anti-programa na REZ de um programa ativo (em 0, desativa).
      - **Os defensores e o Superglue:** uma cópia ativa por vez e cada cópia uma vez por netrun.
      - **A Backup Drive:** o programa que seria destruído (o Asp, o Poison Flatline, o anti-programa que zera a REZ) fica salvo nela; `net.backup` reinstala (uma Ação Carnal), desativado e no estado em que foi salvo. A ficha guarda o salvo.
      - **A REZ:** o programa em REZ 0 não ativa; o mestre devolve a REZ (`net.programa.rez`, o botão "REZ cheia").
      - **Fica de fora:** o netrunner inimigo não tem deck na ficha de NPC (o que o programa do jogador faz nele além do dano, o mestre aplica pelo cartão).
      - **Testado:** 7 testes (`mesa-net-deck.test.js`) e o do hardware reforçado no `mesa-net.test.js`; 76 mutações, todas caem; a conferência no navegador (o Sword no Imp pelo jogador, o Hellbolt do Rato escolhido pelo mestre).
      - **De passagem:** o netrunner inimigo sem ficha com HP diz "6 no cérebro (sem ficha com HP: o mestre aplica o dano)", sem o ponto sobrando da onda 1.
    - [x] **A cena** (a onda 3 do bloco 2; as regras em `mesa-net.js`, o servidor em `mesa-netrun.js`, o diário em `mesa-diario.js`):
      - **Os nós de controle ligados à cena** (como o sistema do Foundry 14): nas opções do ponto de acesso, o mestre liga cada nó de controle da arquitetura às portas, às luzes e aos tokens que não são de jogador (`net.ligacoes`; a porta e a luz com o nome e o lugar, "Porta 1 (850, 1050)"). Quem toma o nó (o Control) comanda pela janela da NET, 1 Ação NET por comando em combate (`net.acionar`): a porta abre, fecha e tranca, a luz liga e desliga, o token passa ao dono do netrunner (Assumir) e volta (Devolver). O comando que não vale não gasta a Ação NET. O token assumido volta ao dono quando o netrunner sai da NET, quando o mestre reinicia a arquitetura e quando o ponto some. O comando escrito continua, para o que não está ligado.
      - **O arquivo do Eye-Dee no diário:** o arquivo identificado vira uma entrada na pasta "Arquivos da NET" ("Arquivo: <arquitetura> · andar N"), que só o dono do netrunner lê, com a descrição e quem copiou, onde e quando; abre na tela dele ("Copiado para o deck"). O mesmo arquivo de novo (depois do Reiniciar) não repete a entrada: ganha o leitor novo.
      - **O Scanner** (o botão no HUD do netrunner fora da NET, `net.scanner`): Interface + 1d10; acha os pontos de acesso até o resultado × 10 m; o oculto, só com o resultado acima da DV do Scanner dele, e aí o dono do token passa a vê-lo. O cartão vai só ao dono e ao mestre.
      - **O Virus com a DV do mestre** (a wiki: "Ações NET definidas pelo mestre", "contra a DV do mestre"): o jogador escreve o que o vírus faz e pede; o mestre vê o pedido na janela, com os exemplos do livro, define a DV e as Ações NET e rola (`net.virus`) ou recusa. As Ações NET do jogador contam; sem elas, o pedido fica. O mestre que conduz o netrunner manda a DV junto e rola na hora.
      - **Fica de fora:** o som (a mesa não tem som posto na cena: a música e o ambiente são canais); os personagens dos jogadores não se ligam a nó de controle.
      - **Testado:** 7 testes (`mesa-net-cena.test.js`) e o do Virus no `mesa-net.test.js` refeito para o pedido ao mestre (a DV 10 no lugar da DV da arquitetura); 59 de 59 mutações caem; a conferência no navegador (o mestre liga a porta, a luz e a câmera; a jogadora usa o Scanner e acha o ponto oculto, toma o nó, abre a porta, desliga a luz, assume a câmera, copia o arquivo para o diário e pede o vírus; o mestre rola com DV 10).
  - [x] **Fase 5, o Neuroport (Mission Kit):** o Jack In (com o firewall de fábrica), o Breach dos Passwalls, os quickhacks com os efeitos simples, um por alvo por rodada, a expulsão, o Jack Out inseguro, a conexão direta e as Ações NET fora da arquitetura. Em duas ondas:
    - [x] **A entrada e os quickhacks** (a onda 4 do bloco 2, sessão KouArt, 2026-12-22). As fontes: a wiki ("Quickhacks no Neuroport", "Firewall de fábrica", "O Neuroport como arquitetura NET", em `system-rules.js`; os quickhacks em `system-net.js`) e o `neuroport.mjs` do sistema do Foundry 14.
      - **Quem tem Neuroport:** o personagem pela ficha (o cromo: o Neuroport e os Self-ICE instalados); o NPC e o token livre pelo que o mestre marca no token (`token.editar` com `neuroport: { selfIce }`, de 0 a 3; o jogador não vê o do NPC).
      - **O Jack In** (`net.jackin`, 1 Ação NET): o alvo com Neuroport, à vista (a parede que segura a vista barra) e a até 6 m (8 m com o Range Upgrade). Interface + 1d10 contra o WILL + 1d10 do alvo, que o servidor rola; falhando (o empate é do alvo), entra assim mesmo, mas o alvo percebe. O alvo netrunner sempre sabe. Com Interface 1 ou 2, antes, o firewall de fábrica: Interface + 1d10 contra DV6; falhar não entra nem alerta.
      - **O Breach** (`net.breach`, 1 Ação NET): um Passwall por vez, um por Self-ICE, DV 6, 8 ou 10 (1, 2 ou 3 Self-ICE); o Worm soma.
      - **Os quickhacks** (`net.quickhack`, 1 Ação NET): os 11 do Kit e os 5 do suplemento de fã aprovados (o teste confere o nome, a DV e o "não alerta" com o `system-net.js`); só depois dos Passwalls e só os do Rank (DV6 no 1, DV8 no 2, DV10 no 3, DV12 no 4). Um por alvo por rodada de combate. O que dá certo alerta o alvo, menos o Lure, o Request Backup e o Memory Wipe. Os efeitos simples: o Synapse Burnout (3d6 direto no HP), o Overheat (o fogo de 4), o Impair Movement e o Slow (o MOVE a menos por 20 rodadas, que sai sozinho no combate) e o System Reset (inconsciente e caído por 20 rodadas, ou até o dano); os outros, o mestre aplica pelo cartão.
      - **As Ações NET fora da arquitetura:** em combate, as do Rank por rodada (o mestre passa do limite); fora dele, sem limite.
      - **O Jack Out** (`net.jackout`) é seguro. **O inseguro:** o netrunner ou o alvo fora do alcance (ao andar), o alvo morto (na vez seguinte ou no quickhack que mata) ou um dos dois fora da cena; a ligação cai, o cartão lembra o Black ICE do deck do alvo (o mestre rola) e o netrunner não volta a esse Neuroport por 60 minutos.
      - **Os cartões:** só o mestre, o dono do netrunner e, se o alvo percebeu, o dono do alvo. A ligação mostra os andares do Neuroport (o Black ICE do deck, os Passwalls e o Holophone, DV10), só para ver.
      - **Na mesa:** a seção Neuroport no alto da aba NET (os alvos no alcance, o Jack In com o modificador, as ligações com o Breach, o quickhack e o Jack Out, as Ações NET da rodada) e o botão Neuroport no HUD do netrunner. O dono do alvo vê quem ele percebeu.
      - **Fica de fora:** o deck na Neuroport Cyberdeck Port (o alcance de 50 m) e descer os andares do Neuroport.
      - **Testado:** 8 testes (`mesa-net-neuroport.test.js`) e o cromo do `mesa-2077.test.js` com o Neuroport; 77 de 77 mutações caem; a conferência no navegador (a jogadora abre o Neuroport pelo HUD, faz o Jack In no guarda sem ser percebida, passa o Passwall e põe fogo nele com o Overheat; o Jack In no Jax sem Neuroport dá o aviso).
    - [x] **A defesa do alvo** (a onda 5 do bloco 2, sessão KouArt, 2026-12-22). As fontes: a wiki ("Expulsar" e "Conexão direta", Kit p. 27, em `system-rules.js`) e o `neuroport.mjs` do sistema do Foundry 14.
      - **A expulsão** (`net.expulsar`, o dono do alvo ou o mestre): só quem percebeu o netrunner (para o jogador, o que não percebeu nem aparece), acordado. Uma Ação: WILL + Concentração + 1d10 (a API aceita o modificador e a Sorte; o botão manda sem eles) contra a Interface + 1d10 do netrunner, que o servidor rola; o empate é do netrunner. Expulso, cai (o Jack Out inseguro, 60 minutos sem voltar). O cartão vai aos dois donos e ao mestre.
      - **A conexão direta** (`net.direta`, 1 Ação NET): pelo Personal Link (o personagem precisa do Neuroport na ficha), a até 2 m e sem parede no meio, sem rolar contra o alvo (o firewall de fábrica vale). Com o alvo inconsciente (ele não percebe) ou agarrado (percebe), liga; acordado e solto, o pedido vai ao dono do alvo (o do NPC, ao mestre), que aceita ou recusa na aba NET (`net.consentir`). Ligado direto: os Passwalls passados e uma Ação NET a mais por rodada.
      - **O cabo:** a mais de 2 m (um dos dois andou), cai à força; o dono do alvo (ou o mestre) arranca o cabo (`net.cabo`), e cai do mesmo jeito.
      - **Na mesa:** o botão Conexão direta ao lado do Jack In (só com o alvo escolhido a até 2 m); na ligação, a marca "cabo". O dono do alvo vê quem ele percebeu, com o Expulsar e o Arrancar o cabo, e os pedidos, com o Aceitar e o Recusar; o mestre vê também quem não foi percebido.
      - **Testado:** 3 testes novos no `mesa-net-neuroport.test.js` (11 ao todo); 36 de 36 mutações caem, e as 77 da onda 4 de novo (6 delas pela ocorrência do Jack In, que a conexão direta repete); a conferência no navegador (a jogadora pede a conexão direta ao capanga; o mestre aceita, tenta expulsar e arranca o cabo; os cartões nas duas telas).
  - **As cenas de arquitetura** (já importadas, com os nós em vídeo) continuam cenas: o mestre abre quando quiser mostrar.
- [x] **M14 · Painel Tático** (`mesa-painel.js`, a regra do módulo do Foundry; o painel em `mesa.js`), em três fases:
  - [x] **Fase 1, o retrato:** uma imagem por estado de ferimento, com o modo, o tamanho, o deslocamento e o espelho (`retrato.salvar`: o dono ou o mestre; fica em `state.retratos` e vai com a ficha, `painel`). O jogador envia só a imagem do retrato (PNG, JPEG ou WebP, até 8 MB). A importação traz o retrato do Painel Tático dos personagens da wiki (o Qyan tem três estados no backup).
  - [x] **Fase 2, o painel:** na base do mapa, como o do Foundry (o retrato em pé, o HP com a roda, a armadura, a Humanidade, a Sorte, o Death Save, os atributos, as armas com ATK e DMG, a iniciativa, o Fim do turno, o Facedown, as perícias com ★). H recolhe; o jogador começa aberto, o mestre recolhido; aberto, o HUD do token some. O jogador passa a própria vez (`combate.proximo` com `vez`). Fica de fora: a ablação à mão no painel (o dano ainda é pelo cartão), a NET (M13) e as Habilidades de Role.
  - [x] **Fase 3, o estilo de cada jogador** (a paleta no painel): os 8 temas e as 5 cores, a fonte (as da wiki: Oxanium, Blender Pro, Share Tech Mono), os cantos, a opacidade, o desfoque, o brilho, as linhas de varredura, as animações, o compacto, a altura e o lado do retrato, os efeitos, o tamanho, a posição (arrastar pela alça; dois cliques voltam para a base), as seções (ordem e quais), as peças e os botões de HP. Fica neste navegador; o mestre define o padrão da mesa (`painel.estiloDaMesa`, sem a posição). O código PT1 é o mesmo do módulo do Foundry (a fonte de lá vira a Oxanium).
  - **Testado:** 5 testes, 30 mutações que caem, e a conferência no Edge com os PNG do Corvo (os estados, o efeito, as perícias, a janela do retrato, H, o mestre com o NPC; o tema, o compacto, o tamanho, o código do Foundry, arrastar e lembrar, voltar para a base).
- [x] **M15 · Loja entrega na wiki** (`personagem-jogo.js` `entrega`, `api-personagens.js`, `criador.js`):
  - **Em jogo:** o personagem entra em jogo quando o mestre põe o token dele numa cena. A mesa grava um `doc.jogo` sem número nenhum. Daí em diante:
    - a criação trava para o jogador (como depois da importação no Foundry; o mestre muda tudo);
    - as compras são pela loja da campanha.
  - **Quem entrega:**
    - o personagem ligado ao Foundry: o Foundry, como antes;
    - o que está só na mesa da wiki: a própria wiki, na hora de aprovar.
  - **A entrega na wiki:** confere o dinheiro (sem dinheiro, fica aprovado com o motivo, e o mestre tenta de novo). Os itens entram em `doc.jogo.compras`, com o encaixe e a munição escolhidos: a arma pedida vem carregada, e o pente sai da caixa. O dinheiro sai, com a linha no extrato.
  - **Onde aparece:** no inventário e no token da mesa (o token pega em até 4 s), na ficha da wiki (armas, armaduras, equipamento) e na loja (o dinheiro da mesa, "a wiki entrega").
  - **Cyberware comprado:** chega sem instalar; o mestre instala pela mesa (M16).
  - **Testado:** 2 testes, 15 mutações que caem, os cenários economia, contas, criador e Foundry, e a conferência no Edge (a loja, a ficha e o criador).
- [x] **M16 · Instalar cyberware na wiki** (`personagem-jogo.js` `instalacao`, a operação `cyber.instalar`, `criador.js`):
  - **Onde:** no painel Fichas, a ficha aberta mostra o cyberware que a loja entregou, cada um com o lugar, a perda e Instalar (com confirmação: não se desfaz).
  - **O lugar:** o shopping (DV13, 100eb), a clínica (DV15, 500eb) ou o hospital (DV17, 1.000eb), as regras da wiki. Só a partir do mínimo que a peça pede, pelo catálogo. O chipware encaixa no soquete: sem lugar e sem preço.
  - **Cobrar:** marcado, o preço sai do dinheiro, com a linha no extrato; sem dinheiro, a mesa recusa. Desmarcado: o Medtech do grupo instala (rola Cirurgia contra a DV na mesa) ou já foi pago.
  - **A Humanidade:** como no Foundry, rolar (o servidor rola a rolagem do catálogo), fixa ou nenhuma. A máxima cai 2 (4 o borgware; nada a peça que não perde Humanidade), e a de agora não passa dela. EMP pela Humanidade, e o aviso de ciberpsicose em 0 ou menos.
  - **A opção espera a base:** o Big Knucks só entra depois do cyberbraço instalado.
  - **Depois:** a peça conta no cromo de 2077 (a conexão Smart, o braço da Burya). O registro mostra os dados, o preço e a Humanidade de agora ao mestre e ao dono. A aba Cyberware da wiki mostra o que espera e o que foi instalado (onde e quanto custou), com a Humanidade da mesa.
  - **Fica de fora:** retirar cyberware (mesma DV, 4 horas; falhar destrói a peça) e escolher o lado da base na hora: o lado é o do pedido.
  - **Testado:** 3 testes, 23 de 24 mutações que caem (a viva é equivalente: o chipware já não tem lugar), os cenários criador, cyberware, Foundry, contas e economia, e a conferência no Edge (o painel do mestre, o registro, a jogadora e a aba Cyberware da wiki).
- [x] **M17 · Veículos** (`veiculo.embarcar`, `veiculo.descer`, `veiculo.motorista`; o veículo leva os ocupantes no `token.mover`):
  - **O veículo:** a ficha de NPC do tipo Veículo ganha os assentos (a moto do Foundry traz os dela); o token tem o SDP no lugar do HP, `veiculo: { assentos, ocupantes }` e 2 quadrados. Não entra na iniciativa.
  - **Ocupantes:** `token.dentro`, no lugar do veículo (o alcance, a visão e o combate contam dali); a página desenha menor, numa roda em volta do centro, por cima. O primeiro dirige (move o veículo); "Dirigir" troca.
  - **Embarcar e descer:** arrastar o token para cima do veículo, ou o cartão; o jogador perto (até 2 quadrados da borda), o mestre de qualquer lugar; descer perto e sem atravessar parede, ou num lugar livre ao lado. Tirar o veículo da cena deixa todos ao lado.
  - **Fica de fora:** as regras de perseguição e de atropelamento, e o tiro no ocupante através do veículo (o mestre resolve).
  - **Testado:** 1 teste, 18 mutações que caem, e a conferência no Edge (arrastar o Jax para a moto, o cartão com os assentos, ela dirigindo, descer pelo cartão).
- [x] **M18 · NPCs do mestre** (`mesa-api.js` `npc.salvar`, `npc.copiar`, `npc.apagar`; `importar-foundry.js` `converterAtores`):
  - **As fichas do mestre:** na aba Fichas, Novo NPC, Editar, ou Copiar uma da wiki para mudar. Nome, grupo, tipo (pessoa, Black ICE, veículo), HP, SP, os STATs, as perícias com a base (em português ou em inglês; grava o inglês), as armas, as notas e a imagem. Ficam no `mesa.json` da campanha (`state.npcs`, até 300), e só o mestre recebe (evento `npcs`).
  - **O token:** copia a ficha ao entrar na cena (as notas viram a nota do mestre; a classe da arma que veio do Foundry vale mais que o nome). Mudar ou apagar a ficha não mexe no token.
  - **A migração dos atores:** 26 mooks: os 12 iguais ao livro já são as fichas da wiki; os 14 outros (as variantes, os feitos à mão e o Cyberpsycho, que mudou do livro) viram fichas do mestre, com as perícias (STAT + nível), as armas (a classe do Foundry), a armadura vestida, o cyberware e o equipamento nas notas. O Black ICE Wisp e a moto também. Qyan e dwa são personagens: entram pela ficha da wiki. Ficam de fora o contêiner (vazio) e o modelo de Black ICE do sistema.
  - **A importação:** as fichas antes das cenas, e o token do ator vira a ficha que veio dele (`npcOrigem`); o mesmo ator não entra duas vezes (`--substituir` troca e mantém o id). `--sem-npcs` deixa de fora.
  - **Fica para o M13 e o M17:** as regras da NET (o Black ICE contra o netrunner) e as do veículo (assentos, perseguição). Até lá, as fichas guardam os números e as notas.
  - **Testado:** 4 testes, 30 mutações que caem, e a conferência no Edge (a lista com as 16 que vieram, editar a da MaxTac, Novo NPC, Copiar, Apagar, Pôr na cena e o editor no celular).
- [x] **M19 · Áreas e desenhos** (`mesa-areas.js`; `desenho.criar`, `desenho.editar`, `desenho.apagar`, `desenho.limpar`; evento `desenhos`):
  - **As formas:** círculo, cone (90° por padrão, como o cartucho), linha (com largura), retângulo e traço livre. Ficam em `scene.desenhos` (até 300 por cena), em px da cena; a ponta encaixa a cada meio quadrado (Shift solta).
  - **Quem:** todos na cena põem e veem; o jogador só na cena aberta, e mexe só nos dele; o mestre mexe em todos e esconde os dele.
  - **A escolhida:** mostra a medida em metros e quem está dentro (o centro do token), com um anel em cada um; arrastar move (o traço livre anda inteiro); Delete apaga.
  - **Fica de fora:** o texto no mapa e as formas do Foundry que não são área (polígono, elipse). A área não aplica dano sozinha: o ataque de área do combate continua pelo cartão.
  - **Testado:** 2 testes, 22 de 24 mutações que caem (as duas vivas são equivalentes: o escondido é sempre do mestre, e o mestre não tem conta), e a conferência no Edge (a explosão em volta do token com quem está dentro, o cone, a linha, o traço livre, mover e apagar).
- [x] **M6b · Luz e escuridão** (como no Foundry 12):
  - **Luz global** (aba Cena): a cena toda clara. Sem ela, cada token vê o alcance da visão dele (30 m, como os tokens do Foundry deste mundo) e o que uma luz ilumina. **O servidor nem manda o token no escuro.**
  - **Luzes:** o mestre põe, move e muda (ferramenta L), com cor e escondida; as do Foundry vêm com a cor. A parede de luz segura a luz.
  - **Tokens:** o alcance e a luz pelo cartão; o jogador acende e apaga a lanterna do próprio token (6 m clara, 12 m de penumbra).
  - **Escuridão:** escurece a tela de todos (o mestre vê mais claro), e as luzes abrem clareiras.
  - **Importação:** a luz global, a escuridão, a visão e a luz dos tokens. As cenas escuras do Foundry (Clínica, Japantown, Casa, as arquiteturas da NET) ficam com a visão ligada.
  - **Falta:** a luz em cone (vira círculo; não há nenhuma neste mundo), os modos de visão (infravermelho, visão no escuro do cyberware) e a animação das luzes. (Feitos depois: o cone e a animação; a visão do cyberware e a treva no M27.)
  - **Testado:** 3 testes, 21 mutações que caem.

## Fase 3: a virada

- [x] **M20 · A mesa da campanha é a wiki:** uma chave por campanha (feita na fase 1, `campanha.mesa`; conferida em 2026-12-26).
  - Com ela, a API recusa a ficha do Foundry (409), em todas as rotas dele que gravam: o importador também para.
  - O `doc.mesa` não vira histórico, como se pensava aqui: a wiki passa a ser a dona dele (`dona: 'wiki'`), com uma cópia de antes.
  - **A volta para o Foundry:** a ficha fica como está, e o próximo envio do Foundry a cobre. O que se comprou na wiki não vai para o ator.
- [~] **M21 · Ensaio** (sessão KouArt, 2026-12-26): uma sessão inteira com os jogadores de teste e pelo menos um jogador de verdade, no celular e no computador.
  - [x] **A sessão simulada:** `tests/cenarios/mesa-ensaio.js`, numa campanha só para isso, com o Bruno no celular, só com o dedo: a cena copiada, a música, a escada, o combate, a luta, a NET, a banca, a loja, a queda do servidor e a troca de cena. A ficha da Morana termina igual, byte a byte.
  - [x] **O que ela achou no celular (consertado):** o Atacar abria o formulário abaixo da folha; conectar à NET pelo mapa, o Neuroport do HUD e as defesas na barra do combate trocavam a aba sem subir a folha. 4 mutações, todas mortas.
  - [x] **O roteiro:** `ENSAIO.md`.
  - [ ] **Com gente:** o usuário e pelo menos um jogador.
- [ ] **M22 · Desligar o Foundry no servidor:**
  - backup completo antes;
  - o `foundry14.service` desabilitado (libera memória: o servidor tem 1 GB);
  - módulos e sistema arquivados;
  - o README da wiki sem o Foundry.

## Para as outras sessões

A `sistema-v14` (o sistema `cpr-fieldbook` para o Foundry 14, plano C1–C28) continua sendo a mesa até a virada (M20–M22). Combinar com o usuário quanto ainda vale investir nela.
