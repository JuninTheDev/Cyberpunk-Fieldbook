# Trocas: as mecânicas e as regras (anexo do planejamento)

Lido em `C:/Users/kouar/wt-trocas` (ciclo 244). Rótulos: **[RAW]** a regra escrita, com a página; **[CORE]** o que o
CORE 0.92.4 faz; **[MESTRE]** decisão do mestre, ainda não tomada. Os caminhos são relativos à raiz do repositório.

## 1. O que as fontes dizem

| Assunto | O que está escrito | Onde |
|---|---|---|
| A perícia | **Negociação (Trading)**, de COOL, social: "fechar um bom negócio com comerciante ou cliente". Ao lado: Subornar (Bribery), Persuasão, Malandragem (Streetwise), todas de COOL | `system-rules.js:100,104,106,107,177` |
| Pechinchar | "Pechinchar é do Fixer (Operator)" (RED p. 385); "Só o Fixer paga menos que o preço de mercado" | `system-rules.js:687`, `:683` |
| A rolagem | Teste enfrentado: COOL + Trading + Operator + 1d10 | `system-catalog.js:14`; já existe no 14: `foundry-sistema/scripts/regras.mjs:348` |
| O empate | No teste resistido, o defensor vence (RED p. 128) | `system-rules.js:485` |
| O ganho da pechincha | **Não está na wiki.** A tabela do Operator (RED p. 157–159) dá, por Rank, "um negócio por transação": até 10% do preço de mercado (Rank 1+), 5 iguais e 1 grátis (3–4), +20% no pagamento de trabalho (5–6), metade agora e metade em um mês no Luxuoso (7–8), até 20% (9). Só confirmei por transcrição de fã: **conferir no livro** | lacuna na wiki |
| As categorias | Barato 10, Cotidiano 20, Oneroso 50, Premium 100, Caro 500, Muito Caro 1.000, Luxuoso 5.000, Super Luxuoso 10.000+ (RED p. 385). Os preços são de item **novo de fábrica** | `system-rules.js:683,687`; `system-glossario.js:99` |
| A disponibilidade | Sem Fixer nem Night Market, só até Premium. Nos anos 2070 (Kit p. 26): Fixer Caro no Rank 1, Muito Caro no 4, Luxuoso no 7, Super Luxuoso no 9; Rockerboy, Media e Exec Caro no 4; Lawman os Caros do trabalho no 4; Nomad qualquer veículo | `system-catalog.js:281-291`; `system-criacao.js:43` |
| O fabricante | Sem alcance, compra direto pelo **dobro**; "ninguém compra do personagem por esse preço" (Kit p. 26) | `system-rules.js:684` |
| O Night Market | Montado por um fixer, duas categorias, 1d10 itens cada (RED p. 337–339); o ripperdoc do mercado instala de graça; nos 2070, um Berserk ou Sandevistan em todo NM de cyberware | `system-rules.js:388-430,688`; `system-2077.js:135,193` |
| As lojas comuns | Quase tudo até 100eb se compra numa loja (Black Chrome p. 156); Rex Royale "dá desconto a quem o vence no jogo" (p. 152–155) | `system-blackchrome.js:404,407` |
| Revenda | **A wiki não tem fração de revenda.** O CORE compra a **100%** por padrão, configurável por tipo, até o dinheiro da loja | [CORE] `cyberpunk-red-core/modules/datamodels/actor/container-datamodel.js:41-45`, `.../sheet/cpr-container-sheet.js:395-396` |
| Item usado ou danificado | Fora da wiki: a R. Talsorian (o RED Alert "The Economy") baixa a categoria pelo estado. Na wiki, a ideia de "uma categoria abaixo" só aparece no custo do conserto | `system-modificacoes.js:208` |
| Item quente/roubado | **Nada** na wiki nem no CORE | lacuna |
| Reputação | Facedown COOL + Reputação + 1d10 (p. 194); reconhecimento por d10 (p. 193). Não mexe no preço | `system-rules.js:467`; `foundry-sistema/scripts/reputacao.mjs` |
| Munição | Preço por lote: 10 balas; a granada e o foguete, 1; a bateria, 8 (RED p. 344) | [CORE] `cpr-container-sheet.js:228`; 14: `regras.mjs:430-431` |
| Mods de arma | Regra da casa: permanente, sai com a arma, só o mestre tira (e destrói) | `system-modificacoes.js:195` |
| Ação em combate | Grátis: sacar arma de fácil acesso, largar arma. Custa Ação: guardar arma, recarregar… **Entregar um item não está na lista** (p. 168) | `system-rules.js:459` |

O sistema já tem quase tudo o que a troca usa: o extrato (`foundry-sistema/scripts/extrato.mjs`), a loja que vende e
compra com a fila contra o clique duplo (`conteiner.mjs:117,141`; o C57), a pilha e a parte (`regras.mjs:420-427`), o
preço em eb inteiros, com a compra arredondada para cima e a venda para baixo (`regras.mjs:449,452`), e a pechincha do
Fixer como rolagem solta, sem efeito no preço.

## 2. Automatizar, ou deixar com o mestre

**Automatizar (é conta, e o grupo esquece):**
- o preço da transação: unidade × quantidade, o lote da munição, a porcentagem da loja, o benefício do Operator, o
  arredondamento e o teto pelo dinheiro de quem paga;
- a comparação do teste enfrentado (o empate é do vendedor) e o limite de **uma pechincha por transação**;
- o aviso de alcance ("Caro: sem Fixer nem Night Market, só pelo fabricante, 1.000eb");
- as duas pontas do extrato, numa fila só, e o **Desfazer** da troca (uma vez, só pelo mestre);
- descarregar a arma vendida (já existe em `conteiner.mjs:157-160`) e levar a árvore do item (upgrades, programas, mods).

**Fica com o mestre:**
- a base do vendedor que não tem ficha, e se o NPC aceita negociar;
- se um item está **quente**, **usado** ou **de campanha**: o sistema só lê a marca que o mestre põe;
- a pechincha narrativa (o favor, o jogo de cartas do Rex, o suborno), e o preço final: o mestre **sempre** edita o
  número antes de fechar;
- se a reputação abre ou fecha a porta (sem efeito automático no preço).

## 3. A proposta: a barganha

**Problema na mesa:** o Fixer rola a pechincha e ninguém sabe o que ela vale. A loja do 14 compra a 100% (o padrão do
CORE): o saque vira dinheiro cheio.

**A ideia (simples, nos números do RAW):**
1. **Quem pechincha:** só quem tem Operator (o Fixer, a Role principal ou a segunda), por si ou por um colega presente
  (o Fixer negocia para o cliente). Os outros pagam o preço de mercado ([RAW] `system-rules.js:683,687`).
2. **A rolagem:** COOL + Negociação + Operator + 1d10 (a que já existe) contra COOL + Negociação (+ Operator, se o
  vendedor for fixer) + 1d10 do vendedor. Sem ficha, a loja tem uma **base do vendedor** (proposta: 10 o balconista,
  14 o comerciante, 18 o fixer de rua; o Rex Royale, pela ficha dele). Empate: o vendedor.
3. **O resultado:** venceu, o Fixer escolhe **um** benefício de Rank igual ou menor: **10%** (Rank 1–8) ou **20%** (9–10)
  do preço de mercado, a favor dele; no Rank 3+, "5 iguais, 1 grátis". Perdeu: preço de mercado, e não tenta de novo
  na mesma transação. Sem penalidade além disso ([MESTRE]: o RAW não diz).
4. **A fórmula** (em pontos percentuais do preço de mercado):
   - compra = ⌈unidade × qtd × (100 − b) / 100⌉;
   - venda = ⌊unidade × qtd × min(p + b, 100 − b) / 100⌋, até o dinheiro de quem compra;
   - `b` é o benefício (0, 10 ou 20); `p`, a porcentagem da loja.
   - O teto `100 − b` impede o laço de dinheiro (comprar com desconto e vender com bônus no mesmo lugar dá lucro zero, no
     máximo).
5. **A revenda padrão** [MESTRE]: proposta **50%** para a loja comum e o fixer (o mestre muda por loja no "Configurar a
   compra", que já existe). Com 100% (o CORE), quatro capangas com pistola pesada e armorjack leve rendem 800eb, o
   pagamento de um trabalho Típico (`system-rules.js:689`); com 50%, 400eb.
6. **Usado ou danificado** [MESTRE]: uma categoria abaixo (500 → 100); o Barato fica Barato, como no conserto
   (`foundry-sistema/scripts/regras-quebra.mjs:50-55`).
7. **Quente** [MESTRE]: a loja comum recusa; o fixer e o Night Market compram a metade da porcentagem deles. Sem fonte:
   regra da casa, entra na wiki antes.

**O dinheiro e o extrato:** eb sempre inteiros (`dados.mjs:16`). A troca **nunca deixa saldo negativo** (recusa, como a
compra do C57; diferente do extrato manual, que só avisa). Cada lado ganha uma linha com o mesmo texto de referência:
"Troca com Rex Royale: deu Pistola pesada; recebeu 60eb (pechincha de Kai, +10%)". O Desfazer do mestre devolve os
itens e o dinheiro uma vez, se os itens ainda existirem sem mudança; se não, ele corrige à mão pelo extrato.

**Fonte:** RED p. 128, 157–159, 344, 385; Kit p. 26; `system-catalog.js:14`. **Custo: M** (regra pura + a janela que a
UX desenha + o caminho pelo mestre ativo). **Risco:** o ganho por Rank não está na wiki (precisa entrar lá, pelo
usuário, antes do código); as duas tabelas de categoria divergem hoje (`regras.mjs:436` "Luxuoso", sem faixa abaixo de
10eb; `regras-quebra.mjs:33` "Luxo", o abaixo de 10 vira Barato): a troca deve usar uma só.

## 4. O que se troca

| Item | Pode? | Como |
|---|---|---|
| Cyberware instalado | **Não** | Já recusado (`conteiner.mjs:30,147`). Tirar é cirurgia. Solto, vende ([MESTRE]: preço do cromo usado) |
| Arma com upgrades ou mods | Sim, inteira | A árvore vai junta; a mod não sai sozinha (`system-modificacoes.js:195`). Preço: a arma + as mods à venda; a lendária "sem preço" e o defeito (0eb), pelo mestre |
| Arma carregada | Sim | Descarrega, e as balas ficam com quem vende |
| Munição em pilha | Sim, uma parte | Pelo lote; compra arredonda para cima, venda para baixo |
| Cyberdeck | Sim | Os programas instalados vão juntos; o Black ICE rezzado, não |
| Lesão, Role, programa ativo | Não | Não são bens |
| Item do mundo (diretório) | Não | Só item de ficha. O item do mundo chega a todos os navegadores (o vazamento do C101) |
| Presente do mestre | [MESTRE] | Proposta: troca entre jogadores, sim; venda à loja, só com o OK do mestre (dar e revender vira dinheiro) |
| Item de campanha | Só o mestre | A marca trava venda e troca; o mestre passa por cima |
| Veículo (ator) | Fora | Muda o dono: é do mestre |

**Entre jogadores** [RAW: o livro não regula; MESTRE]: fora de combate, é só entregar, com ou sem dinheiro, sem
rolagem (a pechincha é contra vendedor, não entre colegas). Em combate, proposta: **entregar a quem está a até 2 m custa
a Ação de quem entrega**, receber é grátis e largar no chão é grátis (como largar a arma, `system-rules.js:459`). O
sistema **avisa** a Ação e a distância; não bloqueia. Em combate, só a entrega simples, sem dinheiro.

**Atores e permissão:** quem troca é o personagem, o capanga (tem dinheiro e extrato: `sistema.mjs:85`) e o contêiner.
O Black ICE, o demônio e o veículo ficam de fora. O jogador **não é dono** da ficha do colega nem do NPC, e
`transferirItem` exige o destino próprio (`conteiner.mjs:28`): a troca precisa passar pelo **mestre ativo** (sem mestre,
não fecha), com a fila dos dois atores (`pilhas.mjs:8`) e a releitura do item e do saldo dentro dela (dois clientes).

## 5. Os testes de referência do G3

`tests/sistema/trocas.test.mjs`, sobre um `foundry-sistema/scripts/regras-trocas.mjs` puro:

1. **Empate:** 22 × 22 → perdeu; 23 × 22 → venceu; total NaN → `null`.
2. **Benefício:** Rank 0 → 0; 1 → 10; 8 → 10; 9 → 20; 10 → 20; −1, 1,5 e NaN → 0.
3. **Compra:** pistola pesada 100eb: b 0 → 100; b 10 → 90; b 20 → 80.
4. **Munição:** 10eb por 10, 25 balas: b 0 → 25; b 10 → 23 (22,5 para cima). Bateria 50eb por 8, 3 unidades: b 0 → 19
  (18,75); b 10 → 17 (16,875).
5. **Venda:** pistola 100eb, p 50: b 0 → 50; b 10 → 60; b 20 → 70. p 100 e b 10 → 90 (o teto). p 100 e b 0 → 100
  (o CORE). 25 balas, p 50: b 0 → 12; b 10 → 15. Loja com 40eb, oferta 60 → 40.
6. **Sem laço:** para todo Rank 0–10, toda porcentagem 0–100 e as oito categorias, venda ≤ compra.
7. **Bordas:** preço 0 → 0 nos dois lados; preço negativo, quantidade 0 ou fracionária → 0 ou recusa; nunca
  negativo.
8. **Brinde (5+1):** Rank 4 e 5 iguais → 1; 4 iguais → 0; Rank 2 → 0; 10 iguais → 1 (um negócio só).
9. **Alcance:** 500eb sem Fixer → não, e o fabricante custa 1.000; 100eb → sim; Fixer 1 → até 500; 4 → 1.000; 7 → 5.000;
  9 → sem teto; Rockerboy 3 → 100 e 4 → 500; com duas Roles, vale a maior.
10. **Uma categoria abaixo:** 500 → 100; 100 → 50; 7.500 → 1.000; 10 → 10.
11. **Saldo:** dar 150eb com 100 → recusa; trocar sem dinheiro → passa; quantidade maior que a pilha → recusa.
12. **O que se troca:** cyberware instalado → "instalado"; lesão → "não é bem"; marca de campanha sem mestre → "campanha";
  arma carregada → passa, com "descarregar".

**No G4** (`tests/cenarios/v14.js`), no mínimo:
- dois jogadores trocam pelo mestre ativo, com o saldo e o extrato dos dois lidos depois;
- o clique duplo não cobra duas vezes;
- o jogador sem permissão não fecha sozinho;
- o Desfazer devolve tudo;
- a pechincha vencida grava o preço com o benefício, e a segunda tentativa é recusada.
