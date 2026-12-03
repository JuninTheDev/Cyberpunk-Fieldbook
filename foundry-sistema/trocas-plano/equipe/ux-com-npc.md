# Trocas: o jogador com o NPC (anexo da equipe de UX)

Equipe de UX, o lado do jogador no comércio com NPCs. Só planejamento. Lido no `wt-trocas` (origin/master, ciclo 244).
Uso os nomes do anexo do mestre (`ux-mestre.md`): a **banca** é a configuração de negócio do NPC (o estoque é um
contêiner-loja ligado a ele) e o **Balcão** é a fila do mestre na barra lateral. A janela do jogador se chama
**Negociar com <NPC>**.

## 0. O que existe e o que falta

- **O contêiner-loja do Foundry** (`conteiner.mjs`, `ficha-conteiner.mjs`) já compra e vende um item por vez: o preço
  (`custoDaCompra`), a oferta pela porcentagem do tipo até o dinheiro da loja (`ofertaDaLoja`), o estoque infinito, o
  extrato dos dois lados e a fila do C57 contra o saldo negativo. Falta: o rosto do NPC, a **cesta** (vários itens de
  uma vez), dar um item como pagamento, a pechincha e o mestre no meio.
- **A loja da wiki** (`loja-catalogo.js`, os pedidos de `api-personagens.js`) é o catálogo geral entre as sessões: o
  jogador pede, o mestre aprova, o Foundry entrega (`wiki-pedidos.mjs`). A vitrine do Night Market (`loja-vitrine.js`)
  já libera itens até uma data. Ela não tem NPC nem venda.
- **As regras da wiki:** a pechincha é um teste enfrentado de COOL + Negociação (Trading) + Operator + 1d10, e "Pechinchar
  é do Fixer" (`system-catalog.js:14`, `system-rules.js:687`). "Só o Fixer paga menos que o preço de mercado." Sem Fixer
  nem Night Market, só se compra até Premium (100eb). A wiki não tem regra para o preço de revenda nem para o item
  roubado: as duas coisas viram dúvida para o usuário (seção 7).

## 1. O princípio

**A janela ajuda a cena e não fala pelo NPC.** O mestre interpreta, a tela faz a conta e move os itens. Na prática:

1. A janela mostra o **retrato e uma fala** do NPC no topo, não uma planilha.
2. Toda banca tem um de dois jeitos, que o mestre escolhe (o "Atende sozinho" do anexo do mestre):
   - **Balcão aberto** (o armeiro da esquina, a barraca do Night Market): pelo preço da tabela, fecha sozinho.
   - **Com o mestre** (o fixer, o ripperdoc, o informante): o jogador monta e **propõe**, e o mestre fecha.
3. **Fora da tabela sempre passa pelo mestre:** a pechincha, o item dado como pagamento acima do valor de tabela, o pedido
   sem item ("o endereço do Kowalski"). Isso resolve a tensão com o anexo da jogabilidade: a cena teatral continua
   começando na conversa, e a janela só registra o que a mesa decidiu.

## 2. Como o jogador encontra o NPC que negocia

| Onde | Como | Versão |
|---|---|---|
| **O token na cena** | Com a banca ligada, o token mostra um selo pequeno de "negocia" ao passar o mouse; o duplo clique (ou o botão do HUD) abre **Negociar**. Sem banca, nada muda. | v1 |
| **O mestre chama** | No Balcão, "Chamar para negociar" abre a janela nos jogadores escolhidos, como mostrar um handout. É o jeito teatral: depois da conversa, a tela aparece. | v1 |
| **Ficha do personagem** | Um botão "Negociar (2)" no topo lista as bancas abertas **nesta cena**. Serve no mapa cheio, no tablet e para quem não acha o token. | v1 |
| **A wiki** | A vitrine do Night Market vira a vitrine de qualquer banca que o mestre publicar ("Wakako, até sábado"), com o pedido que já existe. | v2 |
| **O NetWire** | Na conversa direta com o NPC (`netwire.js`, canal `direto`), o mestre manda o cartão "Ver o estoque" que abre a vitrine dele na wiki. | v2 |

O contêiner-loja solto (sem NPC) continua abrindo a mesma janela, sem retrato: é a "máquina de venda".

## 3. A janela no PC (Foundry)

```
┌ Negociar com Wakako Okada · Fixer, Japantown ─────────────────── [x] ┐
│ [retrato]  "Não faço fiado, choom."            Com o mestre  ·  Neutra │
├─────────────────────────────────┬──────────────────────────────────────┤
│ ESTOQUE DE WAKAKO    [buscar…]  │ O NEGÓCIO                             │
│ Armas                           │ VOCÊ LEVA                             │
│  Militech M-76e       500eb [+] │  1× Militech M-76e          500eb [−] │
│  Balas básicas ×50    100eb [+] │  50× Balas básicas          100eb [−] │
│ Cyberware                       │                                       │
│  Kiroshi Optics       500eb [+] │ VOCÊ DÁ  (arraste da sua ficha)       │
│  Sandevistan     [precisa de Fixer]│  Faca de combate    vale 25eb [−]  │
│ Wakako quer (troca)             │  Pedido sem item: [______________]    │
│  * dados da Arasaka             │ ───────────────────────────────────── │
│                                 │ Tabela: 600eb  ·  você dá: 25eb       │
│ SEUS ITENS · Wren · 1.240eb     │ VOCÊ PAGA 575eb · fica com 665eb      │
│  Faca de combate    [dar →]     │ Cabe: 2 na mochila, 0 em "Para organizar"│
│  Pistola pesada     [dar →]     │                                       │
│  Drogas: Wakako não compra      │ [Regatear]   [Limpar]   [ Propor ▶ ]  │
└─────────────────────────────────┴──────────────────────────────────────┘
```

- **A esquerda é a prateleira, a direita é a cesta.** O `+` põe na cesta, e o arrastar também funciona. Os seus itens
  ficam embaixo, com "dar →". O que o NPC não compra aparece apagado, com o motivo escrito ("Wakako não compra drogas"):
  o jogador não descobre só depois de arrastar.
- **O valor de um item dado** é a oferta da banca (a porcentagem do tipo, até o dinheiro do NPC), a mesma conta do
  `ofertaDaLoja`. O item da lista "quer" fica sem valor: quem dá o valor é o mestre.
- **A diferença** aparece numa frase só, sem sinal negativo: "VOCÊ PAGA 575eb" ou "WAKAKO TE PAGA 120eb". Embaixo, o
  saldo depois do negócio. Sem dinheiro, a frase fica vermelha e o botão diz "Faltam 80eb".
- **Onde cai o que você leva** (a grade do C109 ao C113): "Cabe na mochila" ou "vai para Para organizar". Nada some.
- **O botão principal** muda com o jeito da banca: "Fechar negócio" (balcão aberto, pela tabela) ou "Propor" (com o
  mestre, ou com qualquer coisa fora da tabela). O jogador sabe antes de clicar se vai esperar alguém.
- **A categoria de preço:** o item acima do que o personagem alcança mostra "precisa de Fixer". Na v1 é só o aviso: o
  mestre abastece a banca, então ele já controla o que aparece.

## 4. No celular

O Foundry no celular é fraco, mas a janela precisa caber em 375 px (tablet, PC pequeno) e a vitrine da wiki da v2 usa
o mesmo desenho:

```
┌─────────────────────────────┐
│ ◀  Wakako · Fixer   [retr.] │
│ "Não faço fiado, choom."    │
│ [Estoque] [Negócio 3] [Seus]│
├─────────────────────────────┤
│ Armas                       │
│ Militech M-76e   500eb  [+] │
│ Balas ×50        100eb  [+] │
│ Cyberware                   │
│ Kiroshi Optics   500eb  [+] │
│ ...                         │
├─────────────────────────────┤  ← barra fixa
│ Você paga 575eb · fica 665  │
│ [Regatear]       [Propor ▶] │
└─────────────────────────────┘
```

- Três abas no lugar das duas colunas; o número da aba "Negócio" conta os itens da cesta.
- Sem arrastar: no celular, o "+" e o "dar" são os únicos gestos. Alvos de toque de 44 px.
- A barra de baixo fica sempre visível: o jogador nunca perde a diferença de vista.

## 5. Os fluxos, com os cliques

| Fluxo | Jogador | Mestre | Hoje |
|---|---|---|---|
| **Comprar 1 item, balcão aberto** | duplo clique no token, `+`, Fechar negócio: **3** | 0 (uma linha no registro) | 3 a 4 (abrir, escolher com quem trocar, Comprar, confirmar) |
| **Comprar 3 itens** | 1 + 3 + 1 = **5** | 0 | 9 a 12 (um por vez) |
| **Vender 1 item, balcão aberto** | abrir, "dar →", Fechar negócio: **3** | 0 | 2 (arrastar e confirmar) |
| **Comprar com o mestre** | abrir, `+`, Propor: **3**, e espera | Aceitar no Balcão: **1** | não existe |
| **Regatear** | Regatear, Rolar: **+2**, e espera | aceitar ou escolher o desconto: **1 a 2** | à mão, no chat |
| **Trocar item por informação** | abrir, dar o item, escrever o pedido, Propor: **4** | Aceitar com a fala: **1 a 2** | à mão |
| **Contraproposta** | Aceitar a contraproposta: **1** | Contra: **2** | não existe |

**O regatear, passo a passo:**

1. O jogador monta a cesta e toca **Regatear**. Abre a rolagem que já existe (`janela-rolagem.mjs`), com COOL +
   Negociação + 1d10 (+ Operator, se for Fixer). Nada de rolagem escondida: o dado aparece no chat, como qualquer teste.
2. A proposta vai para o Balcão com o resultado ("Wren 17"). Quem rola o NPC é o mestre, no cartão (a Negociação do
   ator, ou um número que ele digita).
3. O mestre escolhe: os botões prontos (−10%, −20%, o preço da tabela) ou um preço livre, e uma fala opcional.
4. O jogador vê a contraproposta na própria janela, com o preço riscado e o novo: **Aceitar** ou **Desistir**.
5. **Uma pechincha por negócio.** Mudou a cesta depois de pechinchar, o preço volta à tabela e o botão avisa antes.

Numa banca com o balcão aberto, o Regatear existe e diz "chama o mestre": o negócio deixa de fechar sozinho e vira
proposta. Sem esse aviso, o jogador acharia que o desconto é automático.

## 6. Os estados (o que o jogador vê)

| Estado | Na janela | O que pode fazer |
|---|---|---|
| **Montando** | a cesta e a diferença ao vivo | mudar tudo |
| **Proposta enviada** | "Wakako está pensando…" no topo, a cesta travada | Cancelar |
| **Contraproposta** | o preço antigo riscado, o novo, a fala do NPC | Aceitar, Desistir |
| **Fechado** | "Negócio fechado", a lista do que entrou e saiu e o link do extrato | Fechar, Negociar de novo |
| **Recusado** | a fala do NPC ("Volta com mais grana"), e a cesta continua montada | mudar e propor de novo |
| **Não deu** | o motivo em uma frase ("O estoque mudou: só sobrou 1 caixa de balas"), e nada se moveu | conferir e propor de novo |
| **Banca fechada** | "Wakako fechou o balcão" (o mestre desligou, ou o NPC saiu da cena) | só olhar |

- **Tudo ou nada:** o negócio com vários itens ou entra inteiro ou não entra (o mesmo cuidado de rollback do
  `transferirItem`, agora para a cesta toda). A conta é refeita na hora de fechar, dentro da fila do inventário: o preço
  que o jogador viu é o que pagou, ou o negócio para com o motivo.
- **Dois jogadores na mesma banca:** cada um com a sua cesta, sem reserva. Quem fecha primeiro leva; o outro cai em
  "Não deu" com o motivo. O mestre não arbitra fila.
- **O registro:** cada negócio vira uma linha no extrato dos dois lados ("Negócio com Wakako: M-76e, 50 balas; deu a
  Faca de combate"), como os de hoje.

## 7. O vender

- **Quanto o NPC paga:** a porcentagem por tipo que o contêiner-loja já tem ("Configurar a loja", padrão do CORE 100%).
  100% é generoso demais para revenda: recomendo que os modelos de banca tragam a sua (os números são da equipe de
  mecânica e do usuário). O jogador sempre vê o valor **antes** de dar: "vale 25eb (50% da tabela)".
- **O que ele aceita:** os tipos marcados na banca, e a lista "quer" (o item de troca, sem preço). O resto aparece apagado
  com o motivo.
- **O dinheiro do NPC acaba:** já é assim no CORE (a oferta vai até o caixa dele). A janela diz "Wakako só tem 300eb" em
  vez de pagar menos calado.
- **O item roubado (v2):** uma marca "quente" no item, que o mestre põe (à mão, ou sozinha no que sai de um saque
  marcado). A banca legal recusa ("Isso tem dono, choom"), e o receptador aceita pela porcentagem de quente. Na v1, quem
  decide é o mestre: o item quente simplesmente não tem marca, e ele recusa a proposta na cena.
- **Cyberware instalado não sai, e a arma vai descarregada:** como hoje (`venderParaALoja`), e a janela diz isso na
  linha do item, não depois.

## 8. Reaproveitar ou unificar

**A recomendação: unificar no Foundry e manter a wiki separada na v1.**

- **O contêiner-loja é o estoque da banca.** Mesmas contas, mesma fila, mesmo extrato. O que entra nele: o NPC dono (o
  retrato, a Negociação para a rolagem, a Atitude), o jeito (aberto ou com o mestre), os tipos que aceita, a lista "quer"
  e a porcentagem de quente. A janela **Negociar** substitui o Comprar e o Vender da ficha do contêiner **para o
  jogador**. O mestre continua configurando pela ficha do contêiner (ou pela banca, no anexo dele).
- **A loja da wiki continua o catálogo geral** ("pedir pela rede, entre as sessões"), com a aprovação de hoje. Na v2, a
  ponte: o pedido da wiki ganha o campo "de quem" (a banca), a vitrine do Night Market vira a vitrine de qualquer banca, e
  a entrega e o extrato são os de hoje (`entregarPedidos`).
- **Vender pela wiki fica para depois:** tirar um item da ficha pela wiki é o que o plano do inventário deixou de fora
  ("O que a wiki não faz: apagar, dar"). Precisaria da fila do C113 e de uma regra para o item que já não está lá.

## 9. A primeira versão e o depois

**Essencial (v1, só no Foundry):**

1. A janela **Negociar** sobre o contêiner-loja: a prateleira, a cesta, os seus itens, a diferença numa frase, o saldo
   depois e onde cai o item. Tudo ou nada na cesta.
2. Os dois jeitos da banca (aberto e com o mestre) e o botão que diz qual é.
3. Propor, Aceitar, Contraproposta (os botões prontos) e Recusar com a fala, ligados ao Balcão do mestre.
4. Regatear com a rolagem que já existe, uma vez por negócio, e o mestre escolhendo o desconto.
5. Dar item como pagamento pela porcentagem, e a linha livre "pedido sem item" (o informante).
6. Achar o NPC: o token com selo, o "Chamar para negociar" do mestre e o "Negociar (n)" na ficha.
7. Os estados da seção 6, os motivos em uma frase e a janela que cabe em 375 px.

**Depois (v2 e além):**

- A vitrine da banca na wiki e o cartão "Ver o estoque" no NetWire.
- O item quente e o receptador.
- O "precisa de Fixer" que trava (hoje só avisa), pelo Rank de Operator.
- Vender e trocar com NPC pela wiki entre as sessões.
- O estoque que repõe sozinho (o Night Market que some no fim do dia).
- O fiado e a dívida com o NPC.

## 10. As dúvidas que só o usuário decide

1. **Quem pechincha:** só o Fixer, como a wiki diz, ou qualquer um com Negociação (talvez só na venda)? E o efeito de
   ganhar: um desconto fixo (−10%) ou o mestre decide sempre?
2. **A porcentagem de revenda** por tipo de NPC: os 100% do CORE, ou uma regra da casa (por exemplo, loja 50%, fixer 60%,
   receptador 30%)?
3. **O padrão das bancas:** o mestre quer aprovar todo negócio com NPC durante a sessão, ou deixar o balcão aberto no
   armeiro e no Night Market?
4. **O item roubado** existe na mesa (a marca "quente" e o receptador), ou fica na cena?
5. **O dinheiro do NPC:** finito, como no CORE (a oferta para no caixa dele), ou infinito para simplificar?
6. **Negociar entre as sessões pela wiki** (a vitrine da banca) entra no plano, ou o comércio com NPC é só na mesa?
