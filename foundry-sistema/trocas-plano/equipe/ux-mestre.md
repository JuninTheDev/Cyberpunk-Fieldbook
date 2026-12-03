# Trocas: a experiência do mestre (anexo de UX)

Equipe de UX, lado do mestre. Planejamento só; nada de código. Lido no `wt-trocas` (origin/master, ciclo 244).

## O princípio: o mestre só vê a exceção

O mestre interpreta todos os NPCs e corre a cena. Cada janela ou aviso a mais compete com a narração. Então:

1. **O que segue a tabela anda sozinho.** Comprar pelo preço do NPC não passa pelo mestre (como o contêiner-loja já faz).
   Só chega a ele o que pede uma decisão: a pechincha, o escambo, o favor, o item de trama.
2. **Um lugar só no Foundry: o Balcão.** Uma aba pequena na barra lateral (ao lado do chat) com a fila, o registro e as
   chaves. Nada de janela que abre sozinha no meio da cena.
3. **O aviso é um número, não um pop-up.** "Balcão · 2" na aba, um toque de som curto (desligável). A cena não para.
4. **Reaproveitar o que existe:** o contêiner-loja (preço, porcentagem de compra, estoque infinito, extrato dos dois
   lados, a fila do C57), a Atitude da base da campanha (`campanha-base.js`: Hostil, Desconfiada, Neutra, Amigável,
   Aliada), o Dar do C118 e o extrato que já desfaz uma linha.

## 1. Transformar um NPC em negociante

**Onde:** na ficha do NPC (personagem ou capanga) do Foundry, botão **Negócio** no cabeçalho; e no HUD do token, um
ícone de cifrão. Vale para o ator do mundo e para o token solto do capanga.

**O que é por dentro (proposta para a arquitetura):** o NPC ganha uma "banca" (as configurações do negócio) e continua
sendo ele: a ficha, o token, a Atitude. A banca usa a mesma lógica de preço do contêiner-loja; o estoque é um contêiner
ligado ao NPC (o mestre não vê isso, vê "o estoque do Viktor"). Assim o NPC pode morrer, ser roubado e saqueado sem
duplicar nada.

**Os modelos** fazem o trabalho pesado. Cada um preenche o estoque pelo catálogo da wiki (por categoria e qualidade) e
as porcentagens:

| Modelo | Vende | Compra | Aceita |
|---|---|---|---|
| Fixer | de tudo, pouco de cada | quase nada | eb, favor |
| Ripperdoc | cyberware, drogas médicas | cyberware usado (barato) | eb |
| Receptador | o que tiver | tudo, a 30–50% | eb, escambo |
| Armeiro de rua | armas, munição, mods | armas | eb, escambo |
| Gangue / nômade | pouco | o que for útil | escambo, favor |
| Vazio | o que o mestre arrastar | a configurar | a configurar |

```
┌─ Negócio: Viktor Vektor ─────────────────────────────── [x] ┐
│ Modelo  [Ripperdoc ▾]   [Gerar o estoque]  (refaz e avisa)   │
│ Atitude com o grupo  Hostil · Desconf. · [Neutra] · Amig. · Aliada │
│   (lida da base da campanha; mudar aqui muda lá)             │
│ Aceita   [x] eb   [x] escambo   [ ] fiado   [ ] favor        │
│ Atende sozinho  [x] compra e venda pela tabela               │
│                 [ ] tudo (pechincha cai na fila)             │
│ Estoque (arraste do navegador, da ficha ou do compêndio)     │
│  Pistola pesada  x2   100 eb   [∞] [–]                       │
│  Biomonitor      x1   100 eb        [–]                      │
│  [+ do catálogo da wiki]                                     │
│ Notas do mestre: "deve um favor ao Ravi"                     │
│                       [Fechar o negócio]   [Pronto]          │
└──────────────────────────────────────────────────────────────┘
```

**Cliques:** antes da sessão, 3 (Negócio, modelo, Pronto). No meio da cena, com um NPC improvisado: 3 também (HUD do
token, cifrão, Pronto com o modelo Receptador, o padrão). Ligar e desligar a banca de um NPC já pronto: 1 (o cifrão do
HUD acende e apaga; desligada, o jogador não vê o botão de negociar).

**A Atitude** muda o preço por uma tabela fixa (os números são da equipe de mecânicas: algo como Hostil não negocia,
Desconfiada +20%, Neutra 0, Amigável −10%, Aliada −20%). Ela já existe na base da campanha e no cartão do NPC; o Balcão
só a lê e escreve. Um NPC da base (o elenco do `base-da-campanha.md`) ligado ao ator do Foundry traz a Atitude sozinho;
um capanga do livro (`mestre-npcs.js`) começa Neutra.

**Na wiki (fase 2):** o cartão da pessoa na base ganha o campo "Negocia: Ripperdoc". Na próxima importação o Foundry
cria a banca pelo modelo. Não é essencial na v1: o mestre prepara no Foundry.

## 2. Atender os pedidos dos jogadores

O jogador abre a troca com o NPC (o botão Negociar, perto do token) e monta a proposta: o que quer e o que oferece.

**Três caminhos, do mais comum ao mais raro:**

1. **Pela tabela** (paga o preço, com a Atitude): fecha sozinho, como a loja de hoje. O mestre vê só a linha no registro
   e, se quiser, um cartão curto no chat ("Ravi comprou um Biomonitor de Viktor, 100 eb").
2. **Fora da tabela** (pechincha, escambo, fiado, favor): vai para a fila do Balcão.
3. **Item de trama** (o mestre marcou o item "não sai sem mim"): sempre vai para a fila, mesmo pela tabela.

```
┌ Balcão ─────────────────── Trocas: [Livres ▾] ┐
│ Fila (2)   Registro   Bancas                   │
│ ┌────────────────────────────────────────────┐ │
│ │ Ravi → Viktor (Neutra)            há 20 s  │ │
│ │ Quer:     Pistola pesada (100 eb)          │ │
│ │ Oferece:  70 eb + Faca (tabela 20 eb)      │ │
│ │ Diferença: −10 eb  ▮▮▮▮▮▮▮▮▯ 90%          │ │
│ │ Pechincha: Negociação 15 vs 13 ✔           │ │
│ │ [Aceitar]  [Contra ▾]  [Recusar ▾]         │ │
│ └────────────────────────────────────────────┘ │
│ ┌ Mika → Ravi (entre jogadores)  aviso: >500eb │
│ │ Cyberdeck Raven ↔ 600 eb   [Ok] [Desfazer] │ │
│ └────────────────────────────────────────────┘ │
└────────────────────────────────────────────────┘
```

- **Aceitar:** 1 toque. A entrega é a mesma do contêiner (a fila do inventário, o extrato dos dois, a grade).
- **Contra:** 2 toques. O menu tem as contrapropostas prontas: "o preço da tabela", "+10%", "+ um favor", "sem a faca".
  "Outra…" abre a janela da troca do lado do NPC, com a proposta já montada, para mexer à mão (3 a 5 toques).
- **Recusar:** 1 toque (sem frase) ou 2 (com uma frase pronta que vai ao jogador: "Volta com mais grana", "Isso eu não
  vendo", "Não negocio com você"). A frase é do NPC; o mestre pode falar a cena e só tocar.
- **A barra da diferença** responde à pergunta do mestre ("é um bom negócio para o NPC?") sem conta de cabeça: verde a
  partir de 100%, amarelo de 80% a 99%, vermelho abaixo.
- **A pechincha** é rolada pelo jogador antes de mandar (a regra é da equipe de mecânicas); o cartão mostra o resultado
  para o mestre decidir, e não decide sozinho.

**A janela da troca, do lado do NPC** (quando o mestre quer negociar na hora, falando com o jogador):

```
┌ Troca: Viktor ⇄ Ravi ─────────────────────────────────────┐
│ VIKTOR (Neutra)               │ RAVI                       │
│  Pistola pesada   100 eb      │  Faca          20 eb       │
│                               │  70 eb                     │
│  [arraste do estoque]         │  [o jogador arrasta]       │
│ Valor: 100 eb                 │ Valor: 90 eb               │
│ ────────────────────────────────────────────────────────── │
│ [ ] Viktor aceita             │ [x] Ravi aceita            │
│ Mudou algo? Os dois "aceita" desmarcam.                    │
│                [Fechar a troca]  [Cancelar]                │
└────────────────────────────────────────────────────────────┘
```

É a janela de duas colunas que todo jogo usa; o jogador vê a mesma, ao vivo. Qualquer mudança desmarca os dois
"aceita" (impede a troca na última hora).

## 3. As trocas entre os jogadores

**Recomendação:** livres, sem aprovação. Os dois montam a janela acima e os dois aceitam. O mestre não recebe aviso; vê a
linha no Registro.

**Exceções que viram aviso no Balcão** (com Ok e Desfazer, sem bloquear): acima de um valor (o padrão: 500 eb), o item
de trama e o cyberware. O mestre escolhe as exceções uma vez, nas chaves do Balcão.

**Desfazer** (no aviso ou em qualquer linha do Registro): 2 toques (Desfazer, confirmar). Devolve os itens e os eb aos
donos de antes, com a linha "Troca desfeita pelo mestre" no extrato dos dois (o extrato já sabe desfazer uma linha). Se
um item não existe mais (a munição gasta, o item vendido), a confirmação diz o que falta e oferece devolver o resto.

## 4. O registro

Cada troca fechada vira uma linha. Ela guarda: quando (a hora real e o número da sessão), a cena, quem deu e quem
recebeu, os itens (o nome e a quantidade), os eb, o jeito (tabela, pechincha, escambo, fiado, favor, presente, entre
jogadores), quem aprovou (o mestre, sozinho pela tabela) e uma nota do mestre.

```
┌ Balcão › Registro ── [Sessão 7 ▾] [Quem ▾] [Jeito ▾] ┐
│ 21:40  Ravi ← Viktor   Pistola pesada   −70eb +Faca  │
│        pechincha · aprovada · "Viktor ficou devendo" │
│ 21:52  Mika ⇄ Ravi     Cyberdeck ↔ 600 eb    [Desf.] │
│ 22:05  Ravi ← Viktor   FIADO 300 eb   aberto  [Quitar]│
└──────────────────────────────────────────────────────┘
```

- **No Foundry:** o Balcão › Registro, com os filtros pela sessão, pela pessoa e pelo jeito.
- **Na wiki:** a página do personagem ganha "Trocas" (o jogador vê as dele; o mestre vê todas), e o cartão do NPC na
  base ganha "Negócios com o grupo" (só o mestre). Assim a continuidade sobrevive ao fim do mundo do Foundry.
- **Entre as campanhas:** o NPC é do universo, então o registro dele é por NPC, com a campanha em cada linha. O mestre vê
  tudo; o jogador de uma campanha nunca vê a linha de outra (o mesmo isolamento de hoje).
- **O que fica em aberto** (o fiado e o favor devido) aparece no topo do Registro e no cartão do NPC até alguém quitar. É
  o gancho de roteiro de graça: o Fechar sessão pode ler as pendências para o diário.

## 5. O controle

Uma chave só, no topo do Balcão, com três posições:

- **Livres:** como acima.
- **Só com o mestre:** tudo vai para a fila, até a compra pela tabela (para a cena tensa de negociação).
- **Travadas:** ninguém troca; o jogador vê "As trocas estão fechadas agora".

**Automático, sem o mestre pensar:** o combate ativo trava as trocas com os NPCs e entre os jogadores (e destrava ao
acabar). A cena pode ser marcada "Sem comércio" (uma caixa na configuração da cena), para o esconderijo da gangue.

**Sem o mestre conectado:** a banca com "Atende sozinho" continua vendendo pela tabela; o que é fora da tabela espera na
fila até o mestre voltar, e o jogador vê "Viktor vai pensar". Ponto para a arquitetura: no Foundry, um jogador não muda
a ficha de outro sem um mestre ativo (o contêiner-loja só funciona porque todos são donos dele). A troca entre jogadores
sem mestre precisa de outro caminho: proposta gravada na wiki e entregue pelo mestre ativo quando ele entrar, como os
pedidos da loja de hoje (`wiki-pedidos.mjs`).

## 6. Os cliques do que o mestre faz mais

| Ação | Toques |
|---|---|
| Ver se tem pedido | 0 (o número na aba) |
| Aceitar uma proposta | 1 |
| Recusar (sem frase / com frase pronta) | 1 / 2 |
| Contrapropor (pronta / à mão) | 2 / 3–5 |
| Ligar ou desligar a banca de um NPC pronto | 1 (HUD) |
| Criar um NPC negociante (com modelo) | 3 |
| Mudar a Atitude no meio da cena | 2 (cifrão, o nível) |
| Travar tudo | 2 (a chave, Travadas) |
| Desfazer uma troca | 2 |
| Achar o que o grupo deve a um NPC | 2 (Registro, o filtro) |

## 7. A primeira versão

**Essencial (v1, só no Foundry):**
- a banca no NPC com 3 modelos (Fixer, Ripperdoc, Receptador) e o Vazio; a Atitude com o efeito no preço;
- o "Atende sozinho" pela tabela (reusa a compra e a venda do contêiner-loja);
- a janela de duas colunas (NPC e entre jogadores), com o "aceita" que desmarca;
- o Balcão: a fila com Aceitar, Contra pronta e Recusar; a chave Livres/Só com o mestre/Travadas; a trava do combate;
- o Registro no Foundry, com o Desfazer;
- o extrato dos dois lados (já existe).

**Depois (v2):** o registro na wiki e no cartão do NPC; a Atitude sincronizada com a base; o fiado e o favor com o
"aberto"; a troca entre jogadores sem mestre pela wiki; a frase da recusa escrita pelo mestre; os outros modelos; o
campo "Negocia" na base gerando a banca na importação; o som do aviso.

**Fora (por ora):** o roubo e o furto pela janela da troca (fica com o saque e o mestre), o leilão entre jogadores, o
preço que varia pelo bairro.

## 8. As dúvidas que só o usuário decide

1. **As trocas entre os jogadores:** livres com o registro (a recomendação) ou cada uma passa por você?
2. **O valor do aviso** (500 eb?) e se o cyberware sempre avisa.
3. **O "Atende sozinho" ligado por padrão** em todo NPC novo, ou você liga um por um?
4. **A Atitude mexe no preço?** Se sim, os números (a equipe de mecânicas propõe; você aprova).
5. **A pechincha é rolada** (Negociação, ou Operator do Fixer) ou é só conversa e você decide?
6. **O fiado e o favor** entram na v1 ou na v2? (São o melhor gancho de roteiro, e o mais caro de fazer.)
7. **Sem você conectado,** a troca entre jogadores espera você entrar, ou ela pode acontecer pela wiki?
8. **A troca na wiki:** o jogador também pode propor a troca pelo celular, fora da sessão (como o pedido da loja), ou a
   troca é só na mesa?
