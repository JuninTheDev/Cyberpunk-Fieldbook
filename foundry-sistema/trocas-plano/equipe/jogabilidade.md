# Trocas: a jogabilidade (o lado da mesa)

Base: `C:/Users/kouar/wt-trocas`, origin/master 74443134 (ciclo 244). Só leitura.

## 0. O que atrapalha hoje (conserto, antes de qualquer tela nova)

- **Um jogador não consegue dar nada a outro jogador.** A ficha importada nasce com `ownership: { default: 0 }`
  (`foundry-sistema/scripts/wiki.mjs:369` e `:963`): ninguém vê a ficha do colega. E, mesmo que veja, o soltar recusa
  porque ele não é dono (`ficha-personagem.mjs:82`, `conteiner.mjs:28`) e **não avisa nada**: o item não sai e a tela fica
  quieta. O "Trocar com" do contêiner só lista os personagens do próprio usuário (`conteiner.mjs:107`).
- **Não há como passar eurodólares de uma ficha para outra.** O `mudarComExtrato` só é chamado por compra, venda,
  hospital, cirurgia, moradia e conserto. Dividir o pagamento hoje é o mestre editando ficha por ficha.
- **Resultado na mesa:** toda troca passa pelo mestre, à mão, no meio da cena. É ele quem para o jogo.

## 1. Quando as trocas acontecem e quanto pesam

| Momento | Frequência | Onde | O que o jogador quer | Peso |
|---|---|---|---|---|
| Dividir o pagamento do serviço | Toda missão, no fim da cena ou da sessão | Foundry (e wiki depois) | Ver a parte dele entrar, com o motivo | **Alto** |
| Depois do saque, redistribuir | Toda cena de combate | Foundry | "A escopeta fica com a Solo, a munição de pistola é minha" | **Alto** |
| Emprestar no tiroteio (arma, pente, airhypo, granada) | Poucas vezes, mas é cena memorável | Foundry, em combate | Um gesto, sem janela | **Alto no impacto**, médio na frequência |
| O fixer (vender o saque, comprar o Caro) | Quase toda missão | Foundry, cena social | Conversar e fechar preço | Médio |
| Propina, pagar informante | Frequente, quase sempre só eb | Foundry, cena social | Entregar o dinheiro e seguir | Médio |
| Ripperdoc | Entre missões | Foundry (a cirurgia já cobra, `cirurgia.mjs:85`) e wiki | Saber o preço antes | Baixo como troca (já é cobrança) |
| Night Market | Ocasional, evento | Wiki (vitrine, `loja-vitrine.js`) e cena | Garimpar | Baixo/ocasional |
| Entre as sessões | Toda semana | Wiki, celular | Emprestar dinheiro ao colega, passar o deck reserva | Médio |

O que mais pesa é **jogador para jogador** (dividir, redistribuir, emprestar). Com NPC, o que pesa é a **cena**, não a
tela: o sistema só precisa registrar o resultado.

## 2. Três velocidades

### Rápido (jogador para jogador): um gesto, sem aceite

- **Dar:** no menu do item e na grade, "Dar a..." abre uma lista com os retratos de quem está na cena (os tokens) e,
  abaixo, o resto do grupo. Um toque e vai. Soltar o item sobre o token do colega faz o mesmo.
- **Pagar:** no indicador de eurodólares, "Pagar a..." com o valor. Um campo, um botão.
- **Sem aceite de quem recebe.** Esperar o outro clicar "Aceitar" trava a cena (ele está no banheiro, no turno dele,
  no 4G). Receber nunca prejudica; errou, desfaz.
- **Desfazer:** o cartão no chat tem "Desfazer" por alguns minutos para quem deu, e o mestre desfaz sempre (o padrão
  "Desfeita" do hospital, `hospital.mjs:83`).
- **O que não coube vai para "Para organizar"** (PLANO do inventário, 3.1). Falta de espaço nunca bloqueia a troca
  durante a sessão.
- **Como funciona por baixo:** o jogador pede, o mestre ativo executa (o padrão de socket do agarrão,
  `agarrao.mjs:63-66`), com o `levarItem` e o `mudarComExtrato` que já existem e a fila do inventário (a lição do C57
  sobre dois cliques).

### Dividir o pagamento (o mestre)

- O fixer paga ao grupo: o mestre põe o total e escolhe "em partes iguais" (o padrão) ou ajusta por pessoa. O resto da
  divisão fica com quem recebeu. Entra nas fichas de **todo o grupo da campanha**, presentes ou não, com a linha "Parte
  do serviço: <nome>" no extrato.
- Alternativa: o fixer paga a um jogador (o líder do grupo), e o grupo divide entre si com o "Pagar". Na ficção, isso
  gera conversa boa ("cadê a minha parte?"). O mestre escolhe.

### Teatral (com o NPC): o mestre propõe, o jogador aceita

- **O jogador não tem botão "Negociar".** Ele conversa. Quando a conversa fecha, o **mestre** abre a "Proposta" (o NPC,
  os itens dos dois lados, o preço) e o cartão chega ao jogador com "Fechar" e "Recusar". Um toque.
- O preço é digitado **depois** da conversa: o teste de Negociação (Trading) ou o Pechinchar do Fixer (a wiki,
  `system-rules.js:687`) já aconteceu na mesa. A tela registra o resultado, não substitui a cena.
- A loja-contêiner continua servindo para o que é catálogo (a armaria do bairro). Para o fixer, a Proposta é melhor:
  o preço é o que a cena decidiu.

### Entre as sessões (na wiki)

- "Dar" e "Pagar" na Visão dos jogadores, como operações da mesma fila do inventário (`wiki-inventario.mjs`): o Foundry
  aplica quando estiver aberto, e a wiki mostra "pendente" até lá.
- Pedir ao mestre um item de NPC continua sendo o pedido da loja (já existe, com aprovação).

## 3. A tela matando a interpretação, e como evitar

- **O risco real:** o mestre deixa a loja do fixer aberta, os jogadores compram em silêncio, e o fixer vira uma máquina
  de venda. Ou a troca entre jogadores vira um formulário de MMO, cada um olhando a própria tela.
- **Como evitar:**
  1. Com NPC, **quem inicia é sempre o mestre**. O botão está do lado dele.
  2. O cartão no chat é **narrado**, curto e no tom 2077: "Vex passa o airhypo para a Nix." Serve de registro e de
     deixa para quem está na mesa.
  3. Na loja-contêiner, o mestre pode **fechar a vitrine** enquanto o NPC fala, e abrir depois.
  4. Nada de pergunta extra durante o combate: o gesto de emprestar não abre janela.
  5. A Proposta mostra o rosto e o nome do NPC, não uma planilha.

## 4. Os jogadores

- **Quem joga RED pela primeira vez:** não sabe que se arrasta entre fichas, e nem vê a ficha do colega. "Dar a..." no
  menu do item e no indicador de dinheiro, com os retratos, se aprende sem explicação. O cartão diz o que aconteceu.
- **No celular, durante a sessão:** o Foundry no celular é ruim; muitos ficam na Visão dos jogadores. O "Dar" e o
  "Pagar" da wiki valem também em sessão, aplicados em até 2 s pelo SSE (a meta do inventário). Botões grandes, lista
  de retratos, sem arrastar.
- **No 4G fraco:** a operação leva um id e é aplicada uma vez só (como o `pedido:<id>:<n>` e o `seq` da fila). Reenviar
  não paga em dobro.
- **Com leitor de tela:** a lista de destinatários é de botões com nome, e o cartão é texto. Arrastar nunca é o único
  caminho.
- **Quem chegou atrasado:** a parte dele já está na ficha. Ao entrar, o aviso: "Você recebeu 1.200eb: parte do serviço
  do Padre" (as linhas do extrato desde a última visita).

## 5. Segredos

- **O padrão:** o cartão do Dar vai para quem deu, quem recebeu e o mestre. Quem está na cena vê na ficção (o mestre
  narra se for preciso). A divisão do pagamento é pública: transparência evita briga fora do jogo.
- **Discreto:** uma opção no Dar e na Proposta que manda o cartão só ao mestre (o jogador que passa um chip ao corpo
  rival escondido do grupo). Cyberpunk vive disso.
- **O extrato** de cada um continua privado.

## 6. A regra no combate (dúvida para o mestre)

A wiki lista "largar arma" como grátis e "guardar" como custo de Ação (`system-rules.js:459` e `:512`), mas não diz
quanto custa **entregar** um item. Sugestão: o sistema não cobra nem bloqueia; o cartão lembra "entregar em combate: o
mestre decide se custa a Ação". Distância também não bloqueia: aviso só ("Nix está a 14 m"). Quem recebe uma arma com a
mão livre já a recebe na mão (como o soltar de hoje, `ficha-personagem.mjs:83-87`).

## 7. A lista priorizada

### Primeira versão

| # | Tipo | Item | Ganho | Custo | Risco |
|---|---|---|---|---|---|
| 1 | Conserto | Avisar quando o soltar em outra ficha é recusado (`ficha-personagem.mjs:82`) | O jogador entende por que nada aconteceu | P | Nenhum |
| 2 | Novidade | **Dar a...** (menu do item, grade, soltar no token), pelo mestre ativo, sem aceite, com cartão e Desfazer | Redistribuir o saque e emprestar sem chamar o mestre | M | Sem mestre conectado não roda (na sessão ele está); a permissão do token |
| 3 | Novidade | **Pagar a...** no indicador de dinheiro, com extrato nos dois | Propina ao colega, dívida, "a sua parte" | P | Saldo negativo com dois toques (usar a fila do C57) |
| 4 | Novidade | **Dividir o pagamento** (o mestre): total, partes iguais, o grupo inteiro | Acaba com a edição ficha por ficha | P/M | Quem é "o grupo" numa campanha com convidados |
| 5 | Novidade | **Proposta do mestre** ao jogador (NPC, itens, preço, Fechar/Recusar) | A cena com o fixer termina num toque, com registro | M | Virar formulário se o mestre usar antes da conversa |
| 6 | Melhoria | Opção **Discreto** no Dar e na Proposta | Segredos de personagem | P | Pouco |

### Depois

| Item | Por quê esperar | Custo |
|---|---|---|
| Dar e Pagar na wiki (a fila do inventário) | Vale muito no celular, mas depende do 2 e 3 estáveis | M |
| Empréstimo marcado ("de Vex", volta com um toque) | Ótimo para armas, mas a primeira versão já resolve com dois "Dar" | M |
| Preço da cena na loja-contêiner (desconto ou ágio em %) e o Pechinchar do Fixer | Útil, mas a Proposta cobre o fixer | P/M |
| O pagamento do fixer chegando pelo NetWire (a mensagem com a transferência) | Imersão forte, mas não muda o ritmo | M |
| O aviso de "o que entrou desde a última sessão" | Para o atrasado; o extrato já mostra | P |

### Não vale a pena

- **Janela de troca dos dois lados com "pronto/pronto"** (o estilo MMO) em sessão: lenta, e na mesa a troca é dita em
  voz alta. Uma troca dupla são dois "Dar".
- **Minijogo de pechincha** ou preço automático pela perícia: tira a cena do mestre.
- **Leilão, preço dinâmico do mercado, reputação do item.**
- **Bloquear a troca pela distância ou pelo espaço na grade:** vira discussão de regra no meio do tiroteio.
- **Aceite obrigatório de quem recebe:** trava a cena por um ganho que o Desfazer já dá.
