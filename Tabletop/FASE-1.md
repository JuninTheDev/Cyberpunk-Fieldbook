# A mesa nova, fase 1: jogar uma sessão inteira sem o Foundry

**O pedido (2026-12-16):** recriar o Foundry dentro da wiki. Uma mesa do mesmo tipo (cenas, visão, névoa, tokens, itens,
combate), mas ligada à wiki: o que se compra na wiki cai na ficha e na mesa na hora, sem o Foundry nem o sistema abertos.
A fase 1 tem de chegar a um nível em que já dê para jogar. Isto retoma a `Tabletop/`, descontinuada em 2026-10-25.

**O ponto de partida:** a `Tabletop/` tem cenas, paredes, portas, visão, luz, combate, luta, áudio, NPCs, veículos e a NET
(até a fase 2 do M13), com 102 testes que passam com a wiki de hoje. Ela nunca entrou na wiki oficial (o M4), e a ficha
ainda depende do Foundry para os personagens que jogam.

## As decisões

1. **Continuar a `Tabletop/`**, e não recomeçar. O Foundry é a referência de comportamento; o código dele não se copia.
2. **Uma chave por campanha:** `campanha.mesa` é `'foundry'` (o padrão) ou `'wiki'` (`campaigns.mesaNaWiki(id)`). Nada
   muda numa campanha até o mestre virar a chave, e dá para voltar.
3. **Na mesa da wiki, a wiki é a dona da ficha.** A ficha viva fica no formato que todas as telas já leem: o `doc.mesa` da
   geração 14 (os itens com a `regra` e a `grade`, os `lugares`, o dinheiro, o HP…), marcado `dona: 'wiki'`. Quem já veio do
   Foundry 14 continua de onde estava; quem só tem a criação ganha a ficha montada pelo catálogo do sistema.
4. **Na hora:** a compra aprovada, o presente, o item mexido na grade e a troca aceita gravam na ficha viva no mesmo
   pedido, sem fila. A mesa aberta recebe por aviso, sem esperar a conferência de 4 segundos.
5. **O servidor decide o que cada pessoa recebe.** Nada que o jogador não pode ver sai do servidor: o token atrás da
   parede, o HP do NPC, o item escondido, a nota do mestre.

## Os encaixes

- **`Tabletop/pagina.js`:** a lista única dos arquivos da página. Arquivo novo: entra na lista e ganha a tag no `mesa.html`.
- **Os módulos da página:** um arquivo por parte, carregado depois do `mesa.js`, ligado por `window.Mesa`: `ao(evento, fn)`,
  `camada('chao' | 'tokens' | 'topo', fn)`, `tecla(combinacao, fn)`, `op`, `S`… (a lista está no fim do `mesa.js`).
- **Os módulos do servidor:** uma função em `MODULOS` (no `mesa-api.js`) que recebe o contexto da mesa e devolve
  `{ operations, estado(connection, state), depois(connection, state, effects) }`.
- **`characterApi.aoMudar(fn)`** (parte 2): chama `fn({ id, campanha })` depois de cada gravação de personagem. A mesa usa
  para atualizar os tokens e as fichas na hora.

## As partes

| Parte | O que entrega | Arquivos que são dela |
|---|---|---|
| **1. Entrar na wiki** | A rota `/mesa` no `server.js`, o botão nas duas wikis, a chave no painel de Campanhas, o jogador só entra com a chave ligada, gravar ao desligar, o backup, os testes na suíte | `server.js`, `arquivos-publicos.js`, `sw.js`, `campanhas-painel.js`, `index.html`, `jogadores.html`, a barra no `wiki-app.js`, `servidor/`, `tests/` |
| **2. A ficha viva** | A wiki dona da ficha: adotar, entregar, mexer na grade, trocar e ajustar na hora; o Foundry recusado; o aviso à mesa | `api-personagens.js`, `api-inventario.js`, `api-trocas.js`, `api-campanhas.js`, `personagem-jogo.js`, o que ligar no `criador.js` |
| **3. O mapa** | A luz e a sombra no nível do Foundry, o token que anda, o explorado guardado no servidor, as luzes em cone e animadas, a visão no escuro | `mesa-visao.js`, o desenho no `mesa.js`, arquivos novos `mesa-luz*.js` |
| **4. O importador do 14** | As cenas, paredes, luzes, tokens, atores, diário e playlists do mundo atual do Foundry 14 | `importar-foundry*.js` |
| **5. Os itens na mesa** (depois da 2) | A grade do inventário na mesa, largar e pegar no chão, o contêiner, dar a quem está perto, mostrar no chat | `mesa-itens*.js` |
| **6. Os gestos e os diretórios** | Vários tokens juntos, copiar, colar, desfazer, as condições, o menu do token, arrastar da lista para o mapa, o diário | os gestos, os atalhos, o HUD e a barra no `mesa.js`, arquivos novos `mesa-gestos*.js`, `mesa-diario*.js` |
| **7. A prova** (no fim) | Uma sessão de ponta a ponta com o mestre e dois jogadores, o que vaza, o peso no servidor de 1 GB | `tests/cenarios/sessao.js` |

O `mesa.js`, o `mesa.css`, o `mesa.html` e o `mesa-api.js` são divididos: cada parte põe o código novo em arquivo próprio e
muda neles só o encaixe, perto do que já existe, sem reorganizar o resto.

## A fase 1 está pronta quando

1. O mestre vira a chave de uma campanha e abre `/mesa` pela barra da wiki; os jogadores dela entram pelo mesmo botão.
2. As cenas do mundo do Foundry 14 estão lá, com paredes, portas, luzes e tokens.
3. Cada jogador vê só o que o token dele vê; a porta que abre mostra o outro lado; o que já viu fica na penumbra, em
   qualquer aparelho.
4. O jogador compra na loja da wiki com a mesa aberta noutra aba: aprovado, o item e o dinheiro mudam na ficha, na grade e
   na mesa em até 2 segundos, sem nenhum Foundry ligado. Com a mesa fechada, também.
5. Dá para largar, pegar, dar e equipar um item pela mesa, e a wiki mostra o mesmo.
6. Um combate do começo ao fim, com dano, armadura, munição e Death Save, aparece igual na ficha da wiki.
7. O servidor reinicia no meio da sessão, e todos voltam sozinhos de onde estavam.

## O andamento

- **Parte 1:** pronta e juntada (2026-12-16). No servidor, depois de publicar, o usuário roda uma vez
  `sudo bash /srv/fieldbook/wiki/servidor/servicos.sh` (o backup novo, que não copia a mídia da mesa todo dia).
- **Pendências de conferir ao juntar as outras:**
  - o texto "O mestre leva para o Foundry quando estiver pronto" (o Início do jogador sem personagem) com a chave na wiki;
  - virar a chave no painel recarrega e perde o que estava digitado sem salvar.
- **O motor (2026-12-16):** comparado com o do Foundry 14 e medido em `MOTOR.md`. Para as outras partes: o servidor manda
  paredes, luzes, tiles e notas por diferença (`paredes.mudou`, `luzes`, `tiles`, `notas`), a cena vai para o arquivo dela
  (`mesa-guarda.js`), e as operações devolvem `{ tokens: true }` (luz, nota) ou `{ tiles: cena }`, e não `{ cena }`.
- **Parte 2, a ficha viva:** pronta e juntada (2026-12-17). Com a chave na wiki, `doc.mesa` (`dona: 'wiki'`) é a verdade, e a
  compra cai nela na hora.
- **Parte 4, o importador:** pronta e juntada (2026-12-17). O mundo real (o backup de 2026-12-14) veio inteiro na mesa de
  teste: 27 cenas, 4 playlists, 30 fichas de NPC, as luzes com cor, cone e animação.
- **Parte 3, o mapa:** pronta e juntada (2026-12-17). A luz que ilumina, o explorado no servidor, o caminho com paradas, o
  "ver como" (O). Conferida com fotos das 29 cenas, sem erro na tela. Falta: marcar parada no toque, e medir num celular.
- **Parte 5, os itens:** pronta e juntada (2026-12-17): `mesa-itens.js` (servidor) e `mesa-itens-tela.js`. O item está na
  ficha ou no chão, nunca nos dois. G põe itens e baús (mestre); I abre o inventário da wiki por cima do mapa.
- **Parte 6, gestos, listas e diário:** pronta e juntada (2026-12-17): vários tokens, desfazer e colar, 14 condições, listas
  com arrastar e busca, e o diário (o bloco Segredo é cortado no servidor). Falta: a barra das cenas fixadas no celular.
- **Parte 7, a prova de uma sessão:** pronta e juntada (2026-12-17): `tests/cenarios/sessao.js`, com o
  mestre e dois jogadores ao mesmo tempo, cada um no seu navegador.
  - Os critérios 4, 6 e 7 passam: a compra aparece na mesa e na ficha da wiki em 0,2 s; o combate inteiro fica igual nas
    duas; com o servidor derrubado e de volta, as páginas religam sozinhas, com tudo no lugar.
  - Nada do que o jogador não pode ver chegou a ele (conferido em tudo o que chega pelo `/api/mesa/eventos`).
  - Dois defeitos consertados: o dano à mão, o Death Save e o estabilizar contavam no chat o nome do token escondido ou
    atrás da parede (`mesa-combate.js`); a ficha da wiki perdia o que mudava enquanto a ligação dela voltava (`criador.js`).
  - O servidor ficou perto de 90 MB, com pico de 103 MB, com as três pessoas na mesa.
- **Os portões com tudo junto (2026-12-18):** G1, G2, G3 (1077/1077), o G4 (v14 409/409) e os scripts do servidor passam.
  Das 39 provas da wiki, 35 passam; as 4 que falham falham igual no master, sem a mesa: `ensaio` (a munição e a
  Humanidade da ficha contra a do Foundry 14), `inventario` (o C158 no celular), `fluxo` (falta o
  `foundry-2077/.cache`, fora do git) e `sistema` (os PDFs, fora do git).
- **O visual, onda 1 (2026-12-18, o M24 do ROADMAP):** os 11 consertos pequenos do relatório da equipe mesa-* (o alvo, a
  vez, os atalhos, as cores, o painel, a Sorte, Levar todos, os avisos, a barra de HP, o toque longo e o registro do que
  cobre o mapa). A prova `tests/cenarios/mesa-onda1.js` confere no Edge, com o mestre e uma jogadora.
- **O visual, rodada 2, onda 0 (2026-12-19, o M25 do ROADMAP):** as cores das contas sem repetir na campanha e sem o
  ciano e o violeta; o que só a campanha vê não vaza para quem está na mesa de outra; o escolhido em ciano; a bolinha em
  osso (amarela só quando é com você); a tela limpa com a âncora à vista e o que precisa furar. A prova
  `tests/cenarios/mesa-r2-onda0.js` confere no Edge.
- **O visual, rodada 2, onda 1 (2026-12-19, o M25):** a mesa de duas campanhas aberta ao mesmo tempo, uma em cada aba:
  a campanha e a aba da barra por aba do navegador, o título e a pastilha com a campanha, as Mesas no menu e o som numa
  aba só. A prova `tests/cenarios/mesa-r2-onda1.js` confere no Edge (o mestre com duas abas e uma jogadora).
- **O visual, rodada 2, onda 2 (2026-12-19, o M25):** a mesa discreta: o vidro nas peças pequenas (a barra aberta
  opaca), o vermelho fora dos avisos da tela, o ≡ › Tela com 4 chaves e o Restaurar, a jogadora começando com a barra
  recolhida, a presença que vira o chip "N na mesa" sem lugar e a âncora da tela limpa com o pior aviso. A prova
  `tests/cenarios/mesa-r2-onda2.js` confere no Edge.
- **O visual, rodada 2, onda 3 (2026-12-19, o M25):** o espaço: a barra do combate com os retratos na linha da pílula
  (junta sem lugar), o painel numa linha de 56 px (o ▴ abre o inteiro), o Construir ▸ com as 7 de montar num 2º nível e o
  zoom embaixo, o chat fixo no canto, a defesa como cartão sem escurecer o mapa e, no celular, o dock no lugar da coluna.
  A prova `tests/cenarios/mesa-r2-onda3.js` confere no Edge.
- **O visual, rodada 2, onda 4 (2026-12-19, o M25):** Copiar para ▸ outra campanha, a cena e a ficha de NPC do mestre: uma
  cópia independente (ids novos, o estado zerado, as imagens em bytes), sem os personagens, o explorado e os desenhos dos
  jogadores. O `Tabletop/mesa-copiar.test.js` confere no servidor (com o canário das fichas), e a prova
  `tests/cenarios/mesa-r2-onda4.js`, no Edge, com o mestre em duas abas.
- **O visual, rodada 2, a jogadora com 15 controles (2026-12-19, o M25):** a caixa do chat do canto só com a mensagem (os
  botões quando ela escreve), as abas Combate e Token só quando há o que mostrar, o Áudio no ≡, sem o ⟩ e o Ping (segurar
  o clique) e sem o ▾ da linha do painel; o painel sobe acima de quem está na mesa quando alguém entra. A prova
  `tests/cenarios/mesa-r2-onda3.js` conta 15 e confere que ela acha o que saiu da vista.
- **As janelas, como no Foundry (2026-12-20):** a ficha, o item e a ficha do NPC abrem numa janela por cima do mapa
  (arrastar pelo título, o tamanho pelo canto, minimizar, várias ao mesmo tempo, o Esc fecha a da frente, o lugar
  lembrado), no lugar da ficha aberta dentro da barra. O `Tabletop/mesa-janelas.test.js` confere as contas e o
  servidor (a op `npc.ver` e o id do catálogo nos itens), e a prova `tests/cenarios/mesa-janelas.js`, no Edge.
- **O visual do Foundry (2026-12-20):** a ficha, o item e o NPC na janela com o visual da ficha do sistema do Foundry 14
  (o topo, os indicadores, as abas com ícone, os painéis), a busca nas tabelas, as Roles na ficha, o painel inteiro ao
  escolher o token (como o Painel Tático) e o topo do Foundry nos diálogos antigos. As provas `mesa-janelas` e
  `mesa-onda1` conferem.
- **A barra lateral do Foundry (2026-12-20):** as abas em quadrados à esquerda do conteúdo, as pastas, as listas com o
  retrato quadrado e o chat com os cartões do sistema (só o estilo, no computador). O passo 6 da `mesa-janelas` confere.
- **O HUD do token do Foundry (2026-12-20):** o botão direito no token abre o HUD em volta dele (as colunas dos lados, o
  nome em cima e o HP embaixo), por cima do painel; o combate liga e desliga por ele; o Esc fecha o menu, depois o HUD.
  O passo 7 da `mesa-janelas` confere.
- **O HUD só no botão direito (2026-12-20):** o clique esquerdo só escolhe o token e abre o painel dele, mesmo recolhido;
  o HUD fica para o botão direito (no toque, segurar o dedo). O passo 8 da `mesa-janelas` confere.
- **O painel tático do Foundry, compacto (2026-12-20):** numa linha só como no Foundry (duas linhas quando não cabe), a
  Rajdhani, os números só com o ícone, uma arma por linha e a iniciativa num selo no topo; ~1170×120 em 1920 e ~565×210 em
  1366, em vez de ~1190×300. O passo 9 da `mesa-janelas` confere.
- **As Fichas como os Atores do Foundry (2026-12-20):** a lista do mestre enxuta (os personagens, o Elenco e os NPCs dele
  em pastas; linhas de 44 px com o ⊕ que põe no centro da vista); os do livro e o token livre na janela Criar NPC; o botão
  direito e o toque longo abrem o menu da linha; Trazer o grupo põe quem falta. O passo 11 da `mesa-janelas` confere.
- **A Cena como as Cenas do Foundry (2026-12-20):** um cartão de 100 px por cena, com a miniatura; Criar cena numa janela
  curta (o nome e o fundo, mapa ou sem mapa); Configurar numa janela com cinco abas, que segue a cena vista; o resto no
  botão direito do cartão. O passo 12 da `mesa-janelas` confere.
- **O token como a Token Config do Foundry (2026-12-20):** a janela Configurar o token (Identidade, Aparência, Visão e
  Luz), pela engrenagem do cartão e pelo ⋯ do HUD; o Salvar grava e fecha; o cartão enxuto, com o "Mais" recolhido. O
  passo 13 da `mesa-janelas` confere.
- **O Combate como o Combat Tracker do Foundry (2026-12-20):** vazio, só o Começar combate; a ordem com o olho e a
  caveira do mestre; o pé com ◀, Próximo ▶ e o parar; o botão direito na linha. O passo 14 da `mesa-janelas` confere.
- **O Áudio como as Playlists do Foundry (2026-12-20):** o Criar playlist numa janela, o Parar tudo e a busca; o Tocando
  agora só com o canal que toca; as playlists recolhidas; o botão direito e o ⋯; as janelas Configurar da playlist e da
  música. O passo 15 da `mesa-janelas` confere.
- **A NET e o Diário como os diretórios do Foundry (2026-12-20):** Nova e Gerar (numa janela) no alto da NET, a
  arquitetura que abre o editor e o botão direito; Nova entrada e a busca no alto do Diário, o botão direito na pasta e na
  entrada, e o leitor com o olho, o Editar e o ⋯. O passo 16 da `mesa-janelas` confere.
- **As pastas das cenas (2026-12-20):** as cenas em pastas, como no Foundry: a pasta no alto da lista, que abre e fecha,
  a busca que abre a da cena achada, o Pasta ▸ no botão direito da cena e o botão direito na pasta (cena nova aqui,
  renomear, desfazer). O teste das pastas do `mesa-gestos.test.js` e o passo 17 da `mesa-janelas` conferem.
