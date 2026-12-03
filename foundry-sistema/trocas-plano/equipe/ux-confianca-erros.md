# As trocas: confiança, erros e casos difíceis (anexo da equipe de UX)

Base lida: o `wt-trocas` (ciclo 244): o `PLANO.md` do inventário, o `api-inventario.js`, o `conteiner.mjs`, o
`pilhas.mjs`, o `extrato.mjs` e o ciclo 224 do MIGRATION_STATUS.

## 0. Os cinco princípios (valem para todos os casos)

1. **O que se aceita é uma versão.** A proposta vive no servidor da wiki com um número de versão. Qualquer mudança, dos
   dois lados, sobe a versão e **tira os dois "Aceito"**. O aceite leva só `{ troca, versao }`; o servidor ignora
   qualquer item ou valor que venha da página.
2. **Uma pessoa executa: o mestre ativo** (`souOMestreAtivo`). O jogador não escreve na ficha do outro no Foundry
   (`destino.isOwner`), então o C114 ("o dono aplica sem o mestre") **não serve para troca**. O mestre ativo relê os
   dois atores dentro de `naFilaDoInventario([a, b])` e confere tudo de novo antes de mexer.
3. **Tudo ou nada.** Os itens dos dois lados e o dinheiro vão juntos; se uma parte falha, tudo volta (o desfazer do
   `transferirItem`, estendido para a troca inteira, com um diário).
4. **Nada some.** O que não cabe vai para "Para organizar" (decisão 1 do plano), nunca é recusado por espaço.
5. **Toda troca tem recibo**, igual para os dois e para o mestre.

## 1. Confiança

**1.1 A troca trocada no último segundo (o golpe).** Gravidade: alta (é o que mata a confiança entre jogadores).
- Tela: as duas colunas ("Você dá" / "Você recebe"). Quando o outro muda algo, a coluna dele pisca em âmbar e a linha
  mudada fica marcada: "**Mudou:** a Militech M-76E saiu; entrou 1× Pistola leve barata." O "Aceito" dos dois cai, com o
  aviso "A proposta mudou. Confira de novo." O botão **Aceitar** fica cinza por 3 s depois de qualquer mudança
  ("Aceitar (3)").
- Exige: versão na proposta; o aceite com a versão; o servidor recusa o aceite de versão velha (409: "Esta proposta
  mudou depois que você abriu"). V1: **sim**.

**1.2 O item que muda sem sair da proposta** (a arma trocada por outra de mesmo nome, o mod tirado, a pilha com menos).
Gravidade: alta (o golpe silencioso).
- Tela: cada linha mostra o que importa, não só o nome: "Militech M-76E · pente 12/12 · Mira inteligente · Excelente".
- Exige: uma **impressão** de cada item oferecido (id, quantidade, qualidade, a árvore do `arvoreDe`: mods, programas,
  pente), sem a posição na grade (mudar de bolso não invalida). Se a impressão no Foundry não bate na hora de executar,
  a troca para. V1: **sim**.

**1.3 O clique errado.** Gravidade: média.
- Tela: antes do aceite, a frase completa, sem ambiguidade: "**Você dá** 500eb e 2× Granada de fragmentação. **Você
  recebe** 1× Cyberdeck Raven Microcyb (com 3 programas)." Quantidade nunca vem "tudo" por padrão numa pilha: o campo
  pergunta. O Enter não aceita. Dois avisos fortes, que pedem marcar a caixa "Entendi":
  - "Você não recebe nada em troca" (o presente);
  - "Você dá todo o seu dinheiro" ou mais de metade dele.
- Exige: nada novo além da tela. V1: **sim** (os dois avisos e a frase).

**1.4 Desfazer.** Gravidade: média.
- Antes de fechar: qualquer um tira o aceite ou cancela, a qualquer momento ("Cancelar a troca": "Vex cancelou a troca.").
- Depois de fechar: **não há desfazer de um lado só** (seria o golpe ao contrário). Há o botão **"Propor a volta"**, que
  abre uma troca nova com as colunas invertidas; o outro aceita ou não. E o mestre tem **"Estornar"** no recibo, que faz a
  troca inversa pelo mesmo caminho atômico (o que já foi gasto não volta: o estorno diz o que faltou).
- Exige: a troca inversa reusa o mesmo executor. V1: "Propor a volta" **sim**; "Estornar" do mestre **sim** (é a saída
  dos erros abaixo).

**1.5 O recibo que prova.** Gravidade: alta (sem ele, o mestre arbitra de memória).
- Tela: no fim, "Troca fechada · nº 47 · 03/12 21:14": as duas colunas como foram aceitas, a versão, quem aceitou e
  quando, quem executou. Vai para: uma mensagem no chat do Foundry, sussurrada aos dois e ao mestre; a aba "Trocas" da
  página do personagem na wiki; e a linha no extrato de eurodólares ("Troca nº 47 com Rato: −500eb"), como o
  `pegarDoConteiner` já faz.
- Exige: o registro guardado no servidor (não só no Foundry), com o conteúdo aceito, não o atual. V1: **sim**.

## 2. Conexão e concorrência

**2.1 A queda de um lado no meio da negociação.** Gravidade: baixa, se a proposta vive no servidor.
- Tela: do outro lado, "Vex saiu da conexão. A proposta fica guardada; ela pode aceitar quando voltar (pela mesa ou pela
  wiki)." O aceite de quem caiu **não conta** se a proposta mudar depois.
- Exige: estado no servidor da wiki, não no cliente; a página reabre na mesma versão. V1: **sim**.

**2.2 A queda durante a execução** (o Foundry do mestre fecha no meio). Gravidade: alta (o item duplicado ou perdido).
- Tela para os dois: "Fechando a troca…" e depois, sempre, um destes três: "**Feita.**" / "**Não fechou. Nada mudou.**
  (motivo)" / "**Ficou pela metade. O mestre foi avisado; nada se perdeu.**"
- Exige: um **diário** da troca (pretendido → em curso → feito/desfeito, item a item, com os ids novos), gravado antes
  de mexer; quando o mestre volta, o Foundry lê o diário e termina ou desfaz. Os ids novos são fixos (como o `keepId` e
  o uid `pedido:<id>:<n>` dos pedidos), para não criar em dobro. V1: **sim** (é o caso que perde item).

**2.3 O Foundry fechado.** Gravidade: baixa.
- Tela: "Combinado. A troca entra na mesa quando o mestre abrir o mundo." O selo da proposta: "Esperando a mesa".
  Enquanto espera, os itens continuam com o dono (não aparecem "projetados" no outro: a troca pode cair na conferência).
- Exige: a fila de trocas no servidor, esvaziada pelo mestre ao abrir, na ordem; tudo conferido de novo na hora. V1:
  **sim**.

**2.4 Os dois mexendo ao mesmo tempo.** Gravidade: média.
- Cada lado só edita a própria coluna; o pedido de algo do outro é uma **sugestão** ("Rato pediu: + 1× Agent"), que o
  dono do item aceita ou não. Duas edições no mesmo instante: a segunda volta com "A proposta mudou enquanto você
  editava" e a tela recarrega.
- Exige: a gravação na fila do arquivo (`lockOn`, como o `api-inventario.js`) e a versão. V1: **sim**.

**2.5 O item que some, é usado ou gasto durante a negociação** (as balas atiradas, a droga usada, o item vendido na
loja ou dado em outra troca). Gravidade: alta.
- Tela: a linha fica riscada em vermelho: "A Militech M-76E mudou na mesa: o pente tinha 12, agora tem 7." / "As 2×
  Granadas não estão mais com Vex." Os aceites caem. Botão para quem ofereceu: "Atualizar a proposta" (põe o que existe
  agora) ou "Tirar".
- Exige: o servidor reconfere a proposta a cada volta do "Na mesa" (`fichaParaAWiki`); o mestre reconfere a impressão
  na execução. **Sem reserva** dos itens: travar a arma oferecida impediria atirar na sessão. Duas propostas com o mesmo
  item: a primeira que fecha ganha, e a outra cai com o motivo. V1: **sim**.

**2.6 O dinheiro que não dá mais.** Gravidade: média.
- Tela na proposta: "Você tem 820eb." Na execução: "Vex tem 320eb, e a troca pede 500eb. Não fechou; nada mudou."
  (o saldo do outro só aparece para o mestre e para o próprio dono; ao parceiro: "Vex não tem mais os 500eb").
- Exige: o saldo lido de novo dentro da fila (a lição do C57: dois cliques rápidos deixavam o saldo negativo). Nunca
  saldo negativo por troca. V1: **sim**.

## 3. Os itens difíceis

**3.1 Não cabe na grade do outro.** Gravidade: baixa.
- Tela, antes do aceite, na coluna de quem recebe: "Não cabe na sua mochila: vai para Para organizar." Não bloqueia.
- Exige: a pré-visão com o `regras-grade.mjs` (o mesmo arquivo da página, do servidor e do Foundry). V1: **sim**.

**3.2 A arma com munição e mods.** Gravidade: média.
- Os mods, o acessório e o upgrade vão junto (o `arvoreDe`), e a linha os lista. **A arma vai descarregada:** "As 12
  balas do pente voltam para a sua munição", como o `venderParaALoja` já faz (o pente aponta para uma munição que fica com
  quem dá). Quem quer dar as balas põe a munição na proposta.
- Exige: o descarregar na execução, dentro da mesma transação. V1: **sim**.

**3.3 A mochila com coisas dentro.** Gravidade: média.
- A mochila (o Carryall) **vai vazia**. Aviso antes: "O que está na mochila fica com você, em Para organizar (7 itens)."
  Quem quer dar o conteúdo põe os itens na proposta.
- Exige: a mudança de lugar do conteúdo na mesma transação. O contêiner (o ator) não entra em troca. V1: **sim**.

**3.4 O cyberware instalado.** Gravidade: baixa (a regra já existe).
- Não aparece para oferecer; o cyberware solto, sim. Se alguém tenta pela wiki: "Cyberware instalado não sai da ficha:
  a retirada é na cirurgia." O deck vai com os programas instalados, listados na linha.
- Exige: a mesma checagem do `levarItem`, no servidor e no Foundry. V1: **sim**.

**3.5 O item do mundo vazando para o jogador.** Gravidade: alta (o segredo da campanha).
- O jogador só vê do NPC **o que o mestre pôs na proposta**, nunca o inventário do NPC. A linha mostra o que a ficha
  da wiki já mostra: sem a nota do mestre, sem o defeito escondido (que viaja com o item, escondido).
- Exige: a troca cria o item **direto na ficha** de quem recebe, nunca no `game.items` (a lição do C101: o item do mundo
  chega a todos os navegadores); a proposta guarda a linha filtrada, como o `fichaParaAWiki`. V1: **sim**.

## 4. A mesa

**4.1 Em combate.** Gravidade: média.
- Recomendo: a troca **não começa** com qualquer dos dois num combate ativo, e a aberta fica "Suspensa: combate em
  andamento". Texto: "Em combate, passe o item na mesa: o mestre conta a Ação." (o arrastar entre fichas de hoje).
- Exige: o `emCombate` que já vai no "Na mesa" (C114). V1: **sim** (a trava; a regra da Ação fica com a mecânica).

**4.2 O NPC morto ou inconsciente.** Gravidade: baixa.
- Não negocia. Texto: "Rato está inconsciente: o que ele carrega é saque. Fale com o mestre." A proposta aberta cai.
- Exige: o estado do ator conferido na execução. V1: **sim**.

**4.3 O personagem sem dono conectado.** Gravidade: baixa.
- A proposta espera o aceite pela wiki (a página do personagem: "1 proposta de troca"), com prazo: "Vence em 24 h" ou
  no fim da sessão. O mestre **não** aceita no lugar do jogador.
- Exige: o prazo e a lista na wiki. V1: **sim** (o aviso na página); notificação fora da wiki, não.

## 5. Trapaça e o mestre ausente

**5.1 O pedido falso pela API.** Gravidade: alta.
- O servidor só aceita: propor do lado do personagem de quem está logado (o dono, como o 403 do `api-inventario.js`);
  aceitar só pelo dono de cada lado; o lado do NPC só pelo mestre. O conteúdo vem do servidor, nunca da página. O mestre
  ativo confere de novo no Foundry, com os atores de verdade. Teto de propostas abertas e de mudanças por minuto.
- O jogador com o console aberto mexe na própria ficha de qualquer jeito (o MIGRATION_STATUS aceita isso); a troca só
  garante que ele não mexe na do outro.
- Tela: a recusa diz o motivo sem acusar: "Esta troca não é sua." / "Esta proposta mudou."
- Exige: os testes de API da wiki (dono, não dono, versão velha, NPC sem o mestre). V1: **sim**.

**5.2 O mestre ausente.** Gravidade: média.
- Com NPC: não há troca; o botão fica cinza: "O mestre negocia pelo Rato. Sem o mestre, deixe a proposta: ele responde
  quando entrar."
- Entre jogadores: aceita, e "Combinado. Entra quando o mestre abrir a mesa." (o mesmo 2.3).
- Exige: o executor só no mestre ativo. V1: **sim**.

## 6. O que fica registrado e quem vê

- **Os dois e o mestre:** o recibo inteiro e as propostas canceladas e recusadas (com o motivo), por 30 dias (dúvida).
- **O mestre:** tudo, inclusive o diário da execução e o "Estornar".
- **O resto do grupo:** nada (dúvida: a "praça" com as trocas de todos?).
- **O extrato de eurodólares:** a linha com o número da troca, nos dois.
- **Nunca no registro:** o que o mestre não revelou (5.1, 3.5).

## 7. O essencial na primeira versão

A versão com o aceite que cai (1.1), a impressão do item (1.2), a frase e os dois avisos (1.3), o recibo (1.5), o
executor único no mestre ativo com o diário (2.2), a reconferência do item e do dinheiro (2.5, 2.6), Para organizar
(3.1), a arma descarregada e a mochila vazia (3.2, 3.3), sem item do mundo (3.5), a trava em combate (4.1), a API
fechada (5.1). Para depois: a sugestão no lado do outro (2.4 pode começar só com "cada um edita o seu"), "Propor a
volta" automática, o prazo configurável, a praça pública.
