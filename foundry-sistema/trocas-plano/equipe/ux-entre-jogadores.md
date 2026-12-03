# A troca entre jogadores: a experiência (equipe de UX)

Base lida: `origin/master` 74443134 (ciclo 244), em `C:/Users/kouar/wt-trocas`. Só o planejamento: nenhum código.

## 1. O que existe hoje e onde trava

- **Arrastar entre fichas** (`ficha-personagem.mjs`, `_onDropItem`; `inventario-grade.mjs`, `receberNaGrade`) chama o
  `levarItem` (`conteiner.mjs`), que exige `destino.isOwner`. **O jogador não é dono da ficha do colega**: hoje o arrasto
  para a ficha do outro jogador dá "sem permissão para pôr itens aqui". Na prática, "dar a pistola ao colega" só funciona
  pelo mestre, ou com um contêiner no meio. O "dar" simples não existe de verdade para o jogador.
- O caminho do jogador que precisa do mestre já tem padrão: o pedido pelo socket que o **mestre ativo** executa
  (`agarrao.mjs`, `instalacao-mod.mjs`, `souOMestreAtivo`). A troca entra nesse padrão: o mestre ativo é dono das duas
  fichas e executa tudo de uma vez, na `naFilaDoInventario([a, b])`, com o desfazer que o `transferirItem` já tem.
- O dinheiro já tem o extrato (`mudarComExtrato`), com a linha nos dois lados, como na compra do contêiner.
- O item que chega e não cabe já vai para "Para organizar" (a decisão 1 do inventário): a troca não inventa regra nova.
- A decisão 5 do inventário diz "dar só no Foundry". A troca pela wiki reabre essa decisão (seção 8).

## 2. Os dois fluxos

| | **Entregar** (dar) | **Trocar** |
|---|---|---|
| Para quê | A pistola para o colega, metade das balas, o medkit | "Te dou o deck e 200eb pela tua escopeta" |
| Lados | Um | Dois, cada um oferece |
| Aceite | Não (recomendado; seção 8) | Sim, dos dois |
| Janela | Nenhuma (só a quantidade, se for pilha) | A janela da troca |
| Cliques (PC) | 1 arrasto, ou 3 cliques pelo menu | 5 + um arrasto por item (seção 5) |

A regra de ouro: **entregar tem que ser tão rápido quanto passar o objeto na mesa física.** A troca existe para o caso em
que os dois querem garantia ("só te dou se você me der").

## 3. Entregar (o caso simples, o mais usado)

### 3.1 Como começa

1. **Arrastar o item da sua grade para o token do colega no mapa** (o mais natural no Foundry). O token se acende em
   verde ao passar por cima.
2. **Arrastar para a ficha do colega** aberta (o jogador já pode abrir como observador): hoje recusa; passa a entregar.
3. **O menu do item** (clique direito ou o "⋯" na grade): "Entregar a…" → a lista dos personagens dos jogadores (o
   conectado com um ponto verde, o mais próximo no mapa primeiro). Esse é o caminho do celular e do teclado.

Não entra pelo Painel Tático (ele mostra o seu personagem, não o dos outros).

### 3.2 O que acontece

```
 Pilha? ──não──► manda ao mestre ativo ──► executa ──► aviso aos dois + cartão no chat
   │                                          │
   sim                                        └─ falhou ──► o item fica com você, com o motivo
   ▼
 ┌─ Entregar a Kai ─────────────────────┐
 │ Munição de pistola  (você tem 30)    │
 │ [ 1 ] [ 10 ] [ metade ] [ tudo ]     │
 │ ◄━━━━━━━━━●━━━━━━━━━► 15             │
 │           [Cancelar]  [Entregar 15]  │   Enter = Entregar
 └──────────────────────────────────────┘
```

- **Quem entrega:** o item some da grade com um "enviando…" de meio segundo; depois o aviso "15 balas de pistola foram
  para Kai". Se falhou: o item volta ao lugar, e o aviso diz por quê ("Kai saiu da cena", "o mestre não está conectado").
- **Quem recebe:** o aviso "Vex te entregou uma Pistola Média" e, na grade, o item com a borda pulsando e o selo "novo"
  até ele mexer ou abrir a ficha. A grade do colega não abre sozinha (não interrompe quem está rolando).
- **Onde cai:** o primeiro lugar livre do **carregando** (cinto, bolsos, mochila, coldre, costas, pelo mesmo `arrumar`);
  a pilha soma numa pilha igual, se houver; senão, "Para organizar", com o selo da aba ("Para organizar · 1"). Nunca no
  corpo (equipado): quem recebe equipa (sacar custa Ação na mesa). A arma vai carregada como estava.
- **O cartão no chat** (público, curto): "Vex → Kai: Pistola Média". O mestre vê, e na cena de combate ele decide se
  passar o objeto custou a Ação. Ninguém precisa abrir nada.
- **Sem o mestre conectado:** a entrega espera ("aguardando o mestre") por 10 s e cancela com o aviso. Na sessão, o
  mestre está sempre lá.

## 4. Trocar (os dois lados)

### 4.1 Como começa e o convite

- **Começar:** o botão "Trocar" no menu do token do colega (clique direito no token → "Propor troca") ou no topo da aba
  Inventário ("Trocar com… ▾"). Só aparecem os personagens dos jogadores **conectados agora**; o ausente aparece cinza,
  com "Kai não está na mesa". No Foundry, a troca é síncrona.
- **O convite** (no canto, não um modal que rouba o foco):

```
┌─ TROCA ──────────────────────────────┐
│ Vex quer trocar com Kai.             │
│        [Recusar]  [Abrir a troca]    │
│ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬░░░░░  45 s     │
└──────────────────────────────────────┘
```

- Sem resposta em 60 s: expira, e quem convidou vê "Kai não respondeu". Recusar avisa só quem convidou, sem cartão no
  chat. Um convite por par por vez; um segundo convite enquanto o primeiro espera só traz a janela de volta para a frente.

### 4.2 A janela (PC)

```
┌─ Troca: Vex ⇄ Kai ─────────────────────────────────────────────── [×] ┐
│  VOCÊ OFERECE                         │  KAI OFERECE                    │
│ ┌───────────────────────────────────┐ │ ┌─────────────────────────────┐ │
│ │ ▣▣ Cyberdeck Básico               │ │ │ ▣▣▣▣ Escopeta Pesada        │ │
│ │ ▣  Munição de pistola  ×15  [✎][×]│ │ │ ▣    Granada de fumaça  ×2  │ │
│ │  solte aqui (ou toque no item)    │ │ │        ↑ mudou agora        │ │
│ └───────────────────────────────────┘ │ └─────────────────────────────┘ │
│  Eurodólares  [   200 ] eb (tem 850)  │  Eurodólares        0 eb        │
│  Para Kai: cabe na Mochila            │  Para você: ⚠ a Escopeta vai    │
│                                       │  para "Para organizar"          │
│  ○ Editando                           │  ● PRONTO                       │
├───────────────────────────────────────┴─────────────────────────────────┤
│  SEU INVENTÁRIO  [Bolsos][Cinto][Mochila][Costas]   (a grade, pequena)  │
│  ▣▣ ▣ ▣▣▣ ▣ ...                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│  [Cancelar a troca]                       [ Pronto ]   [ Confirmar ]    │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Pôr um item:** arrastar da grade de baixo (ou da ficha aberta) para "Você oferece"; ou tocar no item e tocar em
  "Oferecer". O item **não sai** da sua grade: fica apagado, com o selo "na troca". Nada se move antes da confirmação.
- **Pilhas:** ao pôr, a mesma escolha da entrega (1, 10, metade, tudo); o lápis muda depois.
- **O dinheiro:** um campo, com o saldo do lado; não deixa passar do saldo.
- **O que o outro vê em tempo real:** cada mudança aparece no lado dele em menos de 1 s, com o realce "mudou agora"
  por 3 s. Ele vê o nome, o ícone, a quantidade e o estado da arma (carregada, os mods instalados), nunca a nota do mestre.
- **Onde vai cair:** cada lado diz, para quem recebe, se cabe ("cabe na Mochila") ou se vai para "Para organizar". É só
  aviso: não impede (a decisão 1 do inventário).
- **Proibido de pôr**, com o motivo ao arrastar: o cyberware instalado, o item no corpo de um personagem em combate,
  o item de outro personagem seu.

### 4.3 A confirmação (dois passos, contra o "troca de última hora")

1. **Pronto:** trava o seu lado (fica só leitura, com o cadeado). Clicar de novo destrava.
2. **Confirmar:** só se acende quando os dois estão prontos, e **2 s depois** da última mudança (o botão mostra a
   contagem). Cada um confirma.
3. **Qualquer mudança desfaz os dois "Pronto" e os dois "Confirmar"**, dos dois lados, com o aviso "Kai mudou a oferta:
   confira de novo". Inclui a mudança de fora da janela: a bala gasta num tiro, a arma que o mestre tirou.
4. **Executar:** com as duas confirmações, o mestre ativo confere tudo de novo (o item existe, a quantidade, o
   dinheiro) e executa de uma vez. Ou tudo vai, ou nada vai.

### 4.4 Os estados

| Estado | O que cada um vê | Sai por |
|---|---|---|
| **Convidando** | "Esperando Kai…" e a contagem | aceitar, recusar, 60 s |
| **Editando** | os dois lados mudando | Pronto, Cancelar |
| **Um pronto** | o selo PRONTO do outro; o seu "Pronto" pisca de leve | o outro fica pronto; uma mudança |
| **Os dois prontos** | o "Confirmar" com a contagem de 2 s | Confirmar; uma mudança (volta a Editando) |
| **Confirmado por você** | "Esperando Kai confirmar" | o outro confirma; uma mudança |
| **Executando** | a janela travada, "Trocando…" | concluída ou falhou |
| **Concluída** | o recibo; a janela fecha em 5 s | — |
| **Cancelada** | "Kai cancelou a troca" (ou "você"); nada mudou | — |
| **Falhou** | "Nada foi trocado: a munição de Vex mudou (28 de 30)"; volta a Editando quando faz sentido | — |
| **Caiu** | um dos dois saiu do mundo, ou o mestre: "A troca foi cancelada: Kai desconectou" | — |

### 4.5 O recibo

- **Na janela:** "Trocado. Você recebeu: Escopeta Pesada (Para organizar), 2 Granadas de fumaça (Cinto). Você deu:
  Cyberdeck Básico, 15 balas, 200eb."
- **No chat:** o cartão "Troca: Vex ⇄ Kai", com os dois lados (público; o mestre pode ver quem trocou o quê).
- **No extrato:** "Troca com Kai: −200eb" e "Troca com Vex: +200eb".
- **Na grade:** os itens novos com o selo "novo".

### 4.6 No celular (o Foundry na tela estreita, e a wiki depois)

```
┌───────────────────────────┐
│ Troca: Vex ⇄ Kai      [×] │
│ [ Você ] [ Kai ● ] [Fim]  │  ← abas; ● = mudou
├───────────────────────────┤
│ VOCÊ OFERECE              │
│ ▣ Cyberdeck Básico    [×] │
│ ▣ Munição ×15      [✎][×] │
│ Eurodólares [ 200 ] eb    │
│ [+ Oferecer um item]      │ → abre a lista da sua grade,
├───────────────────────────┤   por lugar; tocar = pôr
│ ○ Editando                │
│ [ Pronto ]                │
└───────────────────────────┘
```

A aba "Fim" junta o que você dá e o que recebe, lado a lado, com o "Confirmar" grande no rodapé (o polegar alcança).
No celular não há arrastar: tocar e escolher, como a grade da wiki (a decisão do inventário, 3.3).

## 5. O passo a passo (os cliques, no PC)

**Entregar a pistola:** 1. arrastar a pistola para o token de Kai. **Fim: 1 gesto.** Pelo menu: clique direito, "Entregar
a…", "Kai": 3 cliques. Uma pilha: +1 ("tudo" ou Enter).

**Trocar o deck e 200eb pela escopeta:**

| # | Vex | Kai |
|---|---|---|
| 1 | clique direito no token de Kai | |
| 2 | "Propor troca" | |
| 3 | | "Abrir a troca" |
| 4 | arrasta o deck | arrasta a escopeta |
| 5 | digita 200 | |
| 6 | Pronto | Pronto |
| 7 | Confirmar | Confirmar |

Vex: 5 cliques e 1 arrasto; Kai: 3 cliques e 1 arrasto. Teclado: Tab percorre os lados, Enter põe e confirma, Esc fecha
(e pergunta se cancela a troca).

## 6. Mais de dois

Recomendo **não** na primeira versão. A troca de três é rara e confunde a confirmação ("quem dá o quê a quem"). Três
pessoas fazem duas trocas, e a divisão do saque já existe pelo contêiner (o "Pegar"). Fica para depois, se a mesa pedir.

## 7. A wiki entre as sessões

**Vale a pena, mas como segunda fase.** Entre as sessões é quando os jogadores combinam ("te passo as balas para a
próxima"), e quem está no celular está na wiki. Mas:

- **com o Foundry fechado, nada se aplica:** a wiki só guarda a proposta, como a fila do inventário (C111 a C113); quando
  o mundo abre, o mestre ativo executa, conferindo o `rev` de cada item;
- **a troca vira assíncrona:** uma **proposta** com os dois lados, que o outro aceita quando ler, sem tempo real;
- o item proposto fica **reservado** ("na troca") na grade projetada da wiki, para não ser proposto duas vezes.

O desenho na wiki:

```
Inventário · Vex                         Proposta para Kai (esperando)
┌────────────────────────────┐          ┌──────────────────────────────┐
│ ... a grade ...            │          │ Você dá: Cyberdeck, 200eb    │
│ [Entregar a…] [Propor troca]│         │ Você pede: Escopeta Pesada   │
└────────────────────────────┘          │ Kai ainda não respondeu.     │
                                        │ [Mudar]  [Retirar a proposta]│
                                        └──────────────────────────────┘
Kai recebe: o selo no menu (como o NetWire) e o cartão:
"Vex propõe: Cyberdeck + 200eb pela tua Escopeta Pesada.
 Entra na mesa quando o mundo abrir.   [Recusar] [Contraproposta] [Aceitar]"
```

- **Os estados a mais:** proposta, aceita (esperando a mesa), aplicada na mesa, recusada pela mesa (com o motivo: "a
  escopeta mudou na mesa"), retirada, expirada (sem resposta em 7 dias).
- **Aceitar = confirmar dos dois lados:** a proposta já é o "Pronto" de quem propõe; a contraproposta é uma proposta nova,
  e a antiga sai. Mudar a proposta desfaz o aceite.
- **Entregar pela wiki:** o mesmo, sem aceite; fica "pendente: entra quando a mesa abrir".
- **Com a mesa aberta e os dois conectados no Foundry,** a wiki mostra "Kai está na mesa: troque por lá" e não abre a
  proposta (uma troca por vez, num lugar só).

## 8. A primeira versão e o depois

**Essencial (V1, só no Foundry, durante a sessão):**

1. **Entregar** pelo token, pela ficha do colega e pelo menu do item, executado pelo mestre ativo (consertar o "sem
   permissão" de hoje); a quantidade da pilha; o lugar pelo `arrumar` ou "Para organizar"; o aviso e o selo "novo"; o
   cartão no chat.
2. **Trocar** entre dois jogadores conectados: o convite, a janela com os dois lados, os itens e os eurodólares, o
   tempo real, o Pronto e o Confirmar com o desfazer em qualquer mudança, o tudo-ou-nada, o recibo (chat, extrato, grade).
3. Os estados da tabela 4.4, inclusive a desconexão.

**Depois:**

- V2: a wiki entre as sessões (a proposta, o entregar pendente, a fila aplicada ao abrir o mundo), no celular.
- O histórico das trocas na ficha (por ora, o chat e o extrato bastam).
- A troca de três ou mais.
- Pedir no NetWire ("Kai, te mando a proposta") com o link para a proposta.
- A trava do mestre ("trocas só com a minha aprovação"), se a mesa abusar.

## 9. As dúvidas que só o usuário decide

1. **Entregar precisa do aceite de quem recebe?** Recomendo que não (como passar o objeto na mão; o cartão no chat
   registra). Com aceite, fica mais seguro e mais lento.
2. **O mestre aprova as trocas?** Recomendo que não: só vê o cartão no chat. Uma opção do mundo, desligada, para quem quiser.
3. **Em combate:** entregar e trocar ficam livres, e o mestre julga a Ação pelo cartão? Ou a troca (a janela) fica
   travada em combate e só o entregar vale? Recomendo a segunda.
4. **A wiki entre as sessões (a V2):** reabre a decisão 5 do inventário ("dar só no Foundry"). Vale fazer?
5. **O cartão da troca é público ou só para os dois e o mestre?** Recomendo público, curto (a mesa vê o que circula); o
   segredo entre personagens fica para o "sussurro".
6. **Trocar com o personagem do jogador ausente** (o mestre fazendo por ele): vale? Recomendo que não; o mestre já arrasta
   como dono.
