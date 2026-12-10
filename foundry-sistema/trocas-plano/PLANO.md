# As trocas entre os jogadores e os NPCs (o plano)

Pedido do usuário (2026-12-03): "crie um sistema de trocas entre os jogadores e NPCs. Primeiro faça o planejamento com
uma grande equipe, dê mais foco para a equipe de UX."

Base lida: `origin/master` 74443134 (o ciclo 244, o C118), numa worktree só de leitura em `C:\Users\kouar\wt-trocas` (a
pasta do usuário estava atrás). Nada disto tem commit nem item no ROADMAP: os números C119 a C127 são provisórios e se
renumeram pelo ROADMAP do dia em que o usuário aprovar.

A equipe (11; os anexos em `equipe/`):

| Quem | Anexo |
|---|---|
| UX: referências (RuneScape, EVE, Traffick, BG3, Tarkov, 2077, WCAG) | `ux-referencias.md` |
| UX: a troca entre jogadores | `ux-entre-jogadores.md` |
| UX: o jogador com o NPC | `ux-com-npc.md` |
| UX: a tela do mestre | `ux-mestre.md` |
| UX: o celular, a acessibilidade, o visual e os textos | `ux-celular-acesso-textos.md` |
| UX: a confiança, os erros e os casos difíceis | `ux-confianca-erros.md` |
| As regras (`rpg-mecanicas`) | `mecanicas.md` |
| A jogabilidade na sessão (`rpg-jogabilidade`) | `jogabilidade.md` |
| A administração do mestre (`rpg-mestre`) | `mestre-administracao.md` |
| A arquitetura técnica | `arquitetura.md` |
| Os testes (`auditoria-qa`) | `testes.md` |

## 1. O resumo

- **Hoje um jogador não consegue passar nada a outro.** O arraste para a ficha do colega é recusado sem aviso (o
  `transferirItem` exige ser dono do destino, `conteiner.mjs:28`), a ficha do colega nem aparece para ele
  (`ownership: { default: 0 }`, `wiki.mjs:369`), e não há como passar eurodólares. Toda passagem para a cena e vai ao
  mestre, à mão. O primeiro ganho é consertar isso, antes de qualquer janela.
- **Três jeitos, do mais rápido ao mais teatral:**
  1. **Entregar e Pagar:** um gesto, sem janela e sem aceite ("Entregar a Kai", "Pagar a Kai"). Cobre a maior parte do
     que acontece numa sessão: dividir o pagamento, redistribuir o saque, emprestar a arma no tiroteio.
  2. **A troca:** uma janela com os dois lados, para quando os dois querem garantia. Cada um trava a oferta; qualquer
     mudança solta as duas travas; depois os dois fecham o negócio.
  3. **Negociar com um NPC:** a mesma janela, mas o outro lado é a **banca** do NPC (o estoque do contêiner-loja que já
     existe). Pela tabela, fecha sozinho; fora dela (pechincha, item como pagamento, item de trama), o mestre responde
     com a voz do NPC.
- **Quem executa é sempre o mestre ativo,** pelo socket, tudo ou nada (criar as cópias → o dinheiro → apagar os
  originais, com um diário para terminar ou desfazer). O jogador só pede. Sem o mestre conectado, a troca espera.
- **O mestre só vê a exceção.** Uma aba **Balcão** no Foundry junta a fila (o que precisa dele), o registro e as bancas.
  Entre jogadores, a troca é livre: ele vê o cartão no chat e pode estornar.
- **Primeiro só no Foundry.** A troca pela wiki entre as sessões é a fase 3 (C126 e C127) e mexe em arquivos da wiki:
  só com o ok do usuário.

## 2. O que existe hoje

| O que | Onde | O que serve para a troca |
|---|---|---|
| Levar item entre fichas, com a árvore (mods, programas), a pilha e o desfazer | `conteiner.mjs` (`levarItem`, `transferirItem`) | Os passos do executor. |
| A loja do CORE: comprar, vender pela porcentagem, o dinheiro da loja | `conteiner.mjs` (`pegarDoConteiner`, `venderParaALoja`), `regras.mjs:447` (`custoDaCompra`, `ofertaDaLoja`) | O estoque e o preço da banca do NPC. |
| A fila do inventário (um cliente só) | `pilhas.mjs` (`naFilaDoInventario`) | A execução no cliente do mestre. |
| O pedido do jogador ao mestre pelo socket | `tripulacao.mjs`, `instalacao-mod.mjs`, `agarrao.mjs`, `combate/socket.mjs` (`consentir`) | O modelo do socket da troca. |
| O dinheiro com extrato | `documentos.mjs:209` (`mudarComExtrato`), `extrato.mjs` | As linhas "Troca com Kai" nos dois lados. |
| A grade e o "Para organizar" | `inventario-grade.mjs`, `compartilhado/regras-grade.mjs` | Onde o item cai; o que não cabe nunca some. |
| A trava do combate | `regras-grade.mjs` (`MOTIVO_DO_COMBATE`), `wiki.mjs` (`emCombate`) | A mesma trava. |
| A rolagem "pechinchar" (COOL + Negociação + Operator + 1d10) | `regras.mjs:348`; a regra em `system-rules.js:683,687`, `system-catalog.js:14` | A pechincha do Fixer. |
| A fila e o SSE da wiki | `api-inventario.js`, `wiki-inventario.mjs` | A fase 3. |

O CORE 0.92.4 não tem troca entre jogadores (só o "Trocar com" do contêiner, que lista os personagens do próprio
usuário, `conteiner.mjs:107`). Não há comportamento de referência para copiar: a regra vem da wiki e das decisões abaixo.

## 3. Os três jeitos

### 3.1 Entregar e Pagar

- **Começar:** arrastar o item até o token do colega (1 gesto), ou o menu do item, "Entregar a…" (3 cliques), ou o
  retrato de quem está na cena. "Pagar a…" na ficha, com o valor.
- **A pilha:** a escolha sem digitar: 1, 10, Metade, Tudo, e a barra.

```
 ┌─ Entregar a Kai ─────────────────────┐
 │ Munição de pistola  (você tem 30)    │
 │ [ 1 ] [ 10 ] [ metade ] [ tudo ]     │
 │ ◄━━━━━━━━━●━━━━━━━━━► 15             │
 │           [Cancelar]  [Entregar 15]  │
 └──────────────────────────────────────┘
```

- **Quem recebe não precisa aceitar** (decisão 1). O item cai no primeiro lugar livre do carregando (cinto, bolsos,
  mochila), nunca na mão; o que não cabe vai para "Para organizar". O item chega com o selo "novo".
- **O cartão no chat:** "Vex → Kai: Pistola Média", com "Desfazer" para o mestre. A opção "Discreto" manda o cartão só
  ao mestre (a passagem às escondidas).
- **Se falha:** o item volta ao lugar, com o motivo ("o mestre não está conectado", "Kai saiu da cena").

### 3.2 A troca (os dois lados)

A equipe se dividiu aqui: a jogabilidade acha que a janela dos dois lados não vale a pena numa mesa (Entregar e Pagar
bastam entre amigos); a UX acha que vale, porque é a mesma janela do NPC e a garantia de quem troca com desconhecido.
A recomendação é fazer, depois do Entregar e Pagar (decisão 2): o C122 pode ser cortado sem perder o resto.

```
┌─ Troca: Vex ⇄ Kai ─────────────────────────────────────────────── [×] ┐
│  VOCÊ DÁ                              │  VOCÊ RECEBE (Kai)              │
│ ┌───────────────────────────────────┐ │ ┌─────────────────────────────┐ │
│ │ ▣▣ Cyberdeck Básico               │ │ │ ▣▣▣▣ Escopeta Pesada        │ │
│ │ ▣  Munição de pistola  ×15  [✎][×]│ │ │ ▣    Granada de fumaça  ×2  │ │
│ │  solte aqui (ou toque no item)    │ │ │        ↑ mudou agora        │ │
│ └───────────────────────────────────┘ │ └─────────────────────────────┘ │
│  Eurodólares  [   200 ] eb (tem 850)  │  Eurodólares        0 eb        │
│  Para Kai: cabe na Mochila            │  Para você: ⚠ a Escopeta vai    │
│                                       │  para "Para organizar"          │
│  ◇ ABERTA                             │  ◆ TRAVADA                      │
├───────────────────────────────────────┴─────────────────────────────────┤
│  SEU INVENTÁRIO  [Bolsos][Cinto][Mochila][Costas]   (a grade, pequena)  │
├─────────────────────────────────────────────────────────────────────────┤
│  [Sair da troca]                [ Travar minha oferta ]  [Fechar negócio]│
└─────────────────────────────────────────────────────────────────────────┘
```

- **Como começa:** "Propor troca" no menu do token do colega ou no topo da aba Inventário. Só aparecem os conectados
  agora. O convite vem num canto (não rouba o foco) e expira em 60 s.
- **Pôr um item:** arrastar da grade ou tocar no item e em "Pôr na oferta". O item **não sai** da grade: fica apagado,
  com o selo "na troca". O outro vê a mudança em menos de 1 s, com o realce "mudou agora".
- **Onde vai cair:** cada lado diz a quem recebe se cabe ou se vai para "Para organizar". É só aviso, não impede.
- **O que o outro vê:** só a oferta (o nome, o ícone, a quantidade, o pente, os mods), nunca o inventário inteiro nem a
  nota do mestre (decisão 8).
- **Os estados:** Convidando, Aberta, Um travou, Os dois travaram, Fechando, Negócio fechado, Cancelada, Falhou, Caiu
  (alguém desconectou). Cada um com forma e texto, não só cor (seção 4).

### 3.3 Negociar com um NPC

```
┌ Negociar com Wakako Okada · Fixer, Japantown ─────────────────── [x] ┐
│ [retrato]  "Não faço fiado, choom."            Com o mestre  ·  Neutra │
├─────────────────────────────────┬──────────────────────────────────────┤
│ ESTOQUE DE WAKAKO    [buscar…]  │ O NEGÓCIO                             │
│  Militech M-76e       500eb [+] │ VOCÊ LEVA                             │
│  Balas básicas ×50    100eb [+] │  1× Militech M-76e          500eb [−] │
│  Kiroshi Optics       500eb [+] │  50× Balas básicas          100eb [−] │
│ Wakako quer (troca)             │ VOCÊ DÁ  (arraste da sua ficha)       │
│  * dados da Arasaka             │  Faca de combate    vale 25eb [−]     │
│ SEUS ITENS · Wren · 1.240eb     │ ───────────────────────────────────── │
│  Faca de combate    [dar →]     │ VOCÊ PAGA 575eb · fica com 665eb      │
│  Drogas: Wakako não compra      │ Cabe: 2 na mochila                    │
│                                 │ [Pechinchar]  [Limpar]  [ Propor ▶ ]  │
└─────────────────────────────────┴──────────────────────────────────────┘
```

- **A esquerda é a prateleira, a direita é a cesta.** O que o NPC não compra aparece apagado com o motivo. A diferença é
  uma frase só ("VOCÊ PAGA 575eb" ou "WAKAKO TE PAGA 120eb"), com o saldo depois.
- **Dois jeitos por banca** (decisão 11): "balcão aberto" fecha sozinho pela tabela ("Fechar negócio", 3 cliques);
  "com o mestre" manda a proposta ("Propor", 3 cliques do jogador e 1 do mestre). Pechinchar, dar item como pagamento e
  o item de trama sempre passam pelo mestre.
- **O jogador não tem botão "Negociar" que substitui a conversa.** A cena é falada; a janela fecha o que a conversa
  combinou. O mestre também pode abrir a janela do lado dele e mandar a proposta pronta ("Fechar" ou "Recusar"),
  que é o caminho mais teatral (a recomendação da jogabilidade).
- **A janela substitui o Comprar e o Vender do jogador no contêiner-loja.** O estoque continua sendo o contêiner-loja
  (infinito ou não, o dinheiro da loja, a porcentagem de compra). A loja da wiki continua sendo o catálogo entre as
  sessões.
- **No celular:** três abas (Estoque, Seus itens, O negócio), com a diferença numa barra fixa embaixo.

### 3.4 O Balcão (o mestre)

- **Uma aba na barra lateral do Foundry,** com a Fila, o Registro e as Bancas. O aviso é um número na aba, nunca uma
  janela que abre no meio da cena.
- **A fila:** só o que precisa dele (pechincha, escambo, item de trama, banca "com o mestre", troca entre jogadores acima
  do limite da decisão 3). Aceitar 1 toque; contrapropor 2 (−10%, −20% ou um preço); recusar 1 ou 2, com o motivo.
- **Transformar um NPC em negociante:** "Abrir banca" no ator ou no HUD do token, com um modelo (Fixer, Ripperdoc,
  Receptador, Vazio) que monta o estoque a partir do catálogo. 3 cliques; ligar e desligar pelo HUD, 1.
- **O registro:** quem deu o quê a quem, quando, a sessão e o tipo (tabela, pechincha, escambo, presente, entre
  jogadores). "Estornar" leva 2 toques (desfaz a troca inteira, com a linha "Troca desfeita" no extrato).
- **A chave:** Livres, Só com o mestre, Travadas. O combate trava sozinho.

## 4. O celular, a acessibilidade e os textos

- **No celular, a troca é a oferta, não as duas grades.** Em 375 px a célula de 30 px da grade fica abaixo dos 44 px de
  um alvo de toque: as ofertas aparecem em lista ("Você dá" e "Você recebe") e o seu inventário abre numa gaveta de
  baixo, com as abas dos lugares. A barra de baixo, fixa, tem o saldo e o botão principal (o polegar alcança) e segue o
  `visualViewport` para o teclado virtual não cobrir.
- **Tocar no lugar de arrastar** em tudo (WCAG 2.2, 2.5.7), como o inventário já faz.
- **Sem contagem regressiva no "Fechar negócio":** o temporizador falha para quem usa o leitor de tela. A proteção contra
  a troca trocada no último segundo vem de três coisas: qualquer mudança solta as duas travas, o que mudou fica
  realçado, e o "Fechar negócio" mostra antes o resumo em texto.
- **O leitor de tela:** uma região `status` dentro da janela junta as mudanças do outro lado por 1,5 s e anuncia um
  resumo ("Kai mudou a oferta: tirou a Escopeta. As travas saíram."). A mudança do outro lado nunca move o foco.
- **A cor:** o seu lado em amarelo e o do outro em ciano, nunca verde e vermelho. Os estados com forma e texto: ◇ ABERTA,
  ◆ TRAVADA, ▲ aviso, ✕ recusa. O "negócio fechado" é uma varredura única, sem piscar, e respeita o
  `prefers-reduced-motion` e o modo fotossensível.
- **O glossário** (um nome por coisa): **troca** (a conversa inteira), **oferta** (o que um lado põe), **proposta de
  troca** (só o convite), **travar/destravar**, **fechar negócio** (o passo sem volta), **negócio fechado** (o recibo),
  **eb**, **Para organizar**. A lista dos botões, dos avisos e das recusas está no anexo do celular (seção 7).
- **Toda recusa diz o motivo e o que fazer:** "Cyberware instalado não se troca. Peça ao ripperdoc para tirar antes.";
  "Esse item mudou na mesa enquanto vocês trocavam. Confira a oferta e trave de novo."

## 5. A confiança

- **A trava vale para uma versão.** Toda mudança em qualquer lado faz `versao + 1` e solta as duas travas. O pedido de
  fechar leva a versão; o mestre recusa a versão velha.
- **A assinatura do item:** o tipo, o nome, a quantidade, o pente, o que está instalado nele. Na execução, o mestre
  calcula de novo; se mudou (as balas atiradas), recusa com o motivo ("a pistola tinha 12 balas, agora tem 9").
- **Não se reserva enquanto se negocia** (o jogador continua jogando); o item fica **preso** só depois que os dois
  travaram, até a execução (os ganchos `preUpdateItem`/`preDeleteItem` recusam com "está numa troca").
- **O dinheiro e os itens se conferem de novo na execução,** dentro da fila (a lição do C57). O saldo nunca fica
  negativo.
- **O item nasce direto na ficha de quem recebe, nunca em `game.items`** (o vazamento do C101).
- **O recibo numerado:** na janela, no chat, no extrato dos dois lados. Não há desfazer de um lado só: há "Propor a
  volta" (uma troca nova) e o "Estornar" do mestre.
- **Em combate:** a troca e o Negociar não começam, e a que estava aberta fica suspensa. O Entregar vale (decisão 4).
- **NPC morto ou inconsciente não negocia:** o que ele tem é saque.

## 6. As regras

- **O preço:** reaproveita o `custoDaCompra` e o `ofertaDaLoja` (não reescreve). Sempre inteiro, nunca negativo.
- **A revenda:** o CORE compra a 100% por padrão (`dados.mjs:259`); com isso, o saque de 4 capangas paga um trabalho
  Típico. Recomendação: 50% por padrão, editável por banca (decisão 10).
- **A pechincha:** na wiki, só o Fixer pechincha ("Pechinchar é do Fixer", `system-rules.js:687`): COOL + Negociação +
  Operator + 1d10 contra o vendedor, empate do vendedor (`system-rules.js:485`). **O ganho da vitória não está na
  wiki.** O livro (RED p. 157–159, a tabela do Operator) dá o ganho por Rank; a equipe só o viu em transcrição de fã.
  Proposta: o usuário confere no livro e põe na wiki (decisão 9). Com o ganho `b` em pontos percentuais:
  - compra = ⌈preço × (100 − b)%⌉;
  - venda = ⌊preço × min(p + b, 100 − b)%⌋ (o teto `100 − b` impede comprar com desconto e revender com lucro);
  - uma tentativa por negócio (não se rola até ganhar); quem não é Fixer pode pechinchar por um colega Fixer presente;
  - a loja sem ficha usa uma "base do vendedor" (10, 14 ou 18); o mestre sempre pode editar o preço final.
- **O que não se troca:** o cyberware instalado (já recusado hoje), a lesão, a arma natural, o mod de arma sozinho (é
  permanente; vai com a arma), o item do mundo fora de ficha. O item de trama só passa pelo mestre.
- **O que vai junto:** a arma vai **descarregada** (as balas voltam a quem deu, ou vão junto se a pilha estiver na
  oferta); os mods e acessórios vão na árvore; a mochila e o veículo vão **vazios** (o conteúdo vai para "Para
  organizar" de quem deu) (decisão 5).
- **A dívida no código:** há duas tabelas de categoria de preço que não batem (`regras.mjs:436` e
  `regras-quebra.mjs:33`). A troca usa uma só (a do `regras-preco.mjs`, no C119).

## 7. A arquitetura

O desenho inteiro está em `equipe/arquitetura.md`. O essencial:

- **O estado:** uma configuração do mundo `trocas` (`{ trocas, registro }`), que só o mestre ativo escreve; o `onChange`
  redesenha a janela em todos os clientes. A troca: `id`, `versao`, `estado`, os dois `lados` (o ator, a oferta de
  itens com a assinatura, os eb, a versão travada), a `loja` (a banca, os preços, a pechincha), a `aprovacao`, a
  `execucao` (o plano, os passos feitos, os originais) e o histórico.
- **O socket `troca`:** propor, pôr e tirar da oferta, travar, fechar, cancelar, recusar. O mestre confere o remetente
  (o C56): o jogador só oferece do ator de que é dono e só trava o lado dele.
- **A execução (tudo ou nada):** dentro de `naFilaDoInventario([A, B])`, o mestre grava o plano e os originais;
  confere tudo de novo; **cria** as cópias (ids gerados antes, `keepId`); acerta o **dinheiro** (o saldo líquido, com
  extrato); **apaga** os originais; depois junta as pilhas até o teto, anota o diário da arma e o cartão. Cada passo se
  confere em seguida. Na falha, desfaz na ordem inversa. O estado intermediário é "os dois têm", nunca "ninguém tem".
  Rodar de novo não duplica (os ids gerados antes).
- **Quem executa:** o mestre ativo; sem ele, a troca fica "esperando o mestre" e ele a executa no `ready`. A exceção é a
  compra pela tabela no balcão aberto, que o próprio jogador já faz hoje (é dono do contêiner, como no CORE).
- **A banca do NPC:** o contêiner-loja ganha `comercio: { vendedor, venda, regatear }` no `DadosConteiner` (valor
  inicial, sem migração). Nada secreto no Foundry (as lições dos ciclos 207 e 224): um segredo de verdade (o preço
  mínimo, o item roubado) vai para o servidor, como o `defeitos.json`, numa fase posterior.
- **O código puro, para o G3:** `compartilhado/regras-troca.mjs` (as transições, a versão, a assinatura, a conferência,
  os presos, o plano com `aplicarPlano`/`desfazerPlano` em memória) e `compartilhado/regras-preco.mjs` (o preço, a
  oferta, a categoria, a pechincha; o `regras.mjs` reexporta).
- **A wiki (fase 3, do usuário):** `api-trocas.js`, `campanhas/<id>/trocas.json`, as rotas pelo `characterApi`, o
  `event: troca` nos streams que já existem (o servidor tem 1 GB: nada de conexão nova), o `wiki-trocas.mjs` no
  Foundry. O `server.js` não muda. Mudam `api-personagens.js`, `api-inventario.js`, `criador.js`,
  `arquivos-publicos.js` e `sw.js`.

## 8. Os testes

O plano inteiro está em `equipe/testes.md`. O essencial:

- **G3** (`tests/sistema/trocas.test.mjs`, `preco.test.mjs`): o preço (com os casos da bateria 50eb/8 → 19 e da
  munição 1eb/10 × 30 → 3), a conferência (o mesmo id duas vezes, a quantidade 0/−1/1,5/NaN/"1e3", o item do outro lado,
  o eb acima do saldo), a versão, a **conservação** (a soma dos eb e de cada item igual antes e depois, em todo item do
  catálogo), o lugar na grade, o que não se troca, o `quemExecuta` que nunca devolve o dono.
- **G4** com três navegadores (o mestre e dois jogadores; o segundo jogador num Edge de porta própria, aberto e fechado
  pelo passo): a troca pelos gestos de verdade; a mudança que solta as travas; a confirmação falsa pelo socket; a troca
  concorrente (o mesmo item em duas); a queda de um lado; a falha injetada no meio da execução (o estado volta
  exatamente ao de antes); sem o mestre; o combate; o NPC com os dados fixos.
- **A conferência é do estado, não da tela:** o passo lê `game.actors` no navegador do mestre e confere a conservação,
  a identidade de cada item, os ids, uma linha de extrato de cada lado e a grade.
- **As mutações que mais importam** são as que duplicam item ou dinheiro: a mensagem de fechar repetida, não apagar da
  origem, creditar sem debitar, a versão velha aceita, a quantidade negativa, o mesmo id duas vezes, tirar a
  compensação, qualquer cliente executar (13 no anexo).

## 9. Os itens (provisórios)

A ordem deixa parar em três pontos: depois do C121 (Entregar e Pagar prontos), do C123 (a troca entre jogadores
completa) e do C125 (o comércio com o NPC). A wiki fica por último e pede o ok do usuário.

**Fase 1: passar coisas entre jogadores**

- [ ] **C119. As regras da troca e do preço, puras:** `compartilhado/regras-troca.mjs` e `compartilhado/regras-preco.mjs`
  (o `regras.mjs` reexporta; uma tabela de categoria só). Ninguém chama ainda. G3 `trocas.test.mjs` e `preco.test.mjs`
  (seção 8). G4: o passo do carregamento confere a API e nenhum aviso.
- [ ] **C120. O executor atômico:** `scripts/trocas/executar.mjs`, o `transferirItem` em passos, o diário de execução e a
  recuperação, a munição, os mods, o conteúdo, a pilha pelo teto, a grade, o dinheiro, o defeito escondido e a
  identidade. Conserta o `system.carregada` órfão que o `levarItem` deixa hoje. G4: o mestre executa A↔B; a falha
  injetada no `deleteEmbeddedDocuments` deixa os dois atores iguais ao de antes; rodar de novo não duplica.
- [ ] **C121. Entregar e Pagar:** o pedido pelo socket ao mestre ativo; o arraste até o token e o menu "Entregar a…";
  "Pagar a…"; o aviso quando o arraste para a ficha do colega é recusado (hoje calado); o cartão com "Desfazer" e o
  "Discreto". G4: a entrega pelos gestos, o pagamento, sem o mestre (cancela com o aviso), em combate.

**Fase 2: a troca e o mestre**

- [ ] **C122. O estado, o socket e a janela da troca:** a configuração `trocas`, o socket com o remetente, a versão, os
  presos, a espera sem o mestre; a janela no PC e no celular, o teclado, a região `status`. G4: a mudança solta as
  travas nos três navegadores; o fechar pelo console com a versão velha é recusado; os dois fecham e executa uma vez.
- [ ] **C123. O Balcão do mestre e o registro:** a fila, aprovar/contrapropor/recusar, o registro, o "Estornar", a chave
  Livres/Só com o mestre/Travadas, os limites da decisão 3. G4: a troca acima do limite espera; a recusa chega com o
  motivo; o estorno devolve tudo.

**Fase 3: o NPC**

- [ ] **C124. A banca do NPC e a janela Negociar:** o `comercio` no contêiner-loja, "Abrir banca" com os modelos, a
  cesta, o item do jogador como parte do pagamento, o balcão aberto e o "com o mestre", a revenda padrão. G4: o carrinho
  com dois itens e um item dado; o mestre aprova; o estoque, o dinheiro e os dois extratos.
- [x] **C125. A pechincha** (feito no ciclo 251; o ganho fica com o mestre, a dúvida no MIGRATION_STATUS): o teste enfrentado do Fixer, o ganho pelo Rank (decisão 9), uma vez por negócio, o ajuste à
  mão. G4 com os dados fixos.

**Fase 4: a wiki (do usuário: confirmar antes de cada um)**

- [x] **C126. A fila das trocas na wiki** (feito no ciclo 252; sem o `event: troca` para o Foundry, que não ouviria: a troca fica pronta com a mesa fechada): `api-trocas.js`, as rotas, o `event: troca`, o `wiki-trocas.mjs`; o
  `api-inventario.js` recusa operação em item preso. Isolado `tests/isolados/trocas-api.test.js` (o dono, quem não é
  dono, a versão velha 409, o outro só vê a oferta).
- [x] **C127. A troca na página da wiki** (feito no ciclo 253; o `event: troca` vai para a ficha aberta): a tela no `criador.js`, o celular, o painel do mestre junto dos pedidos.
  Reabre a decisão 5 do inventário ("dar só no Foundry").

**Fora deste plano (a v2, quando o usuário quiser):** a marca de item roubado e os segredos no servidor; a atitude do
NPC mexendo no preço (em palavras: "gosta de você: −10%"); o fiado e o favor devido; o estoque por campanha do mesmo
fixer; o caixa da semana e a saturação; o pagamento e o "ver o estoque" pelo NetWire; o fechamento da sessão e o
`preparar-sessao` lendo o registro; a troca de três.

## 10. As decisões do usuário

Em 2026-12-03 o usuário disse "faça o 1 e 2" (o Entregar e Pagar e a troca: os itens C119 a C123). As decisões 1 a 8
seguem a recomendação abaixo; ele pode mudar qualquer uma. As 9 a 13 ficam para quando o NPC e a wiki forem pedidos.

Em 2026-12-04 ele disse "pode continuar, e quanto as decisões, pode seguir com as suas recomendações": o NPC (C124 e
C125) com as decisões 9 a 12 pela recomendação. O ganho da pechincha (a 9) não está na wiki nem no CORE: até o usuário
pôr a tabela do Operator na wiki, quem escolhe o desconto da pechincha é o mestre. A 13 (a wiki) continua aberta.

Antes de começar (C119 a C123):

| # | Decisão | Recomendação |
|---|---|---|
| 1 | Entregar precisa do aceite de quem recebe? | **Não.** O cartão no chat e o "Desfazer" do mestre bastam. |
| 2 | A janela dos dois lados entra (a equipe se dividiu)? | **Sim, depois do Entregar e Pagar.** É a mesma do NPC. |
| 3 | A troca entre jogadores precisa do mestre? | **Não:** ele vê o cartão e pode estornar. Vai para a fila só acima de 500eb, com cyberware ou com item de trama. |
| 4 | Em combate? | A troca e o Negociar **travam**; o **Entregar vale**, com o lembrete "passar um item costuma custar a Ação: o mestre decide" (a wiki não diz o custo). |
| 5 | A arma vai carregada? A mochila com o conteúdo? | **A arma descarregada, a mochila vazia** (o conteúdo vai para "Para organizar" de quem deu). |
| 6 | Sem o mestre conectado? | **A troca espera por ele** (o Foundry não deixa o jogador mexer na ficha do outro). O Entregar cancela em 10 s com o aviso. |
| 7 | Até quando vale uma troca aberta? | **Até um dos dois sair do mundo**; o convite, 60 s. O registro fica 200 trocas no Foundry. |
| 8 | O outro vê o meu inventário inteiro? O cartão no chat é público? | **Só a oferta.** O cartão é público, com a opção "Discreto" (só o mestre). |

Antes do NPC (C124 e C125):

| # | Decisão | Recomendação |
|---|---|---|
| 9 | A pechincha: só o Fixer, e quanto vale ganhar? | **Só o Fixer (a wiki).** O usuário confere no livro a tabela do Operator (RED p. 157–159) e ela entra na wiki; uma vez por negócio; os outros, o mestre ajusta à mão. |
| 10 | Quanto o NPC paga na revenda? | **50% por padrão,** editável por banca (o CORE dá 100%). |
| 11 | A banca nova vende sozinha? | **Não: "com o mestre" por padrão;** o balcão aberto se liga à mão (o armeiro, o Night Market). |
| 12 | O dinheiro do NPC acaba? | **Sim** (como no CORE), e o mestre ajusta. |

Antes da wiki (C126 e C127):

| # | Decisão | Recomendação |
|---|---|---|
| 13 | A troca pela wiki entre as sessões entra? | **Depois da fase 3,** com o seu ok para cada arquivo da wiki. Ela reabre a decisão 5 do inventário. |

A 13 veio com o "Pode começar" (2026-12-04): os C126 e C127, feitos nos ciclos 252 e 253.

As que a execução pediu (C121 a C127), tomadas pela recomendação e confirmadas pelo usuário em 2026-12-08 ("siga suas
recomendações"), junto das 1 a 13:

| # | Decisão | Ficou |
|---|---|---|
| 14 | A chave **Travadas** do Balcão segura o Entregar e o Pagar? | **Não:** eles ficam fora da chave (o mestre tem o Desfazer no cartão); a Travadas segura a troca, o Negociar e a troca da wiki. |
| 15 | Entre jogadores, há contraproposta com preço? | **Não:** a frase do Recusar faz esse papel (o outro muda a oferta e propõe de novo). O contrapropor com preço é do NPC (o C124, o C125). |
| 16 | O estorno com um item que já não está inteiro com quem recebeu? | **Recusado inteiro,** com o motivo; nada muda (o mestre acerta à mão, se quiser). |
| 17 | A troca pela wiki reabre a decisão 5 do inventário ("dar só no Foundry")? | **Não:** a wiki só combina a troca; quem passa os itens continua sendo o Foundry, pelo Balcão e pelo executor. O "dar" direto pela wiki continua fora. |

## 11. Os achados de fora (já existiam; não são da troca)

- **As notas secretas do contêiner:** a ficha mostra os segredos a quem é dono (`ficha-conteiner.mjs:92`,
  `secrets: ator.isOwner`), e no CORE os jogadores são donos dos contêineres. A conferir: se o jogador vê as notas
  secretas da loja e do saque. **Conferido:** via (o passo do G4 mostrou o segredo ao jogador); consertado no C128
  (ciclo 254), o segredo só para o mestre.
- **O `mesa.json` vai para a IA do NetWire** (`api-campanhas.js:234`, segundo o anexo do mestre): a conferir, porque
  qualquer segredo da banca no servidor não pode ir junto. **Conferido (2026-12-09):** nada das trocas vai. As trocas
  pela wiki ficam no `api-trocas.js`, fora do `mesa.json`; a banca e as notas secretas dela ficam no Foundry (o C128).
  O `mesa.json` vai de propósito: só o mestre pede o rascunho (`api-netwire.js`, 403 para o jogador), e o contexto o
  marca como "só dele". Os defeitos das armas já ficavam fora pelo mesmo motivo (`defeitos.json`, o C71).
- **O `system.carregada` órfão:** o `levarItem` copia a arma carregada apontando para a munição da ficha de origem (o
  C120 conserta).
- **Duas tabelas de categoria de preço** que não batem (`regras.mjs:436`, `regras-quebra.mjs:33`) (o C119 junta).
- **A sombra da grade só diferencia "cabe" e "não cabe" pela cor:** falha para o daltônico. Vale um ciclo próprio.
- **A compra a 100% do CORE** deixa o saque mais lucrativo que o trabalho (`dados.mjs:259`; o guia de sessões já nota,
  `guia-de-sessoes.md:415`) (a decisão 10).

## 12. Os riscos

- **"Tudo ou nada" é compensação, não transação.** O Foundry não tem transação entre documentos; a compensação pode
  falhar no meio. Por isso o diário, a ordem criar → dinheiro → apagar e o teste com a falha provocada.
- **A corrida entre a conferência e a remoção** (o tiro no meio): a trava dos presos, a assinatura conferida de novo e
  o combate travado fecham quase toda a janela.
- **Dois mestres, ou o mestre que cai no meio:** um escritor só (o mestre ativo), o `execucao.por` e o diário.
- **O G4 com três navegadores** é mais lento e mais sujeito a instáveis (a ordem do socket, as notificações, a memória do
  terceiro Edge). Cada passo cria e apaga os atores dele; nenhuma falha nova entra nas instáveis sem cair no master.
- **A tela matar a interpretação:** o jogador clicando em vez de conversar com o NPC. Por isso não há "Negociar" que
  substitui a cena, e a proposta pronta do mestre é o caminho teatral.
- **A economia:** vender o saque a 100% enriquece o grupo; a revenda padrão e o dinheiro finito do NPC seguram.
