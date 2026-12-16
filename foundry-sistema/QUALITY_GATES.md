# Portões de qualidade

Uma tarefa do [ROADMAP.md](ROADMAP.md) só fecha quando estes portões passam. Falha não se esconde nem se contorna
tirando teste: ou se corrige a causa, ou a tarefa fica aberta com a falha registrada no
[MIGRATION_STATUS.md](MIGRATION_STATUS.md).

| Portão | Como roda | Passa quando | Estado |
| --- | --- | --- | --- |
| G1 Sintaxe | `node --check` em cada `.mjs` do sistema (com as subpastas, como `scripts/netrun/`) e nos testes | nenhum erro | ativo |
| G2 Lint | `npx --yes eslint@10.12.0 foundry-sistema tests/sistema tests/lib/foundry14.js tests/lib/trava.js tests/lib/relatorio.js tests/lib/foundry.js tests/lib/edge.js tests/lib/c34-*.js tests/lib/c41-*.js tests/rodar.js tests/cenarios/v14.js` (configuração em `eslint.config.mjs`, na raiz, sem node_modules) | nenhum erro | ativo |
| G3 Regras | `node --test "tests/sistema/*.test.mjs"` (com a pasta no lugar do glob, o Node 24 tenta rodar a pasta como arquivo) | todos passam: as regras puras com os valores de referência, e o conteúdo gerado contra a própria wiki (tabelas de DV faixa por faixa, lesões pelo 2d6, perícias, os itens da loja) | ativo |
| G4 Foundry 14 | `node tests/rodar.js v14` (o Foundry 14 do PC, sem janela, pasta descartável; neste PC, com `FOUNDRY14_APP=%LOCALAPPDATA%\FieldbookTeste\foundry14-app` e o `node24\node.exe` dessa pasta) | todas as checagens passam (as instáveis conhecidas, abaixo, só quando caem também no master sem a mudança), e nada pulado: com a parte do Foundry pulada, sai com o código 2 e não vale (o C54), inclusive a de nenhum aviso de compatibilidade nem erro vindo do sistema (capturados com a pilha no navegador do mestre e no do jogador) | ativo |
| G5 Wiki | `node tests/rodar.js` (a suíte inteira) | nenhuma falha nova; as conhecidas estão listadas abaixo | ativo |
| Servidor | `node --test tests/isolados/servidor-sistema.test.js`, quando um `servidor/*.sh` muda (o C28: os scripts de verdade, com o Git Bash, num repositório e com comandos de mentira) | todos passam | ativo |
| G6 Revisão | `git diff` do lote | sem mudança fora da tarefa; desde o C28, o push no master instala o sistema no Foundry 14 da mesa (com a mesa vazia), então nada sem os portões; nada mais que alcance o servidor ou a campanha real | ativo |
| G7 Documentação | README, ROADMAP e MIGRATION_STATUS | o que mudou está escrito, e as limitações também | ativo |

## Falhas conhecidas da suíte da wiki (deste PC, não do sistema)

- **`fluxo`, "armas de 2077 do compêndio":** precisa do sistema CORE extraído em `foundry-2077/.cache`, que só existe num
  PC com o Foundry 12 e o CORE instalados.
- **`sistema`, "sem erros de JS na página":** dois 404 dos PDFs dos livros, que ficam fora do git (`*.pdf`).

Os cenários da suíte dividem os dois servidores de teste e a pasta de dados (o `tests/lib/servidores.js`): o que um
deixa (as campanhas, as tentativas erradas de um endereço) o seguinte encontra. O cenário que precisa da wiki vazia
pede os dados só dele (`module.exports.dadosProprios = true`, o v14), e o `rodar.js` sobe os servidores de novo antes
dele (o C106). A conferência: `node tests/rodar.js` inteira, além de cada cenário sozinho.

## Instáveis conhecidas do G4 (desde 2026-11-17, a auditoria)

Caem às vezes no master 4ee2b608 sem mudança nenhuma (três rodadas na auditoria e no ciclo 200). Não se tiram nem se
afrouxam: uma rodada vale como portão quando as falhas são só destas e a mesma aparece numa rodada do master sem a
mudança (ou a rodada seguinte passa). O C59 é para consertá-las.

- **`estados (C26; wiki, p. 168–177)`** e **`C26: chaves do Fluxo`:** "A nonpersisted Document cannot be updated", as
  duas na mesma rodada (2 de 4 rodadas do master; 1 das 5 mutações do G4).
- **`inventário (C16)`, a luz da lanterna nos dois clientes:** 1 de 4 rodadas do master.
- **`tokens dinâmicos (o C45, parte 2)`:** 2 de 4 rodadas do master; e o `andar do token dinâmico (o C52)`, junto, uma vez.
- **`jogador ataca` (o passo do "sem mestre não gasta bala"):** 1 vez, no ciclo 263 ("Cannot read properties of undefined
  (reading 'system')": a pistola criada pelo mestre ainda não tinha chegado ao cliente do jogador); a rodada seguinte
  passou.

**O ciclo 201 (o C60):** os portões de uma vez, com a lista dos arquivos num lugar só: `node tests/portoes.js` (o G1 a G3),
`--g4` (o G4, com o Foundry 14 e o Node 24 da pasta descartável) e `--servidor` (o teste dos scripts do servidor). O
G4 tem um prazo por passo (5 minutos, `PASSO_MS`): o passo preso vira falha e a rodada segue. Os navegadores do G4 não
deixam passar nenhum 403 nem 409 (o padrão da suíte da wiki deixa os dois). Os avisos do sistema de todas as páginas do
navegador contam (o `edge.avisos`), e não só os da página de agora. A versão do `system.json` é `0.3.<ciclo>`: suba
junto com o registro do ciclo (o G3 confere).

**O ciclo 227 (o C104), para quem mexe no G4:**
- `SO_PASSOS=<expressão regular>` roda só os passos cujo nome casa (o `Foundry 14 abre` e os passos de que o seu
  depende vão junto); os outros ficam pulados, e a rodada sai com o código 2: não vale como portão. Uma rodada de um
  passo leva cerca de 1 minuto, em vez de 11.
- `SONDA_TEMPOS=<arquivo>` grava uma linha JSON no começo de cada passo e em cada `evaluate` de 1 s ou mais (com o
  começo do código), e as marcas da página (`console.debug('__sonda', JSON.stringify({ ... }))`): é como se acha onde
  vai o tempo. Com `DETALHES=1 LIMITE_MS=0`, o relatório mostra o tempo de cada passo.
- Nos navegadores do G4, as janelas fecham sem a animação (o `animate: false` do Foundry, pelo `esperarJogo`): o Edge
  sem janela não solta o `transitionend`, e cada janela fechada esperava o 1 s inteiro do prazo do Foundry.
- O G1 roda o `node --check` de vários arquivos ao mesmo tempo (um por núcleo); a lista é a mesma.

**A lição do ciclo 241:** o item feito pelo catálogo carrega a flag, e o da criação da wiki só o id: a regra que lê o
tamanho pela flag passa em todo teste que pega o item do catálogo, e erra na wiki. O teste de referência usa o item como
cada caminho o entrega (só o id, e com outro nome), e a mutação "só a flag" tem de cair nele.

**A lição do ciclo 240:** a wiki de teste é local, e local é o mestre: o que muda pelo papel de quem pede (o jogador
dono) não se vê no G4. Esse lado vai nas regressões da wiki, com o cookie de cada um; o G4 confere o que é do Foundry (quem
aplica, as travas ao aplicar). E o servidor isolado roda o `server.js` numa caixa: o que ele usa do Node (o `AbortSignal`)
tem de estar nela, ou a função falha calada e o teste passa pelo motivo errado.

**A lição do ciclo 239:** a mesma conta dos dois lados (o servidor da wiki mostra a grade da criação; a importação do
Foundry a repete) só dá o mesmo se os dois partirem dos mesmos dados e da mesma função pura: aqui, o resultado da criação, o
catálogo e o `grade-da-criacao.mjs`. O passo do G4 compara item por item, não só "deu certo".

**A lição do ciclo 238:** uma mudança no que entra na ficha (a pilha dividida) muda o que vem depois dela (a arma que
carrega de uma pilha só). O passo antigo da importação do Solo, que conferia o pente cheio, foi quem achou: rode no G4
focado também os passos antigos que passam pelo caminho mexido, não só o passo novo.

**A lição do ciclo 237:** a tela que se desenha de novo no mesmo elemento acumula os ouvintes que pôs nele, se eles
não saem com ela: a ficha do Foundry não mostrava (cada render troca o elemento), a wiki sim (um Enter, três pedidos). O
passo do G4 só achou porque a foto mostrou dois avisos de recusa que ninguém pediu; agora ele confere a lista inteira dos
avisos da página. Um teste de gesto confere também o que não devia acontecer.

**A lição do ciclo 236:** numa fila com estado projetado, a wiki já conta o que está pendente: o quadrado que um pedido
esvazia está livre para o pedido seguinte antes de a mesa aplicar. O teste que monta uma recusa (a mesa diferente da wiki)
tem de mexer na mesa sabendo disso; e as duas mutações que viveram no G3 (a ficha do Foundry 12, a campanha de outro
mundo) pediam casos que o teste não tinha, não código novo.

**A lição do ciclo 235:** alguns testes do G3 rodam uma função tirada do texto do arquivo (o `funcaoDaFonte`; o do C46
roda o `agendarVolta` do `wiki.mjs` sozinho). Um ajudante novo fora da função quebra esse teste sem que nada esteja
errado na mesa: a guarda fica dentro de cada função. E um passo do G4 que mede um aviso precisa separar os avisos: o
combatente que entra e o combate que começa no mesmo meio segundo saem num envio só, e o aviso do começo não era testado.

**A lição do ciclo 234:** no G4, o ponteiro de mentira acha o que está desenhado naquele ponto da tela de teste
(1374×873), como o de verdade. Três vezes o passo novo soltou "no nada": o ponto abaixo da tela (a ficha mais alta que a
tela), a coluna vazia que cortava a grade e a outra ficha que veio para a frente no pointerdown (o Foundry). Antes de
mudar o código, uma sonda do `document.elementsFromPoint` no ponto de soltar diz qual dos três é.

**A lição do ciclo 233:** a tela nova se confere também de olho. O G4 passou de primeira, mas a foto da aba (o `edge.shot`,
num passo temporário que sai antes do commit) mostrou o item 2×2 com uma linha só (o botão do Foundry tem altura fixa) e
a barra de abas rolando com a nona. Os testes conferem o lugar e o estilo, não a altura que o navegador desenha.

**A lição do ciclo 232:** o item no `preCreateItem` ainda não tem id. Quem compara itens pelo id (o `conferirLugar`, que
não colide o item com ele mesmo) vê todos os que nascem juntos como o mesmo: no G4, três Agents criados de uma vez
caíram no mesmo quadrado. Os que nascem juntos ganham um id provisório; o passo do G4 cria vários de uma vez.

**A lição do ciclo 231:** o catálogo da wiki (`dados/catalogo.json`) não é tudo o que o Foundry tem. Os compêndios
do sistema levam também o que a wiki não vende (as arquiteturas da NET). Uma regra que precisa valer para "todo item"
confere no G3 pelo catálogo e no G4 pelos índices dos compêndios: foi o G4 que achou as arquiteturas sem tamanho.

**A lição do ciclo 214:** o que o jogador vê no mapa depende da visão do token que ele controla. Os tokens dos passos
nascem com a visão ligada e o alcance 0, e as cenas do G4 não têm luz: o jogador está no escuro. Um passo que confere o
que o jogador vê (o marcador da NET, desde o ciclo 214) dá alcance à visão do token dele e o seleciona antes de ler,
porque o token de um passo anterior, ainda controlado, é o que conta.

**A lição do ciclo 201:** a mutação que sobrevive pode mostrar o que nenhum passo cobre. A das munições do token solto
(o C61) sobreviveu ao G4 inteiro: nada conferia o EMP no item de um capanga fora da cena vista, e o passo novo entrou.

**A lição do ciclo 200:** um passo novo no meio do G4 não mexe no que os vizinhos usam: os atores do combate (o Atrás,
a Atiradora), o escondido dos tokens, as armas e a munição de outro ator, e os ouvintes do socket no navegador do
jogador (o `off`). Com eles, cinco passos bem depois caíam em todas as rodadas, sem relação aparente. O passo novo vai
numa cena e com atores só dele (como o `comFormulasC43`) e confere o próprio preparo (o alvo desmarcado). Para achar
o culpado: o código novo com o `v14.js` antigo, numa rodada.

## Falhas conhecidas desde a integração da revisão (ciclo 32): nenhuma desde o ciclo 116

A wiki do master trocou as regras das armas de 2077 pelas do Mission Kit, e os modos dos ciclos 17 e 18 seguiam o
suplemento de fã. Os testes de referência que pegaram isso voltaram a passar com as armas de 2077 pelo Kit (C29, ciclos
110 a 116): a arma Smart e a Kappa no 110; o Ricochete no 114; o perfil das Tech e a carga Tech no 115; as regras de cada
modelo, a Dian e Lexington e a checagem de avisos no 116 (a checagem que vinha e ia eram os avisos do passo da
Lexington, que carregava munição de pistola média e tentava o autofogo que ela não tem mais).

As falhas das Roles (3 no G3 e 1 no G4) saíram no ciclo 33, com as Roles do RED.

## Falhas conhecidas desde a integração do master (ciclo 93)

A wiki do master passou a ter "uma regra só na mesa" (o Mission Kit sobre o RED, sem as regras do suplemento de fã) e
revisou os itens do suplemento. Os testes de referência pegaram cada diferença. Cada uma é uma parte do C29 do
ROADMAP, e os testes não se tiram nem se mudam para passar:
- **G3 e G4:** nenhuma desde o ciclo 110 (o C29 terminou no 116);
- **Já saíram:** a Interface do Netrunner e o ponto de acesso à NET (G3, ciclo 94); o catálogo de 2077, o efeito de
  falha das armas (G3) e os tamanhos dos compêndios (G4), no ciclo 106; o TeleOptics e o passo 1 da migração (G3) e a
  janela de rolagem (G4), no ciclo 107; a fundação e as opções do cyberware (G3), no ciclo 108; as Roles do RED e os
  situacionais de Role (G3), no ciclo 109; o teste Smart (G3), os dois canos de 2077 e o "sem erros de JS na página"
  (G4), no ciclo 110;
- **G5, da wiki do master:** também falham num clone limpo do master (ciclo 93): o `criador` (2), o `cyberware` (6) e
  o `reversao` (o clone com o `campaign-map.js` antigo).

## Regras

- **Os scripts do servidor no Windows (o C28):** o `bash` que o Node acha no PATH pode ser o do WSL (neste PC, sem
  distribuição: não roda nada); o teste procura o do Git (`git --exec-path`, `../../../bin/bash.exe`). O `bash.exe` do Git
  põe as pastas dele (`/mingw64/bin`, `/usr/bin`) na frente do PATH: um comando de mentira com o mesmo nome de um que o
  Git traz (o `curl`) nunca é chamado. Para o `/api/status` do Foundry, use um `file://` que o `curl` de verdade lê. Os
  repositórios de mentira vão com `core.autocrlf=false`, senão os `.sh` saem com CRLF e o bash para no `$'\r'`.
- **Mover o token logo depois de o turno começar (o C52, no passo do C50):** o `startCombat` e o `nextTurn` voltam antes de
  o Foundry 14 terminar o começo do turno, e o `_clearMovementHistoryOnStartTurn` zera os históricos de movimento depois:
  o movimento feito nesse meio some. Um passo que mede o andado no turno espera a limpeza (o passo das Costelas
  quebradas conta as chamadas dela no próprio combate).
- **A animação do movimento no G4 (o C52):** a duração sai da conta do próprio Foundry (`_getAnimationDuration`, com o
  `_getAnimationData` do token), sem relógio: o Edge sem janela atrasa as animações. Os quadros desenhados se contam pela
  atualização da animação, e o balanço pelo `_refreshPosition`.

- **Reconhecimento por Reputação (C41):** um d10 simples abaixo do nível não passa pelo teste genérico, que acrescenta
  crítico e Sorte preparada. Confira 1 e 10 com um único dado, empate falho, má fama por magnitude e ficha intacta.
  O modo do chat é capturado no início; dono, identidade e valor da Reputação são relidos após rolar e renderizar.
- **Escudo humano e receptor do ataque (C41):** redirecione a linha antes dos efeitos da munição, não apenas dentro
  de receberDano. O UUID da vítima pertence a dano, lesões, resistência, destinatários e Desfazer; o alvo original
  continua visível no cartão. Revalide os dois efeitos recíprocos e os tokens exatos após a defesa e antes do dano.
  Na área, a linha interposta prevalece sobre a linha direta da vítima e impede o segundo impacto. HP abaixo de 1
  é mortalmente ferido: só DEFEATED inicia a trilha persistente de PV do cadáver. Restaure perdas por diferença,
  preservando dano posterior e impedindo recarga ao soltar e agarrar outra vez.
- **Ticks e mensagens (C38, observado no C41):** o HP pode ser atualizado antes de o cartão do mesmo tick existir.
  Espere `esperarOsPerigos()` antes de fotografar a lista de mensagens; aguardar apenas o HP permite ler o intervalo
  entre os dois awaits. Preserve as expectativas de dano e de ordem entre Death Save e Sem ar.
- **Correr e o turno confirmado (C41):** o MOVE preparado já inclui armadura, efeitos e ferimento. A corrida concede
  outro Movimento (MOVE × 2), e MOVE × 4 é o limite total do turno. Deslocar o token não prova que a Ação de Movimento
  foi gasta: a mesa confirma o requisito e a Ação disponível. Releia ficha e permissões depois da pergunta e confira
  combate, rodada, turno e identidade do combatente ativo; remover ou reordenar alguém pode conservar o mesmo índice.
  O clique duplo usa uma trava por ator, liberada também ao cancelar ou falhar a criação do cartão.
- **Scripts de auditoria no PowerShell (C41):** o pipe para o Node pode trocar acentos por `?`, conforme o
  `$OutputEncoding`. Grave o script em UTF-8; filtros ASCII dos nomes dos passos evitam depender dessa conversão.
  O executor deve exigir que o passo selecionado realmente rodou, além de conferir a falha e os controles restaurados.
- **Duplicatas e lesões certas (C34.2):** no CORE, `warn` permite criar outra cópia e apenas avisa; não é uma recusa.
  O padrão do Fieldbook continua `reroll`, pela wiki. Separe os resultados da tabela (inclusive a escolha posterior
  do Monowire) dos IDs certos de golpes e perigos, que continuam idempotentes. Confira exclusões nos três modos,
  tabela cheia, efeitos das duas cópias, HP intacto e o cartão ainda disponível após uma colisão em `reroll`.
- **Excluir e esperar um diálogo (C34.2):** a preferência é do cliente; instalação e conteúdo exigem confirmação
  mesmo desligada. Releia dono, edição, existência e permissões do contêiner após cada espera. Compare a identidade
  resolvida pelo UUID, inclusive no ator sintético do token solto. O teste muda a opção com a ficha aberta, revoga
  permissões com o diálogo aberto e instala conteúdo durante a confirmação; cancelar preserva toda a montagem.
- **SP monitorado e proteção efetiva (C34.3):** o track do CORE acompanha uma peça na barra, enquanto o dano usa
  o maior SP vestido e abla todas as camadas. Mantenha os dados separados. A barra edita os itens pelo
  `modifyTokenAttribute`, com permissão na API e usando o ator sintético do token solto. Um schema com `value` e
  `max` numéricos já fornece barra editável no v14. O G4 confere o HUD real, reparo, C18, Desfazer e duas edições juntas.
- **Árvore e busca nativa (C34.3):** esconder as linhas originais por `hidden` conflita com o filtro nativo.
  Use CSS fora da busca, conserve as linhas e confira o resultado com `getComputedStyle`. Nomes entram por
  `textContent`, com visibilidade conferida novamente ao abrir a ficha. Teste redesenho no mesmo HTMLElement e
  montagem alterada sem renderização manual, além de busca, expansão salva e documentos privados nos dois clientes.
  Cada caso que usa o canvas cria e limpa sua própria cena: o cenário completo pode chegar sem cena ativa.
- **Operação periódica em curso (C27, observado no C34.3):** a consulta da wiki pula uma transferência já iniciada
  pelo processamento periódico. Antes de fotografar a marca de saída, o G4 aguarda a condição com prazo de 6 s.
  Se a marca não chegar, continuam falhando os mesmos asserts de destino, data, envio único e ausência de nova ficha.
- **Imagens padrão nativas (C34.3):** `getDefaultArtwork` alcança também os itens aninhados na criação do ator.
  Confira os documentos gravados e os SVGs servidos pelo Foundry, além de imagem explícita, cópia e textura própria.
  Criação em lote não garante a ordem dos documentos retornados: identifique cada item por nome ou ID antes de
  conferir sua imagem, sem trocar uma comparação individual por um conjunto que aceitaria imagens trocadas.
  Em lotes de tokens, use `actorId` para distinguir o médico do ferido, preservando todas as contas do tratamento.

- **Exibição de perícias do capanga (C34.2):** o Total do template do CORE não é o total fixo de uma rolagem. Confira
  o atributo preparado, não o da fonte, e separe bônus persistente de Role e ferimento. Não sobrescreva o total usado
  pela ordenação: acrescente o valor exibido. O G4 compara os três modos com o mesmo d10 e testa a escolha independente
  nos navegadores do mestre e do jogador, além da lista completa com grupos e da ficha do personagem.

- **Opção de criação e ficha aberta (C34.2):** esconder o botão não basta; a ação relê a opção e a permissão. O G4
  revoga a opção com o botão antigo ainda desenhado, clica no botão real das fichas de personagem e capanga e confere
  também o observador. Nas mutações de navegador, rode um controle sem mutação e confira que a falha é a esperada,
  não uma falha de ambiente: os quatro templates só podem mudar a quantidade de botões indevidos.

- **Paliativo e efeitos anteriores (C19):** guarde os IDs dos efeitos ativos que a correção desliga. O "Voltou" só
  restaura esses IDs ainda existentes; religar todos altera efeitos desligados antes e os acrescentados depois. A
  marca antiga sem lista continua aceita. O G4 também confere o Death Save sem apagar a regra do item.
- **Janela e rolagem em andamento (C19):** releia permissão, documento e DV antes de rolar e depois de aguardar a
  rolagem. O G4 muda a DV nos dois momentos e confere que não se aplica o tratamento antigo. Criar item também pode
  devolver uma lista vazia: não anuncie lesão aplicada sem item. A fila no mesmo cliente e a releitura após o sorteio
  evitam duplicatas locais e recusam uma lesão que chegou por outra operação durante o await.
  Os chamadores também respeitam a recusa: o cartão de escolha do Monowire só registra a escolhida após a aplicação.
  Bloqueie outro tratamento da mesma lesão enquanto o primeiro aguarda: entre desligar os efeitos e gravar a marca,
  uma segunda correção poderia sobrescrever os IDs com lista vazia. O G4 segura essa gravação e confere a recusa;
  o `finally` precisa liberar a guarda também após cancelamento.

- **Ablação de camadas e Desfazer (C18):** escolher o maior SP não escolhe as únicas peças que perdem SP. Enumere todas
  as armaduras vestidas do local e guarde cada ID com a perda efetiva: uma camada com 1 SP atingida por perfurante perde
  só 1. Desfazer pela seleção atual ou pelo valor nominal restaura a peça errada ou SP demais. O G4 confere também
  peça retirada após o ataque, dano posterior, reparo antes de desfazer, token solto e estoque protegido no cliente do
  jogador. A permissão precisa estar na API, além de esconder os botões de quem só observa.

- **Estoque depois do `await` (C17):** criar uma pilha pode aguardar enquanto uma dose é consumida. Releia a quantidade
  antes de debitar; restaurar o valor de antes da criação recria a dose. O G4 consome uma droga pela API durante a
  criação e confere quantidade, efeito e flags. A fila serializa operações do mesmo cliente, sem prometer uma transação
  entre clientes.
- **Operação recusada e compensação (C17):** o Foundry pode devolver `[]` sem lançar erro, ou gravar só parte do pedido.
  Confira os IDs e as quantidades depois da criação, atualização e remoção; restaure a origem antes de apagar a cópia,
  e confira também a compensação. O G4 provoca cancelamentos, gravação parcial e remoção parcial da árvore.
  Um botão novo entra na lista exata de botões esperados do teste antigo, preservando a exigência dos demais.

- **Expiração nativa dos efeitos (C16):** `system.isSuppressed` devolve `true` quando suprime e `null` quando deixa o
  Foundry decidir. Devolver `false` substitui `duration.expired` e conserva o efeito vencido. O sinalizador é conferido
  nos dois clientes depois de avançar a hora, com a luz original do token preservada.
- **O relógio precisa ser o gatilho (C16):** leia o resultado automático antes de chamar a API de expiração no teste.
  Uma chamada manual logo depois de avançar o tempo esconderia a remoção do gancho `updateWorldTime` ou `ready`.

- **Montagem na ida e volta da wiki (C15):** exporte o vínculo por ID e também o `instaladoEm` vazio das cópias soltas.
  O fallback legado por nome precisa respeitar esse vazio; caso contrário, um segundo vidro homônimo entra junto e
  altera a proteção. O Foundry 12 já exporta o ID do item, portanto sua presença sozinha não identifica o formato novo.
  No teste de ida e volta, permute a ordem dos pais conservando a dos filhos e confira o UID da cópia solta. A ordem
  coincidente deixou sobreviver a mutação que removia todos os vínculos; os mesmos valores esperados devem passar por ID.
- **Cobertura e classes de arma (C15/C29):** o vidro que a carga Tech atravessa conserva HP e a defesa da pessoa.
  A espessura vem do máximo original (15 fino, 30 grosso), inclusive depois de o vidro sofrer dano.

- **Mudança de regra** só com a fonte (a página da wiki ou o código do CORE) e um teste de referência com o valor
  esperado.
- **Dúvida de regra** vira pergunta registrada no MIGRATION_STATUS.md, não interpretação nova.
- **Dados nos testes:** a conta fica com os dados fixos (`CONFIG.Dice.randomUniform` no cenário).
- **Passo novo no cenário** devolve o que mudou (balas, habilidades, HP, Sorte): os passos seguintes contam com o estado
  de antes. No ciclo 27, a bala de uma esquiva que o passo novo não devolveu fez a recarga do fogo supressivo, bem
  depois, avisar "sem munição compatível". Guarde o estado no começo e devolva no `finally`; os dados fixos que sobram
  também (`window.__fila = []`). Para trocar um objeto inteiro (as habilidades da Role, um `TypedObjectField`), use
  `_replace(...)`; o `update` só mescla.
- **Aviso esperado** (um `ui.notifications.warn` que o passo provoca de propósito) é capturado e conferido no próprio
  passo. Solto no console, o G4 o pegaria como problema.
- **Passo que quebra esconde o resto** (ciclo 110): um erro no meio do passo (o `rajada.ataque` da Lexington, que
  não faz mais autofogo e devolve `null`) tira do resultado o que já tinha dado certo (a Dian, no mesmo passo). Leia com
  `?.` o que pode não vir e deixe a checagem falhar: o passo falha mostrando os valores.
- **A munição do mesmo tipo na ficha** (ciclo 116): o `recarregar` pega a primeira munição compatível da ficha. Uma
  arma que o passo cria com o calibre de uma arma da ficha (o rifle da Grad e o do fuzil da Atiradora) carrega da munição
  dela, e um passo depois fica sem bala. Crie a munição junto, aponte o `system.carregada` da arma para ela e só então
  recarregue.
- **O G1 depois de um rebase** (ciclo 113): com um conflito aberto, o `git ls-files` lista o arquivo uma vez por estágio
  (no ciclo 112, o `combate.mjs` três vezes: 72 em vez de 70). Conte os arquivos depois de resolver.
- **Teste de uma correção** é provado falhando sem ela. A mutação é desfeita antes do commit.
- **Código para o navegador** (`edge.evaluate`) vai dentro de um template literal do Node: escreva `\\s` para chegar
  `\s` ao navegador. Um `\s` sozinho vira `s`. Ao editar o cenário por `node -e` ou por heredoc no Git Bash, as barras
  invertidas chegam pela metade: edite essas linhas no editor, ou escreva o script num arquivo.
- **Ordem do que se cria:** o Foundry não garante que `createEmbeddedDocuments` devolva os documentos na ordem dos dados.
  Ache cada um pelo tipo, pelo nome ou por um `_id` escolhido antes (`keepId: true`).
- **Janela fechando:** no Edge sem janela, uma janela do Foundry fica no DOM com a classe `minimizing` por até 1 s
  depois do clique (o `close` espera a animação). Para contar janelas abertas, e para achar a que vai receber o
  clique, use `:not(.minimizing)`: a janela que fecha também tem os botões, e o clique nela se perde.
- **G4 com a mesa do servidor em uso:** o cenário pergunta à wiki online (`/api/estado`) se há gente na mesa do servidor
  e, havendo, pula a parte do Foundry ("parte do Foundry pulada"), porque a licença vale para uma mesa por vez. Esse G4 dá
  "Tudo certo" com 5 passos e não vale como portão: espere a mesa esvaziar e rode de novo (no ciclo 35, um laço conferiu
  a mesa a cada 2 minutos). Não contorne a checagem. Para mudar o código durante a espera, pare o laço só antes de ele
  começar o G4; se já começou, deixe terminar. O instalador copia o sistema no começo do G4, e a rodada fica com a versão
  de antes: serve de pista, não de portão (ciclo 36). **Nas mutações, o mesmo vale para cada uma:** a mutação rodada com
  a mesa ocupada "passa" (5 passos, saída 0) sem testar nada, e parece um buraco no teste. No ciclo 64, a D6 rodou assim
  (a mesa ficou ocupada entre uma mutação e outra) e foi refeita. O executor das mutações espera a mesa antes de cada
  uma e marca como inválida a rodada que pulou o Foundry. E não mexa na worktree enquanto as mutações rodam: cada
  rodada copia o sistema no começo, e a mudança entraria nela.
- **Um teste com navegador por vez** (ciclo 86): as sessões deste PC (a worktree e o clone de cada agente) dividem o
  Foundry 14 de teste, a pasta descartável e as portas. O `tests/rodar.js` pega a trava
  (`%LOCALAPPDATA%\FieldbookTeste\testes.trava`, pelo `tests/lib/trava.js`) antes de subir os servidores; se outro teste
  a tem, avisa ("Outro teste está rodando", com a pasta do outro) e espera. A trava de um processo que já não existe
  vale como solta, e a que ficou ilegível também, depois de um minuto. Não apague a trava de um teste vivo. Um G4
  interrompido no meio deixa o Foundry de teste e os Edge rodando: pare-os (e apague o perfil `wiki-testes-edge-*`)
  antes de começar outro.
- **O mundo de teste que não fica pronto:** o Foundry 14 aceita a entrada antes de saber os próprios endereços (logo
  depois de "Server started"), e quem entra nesse intervalo derruba o envio do mundo: o `servidor.log` do Foundry de
  teste (`%LOCALAPPDATA%\FieldbookTeste\foundry14`) mostra "Cannot read properties of null (reading 'local')" em
  `Express.getInvitationLinks`, e o navegador fica sem o mundo ("O mundo de teste não ficou pronto no navegador"; os
  passos seguintes caem todos). A espera de 2 s depois de subir nem sempre basta: aconteceu nos ciclos 55, 56 e 57 (no
  57, em três rodadas seguidas). Desde o ciclo 57, o `entrarComo` entra de novo uma vez quando o log tem esse erro, e
  o relatório avisa; outro motivo, ou a segunda vez, derruba o passo como antes.
- **O Edge dos testes que não fechava** (ciclo 58): o `msedge.exe` lançado passa o navegador para outro processo e sai,
  e o `proc.kill()` do `fechar()` não fechava nada. Cada rodada deixava dois Edges inteiros (uns 13 processos cada) e os
  perfis em `%TEMP%\wiki-testes-edge-*`, que continuavam crescendo. No ciclo 58 eram 49 perfis e 427 processos (uns 13 GB),
  e o disco encheu no meio das mutações (a rodada daquela hora não vale). Desde então o `tests/lib/edge.js` fecha pelo
  `Browser.close` do protocolo, mata o que ainda tiver o perfil na linha de comando e apaga o perfil (tentando de novo),
  avisando se ele ficar. Matar a árvore do processo lançado (`taskkill /T`) não basta: ele já saiu (a primeira tentativa,
  e cinco rodadas deixaram 90 processos). Conferido: com o ajudante antigo, três aberturas deixaram 47 processos e 3
  perfis; com o novo, nenhum, também depois de duas rodadas inteiras do G4. Uma rodada parada à força (o `fechar()` não
  roda) ainda deixa o Edge aberto; confira com `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object
  { $_.CommandLine -like '*wiki-testes-edge-*' }` e feche só esses (os outros são o Edge do usuário).
- **A janela que sai com animação** (ciclo 77): o `DialogV2` fecha com uma animação, e o elemento fica no DOM por um
  instante. Um passo que abre uma janela atrás da outra precisa esperar a anterior sumir antes do próximo clique; senão,
  a resposta vai para a velha, a nova fica aberta e o passo lê o que não aconteceu. E uma janela que sobra aberta
  derruba outros passos (o `.application.dialog` que eles procuram acha a sobra): o `finally` do passo fecha as janelas
  que ele abriu.
- **O `__esperar` não falha** (ciclo 80): ele devolve a condição quando o tempo acaba, sem erro. Esperar não é conferir:
  o passo lê o estado depois da espera e confere no `ok`. No ciclo 80, a mutação "o Soltar não tira a marca do outro"
  sobreviveu porque o passo só esperava as marcas sumirem.
- **O d10 fixo em 1 ou em 10 é crítico** (ciclo 99): o teste rola mais um dado (a falha tira, o sucesso soma), e o
  dado a mais não é o que o passo fixou. Para conferir um total, fixe de 2 a 9. No ciclo 99, o mestre com o 1 deu −5
  na Interface (4 + 1 − 10), e o jogador com o 10 deu 20 na Concentração.
- **A limpeza que dispara o sistema** (ciclo 103): apagar o token do netrunner ainda ligado a um Neuroport dispara a
  varredura do `deleteToken`, que manda o cartão do Jack Out inseguro. Se o cartão chega no passo seguinte, ele conta
  como o daquele passo (os passos esperam o número de cartões). A limpeza tira antes as flags do netrunner e dos alvos.
- **O crítico efetivo e os dois clientes** (ciclo 88): o Solo pode suprimir a falha do 1 natural. A consequência da
  arma lê o crítico já resolvido na mensagem da rolagem. Como o mestre usa essa mensagem para montar o resultado,
  o G4 também cria um ataque no navegador do jogador e confere flag e cartão nos dois, com o ataque escondido.
  A mutação que só lê o crítico do mestre cai nesse caso; os tiros comum e do Solo pegam a falha forçada.
- **Um erro no `finally` esconde o resultado do passo** (ciclo 81): ele substitui o que o `try` devolveu. Na limpeza de
  coisas que um gancho do sistema apaga em par (as duas marcas do agarrão: o mestre apaga a do outro lado), apagar as
  duas corre contra o gancho ("does not exist"); a limpeza tolera a corrida (`.catch`) e espera o estado final.
- **A fila das notificações** (ciclo 82): o Foundry 14 mostra no máximo 5 ao mesmo tempo, por 5 s cada, e só manda para o
  console (onde a checagem de avisos as pega) quando a notificação aparece. Um recado a mais num passo (o "entrou sem
  fundação" de cada opção instalada sem fundação) pode deixar o aviso de outro passo na fila. Antes de concluir que um
  aviso sumiu, confira o fluxo (no ciclo 82, um G4 de diagnóstico mostrou que a rajada da Lexington voltava nula, com 5
  notificações na tela, como antes). E o recado que não é problema (a instalação deu certo) vai como `info`, que o
  console registra como `info`, fora da checagem.
- **O lugar livre na cena do combate e o token que acabou de andar** (ciclo 95):
  - a cena "Teste de combate" já tem os tokens dos passos de antes (o Capanga a 2 m do Alvo). Um token novo "ao lado" de
    um deles vai para um quadrado livre, conferido pelo passo: no ciclo 95, o netrunner caiu no mesmo quadrado do
    Capanga, e a parede entre os dois não tinha linha para cortar;
  - logo depois do `update` de x e y, o `token.x` ainda é o de antes, enquanto o token anda (o destino está no
    `_source`). A conta que usa o lugar novo (onde pôr a parede) usa o lugar pedido, e o outro navegador espera o token
    chegar antes de agir;
  - o gancho do `updateToken` também vê o `token.x` de antes (ciclo 100): a conta do alcance do Neuroport, no gancho,
    usa o `_source`, como a da arquitetura (`netrun/regras-da-net.mjs`). Com o `token.x`, o Jack Out inseguro do
    netrunner levado para longe só caía quando ele voltava.
- **Aviso novo com a checagem de avisos já falhando** (ciclo 92): a checagem "nenhum aviso" do fim do G4 falha pelo
  aviso conhecido da Lexington, e um aviso a mais (o de uma API que saiu, por exemplo) não muda o resultado dela. O
  passo que pode gerar um aviso lê o `window.__avisos` do navegador antes e depois da ação e confere os novos.
- **Um caminho de reserva esconde a mutação** (ciclo 85): quando o mesmo efeito vem por dois caminhos (o token
  assumido volta na desconexão e também no reinício das defesas; a lista da janela some pelo filtro do código e pela
  condição do modelo), o passo monta o caso em que só um deles vale: o ponto sem o reinício, dois nós de controle no
  andar e só um tomado. No ciclo 85, com um nó só e o reinício ligado, as duas mutações sobreviveram.
- **A segunda lesão sem criar a primeira na ficha** (ciclo 111): a expansiva precisa excluir Objeto estranho da nova
  rolagem também no modo "Anunciar". No modo "Na ficha", a proteção geral contra repetir uma lesão já existente
  pode esconder a falta dessa exclusão. O passo confere os dois modos, com a primeira repetição forçada nos dados.
- **Uma pergunta aberta não reserva o estado** (ciclo 111): ao confirmar a escolha EMP, releia o cartão e os itens antes
  de desligá-los. O ataque pode ter sido desfeito enquanto a janela estava aberta. O passo também tenta uma segunda
  escolha simultânea e fecha janelas extras inesperadas, para falhar sem ficar esperando uma resposta humana.
- **Equipamento depois de uma espera** (ciclo 111): o EMP pode chegar durante uma rolagem, consentimento, escolha ou
  carregamento do catálogo. Reconferir antes do dado no cliente e antes de resolver no mestre. O cenário interrompe
  cada espera separadamente, inclusive a ligação da arma Smart do Kit, e confere dados, Sorte e munição preservados.
- **Os Passwalls de uma ligação direta** (ciclo 111): o Self-ICE que volta de um EMP não revoga o acesso do Personal
  Link. A conta efetiva é a mesma nos portões e na ficha; o G4 confere o botão Quickhack e o resultado depois de
  Desfazer e do minuto, sem alterar os Passwalls guardados na ligação.
- **Relógio do combate e duração do efeito** (ciclo 111): o minuto precisa de 20 rodadas reais de 3 segundos. Alterar
  `CONFIG.time.roundTime` também muda a apresentação dos efeitos antigos em rodadas fora de combate. O sistema usa
  `Combat#getTimeDelta`; o G4 avança a fila e confere 3, 57 e 60 segundos, mantendo os testes dos quickhacks anteriores.
- **A rolagem da segunda tentativa** (ciclo 111): tanto o primeiro tiro como a Inteligente têm `teste.ataque`. Para
  distinguir as contas e os autores, filtre por `teste.inteligente`; o mirado conserva a penalidade só no primeiro tiro.
- **A ordem do que o `createEmbeddedDocuments` devolve:** criando vários documentos de uma vez (tokens, combatentes), a
  lista que volta nem sempre vem na ordem pedida. Pegar cada um pela posição dá falhas que vêm e vão: no ciclo 43, o passo
  da iniciativa trocou o ICE e o demônio (e pareceu, errado, que a fila de turnos saía na ordem antiga depois do
  `resetAll`; a lição registrada naquele ciclo foi corrigida no 45); no ciclo 45, o do dano do Black ICE marcou o Imp
  no lugar do Hellhound. Crie um por vez, ou ache cada um pelo `actorId` (o token) e pelo `tokenId` (o combatente). Vale
  também para os itens: no ciclo 108, o passo do Neuroport como arquitetura (do ciclo 105) pegou o deck do Capanga pela
  posição, e o Hellhound foi parar no id do Self-ICE; o passo acha o deck pelo tipo.
- **A limpeza de um passo com os ganchos do sistema:** apagar um ator pode fazer o mestre apagar outras coisas (apagar
  o netrunner tira o token do Black ICE rezzado dele). Na limpeza, tire os tokens antes dos atores; senão, a limpeza e o
  gancho apagam o mesmo token, e o passo cai com "Token … does not exist" (ciclo 46).
- **O passo "nenhum aviso" falhando pelos avisos conhecidos:** enquanto os avisos da Lexington (2077) o derrubam, um erro
  novo do sistema ficaria escondido nele. Confira o detalhe a cada G4: tem de ter só os dois da Lexington.
- **Rolagem síncrona no Foundry 14:** `new Roll('3d6').evaluateSync()` lança erro ("This Roll contains terms that cannot be
  synchronously evaluated"): os dados não rolam síncronos no modo estrito. Use `await roll.evaluate()` (ciclo 49).
- **Token andando no Foundry 14:** no gancho `updateToken` de um movimento, e enquanto o token anda, o `token.x` e o
  `token.y` ainda são os de antes (visto no mestre, com o token movido pelo jogador); o `_source` e as mudanças do
  gancho já têm o destino. Conta de distância vai pelo `_source`. No ciclo 50, o mestre media o netrunner que saiu do
  alcance na posição antiga, e a queda só vinha no movimento seguinte: o diagnóstico registrou no gancho o `x` de antes
  e o `x` novo nas mudanças.
- **Dados fixos em toda rolagem do passo:** o passo fixa os dados de tudo o que ele provoca, até do que ele não confere.
  No ciclo 53, a chegada ao andar com Black ICE passou a rolar a velocidade, e o passo dos inimigos do ciclo 52, que não
  fixava esses dados, caiu (a velocidade saiu "24 contra 21" e mudou o registro); ele ganhou os dados fixos. No d10 de
  um teste do sistema, o 1 tira outro d10 (o próximo da fila) e o 10 soma outro: o dado fixo vai de 2 a 9 (no ciclo 55,
  o ataque do Hellhound com o 1 saiu "−2 contra 9", e a defesa rolou fora da fila).
- **O combate que sobra na cena:** o passo dos turnos deixa o combate dele (a Atiradora, o Alvo e o Capanga) ativo até
  o fim do cenário. O passo que depende do combate da cena (os inimigos da NET entram no combate ativo dela) apaga os
  combates da cena antes de começar: no ciclo 55, o netrunner e os inimigos entraram no combate da Atiradora, e a vez
  seguinte à do Hellhound foi a dela.
- **Pergunta (DialogV2) no cenário:** ache a janela nas instâncias (`foundry.applications.instances`) pela classe
  (`options.classes`) ou pelo título (`options.window.title`) e clique no botão pelo `data-action` (`ok`, `yes`). Quando
  a pergunta abre no mestre por causa de um clique do jogador (o vírus na NET), o clique do jogador não espera: o passo
  responde no navegador do mestre e depois espera o resultado no do jogador (ciclo 51).
- **Mensagem do chat na página:** ela aparece duas vezes (no chat e na notificação), cada uma com os botões ligados.
  Para contar os botões de um cartão, procure dentro de uma das duas (`document.querySelector('[data-message-id=...]')`);
  no documento inteiro, a lista vem dobrada (ciclo 42).
- **Mudança na ficha:** o cenário captura cada aba da ficha (`tests/.saida/v14-ficha-*.png`). Confira as capturas antes
  do commit: o teste pega o que a ficha mostra, não se ficou bonita. No ciclo 19 as capturas acharam as linhas de
  perícia altas demais e o cabeçalho quebrado, com todos os testes passando.
- **Limpeza no `finally`:** o passo que cria combate, marca alvo ou abre janela desfaz isso num `finally`. Uma falha no
  meio não pode arrastar os passos seguintes: no ciclo 17, um combate e um alvo marcado que sobraram derrubaram três
  passos de fogo supressivo e de turnos.
- **Janela sem prazo:** a janela de defesa de NPC do mestre espera o clique para sempre. O passo em que um defeito
  pode abrir uma dessas janelas fora da vez fecha e anota a janela inesperada, e confere a lista vazia. Assim ele falha
  em vez de travar a suíte: no ciclo 18, uma mutação travou o G4 por mais de 10 minutos. Depois de clicar numa janela,
  espere ela sair do estado desenhado (`!app.rendered`), porque o fechamento só começa depois do clique.
- **Janela que redesenha:** depois de um clique que muda um documento, espere a janela mostrar o estado novo (a linha
  nova, o saldo novo), e não só o dado do documento. O redesenho vem depois e troca os campos: preencher a janela antes
  dele perde o que foi escrito. Por isso a janela que acompanha um documento entra em `documento.apps`, como as fichas,
  e não num gancho com um `render()` a mais: dois redesenhos por mudança abrem essa brecha entre um e outro.
- **Estado do ator no cenário:** leia `ator.system` a cada vez. O Foundry monta um objeto novo a cada mudança, e o que
  ficou guardado numa variável mostra o estado de antes (no ciclo 23, uma espera esgotou e a checagem leu a
  especialização antiga, com o sistema certo).
- **Clique com Ctrl no cenário:** o `.click()` não leva tecla. Para o Ctrl + clique (rolar direto, sem a janela de
  rolagem), use `dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))`. O passo
  que clica num botão de rolar (atributo, perícia, ataque) e não testa a janela usa o Ctrl + clique: o clique comum
  abre a janela, que fica esperando e derruba passos seguintes (no ciclo 25, a carga Tech deixou a janela aberta, e o
  passo da ficha nova, bem depois, achou essa janela no lugar da pergunta dele). O navegador do jogador entra com "Rolar
  direto" ligado (a esquiva, o dano e o Death Save que o mestre pede rolam direto); o passo da janela do jogador
  desliga e volta.
- **Pergunta do DialogV2:** o texto fica em `.dialog-content`, e os botões em `.form-footer`. O `.window-content` e um
  `button[data-action]` solto pegam também os botões e os controles do cabeçalho (no ciclo 21, duas rodadas do G4
  falharam por isso, com o sistema certo).
- **Janela de reação do alvo** (ciclo 28): não é DialogV2. As escolhas são `button.opcao[data-escolha="..."]` em
  `.application.cpr-fieldbook.janela-defesa`, e o X é `.window-header [data-action="close"]`. Fechar a janela do jogador
  vale a escolha padrão e responde ao mestre: o `finally` que fecha uma janela de reação que sobrou manda essa resposta
  (o mestre que já não espera a ignora). O passo que espera o tempo acabar baixa a configuração "Tempo" (o mínimo é
  10 s) e a devolve no `finally`. Para responder a uma segunda janela logo depois da primeira, espere uma janela com
  outro `id`: a que acabou de ser respondida pode ainda estar no DOM, e o clique nela se perde.
- **Texto em cima do token** (ciclo 29): o cenário grava o que o `canvas.interface.createScrollingText` mostra, com uma
  função posta no próprio objeto que chama a do protótipo. O `finally` apaga essa função (`delete`), e a do protótipo
  volta.
- **Cena no cenário** (ciclo 38): crie com `active: false`. Sem cena ativa, o Foundry 14 liga a primeira que se cria
  (`Scene._preCreateOperation`), o canvas começa a desenhar, e mexer no token durante o desenho quebra o core
  (`canvas.pendingRenderFlags` ainda não existe). O passo que precisa do canvas ativa a cena e espera o `canvas.ready`.
- **Token não ligado de personagem** (ciclo 38): o protótipo do personagem sai sempre ligado (`AtorCPR._preCreate`).
  Peça o token solto na criação: `ator.getTokenDocument({ x, y, actorLink: false })`. O capanga já sai solto.
- **O tema de uma janela e os botões do cabeçalho** (ciclo 58): os controles do cabeçalho do Foundry 14 (fechar, o menu)
  são `<button>` com o ícone na classe do próprio botão (`fa-solid fa-xmark`). Uma regra como `.janela-net button
  { font: … }` troca a fonte deles e o ícone vira "▯". As regras de botão e de campo do tema ficam no corpo da janela
  (`.janela-net .janela-net-corpo button`); o G4 confere a fonte do botão de fechar da janela da NET.
- **Texto que os testes leem e o visual** (ciclo 58): os passos leem o `textContent` (o mapa, o andar escolhido, as Ações
  NET, os avisos, o deck) e, no registro, o texto exato da linha. Rótulos e enfeites novos vêm do CSS (`::before`,
  `::after`, `attr()`) ou de elementos vazios (os ícones, os losangos, a barra de REZ); a hora do registro vai no
  `data-hora` da linha, desenhada pelo CSS.
- **Finais de linha:** o `sed -i` do Git Bash troca o CRLF de um arquivo por LF (no ciclo 58, o `tema.css` inteiro; no
  ciclo 67, de novo, o `tests/cenarios/v14.js`, para trocar uma palavra no nome de um passo). Não use `sed -i` nos
  arquivos da worktree: edite com a ferramenta de edição ou com um script do Node, e confira os finais de linha de cada
  arquivo mexido (o diff de um arquivo inteiro, numa mudança pequena, é o sinal).

- **A caixa marcada sem equipar e o drop já equipado** (ciclo 87): corrigir a equipagem no `_preUpdate` pode deixar
  o diff vazio, que o Foundry descarta sem redesenhar a ficha. O envio do formulário reconcilia a caixa com o estado
  gravado; o G4 lê o documento e a caixa e edita outro campo na mesma ficha. E arrastar um item copia a equipagem da
  origem: a conferência só na transição guardado → equipado não vê quem já nasce equipado. O drop usa um clone
  efêmero guardado e tenta equipar uma vez; o G4 confere também a origem intacta e um só aviso no capanga.
  Na mesma rodada, Agarrar mostrou outra ordem assíncrona: as marcas chegam antes do cartão. O passo espera também
  a mensagem nova antes de ler o resultado, mantendo a conferência dos valores.

- **O que a wiki ainda recusa** (ciclo 121): a API do master manda 409 ao Foundry que não declara um suporte (`roles=2`, as
  duas Roles; `locais=1`, o lado do cyberware), para um importador antigo não criar um ator pela metade. O sistema só
  declara o suporte no mesmo ciclo em que passa a guardar o dado, e o passo do G4 importa um personagem com ele: sem a
  declaração, a importação cai no 409 e o passo falha.
- **Integrar o master nesta branch** (ciclo 126): `git merge -X no-renames master`. Sem o `no-renames`, o git vê
  renomeações entre o CORE de referência (`fvtt-cyberpunk-red-core-dev`) e os arquivos do sistema e abre centenas de
  conflitos falsos de renomear e apagar. Depois, os portões inteiros: a wiki nova muda a referência dos testes.
- **Um aviso esperado num passo do G4** (ciclo 131): o G4 confere que nenhum aviso do sistema chegou ao console. O passo
  que provoca um aviso de propósito (uma recusa) troca o `ui.notifications.warn` por um que só guarda a mensagem, e o
  devolve com `delete`, como o passo do ataque sem mestre. Chamar o original deixa o aviso no console, e a checagem
  global falha.
- **A barra de macros no G4** (ciclo 139): o Foundry 14 não tem o `User#getHotbarMacro`; a macro da vaga se lê por
  `game.macros.get(game.user.hotbar[n])`. O arrastar de verdade, sem mouse: um `new DataTransfer()` no `DragEvent`
  "dragstart" da linha da ficha e no "drop" da vaga (`#hotbar .slot[data-slot]`): passa pelo DragDrop da ficha, pelo da
  barra e pelo gancho `hotbarDrop`, como o mouse.
- **Um painel novo numa aba das maquetes** (ciclo 139): o passo da "ficha nova" conta os painéis da coluna dos números
  (3 na aba Combate: a iniciativa, os vitais e a defesa), a forma da maquete "Fight Tab". Uma lista nova (o painel
  Favoritos) vai para a coluna da direita, com as outras listas, e a conta fica.
- **Uma rodada interrompida no meio** (ciclo 139): o executor das mutações volta o arquivo no `finally`, que não roda
  quando o processo é morto (o PC sem memória matou a rodada da M5). Depois de uma interrupção, confira o md5 dos
  arquivos mutados antes de qualquer outra coisa e volte o que ficou mutado.
- **O trabalho de um worker do Antigravity** (ciclo 140): o worker (o `agy`, numa worktree própria, sem comandos de
  terminal) escreve código no estilo do sistema, mas inventa referências: no C22, uma função e um modelo do CORE que não
  existem, as chaves da tabela de moradia da wiki e os nomes esperados nos testes; no C26, a DV de uma faixa e o `fixar`
  do cenário. Antes dos portões, confira cada citação no arquivo (a cópia do CORE, os `system-*.js`) e cada valor
  esperado na fonte (a tabela da wiki, o `resultado` do personagem). Um teste que lê a fonte é melhor que um número escrito.
- **As mutações com o PC sem memória** (ciclos 139 e 140): o Claude Code mata o processo de fundo quando a memória fica
  crítica, e o `finally` do executor não roda. Com pouca memória, rode uma mutação por vez em primeiro plano (cada G4
  cabe nos 10 minutos do comando), e confira o md5 depois de cada uma.
- **A régua montada à mão no G4** (ciclo 144): a `TokenRuler` criada pelo passo (`new CONFIG.Token.rulerClass(token)` e o
  `refresh` com os waypoints) mede a distância, mas o custo do movimento sai "∞" (sem o movimento planejado do token):
  confira o que o sistema põe no rótulo (a DV), não o número de metros do custo.
- **O aviso intermitente dos pedidos da loja** (ciclo 145): a entrega dos pedidos da wiki roda sozinha a cada minuto, e
  pode cair junto com a do passo "pedidos da loja" (o pedido caro demais, sem dinheiro): o aviso dela sai depois que o
  passo devolveu o `warn`, e a checagem final falha. Numa rodada, rode de novo antes de procurar a causa no ciclo.
- **A janela aberta pelos avisos** (ciclo 147): os avisos de envio (`wikiAvisos`, ligados por padrão) abrem sozinhos a
  janela "Personagens da wiki", a cada minuto, quando há envio ou pedido novo. Um passo que abre a janela pode achá-la já
  aberta, com a lista de antes: espere o elemento que vai clicar (o pedido criado no passo), não uma linha que já existia.
  E o `window.fetch` guardado para devolver no fim se chama com `.call(window, ...)`: solto, o Edge recusa ("Illegal
  invocation").
- **O foco visível no G4** (ciclo 150): um `KeyboardEvent` sintético não põe o navegador no modo de teclado, e o
  `:focus-visible` não liga. Para conferir o contorno do foco, mande um Tab de verdade pelo protocolo do Edge
  (`edge.send('Input.dispatchKeyEvent', ...)`) antes de focar o controle.
- **Dois danos no mesmo ator, no mesmo fim de turno** (ciclo 156): os ganchos do `updateCombat` rodam ao mesmo tempo, e
  cada `ator.update` parte do HP que o cliente tinha antes da resposta do servidor: o fogo da NET e a radiação do perigo
  liam o mesmo HP, e um dos danos sumia (80 com 4 e 2 dava 76 ou 78). Ponha o que grava o HP do mesmo ator numa fila (o
  `naFila` de `perigos.mjs`), com o Desfazer junto, e tire o turno (`combate.previous`, `combate.combatant`) antes do
  primeiro `await`: o Death Save do jogador espera o prazo inteiro, e o combate anda.
- **O Codex no Windows** (ciclo 156): a revisão roda com `codex exec -s read-only -c 'windows.sandbox="unelevated"' -c
  model_reasoning_effort=high`. Sem o `windows.sandbox`, o `workspace-write` cai para só leitura e recusa até o
  `Get-Content`; o esforço padrão é "none". No sandbox, o G3 dá `spawn EPERM`: os portões rodam fora dele.
- **Uma aplicação para várias pessoas** (ciclo 157): um erro no meio (o token apagado durante a rolagem de alguém) parava
  tudo antes do cartão, e o dano de quem já tinha passado ficava sem Desfazer. Proteja cada pessoa (`try/catch`, com a nota
  na linha), grave o Desfazer logo depois de cada dano e crie o cartão sempre. E o que se escolhe numa janela envelhece com
  ela aberta: confira de novo o estado (o veículo, o "Dirigir") antes e depois de rolar.
- **Uma regra que passa a recusar** (ciclo 196, a mão livre do agarrão): os passos antigos do G4 usavam a regra frouxa (a
  Atiradora agarrava com o rifle de duas mãos) e quebraram. Ajuste o preparo do passo (ela guarda as armas no começo e
  as equipa de volta no fim), nunca a regra nem o que o passo confere. E o que se equipa no `create` passa da conta das
  mãos, mas o `update` não: o ator de teste que nasceu com três mãos ocupadas não volta ao que era.
- **G4 focado com uma cena nova** (ciclo 196): crie a cena com `active: false`, espere o `canvasReady` depois do
  `activate()` e só então ponha os tokens; sem isso, o primeiro `control()` dá "setting 'visible'" de null.
- **Um download no G4** (ciclo 199): o `foundry.utils.saveDataToFile` cria um Blob e clica num link com `download`; no
  G4, o arquivo cairia na pasta Downloads do usuário, fora da `FieldbookTeste`. Intercepte o
  `HTMLAnchorElement.prototype.dispatchEvent` (só o do link com `download`) e embrulhe o `URL.createObjectURL` para pegar
  o Blob, e devolva os dois no `finally`.
- **Uma imagem gravada em WebP** (ciclo 199): a compressão mexe nos pixels da beirada. Confira a caixa do que é opaco
  (alfa acima de 64), o centro de massa e as contagens de cor com folga, e não pixel a pixel.
- **Trocar de cena no G4** (ciclo 199): o `scene.activate()` chama o `Scene#view` sem esperar, e o view recusa trocar de
  cena enquanto o canvas carrega outra (`canvas.loading`), só com uma notificação. Um passo que volta para a cena de
  antes no `finally` deixa esse desenho no meio, e a cena do passo seguinte não aparece. Espere o canvas mostrar a cena
  (`canvas.ready && canvas.scene?.id === cena.id`) e, se ele não trocou, peça o `view()` de novo quando o
  `canvas.loading` acabar (o `mostrar` do `comMunicoes`).
- **Um passo instável que passa com um rastro** (ciclo 199): pode ser só o tempo. Antes de mexer no passo, compare a
  duração dos passos vizinhos nas rodadas que falham e nas que passam: uma espera de 10 s que se esgota aparece como
  um passo de 20 ou 30 s. Leia também o `servidor.log` do Foundry de teste (`FieldbookTeste/foundry14`), que tem a
  hora de cada operação. Ele é reescrito a cada G4: copie antes da rodada seguinte.
- **Uma mudança só na wiki também roda o G3** (ciclo 202): os testes do sistema leem os `system-*.js` (o texto das
  munições, as perícias, o Black Chrome) e a `loja-catalogo.js`, e conferem que o sistema diz o mesmo. A fase 3 da
  auditoria corrigiu um termo no `system-catalog.js` com o `validar.js` passando e deixou o G3 vermelho no master
  até este ciclo. Mudou um `system-*.js` ou a loja: `node tests/portoes.js` antes do push.
- **Um resultado que chega pelo socket** (ciclo 203): ler o total da mensagem da rolagem, e não do aviso, não basta.
  No C65, o jogador reenviou uma rolagem velha dele para o pedido novo, e o mestre aceitou: a rolagem tem de dizer a que
  pedido e a que linha responde (as flags do teste), e o mestre confere as duas, o autor e o dono do ator. Um passo do G4
  manda o aviso falso de propósito.
- **O teste que vigia uma linha do código** (ciclo 204): o `detalhes-da-ficha.test.mjs` confere a linha que tira os
  efeitos desligados e fora de uso dos situacionais. No C66, juntar o filtro da arma nessa linha derrubou o G3; a
  condição nova vai numa linha à parte, e a vigiada fica como está.
- **A ordem dos itens criados** (ciclos 204 e 205): o `createEmbeddedDocuments` não devolve os itens na ordem pedida.
  No C66, o passo pegou a pistola B como se fosse a A; ache cada item pelo nome (ou pelo id que o passo guardou).
- **A flag do item não guarda segredo do dono dele** (ciclo 207): o jogador dono do ator lê qualquer flag dos itens
  dele (pelo console, ou pela API). O que é só do mestre e precisa ser segredo de verdade vai para o servidor da wiki; no
  Foundry, a ficha só deixa de mostrar.
- **O `aside` da wiki é a barra lateral** (ciclo 208): o `wiki.css` dá a todo `aside` a posição, a altura e o fundo
  da barra lateral (no celular, presa na tela). Um painel dentro da página usa `div`; o cenário confere a posição no
  celular.
- **A loja do CORE e o catálogo do 14 não dizem o mesmo da arma** (ciclo 208): o tipo (a Mono-Star e a Tomahawk são de
  arremesso na loja e brancas no 14) e se é exótica (a Yukimura). A regra que a wiki repete lê o que o 14 diz (o
  `loja-do-14.mjs` grava na loja), e o teste confere a lista da wiki contra a regra do sistema em todas as armas.
- **O segredo do mestre vai para o servidor, num arquivo próprio** (ciclo 209): no Foundry, o jogador dono lê as
  flags do item; na wiki, o `mesa.json` da campanha vai para a IA do NetWire. O defeito escondido ficou no
  `defeitos.json` da campanha, e o teste isolado confere que o `mesa.json` não o tem.
- **A mensagem sussurrada ao mestre não é segredo** (ciclo 209): o G4 viu o sussurro só para o mestre no
  `game.messages` do navegador do jogador (o Foundry 14 manda os dados; só não mostra). O segredo fala com o mestre por
  uma notificação ou uma janela no navegador dele, e o passo confere que o jogador não tem nada dele.
- **O executor das mutações troca o texto exato do arquivo** (ciclo 209): no arquivo de CRLF, o trecho de várias linhas
  precisa do CRLF; o gerador da lista confere que cada trecho aparece uma vez, como o arquivo está.
- **O createEmbeddedDocuments não devolve na ordem do pedido** (ciclo 211): o passo do G4 que pegava a modificação pelo
  índice pegou a errada. Ache cada item criado pelo nome (ou pela flag). Vale para os tokens (ciclo 215): o passo do texto
  na visão trocou o token do jogador pelo da Sombra e deu o contrário do esperado em tudo; ache o token pelo `actorId`.
- **O foundry.utils não se muda no teste** (ciclo 215): é um módulo, e trocar uma função dele não pega. Para um
  `srcExists` de mentira, troque o `foundry.utils` inteiro por uma cópia (o `foundry` é um objeto comum) e devolva no
  `finally`, como o Sequencer de mentira do passo do ciclo 29.
- **O ângulo dá a volta no 180°** (ciclo 217): a faixa do fogo supressivo ia do menor ao maior ângulo dos alvos, e dois
  alvos atrás do atirador, a 170° e a −170°, viravam uma varredura de 340° em vez de 20°. Meça os ângulos em volta de uma
  referência (o primeiro alvo, de −180° a +180° dele), e o teste com a direção do token em 90° e em 200° achou o caso.
- **Um build de mídia se confere pelo md5 de duas rodadas** (ciclo 226): o ruído do ffmpeg (o `anoisesrc`) muda a
  cada rodada sem a `seed`, e o Ogg leva o título e o caminho da fonte sem o `-map_metadata -1 -fflags +bitexact`. Rode
  o build duas vezes e compare o md5 de todos os arquivos; o G3 lê o cabeçalho do Opus sem o ffmpeg (os canais, a taxa e
  os comentários) e o G4 decodifica cada arquivo no Edge (os canais, a duração e o pico das amostras), que pega o arquivo
  estourado, que o cabeçalho não mostra.
- **O áudio do G4 só toca depois de um gesto de verdade, e o Shift não serve** (ciclo 225): o Foundry destrava o áudio
  no primeiro `keydown`, `pointerdown` ou `contextmenu` da página, sem olhar se o navegador deu a ativação; o Shift
  (uma tecla modificadora) não a dá, e o contexto nasce suspenso: o som "toca" sem avançar e nunca chega ao fim. No G4,
  o clique pelo `Input.dispatchMouseEvent` dá a ativação; o motor retoma o contexto suspenso só depois dela (o
  `navigator.userActivation.hasBeenActive`). Confira o fim do som (o `onended` que larga a voz), e não só o `play`.
  Duas armadilhas da primeira rodada: no G4 inteiro, a tecla de um passo anterior já destravou o Foundry do jogador
  (sozinho, o passo o achava travado), então confira o estado em vez de supor; e o Edge retoma sozinho, depois do gesto,
  o contexto que nasceu antes dele, e a mutação que tira o `resume` sobreviveu: para pegá-la, o passo suspende o
  contexto depois do gesto (o celular em segundo plano) e confere que o tiro seguinte toca até o fim.
- **A visão do token se confere de dois jeitos, e numa cena sem margem** (ciclo 223): o `Token#isVisible` é o teste
  de visão feito na hora, e o `visible` é o que a tela mostra (o token redesenhado no quadro seguinte); a luz que revela
  sem refazer a visão passa no primeiro e falha no segundo, e o G4 confere os dois. E a cena de teste vai com o
  `padding: 0`: com a margem padrão, o token posto em (500, 500) fica fora do retângulo da cena, e o Foundry não usa a
  visão de quem está na margem para ver dentro dela (o `testVisibility` do `CanvasVisibility`). O primeiro G4 do C102
  caiu por isso, com a luz certa. A visão também se refaz só no quadro seguinte: o token novo aparece até lá, e a parede
  nova ainda não corta a visão. Espere a cena assentar antes de medir (o token fora da vista; o `los` da visão sem o
  ponto do outro lado da parede), e não só o documento existir.
- **O desenho do efeito se confere pelo palco, não pela tela** (ciclo 219): o Edge sem janela do G4 roda o ticker do
  PIXI, mas um quadro a mais ou a menos não diz nada. O palco conta as peças que desenhou, as partículas (o pico) e os
  contêineres nossos na cena (o maior visto enquanto toca e o que sobra no fim); o passo espera o palco esvaziar e
  confere que nada sobrou. O roteiro tem uma segurança (encerra sozinho depois do fim), para a aba no segundo plano,
  onde o ticker para.
- **O cartão sussurrado com rolagem é "visible" para todos** (ciclo 218): o `ChatMessage#visible` do Foundry diz sim
  ao cartão sussurrado que tem rolagem (o jogador vê a rolagem escondida); quem vê o conteúdo é o `isContentVisible`. O
  diretor dos efeitos usava o `visible`, e no "só o mestre" o jogador tocou o efeito do tiro que acertou (o que errou,
  sem rolagem, passava). Para decidir quem vê o resultado, use o `isContentVisible`, e teste com um cartão que tem rolagem.
- **O efeito que vem pela fila cai no passo seguinte** (ciclo 218): o texto em cima do token passou a sair na fila
  do diretor, uns décimos de segundo depois do cartão, e o último texto de um passo apareceu no passo seguinte, que
  grava os textos. Antes de gravar, espere o `game.system.api.efeitos.ocupado` ficar falso.
- **A janela que fecha ainda está no DOM** (ciclo 211): a do pedido anterior, fechando, recebeu o clique do passo seguinte.
  Ache a janela pelo texto do que se espera dela.
- **A regra da loja da campanha também tem de chegar à ficha** (ciclo 212): a bancada não avisava o teto porque só a loja
  carregava as regras. O cenário do navegador pegou; o teste das contas, não.
- **Um estado novo da arma passa pelos passos antigos que atiram com ela** (ciclo 213): a quebra automática deixava a
  arma do passo da falha crítica (o C13) sem atacar nos tiros seguintes. O passo desfaz a quebra pelo botão do cartão,
  confere o estado a cada tiro e começa cada tiro com a arma inteira.
- **O arrasto do G4 tem de ser o do navegador** (ciclo 216): o passo do C74 chamava a instalação pela API, e o
  arrasto do inventário (a linha sem a classe `draggable`) nunca funcionou para quem joga. O passo do C75 faz o
  `dragstart` na linha da ficha e o `drop` na área da bancada, com o mesmo `DataTransfer`.
- **O aviso esperado se guarda no passo** (ciclo 220): o passo "nenhum aviso" do G4 pega todo `ui.notifications.warn`
  do sistema, e a recusa que o passo provoca de propósito avisa. O passo troca o `warn` na hora da recusa, confere o texto
  e devolve o original (como o da NET).
- **A regra das duas pontas, conferida em todo o catálogo** (ciclo 220): o encaixe do acessório no Foundry e o da
  bancada da wiki rodam lado a lado em toda arma e todo acessório (193 × 31) no G3; a diferença que sobra (o Pulsar) fica
  escrita no teste e nas Dúvidas.
- **A opção nova da janela muda os passos antigos** (ciclo 221): a caixa "Cobrar" do conserto vinha marcada, e o passo
  do C73 (que clica no CONSERTAR sem dinheiro na ficha) passou a avisar. Quando a janela ganha uma opção, o padrão dela
  é o que não muda o que já se fazia; aqui, a caixa vem marcada só quando o dono tem o bastante.
- **O relógio falso troca o `Date` inteiro** (ciclo 222): o passo que adianta o relógio do navegador só com o
  `Date.now` deixou viva a mutação que lia o `new Date()` (o W1 do C100). O relógio falso troca a classe (o `new Date()`
  sem argumento e o `Date.now`), e o `finally` põe a de verdade de volta.
- **A permissão do Foundry não guarda segredo** (ciclo 224): o item do mundo com a permissão padrão NONE chega
  inteiro ao navegador do jogador (o `game.items`, o `fromUuid`, a descrição): a permissão só esconde da barra lateral.
  O segredo do mestre fica fora do Foundry do jogador (o servidor da wiki, como o defeito escondido do C71) ou nasce só
  na entrega; e o passo do G4 confere no navegador do jogador, não pela `testUserPermission`.
- **Medir antes de cortar** (ciclo 227): as pausas fixas e as esperas que se esgotam davam só cerca de 60 s do G4. O
  tempo estava no Foundry (o 1 s da animação de cada janela fechada, que o Edge sem janela nunca termina), num estado que
  vazava de um passo para os seguintes (o C105: o alvo do C55 nascia com o jogador dono, e o supressivo esperava os 60 s
  da resposta dele) e numa cena que não abria (o C26 esperava 10 s pela cena e 10 s pelos tokens). O passo lento de
  repente é um sinal: confira o estado que ele herdou antes de mexer na espera.
- **O cenário que passa sozinho e cai na suíte** (ciclo 230): três causas, nenhuma no código da wiki. O passo do
  limite de tentativas gastava o endereço de rede deste PC (o servidor ignora o CF-Connecting-IP de quem chega direto,
  desde a auditoria), e o criador e os jogadores, que entram por ele, levavam 429; o v14 esperava a wiki com uma campanha
  só; e o clone local de um repositório raso não leva a marca (o `.git/shallow`), e o `git log --all` do clone falhava.
  Um teste que gasta um recurso dividido (um endereço, a lista de campanhas) gasta o dele, não o da suíte.
- **O que para sem aviso** (ciclo 242, o C116): na mesa, a Campanha da wiki tinha o id do mundo, e a volta para a wiki e
  os pedidos pararam sem nada na tela (o `mandarFicha` e o `entregarPedidos` devolvem vazio com a campanha sem resolver,
  de propósito). O caminho que pula o trabalho de propósito precisa de um jeito de o mestre ficar sabendo; e o passo do
  G4 que põe o mundo nesse estado confere o aviso com o `ui.notifications.warn` trocado só nele (o aviso de verdade iria
  para o console e cairia no "nenhum aviso" do fim). Visto no mesmo dia: a checagem da mesa do G4 (`mesaOcupada`, o
  `/api/estado` da wiki sem login) diz 0 pessoas quando o mundo aberto é de uma campanha, porque a wiki esconde a mesa
  de quem não joga nela; o `/api/status` do Foundry da mesa dizia 1. O ciclo 243 (o C117): o `mesaOcupada` pergunta
  também esse, no endereço que a wiki dá (com a mesa no ar), e sem resposta dele o G4 pula, como sem a da wiki. Uma
  checagem de segurança que lê uma resposta filtrada para quem pergunta (aqui, o visitante sem conta) vê menos do que há.
- **O pedido que já existe** (ciclo 244, o C118): o usuário pediu "uma forma do mestre dar itens da loja", e o presente
  do mestre já estava no pedido da loja desde o C72 (o servidor, a entrega, o extrato), só que numa caixinha no fim do
  carrinho de cada personagem e travado pelo limite de 5 pedidos do jogador. Antes de construir, procure o nome do que se
  pede no código (aqui, `presente`): o ciclo vira pôr à mão e fechar os buracos do que existe, não um caminho paralelo.
  E a conta que decide uma regra (cobrar ou não) e a que confere a condição dela (ter o dinheiro) saem do mesmo lugar: a
  entrega conferia o `total` e cobrava pelo `presente`.
- **A falha provocada cedo não testa o desfazer** (ciclo 246, o C120): o passo do executor da troca provocava a falha
  no primeiro apagar, e 6 de 14 mutações sobreviveram. Quase nada tinha sido feito ainda: a ordem do desfazer, o recriar
  com o mesmo id e a conferência do apagar não eram testados. Provoque a falha no último passo, com todos os desfazeres
  antes dela, e também a falha calada (o método que volta sem fazer, não só o que lança). A foto de antes e de depois
  leva os ids. A troca que roda na fila precisa de duas chamadas ao mesmo tempo no teste, senão tirar a fila passa.
- **O que o outro tem não é o que ele vê** (ciclo 247, o C121): o cartão Discreto, sussurrado ao mestre, chega também
  aos dados do jogador (`game.messages`): o Foundry manda o sussurro a todos e esconde na tela. O teste confere o que a
  pessoa vê (o `visible`), e o que é segredo de verdade não vai num cartão. No mesmo ciclo: o cancelamento do pedido sem
  resposta conferia o "cancelar" antes de qualquer espera, e o "cancelar" sempre chega depois do pedido (a ordem do
  socket), então nunca cancelava nada; saiu, e a resposta atrasada vira um aviso. Antes de escrever a proteção, pergunte
  em que ordem as mensagens chegam.
- **A proteção que o Foundry já dá não testa a sua** (ciclo 248, o C122): a janela da troca devolve o foco depois do
  redesenho, e o teste punha o foco no campo dos eb; a mutação que tirava a devolução sobreviveu, porque o Foundry 14 já
  devolve o foco aos campos com `name`. O teste passou a pôr o foco num botão (sem `name`). No mesmo ciclo, a oferta sem
  a conferência do mestre sobreviveu: o pedido falso (as balas de outro) era recusado por outro caminho. Cada proteção
  precisa de um caso que só ela pega (aqui, mais eurodólares do que o personagem tem). E, com duas trocas do mesmo par
  (a fechada e a nova), o teste acha a troca e a janela pelo id, não pela última da lista.
- **A regra pura mata a mutação no G3, antes do G4** (ciclo 249, o C123): o script das mutações roda primeiro o teste
  do G3 da regra e só chama o G4 focado se ele passa. A regra pura do Balcão (o limite, os motivos, o estorno) caiu em
  segundos; o Foundry ficou para o que só ele vê (a aba, a chave, a janela). E a aba nova na barra lateral do Foundry
  14 não pede código do Foundry: no init, a entrada em `Sidebar.TABS` (com o `gmOnly`) e a classe em `CONFIG.ui`.
- **A ficha não editável desabilita o formulário inteiro** (ciclo 250, o C124): no Foundry 14, a ficha de quem só
  observa desabilita os botões e os selects dentro dela, e o clique no botão não chega à ação, sem aviso nem erro. O
  NEGOCIAR da banca não abria a janela para o jogador observador; o teste, sem o aviso, só disse "a janela não abriu".
  O que a ficha oferece a quem só observa precisa ser religado no `_onRender`, e o passo do G4 cria o ator com a
  permissão que a mesa usa. O passo agora junta os avisos e os erros do console na mensagem da falha, numa linha só.
- **O navegador do jogador rola direto** (ciclo 251, o C125): o passo "jogador: entra" liga o "Rolar direto" no
  navegador do jogador (a esquiva e o dano dos passos do combate), e o Ctrl inverte: o Ctrl + clique que rola direto no
  do mestre abre a janela de rolagem no do jogador, e o passo espera para sempre, sem aviso. O passo que rola sem a
  janela clica pelo ajuste de cada navegador (`ctrlKey: !game.settings.get(S, 'rolarDireto')`), e a espera que falha
  diz o que havia (as mensagens, as janelas abertas, a Role).
- **O que a wiki importa do sistema passa pela lista dos arquivos servidos** (ciclo 253, o C127): a aba Trocas importa a
  `compartilhado/regras-troca.mjs`, e o servidor só serve o que está no `arquivos-publicos.js`. O import falhou em
  silêncio (o 404 vira o `null` do carregador), a aba avisou "recarregue a página", e só o cenário com o navegador
  pegou: o isolado chama a regra direto do disco. Um módulo novo do sistema na página vai para a lista, e a mutação que
  o tira da lista fica no conjunto.
- **A tela nova se olha na foto** (ciclo 253): as listas e os cartões da aba Trocas herdaram o recuo e o padding das
  regras gerais do tema 2077 (`ul`, `li`), mais fortes que uma classe só; os passos passavam. O `edge.shot` do celular
  e do computador, rolado até a parte nova, mostrou. Na regra da tela nova, a classe vem com a do contêiner.
- **A pele nova se olha antes do G4, numa prévia** (ciclo 255, o C129): a tela da grade é pura, então o `htmlDaGrade`
  com itens do catálogo e o CSS de verdade (`tema.css` e `grade.css`) numa página do scratchpad, tirada pelo Edge sem
  janela (`--headless=new --screenshot`), mostra o visual em segundos. A primeira foto achou o nome dos itens dos
  encaixes jogado para a direita (o `space-between` da coluna valia na linha) e o aviso do destino no pé da aba, longe
  do arraste; os passos passavam com os dois.
- **Depois de mudar pela API, o passo espera o redesenho, não o dado** (ciclo 256, o C130): o passo moveu a faca pelo
  `moverNaGrade` e esperou a flag nova e o botão dela; o botão já existia (o da grade velha), o toque e o Girar foram
  para a tela antiga, que conferiu contra o estado velho e recusou, e o redesenho apagou o aviso. O botão parecia não
  fazer nada. O rastro temporário (`globalThis.__dbg` no clique, o arquivo de volta pela cópia) mostrou. O passo espera o
  item desenhado no lugar novo (`[data-lugar="mochila"] .grade-item[data-item-id=...]`) antes de tocar.
- **O G3 roda de novo depois do registro do ciclo** (ciclo 256): o C63 confere a versão do `system.json` contra o último
  ciclo do MIGRATION_STATUS. O ciclo 255 rodou o G3 antes de escrever o registro e foi ao master com a versão velha. O
  G3 final vem depois da documentação, junto da versão nova.
- **A rodada parcial do G4 leva os passos da preparação** (ciclo 267): o `SO_PASSOS` sem o "Foundry 14 abre" e sem os
  passos que criam os atores dá "game is not defined" ou falhas que não existem. E a parcial sai com o código 2: serve
  para consertar, nunca como portão.
- **O passo com o jogador, na rodada parcial, precisa dele** (ciclo 268): além do "Foundry 14 abre", o `SO_PASSOS` leva
  "personagem novo: HP 10", "cena: Atiradora" e "jogador: entra no mesmo mundo", nesta ordem, e só então os passos novos
  têm o Alvo, o Capanga e o navegador do jogador.
- **A pilha que "não pode juntar" se testa com a que juntaria** (ciclo 271): a conferência de que a mochila cheia não vira
  pilha com uma igual passava mesmo sem a trava, porque a regra do C17 só junta equipamento quando a pilha do destino tem
  upgrade. O passo ganhou o upgrade na vazia, e a trava passou a ser o que segura.
- **A mutação que sobrevive pode ser código sobrando** (ciclo 271): tirar a ordem das mochilas na importação não derrubava nada,
  porque o ator nasce com todos os itens de uma vez. A resposta foi apagar a ordem, não escrever um teste para ela.
- **A recusa do servidor esconde o pedido a mais** (ciclo 269): o arraste com outro item escolhido mandava dois pedidos,
  e o segundo era recusado; a fila ficava certa, e a mutação sobrevivia. O passo conta os pedidos que saem da página
  (`window.fetch`), e não só os que entram na fila.
- **O item de teste leva o uso do lugar dele** (ciclo 269): o colete no tronco, sem `equipada`, conta como carregando, e a
  trava do combate não pegava. A linha de teste que a mesa mandaria vestida vai vestida.
- **A ordem dos tokens criados juntos varia** (ciclo 268): o C152 criava cinco de uma vez e lia a resposta, e depois a
  lista, na ordem do pedido; passou sozinho e caiu na suíte inteira. O passo acha o token pela posição, e a lista da
  janela passou a ter ordem própria (os derrotados, e pelo nome).
- **Na suíte inteira, o passo do fim não tem cena na tela** (ciclo 268): o C150 atacava o Capanga da cena do começo, que
  os passos do meio apagam. O passo que precisa de alvo cria a cena e o token dele.
- **O desenho que muda de lugar muda a geometria dos testes** (ciclo 267): com duas fichas lado a lado, o coldre foi
  para baixo da outra janela, e o passo soltava no que estava por cima. O ponto do arraste se escolhe no que se vê; a
  conferência fica a mesma.
- **O passo da wiki monta o que confere, e cabe no Nomad da suíte inteira** (ciclo 265, o C140): o passo novo contava
  com uma munição do Nomad que servisse na arma; ela não existe, e o passo caiu. A primeira correção dava a ele uma
  pistola nova: passou no G4 filtrado e caiu na suíte inteira, onde os passos de antes ocupam o coldre e as costas e ele
  está sem mochila (a pistola não coube em lugar nenhum). Ficou a munição que serve na arma que ele já tem na mão,
  guardada no esconderijo, tirada no fim. O passo que monta o personagem confere na suíte inteira, e a saída dele diz
  primeiro onde cada coisa ficou.
- **O cenário confere o ponto de partida** (ciclo 263, o C137): o passo novo movia os itens para a posição de saída com
  o `moverNaGrade` sem olhar a resposta; o ator não tinha o Carryall (sem mochila), o computador foi sozinho para os
  bolsos, e a pistola não saiu do coldre. O passo caiu por isso, e não pelo código. Agora ele confere a posição de saída
  (`inicio`) antes de agir, e o executor das mutações repete o G4 que pulou a parte do Foundry.
- **O padrão com `||` engole o zero** (ciclo 262, o C136): o `Number(qtd) || 1` dava 1 à arma sem quantidade, como
  devia, e também à caixa de munição que o recarregar esvaziou: ao juntar, ela virava uma bala. O padrão vale só para o
  que não tem número (`undefined`, `null`, `''`); o 0 é um valor. Uma função só (`quantidadeDaPilha`), em todos os lugares
  que liam a pilha, e o teste com a pilha vazia.
- **A mutação que "sobrevive" com o G4 pulado não diz nada** (ciclo 262, o C136): na primeira rodada, cinco mutações do
  G4 sobreviveram; a wiki online não respondeu a tempo, e o G4 pulou a parte do Foundry (o "PULADO"), sem nenhum "✗".
  Rodadas de novo, quatro caíram. O executor das mutações separa agora o "pulou" do "sobreviveu": uma mutação só
  sobrevive com a parte do Foundry rodada.
- **A decisão nova do mestre muda o esperado, não a conferência** (ciclo 261, o C135): o teste do C114 dizia que sacar
  do coldre em combate era recusado, e a decisão de 2026-12-10 diz o contrário. O esperado mudou (aceito), com a decisão
  citada no teste, e a conferência da recusa foi para um caso que continua recusado (a faca na mochila): nenhuma
  conferência saiu.
- **O passo que pede pela wiki esvazia a fila antes de acabar** (ciclo 260, o C134): o passo novo pediu uma mudança com
  a mesa sem aplicar e, ao religá-la, esperou 8 s; a fila só se esvazia sozinha na pergunta de 15 s, e o pedido ficou
  pendente para o C113, que conta os pendentes do Nomad e caiu no G4 inteiro (no filtrado, a pergunta caiu a tempo). O
  passo religa com o `aplicarDaWiki()` (como o C112) e confere que não sobrou pendente.
- **Um arquivo novo que a wiki importa entra na lista do jogador, com um teste** (ciclo 260, o C134): o G4 abre a ficha
  da wiki como mestre, que baixa tudo; um módulo fora do `arquivos-publicos.js` daria 403 só ao jogador, e a grade
  inteira não carregaria. O teste isolado da lista segue os imports da ficha até o fim.
- **Na wiki, a cor pelo sentido vem dos tokens de estado** (ciclo 260): na casca NetWire, o `--r` da wiki é amarelo e o
  `--y`, vermelho; a grade mapeada pelo nome (`--cp-vermelho: var(--r)`) trocava o alerta e a atenção. Só a captura
  mostrou; o passo agora compara a cor do aviso com a do HP.
- **Um painel novo do visual entra no bloco das variáveis** (ciclo 259, o C133): o quadro de prontidão ficou fora da
  `.grade-inventario` e do `.grade-painel`, onde as `--grade-*` são definidas, e desenhou tudo na cor do texto; o
  passo do G4 só pegou porque comparava a borda da arma vazia com a das outras. Um componente novo do grade.css fora da
  grade entra no seletor das variáveis, e o passo confere uma cor que só a variável dá.
- **O SO_PASSOS de um passo da wiki leva os passos que a preparam** (ciclo 258, o C132): o passo novo, rodado só com
  o "Foundry 14 abre" e o Nomad, falhou com "Não consegui falar com a wiki": quem aponta o `wikiUrl` do Foundry para a
  wiki do teste é o passo "wiki: importa o Solo". Para iterar num passo que importa da wiki, o filtro leva
  `^wiki: Solo |^wiki: Nomad|^wiki: importa o Solo`.
- **O que fica preso no pé da tela se mede contra a barra fixa da wiki** (ciclo 258): o Segurando (`sticky`, `bottom:
  0`) passou no "está no pé da tela" e, na captura do celular, estava embaixo da barra de baixo da wiki (fixa, 56 px),
  com os botões tapados. O passo mede contra o topo da `.top-tabs` quando ela é fixa, e só a captura mostrou isso.
- **Cada fim da máquina de estados tem um passo** (ciclo 252, o C126): o negócio da banca (o C124) desfeito pelo
  executor (a conferência que recusa, sem mudar nada) ficava "executando", porque o `cancelar` não termina a troca em
  execução; nenhum passo levava o negócio por esse caminho, só pelos de recusa do mestre e de sucesso. O passo do C126
  pôs um item que sumiu da ficha e achou. Numa troca com estados, o teste leva a troca a cada estado final por cada
  caminho que chega a ele (o sucesso, a recusa de quem decide, a conferência que falha, a desistência), e confere o
  estado gravado, não só a resposta.
- **O updateSource muda no lugar** (ciclo 228): o documento novo traz, no campo que não veio nos dados, o próprio objeto
  do valor inicial do campo do Foundry (o mesmo para todos os documentos). O `updateSource` de um pedaço dele (o
  `{ ownership: { default } }` do contêiner) mudava o valor inicial, e todo ator criado depois na página herdava. Antes de
  mudar um objeto que não veio nos dados, dê ao documento uma cópia; e o passo do G4 cria o documento seguinte e confere.

## Build

- **O que o build baixa é conferido.** A tag do CORE tem de ser do commit `75b8c9d…`, e o js-yaml (código que roda no
  build) tem de ter o SHA-256 registrado em `build/conteudo.mjs`. Qualquer diferença para o build sem executar nada.
- **Versões exatas:** `@foundryvtt/foundryvtt-cli@1.1.0` e `eslint@10.12.0`.

## G4 num PC sem o instalador do Foundry 14

O cenário procura o Foundry 14 do instalador do Windows. Sem ele, dá para usar o app do servidor (a parte de servidor do
Foundry é a mesma em todo sistema operacional), todo dentro da pasta descartável:
- **O app:** `resources/app` do zip do Linux (no servidor, `/srv/foundry14/app/resources/app`) em
  `%LOCALAPPDATA%\FieldbookTeste\foundry14-app`.
  - O único módulo nativo dele é o `classic-level` 3.0.0, que vem só com o binário do Linux.
  - Copie para `node_modules/classic-level/prebuilds/win32-x64/` o `classic-level.node` da mesma versão. O do npx da
    foundryvtt-cli 3.x serve.
- **O Node 24:** o Foundry 14 pede `>=24.13.1 <25`. Use o Node portátil oficial em `%LOCALAPPDATA%\FieldbookTeste\node24`,
  conferido pelo SHA-256 do site do Node.
- **Rodar:** `FOUNDRY14_APP=%LOCALAPPDATA%\FieldbookTeste\foundry14-app %LOCALAPPDATA%\FieldbookTeste\node24\node.exe tests/rodar.js v14`.
- **Prova:** montado assim em 2026-10-12, o G4 deu os mesmos 61 de 67 do PC com o instalador; as 6 falhas são as
  conhecidas.

## Segurança

- **Instalar:**
  - só num Foundry 14 (o `instalar.mjs` confere);
  - no servidor, só no Foundry 14 da mesa nova (`/srv/foundry14`), pelo `servidor/instalar-sistema-v14.sh` (decisão do
    usuário, 2026-10-12);
  - no Foundry 12 da mesa, nunca.
- **Testes:** usam só a pasta descartável `%LOCALAPPDATA%\FieldbookTeste`. Da pasta do Foundry do PC sai só a licença.
- **Git:**
  - commits no branch `sistema-v14`, com push no fim de cada ciclo: as sessões trabalham no mesmo plano (o de paridade,
    no ROADMAP; decisão do usuário, 2026-10-12; três desde 2026-10-17, com a sessão Codex);
  - os agentes de IA seguem o `AGENTS.md` da raiz (o `CLAUDE.md` só importa ele);
  - o master é da wiki e do servidor.

**A lição do ciclo 210:** o Foundry 14 encaminha drops de itens em `ItemSheetV2` por `_onDropDocument`; `_onDropItem` pertence ao fluxo de `ActorSheet`. O teste G4 deve simular o `DataTransfer` na área específica e conferir a aba e a compatibilidade.
