# Trocas: celular, acessibilidade, visual e textos (anexo da equipe de UX)

Base lida (origin/master, ciclo 244, só leitura): `grade-ui.mjs` e `grade.css` (C109–C112), `acessibilidade.mjs` (C150),
`popup.js` (o `toast` com `aria-live`, o `prompt` do "Dividir pilha"), `criador.js` (as abas dos lugares
`cc-grade-abas`, o "Dar de presente" do C118), `wiki.css` (a paleta 2077: `--y`, `--c`, `--r`, `--g`) e
`regras-coreografia.mjs` (o modo fotossensível do Foundry).

## 1. A ideia central: a tela da troca é a oferta, não as duas grades

Duas grades lado a lado não cabem em 375 px. Com a célula de 30 px do celular (`grade.css`), a mochila G (6×6) já ocupa
180 px, e cada célula fica abaixo dos 44 px de um alvo de toque. Por isso:

- **O centro da tela são as duas ofertas, em lista** ("Você dá" e "Você recebe"), com nome, ícone, quantidade e o lugar
  de onde sai. A lista lê bem no leitor de tela, cabe no celular e não depende de forma nem de posição.
- **O seu inventário abre numa gaveta de baixo** ("+ Pôr na oferta"), com as mesmas abas dos lugares da aba Inventário
  (Corpo, Bolsos e cinto, Mochila...) e os itens em lista, com a opção "Ver em grade".
- **Você não vê o inventário do outro jogador, só a oferta dele.** Com um NPC comerciante, você vê a vitrine que o
  mestre montou, não a ficha do NPC.
- **No Foundry, no computador,** cabem três colunas: a sua grade (o `ligarGrade` atual), as ofertas no meio e a vitrine
  do NPC (quando houver). Arrastar da grade para a oferta reaproveita o `receber` entre grades, que já existe. No
  celular, o Foundry usa o mesmo layout da wiki.

## 2. Wireframes do celular (375 px)

**A. O convite** (chega como aviso e no chat do Foundry):

```
┌───────────────────────────────────────┐
│ ◢ PROPOSTA DE TROCA                    │
│ Kira (Rogue) quer trocar com você.     │
│ Na mesa: Protocolo Morana              │
│                                        │
│ [ Recusar ]          [ Abrir a troca ] │
└───────────────────────────────────────┘
```

**B. A troca aberta** (as duas ofertas e a barra do polegar):

```
┌───────────────────────────────────────┐
│ ✕ Sair    TROCA COM KIRA      ⓘ Ajuda  │
├───────────────────────────────────────┤
│ VOCÊ DÁ                 ◇ ABERTA       │
│ ┌───────────────────────────────────┐ │
│ │[ic] Medicamento ×2   [−] 2 [+] [✕]│ │
│ │     da Mochila                     │ │
│ │[ic] Pistola média    [✕]           │ │
│ │     da Mão direita · equipada ⚠    │ │
│ └───────────────────────────────────┘ │
│ [ + Pôr na oferta ]  [ eb  0 ]        │
├───────────────────────────────────────┤
│ VOCÊ RECEBE             ◆ TRAVADA 🔒   │
│ ┌───────────────────────────────────┐ │
│ │[ic] Munição 9 mm ×30               │ │
│ │ 200 eb                             │ │
│ └───────────────────────────────────┘ │
│ ▲ Munição: 10 não cabem → Para organizar│
├───────────────────────────────────────┤
│ Kira travou. Falta você travar.        │
│ [ Travar minha oferta ]                │
└───────────────────────────────────────┘
```

**C. A gaveta "Pôr na oferta"** (cobre dois terços da tela; a oferta continua visível em cima):

```
┌───────────────────────────────────────┐
│ ...a troca, escurecida...              │
├═══════════════════════════════════════┤
│ PÔR NA OFERTA                 ✕ Fechar │
│ [Corpo][Bolsos][Mochila][Esconderijo]  │
│ [ Buscar item…        ]  [Ver grade]   │
│ [ic] Medicamento ×5          [ Pôr ]   │
│ [ic] Faca                    [ Pôr ]   │
│ [ic] Granada de fumaça ×2    [ Pôr ]   │
│ [ic] Implante (instalado)    —         │
│      Instalado não se troca.           │
└───────────────────────────────────────┘
```

**D. A quantidade** (só para pilhas; o campo fica no alto da gaveta, acima do teclado):

```
┌───────────────────────────────────────┐
│ QUANTOS MEDICAMENTOS?        (de 1 a 5)│
│   [ − ]      [  2  ]      [ + ]        │
│   [ 1 ]  [ Metade ]  [ Tudo (5) ]      │
│                                        │
│ [ Cancelar ]            [ Pôr 2 ]      │
│ ░░░░░░░░ teclado numérico ░░░░░░░░░░░ │
└───────────────────────────────────────┘
```

**E. Os dois travaram** (o botão final aparece só agora, no lugar do de travar):

```
├───────────────────────────────────────┤
│ ◆ VOCÊ TRAVOU  ·  ◆ KIRA TRAVOU        │
│ [ Destravar ]     [ Fechar negócio ▶ ] │
└───────────────────────────────────────┘
```

**F. O recibo:**

```
┌───────────────────────────────────────┐
│ ▣ NEGÓCIO FECHADO · 21:42              │
│ Você deu: Medicamento ×2, Pistola média│
│ Você recebeu: Munição 9 mm ×30, 200 eb │
│ 10 munições foram para Para organizar. │
│ [ Ver o inventário ]       [ Fechar ]  │
└───────────────────────────────────────┘
```

## 3. Celular: o polegar, o toque e o teclado virtual

- **Tocar para escolher é o caminho principal**, como na grade (o arraste de dedo erra muito em tela pequena, diz o
  próprio `grade-ui.mjs`). Arrastar fica para o mouse.
- **A barra de ação fica embaixo, fixa,** com alvos de 44×44 px no mínimo. O botão principal fica à direita (o polegar
  direito). "Sair" fica no alto, à esquerda, longe do polegar, e pergunta antes de sair.
- **"Fechar negócio" não aparece enquanto falta uma trava.** Não basta deixá-lo apagado: assim não há toque por engano
  que alguém tente várias vezes.
- **Quantidade sem precisar digitar:** os botões − e +, mais 1, Metade e Tudo (o mesmo `Math.ceil(total/2)` do "Dividir
  pilha"). O campo aceita digitar, com `inputmode="numeric"`. Hoje o "Dividir pilha" usa um `prompt` de texto: na troca,
  isso não serve.
- **O teclado virtual:** o campo fica no topo da gaveta, e a barra acompanha o `visualViewport` para não ficar embaixo
  do teclado. O eb usa a mesma gaveta, com +10, +100 e +1000.
- **Um aviso por vez acima da barra:** a frase do estado ("Kira travou. Falta você travar."), no lugar de um toast que
  some sozinho.

## 4. Acessibilidade

**O teclado, do começo ao fim.** A troca é um `dialog` modal (o mesmo do `popup.js`), com o foco preso dentro dela.
- A ordem: o título, "Você dá" (cada linha: −, quantidade, +, Tirar), "Pôr na oferta", eb, "Você recebe", a barra.
- Esc fecha a gaveta. Na troca, Esc pergunta "Sair da troca?", sem sair direto.
- Na gaveta, cada item é um botão; Enter põe 1 (ou abre a quantidade, se for pilha).
- No Foundry, na grade, Enter pega o item como hoje, e a tecla O põe o item na oferta (é preciso confirmar se a tecla
  não colide com algum atalho do Foundry). As linhas usam `[data-action]`, que o `acessibilidade.mjs` já trata.

**O foco:**
- Ao abrir a troca, o foco vai para o título.
- Depois de pôr um item, o foco volta para "Pôr na oferta".
- Ao tirar um item, o foco vai para a linha seguinte (ou para "Pôr na oferta", se a lista ficar vazia).
- **Uma mudança do outro lado nunca move o seu foco.**

**O leitor de tela.** Uma região `role="status"` própria da troca, dentro do diálogo. O `toast` da wiki fica fora do
modal e some em 4 s, então não serve.
- **Junte as mudanças do outro lado por 1,5 s e anuncie um resumo:** "Kira mudou a oferta: pôs 200 eb e tirou 1
  Medicamento. A sua trava saiu."
- `polite` para as mudanças. `assertive` só para "Kira saiu da troca" e "Negócio fechado".
- Cada lista tem um rótulo com a contagem ("Você recebe, 2 itens e 200 eb"), e cada trava tem um texto que se lê ("Kira:
  oferta travada").

**Sem tempo correndo:** não use a contagem regressiva no "Fechar negócio", comum nos jogos. Um tempo assim falha para
quem usa o leitor de tela ou a troca de teclas. O que protege contra o golpe é a trava (seção 5), não o relógio.

**A cor nunca é o único sinal.** Hoje a sombra da grade diz "cabe" e "não cabe" só pela cor: as duas são tracejadas, uma
verde (`#3ddc84`) e a outra vermelha (`#ff2a4a`). Na troca, cada estado tem forma e texto:

| Estado | Forma | Texto | Cor |
|---|---|---|---|
| Aberta | losango vazio ◇, borda tracejada | ABERTA | branco gelo |
| Travada | losango cheio ◆ e cadeado, borda dupla sólida | TRAVADA | amarelo `--y` (você) / ciano `--c` (o outro) |
| Mudou | barra lateral e "NOVO" na linha | NOVO | ciano |
| Não cabe | triângulo ▲ | "vai para Para organizar" | amarelo |
| Recusa | ✕ no quadrado | o motivo, por extenso | vermelho `--r` |

- O amarelo e o ciano (o eixo azul–amarelo) se distinguem nos daltonismos mais comuns. O verde e o vermelho, não. **Não
  use o verde para "aceito".**
- O mesmo vale para a grade de hoje: é uma recomendação para um ciclo próprio.

**O contraste:**
- O amarelo `#f8ef02` e o ciano `#00ffd2` sobre `#0b0d0f` passam folgados. O vermelho `#ff3158` passa para texto (cerca
  de 5:1).
- A linha `--l #3b4242` fica abaixo de 3:1. Pode desenhar a moldura, mas não a borda que diz o estado: essa usa `--mu`
  ou a cor do estado.
- O brilho (`text-shadow`, `box-shadow`) só vai no enfeite. Texto de 12 px com brilho fica borrado.

**O movimento:**
- Com `prefers-reduced-motion`, nada de deslizar nem de fazer o neon tremer: a gaveta aparece pronta.
- No Foundry, o modo fotossensível do core (já lido em `coreografia.mjs`) e o nível Reduzido também tiram o "glitch" do
  negócio fechado.
- O "glitch" do recibo é uma varredura única e lenta, sem piscar (nunca mais de 3 vezes por segundo).
- Na wiki, que não tem o modo fotossensível, vale o `prefers-reduced-motion`.

## 5. Como funciona, do lado de quem joga (para a equipe de mecânica conferir)

1. **Propor troca.** A troca abre para os dois, com as ofertas vazias.
2. **Cada um monta a oferta** com os itens e o eb.
3. **Travar oferta:** "é isso que eu dou".
4. **Mexer numa oferta solta as duas travas** e avisa: "Kira mudou a oferta. As travas saíram." Isso protege contra o
   golpe da troca de última hora.
5. **Com as duas travas, aparece "Fechar negócio".** Quem toca primeiro confirma pelo seu lado. A troca acontece quando
   os dois confirmam ("Esperando Kira fechar…"). Um toque de cada lado, sem temporizador.
6. **O recibo** vai para o chat do Foundry e para o histórico da ficha na wiki.

**Com um NPC,** o mestre responde por ele. A tela mostra "Mestre responde por Viktor" e "Esperando o mestre…" (o mestre
pode estar ocupado na cena). Com o NPC comerciante, a vitrine dele tem preço, e a oferta mostra o total: "Você paga 450
eb". A pechincha (rolar Comércio, Trading) fica para a equipe de mecânica.

## 6. A linguagem visual

- **O painel da troca é o do menu do 2077:**
  - o canto cortado (`--cut`);
  - o título em caixa alta, na fonte de dados (`--lbl`, Share Tech Mono);
  - o fundo `--p`;
  - o filete amarelo no seu lado e ciano no lado do outro.

  O lado de cada um tem sempre a mesma cor, na tela inteira.
- **Os ícones** são os do C49 (`icones/neon`): equipamento, arma, munição, droga, roupa, armadura, contêiner, cyberware,
  personagem. Falta um, "troca" (duas setas cruzadas), no mesmo traço.
- **Na linha de cada item,** o ícone fica à esquerda, o nome em texto normal (sem caixa alta, que lê pior) e a
  quantidade com ×, na fonte de dados.
- **O item equipado tem ⚠ e a palavra "equipada".** Dá-lo tira da mão, e em combate isso pode custar uma Ação (a
  mecânica decide).
- **A grade aparece só em "Ver grade"** e no Foundry de computador, com o mesmo `grade-ui` e o mesmo CSS, mais o rótulo
  "NA OFERTA" no item já posto. Um item posto não sai da grade antes do negócio fechar.

## 7. Os textos (microcopy)

**Glossário** (um nome por coisa, em todo lugar):

| Termo | Significa | Não use |
|---|---|---|
| **troca** | a conversa inteira, do convite ao recibo | "transação", "trade" |
| **oferta** | o que um lado põe | "proposta" para isso |
| **proposta de troca** | só o convite | — |
| **travar / destravar** | dizer "é isso" / voltar a mexer | "aceitar" (soa como o fim) |
| **fechar negócio** | o passo final, sem volta | "confirmar", "finalizar" |
| **negócio fechado** | o resultado e o recibo | — |
| **eb** | eurodólares, sempre "eb" depois do número | "€$", "créditos" |
| **Para organizar** | o lugar que já existe para o que não coube | "excedente" |

**Os botões:**
- Propor troca
- Abrir a troca
- Recusar
- Pôr na oferta
- Pôr 2
- Tirar
- Metade
- Tudo (5)
- Travar minha oferta
- Destravar
- Fechar negócio
- Sair da troca
- Ver o inventário

**Os estados:**
- "Kira travou. Falta você travar."
- "Você travou. Esperando Kira."
- "Esperando Kira fechar…"
- "Mestre responde por Viktor. Esperando o mestre…"
- "A mesa está fechada: a troca entra quando o mundo abrir." (o mesmo tom do selo da aba Inventário)

**Os avisos:**
- "Kira mudou a oferta. As travas saíram."
- "10 munições não cabem: vão para Para organizar."
- "A pistola está na sua mão: dar tira da mão."
- "Sair da troca? A oferta de vocês se perde." (os botões: "Sair" e "Continuar trocando")

**As recusas** (sempre o motivo e, se houver, o que fazer):
- "Cyberware instalado não se troca. Peça ao ripperdoc para tirar antes."
- "Você tem 120 eb. A oferta pede 200 eb."
- "Kira saiu da troca. Nada mudou de mão."
- "O mestre recusou a troca: [motivo do mestre]."
- "Esse item mudou na mesa enquanto vocês trocavam. Confira a oferta e trave de novo."
- "Em combate, a troca espera o fim da rodada." (só se a mecânica decidir assim)

**O recibo:** "Negócio fechado às 21:42. Você deu: … Você recebeu: …". No chat: "Rex e Kira fecharam negócio."

## 8. O essencial na primeira versão

1. As ofertas em lista, a gaveta com as abas dos lugares, as quantidades com − e +, e o eb.
2. As duas travas, que saem com qualquer mudança, e "Fechar negócio" dos dois lados, sem temporizador.
3. A região `status` com o resumo das mudanças, o foco preso e devolvido, e o teclado completo.
4. Os estados com forma, texto e cor (amarelo e ciano, nunca verde e vermelho), e o movimento reduzido e o fotossensível
   respeitados.
5. O aviso "vai para Para organizar" antes de fechar, e o recibo no chat e na ficha.
6. O NPC respondido pelo mestre, com a mesma tela.

**Depois:**
- arrastar entre a grade e a oferta no Foundry;
- "Ver grade" no celular;
- a vitrine do NPC comerciante com preço automático e pechincha;
- o ícone novo;
- corrigir a sombra da grade atual para o daltônico.
