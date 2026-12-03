# Trocas: a administração da mesa e da campanha

Anexo da equipe de mestrar e administrar. Lido no `wt-trocas` (origin/master, ciclo 244). Só planejamento.

## 0. O que já existe (e o que falta)

- **A loja no Foundry já troca.** O contêiner do tipo `loja` vende (`foundry-sistema/scripts/conteiner.mjs:117`,
  `pegarDoConteiner`) e compra do jogador por uma porcentagem por tipo, até o dinheiro da loja (`conteiner.mjs:141`,
  `venderParaALoja`; `scripts/dados.mjs:250-264`). Cada lado ganha a linha no extrato, e o mestre desfaz pelo extrato
  (`scripts/extrato.mjs:65`).
- **A loja da wiki tem o pedido aprovado pelo mestre,** até 5 esperando, e o presente do C118
  (`api-personagens.js:972-1085`).
- **O NPC da wiki é só ficha de combate** (`mestre-npcs.js:306`, `campaignCast`): não tem estoque, preço nem atitude
  comercial. A atitude existe, mas na campanha (`api-campanhas.js:183-189`, `estado.atitude` no `mesa.json`).
- **Entre jogadores não há troca.** No Foundry, o jogador só põe item na ficha de que é dono (`conteiner.mjs:28`), e
  o dinheiro não passa de um para o outro. O plano do inventário deixou a troca pela wiki de fora
  (`foundry-sistema/inventario-plano/PLANO.md:188` e `:248`).
- **Duas lições que mandam no desenho:**
  - todo jogador é dono do contêiner (`regras.mjs:411`), e a ficha mostra a ele até a parte secreta das notas
    (`ficha-conteiner.mjs:92`, `secrets: ator.isOwner`);
  - o `mesa.json` vai para a IA do NetWire. Por isso os defeitos escondidos foram para um arquivo à parte
    (`api-campanhas.js:234`).
  - Segredo de troca, então, não fica no Foundry nem no `mesa.json`.

## 1. O NPC comerciante: preparar e reaproveitar

**O momento do mestre:** é a preparação da sessão. Hoje ele monta um contêiner à mão em cada mundo, arrasta item por
item e configura dez porcentagens. Numa segunda campanha, faz tudo de novo.

**A ideia: o "perfil comercial" do NPC, guardado no servidor.** O perfil fica no universo e o caixa, em cada campanha.

| Parte | Onde fica | Quem vê |
|---|---|---|
| **A identidade:** o nome, o apelido, o bairro, o tipo (fixer, ripperdoc, receptador, Night Market) e o Rank de Operator | `night-city/comerciantes/<id>.json` (o universo) | o mestre |
| **O catálogo:** as categorias que ele trabalha e o teto (até Premium sem fixer, RED p. 385), os itens fixos e os sorteados (o gerador de Night Market já existe) | o universo | o mestre |
| **A política:** quanto paga por tipo (o `compra` do contêiner), quanto cobra acima ou abaixo da lista, o que recusa e o que quer em troca ("prefere favores", como o Rex) | o universo, com a mudança por campanha | o mestre |
| **O estado:** o estoque de agora, o caixa, a atitude com o grupo, as dívidas e os favores | `campanhas/<id>/comercio.json` | o mestre e, em parte, o jogador |

**O mesmo fixer em duas campanhas: o estoque é um só? A recomendação é que não.**
- O estoque e o caixa são **por campanha**. As campanhas correm em paralelo e sem cronologia comum. Um estoque único
  faria a compra de um grupo esvaziar a prateleira do outro, e o mestre teria de explicar uma coisa que nenhum dos dois
  grupos viu.
- **Só o item único** (a relíquia, o protótipo) é do universo. Ele leva a marca "vendido na campanha X", e a outra
  campanha o vê esgotado. Com isso, o crossover fica coerente sem prender as duas mesas uma à outra.
- **A atitude** é por campanha. Ela já mora no `estado` da base, e a ficha comercial só a lê.

**No Foundry, o perfil vira o contêiner.** O botão "Abrir a loja na mesa" cria ou atualiza a loja no mundo da
campanha a partir do perfil, como o `campaignCast` já vira ator. Quando a sessão fecha, o estoque e o caixa da loja
voltam para o `comercio.json`.
- **O ganho:** o mestre prepara uma vez e usa em todo mundo, sem copiar nem colar.
- **O custo:** G.
- **O risco:** a loja voltar para o servidor por cima da mudança da wiki. A regra é a do inventário: a mesa ganha
  (PLANO.md, decisão 9).

## 2. O que o mestre controla e o que corre sozinho

| Situação | Corre sozinho? | O controle |
|---|---|---|
| Comprar ou vender na loja, **em sessão** | Sim (como hoje) | O mestre está na mesa; desfaz pelo extrato |
| Comprar ou vender ao NPC **entre sessões, pela wiki** | Não | Vira **pedido**, no fluxo que já existe; na venda, o mestre ajusta a oferta antes de aprovar |
| Dar um item ou pagar a outro personagem, **em sessão** | Sim, entre personagens da mesma campanha | O registro e o desfazer; o mestre pode travar |
| Dar ou pagar **entre sessões** | Sim, com aviso ao mestre | Fila no servidor, aplicada quando o mundo abre; no conflito, a mesa ganha |
| Item marcado (roubado, missão, único) | Não | Sempre pede o mestre |
| Em combate | Não | Trava, como a do inventário (PLANO.md:182) |

**O que o mestre controla:**
- **Aprovar:** os pedidos ao NPC num painel só, "Trocas da campanha", junto dos "Pedidos da campanha".
- **Travar:** três chaves, cada uma num clique, valendo para a campanha:
  - o NPC fechado;
  - as trocas entre jogadores pausadas;
  - a wiki só de leitura durante a sessão.
- **Desfazer:** a troca inteira, o item e o dinheiro, nos dois lados, em uma ação. Hoje são dois extratos e um arraste.
  O desfazer vale até o fechamento da sessão; depois, só como correção, com uma linha nova.
- **Ver o registro:** filtrado por sessão, por personagem e por NPC.

## 3. O registro como memória da campanha

- **O arquivo:** `campanhas/<id>/trocas.json`, só de acréscimo, com o teto (as últimas 500). Cada linha leva quando,
  a sessão, quem deu, quem recebeu, os itens, o eb, por onde passou (o Foundry ou a wiki), as marcas e se foi desfeita.
  O extrato continua sendo a verdade do saldo; o registro é a história.
- **O fechamento entra, sim.** A skill `fechar-sessao` ganha a leitura do registro no passo 1 (o estado vivo,
  `.claude/skills/fechar-sessao/SKILL.md:17-23`) e um campo novo no diário, "**Dinheiro e trocas**": o pagamento, o
  saque vendido, as compras grandes e as dívidas.
- **Ganchos:** o item roubado que foi vendido vira uma "consequência agendada" no passo 2.4 da skill.
- **No diário entra o resumo, nunca a lista.** Ele está no repositório público. Os nomes dos NPCs que os jogadores
  ainda não conhecem ficam fora (o guia de sessões, `documentos/night-city/guia-de-sessoes.md`, o registro só com
  nomes públicos).
- **A `preparar-sessao`** lê o caixa de cada fixer e o dinheiro de cada um, antes de propor o preço do trabalho.

## 4. A economia: o saque sem fazer o grupo rico

**O momento do mestre:** o grupo mata seis capangas e chega com seis rifles para o fixer. Hoje a loja paga a
porcentagem configurada, e o padrão é 100% (`dados.mjs:259`). Um único combate paga mais que o trabalho, que vale uns
1.000eb por pessoa (`guia-de-sessoes.md:415`).

As ferramentas, da mais transparente para a mais fina:

1. **Uma regra publicada.** A página Economia da wiki diz: "o fixer paga de 20% a 50% da lista pelo usado". O que
   evita a sensação de injustiça é o jogador saber a regra antes de vender.
   - O padrão do contêiner novo passa a ser essa faixa, não 100%.
   - **Conserto, custo P.**
2. **O caixa do NPC.** Já limita a oferta (`regras.mjs:452`). Falta o "caixa da semana": ele enche entre as sessões, e
   o fixer diz "agora não tenho".
   - **Melhoria, custo P.**
3. **A saturação.** O quarto rifle igual na mesma semana vale menos: "o mercado está cheio de arma de Maelstrom". A
   oferta mostra o motivo.
   - **Novidade, custo M.**
4. **O item quente.** O que foi tirado de gangue ou de corpo identificável só se vende a um receptador, por menos. A
   venda pode avançar um relógio (alguém reconhece a arma). É ficção, não punição.
   - **Novidade, custo M.**
5. **O painel do patrimônio** (só o mestre): o eb e o valor dos itens de cada personagem, sessão a sessão, contra a
   faixa do guia. O mestre vê a inflação antes de ela virar um problema.
   - **Novidade, custo M.**
6. **A troca por favor.** O fixer aceita o saque como crédito ou dívida, não como eb. Isso tira o dinheiro de
   circulação e gera gancho.
   - **Novidade, custo M.**

**O risco:** a ferramenta parecer arbitrária. Por isso a oferta sempre mostra o motivo ("50% da lista; o caixa dele
acabou"), e o mestre pode sobrepor na hora.

## 5. As permissões e os segredos

| Dado | O jogador vê? |
|---|---|
| Que o NPC existe e vende | Só se o mestre o revelou à campanha, ou só ao personagem que é contato dele (o Lifepath) |
| O estoque e o preço de venda | Sim, na loja aberta para ele |
| A porcentagem de compra e o caixa | Não, como regra. Ele vê a oferta pelo item que mostra (a política do perfil é do mestre) |
| A atitude e a dívida | A dívida dele, sim; a atitude, só pelo que o NPC fala |
| A marca de roubado e o defeito escondido | Nunca |

- **Hoje, o contêiner do Foundry entrega a porcentagem e as notas** a quem é dono (`ficha-conteiner.mjs:92`).
  - **O conserto:** a oferta passa a ser calculada pelo cliente do mestre, por socket, com o remetente verdadeiro do
    C56; e os jogadores perdem a leitura do bloco de compra.
  - **A V1 sem o conserto:** escrever na ficha "nada secreto nas notas da loja".
- **O NPC que engana:** é o defeito escondido do C71 estendido a qualquer item ("Kiroshi falsificado"). Ele fica no
  `defeitos.json` (`api-campanhas.js:234`), aparece na primeira falha e já tem teste e oficina.
- **O item roubado:** a marca vai num arquivo do servidor por campanha, pelo uuid do item, nunca na flag. O dono lê as
  flags pelo console (a mesma lição do C71).
- **A IA:** o NetWire pode falar como o fixer, mas recebe o perfil sem as marcas, sem a política e sem o caixa. O que
  muda é só o tom (a atitude). O custo fica no teto mensal que já existe.
- **O repositório público:** nenhum comerciante da trama vai para o `mestre-npcs.js`. Fica no servidor e no backup
  diário. Confira que o `comercio.json` e o `trocas.json` entram no backup.

## 6. A administração

- **Um jogador sai:** as trocas dele ficam no registro, com o nome do personagem. As dívidas com NPCs viram pontas
  soltas no fechamento.
- **O jogador novo no meio da campanha:** a loja inicial (o teto de 1.000eb, `sessao-zero.md:51`) e as trocas com o
  grupo liberadas desde a primeira sessão. O painel do patrimônio mostra se ele entra muito abaixo do grupo.
- **Uma mesa por vez:** a troca entre sessões passa pela fila do servidor, porque o Foundry está fechado. Ela se
  aplica quando o mundo abre (o C113).
- **O servidor caiu na hora da sessão:** a troca da mesa fica no Foundry e o registro alcança depois. Uma troca pela
  wiki com o servidor fora não acontece, e o jogador vê isso, sem item "pendente" sumindo.

## 7. A primeira versão, em ordem de prioridade

| # | Tipo | O que entra | Custo | Risco |
|---|---|---|---|---|
| 1 | Conserto | A porcentagem padrão da loja na faixa da regra publicada, não 100%, e a regra na página Economia | P | Baixo; os mundos existentes não mudam |
| 2 | Conserto | Tirar a política de compra e o segredo da vista do jogador no contêiner (a oferta pelo mestre, por socket) | M | Precisa do mestre online para vender; sem ele, a loja diz "volte mais tarde" |
| 3 | Novidade | Dar um item ou pagar a outro personagem no Foundry (mesma campanha), com o extrato nos dois | M | O item de missão; por isso o item 4 vem junto |
| 4 | Novidade | O registro `trocas.json`, o painel "Trocas da campanha" e o desfazer da troca inteira | M | O arquivo crescer; o teto e o backup resolvem |
| 5 | Novidade | O perfil comercial do NPC no servidor e o "Abrir a loja na mesa" (o estoque e o caixa por campanha) | G | A volta do estado; a mesa ganha |
| 6 | Melhoria | O campo "Dinheiro e trocas" no diário e a leitura do registro nas duas skills | P | O vazamento no diário público; só o resumo, só com nomes públicos |
| 7 | Melhoria | O caixa da semana do NPC | P | Nenhum |
| 8 | Novidade | A marca de roubado no servidor e o defeito escondido em qualquer item | M | Esquecer de um lado; o G4 confere que nada vaza para a ficha |

**Ficam para a V2:** a troca entre sessões pela wiki, com a fila; a saturação; o painel do patrimônio; o NetWire
falando como o fixer; e o item único entre campanhas.

**Decisões do mestre antes de começar:**
1. A faixa do fixer (20% a 50%?).
2. O estoque por campanha.
3. A troca entre jogadores sem aprovação.
4. Até quando vale o desfazer (até o fechamento da sessão?).
