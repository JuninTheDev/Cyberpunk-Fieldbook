# Trocas: o plano de testes (anexo da auditoria-qa)

Fonte: a leitura de `C:/Users/kouar/wt-trocas` (origin/master, ciclo 244). Nada foi rodado.

## 0. O que já existe e uma dúvida de regra

- **Boa parte do comércio com NPC já existe** (`foundry-sistema/scripts/conteiner.mjs`): o `transferirItem` (leva o item
  com a árvore, lê de novo o resultado e desfaz o que fez quando algo falha), o `pegarDoConteiner` (a compra) e o
  `venderParaALoja`. Em `regras.mjs:447-453`, o `custoDaCompra` e o `ofertaDaLoja`, com casos em
  `tests/sistema/regras.test.mjs:891-899`. No `v14.js:16802`, o passo do C57 (a compra com clique duplo). A troca
  reaproveita tudo isso; não abre caminho paralelo.
- **A fila protege só o mesmo cliente** (`pilhas.mjs:1-2`): a `naFilaDoInventario` não protege dois navegadores. Isso
  confirma o "só o mestre ativo executa".
- **O jogador não executa sozinho:** o `transferirItem` recusa `!destino.isOwner` (linha 28). Sem o mestre, a troca
  espera; o "o dono aplica" do C114 não serve aqui.
- **Dúvida de regra** (para as "Dúvidas" do MIGRATION_STATUS e para o usuário, antes do G3): na wiki, pechinchar é só do
  Fixer (`system-rules.js:687`), "COOL + Trading + Operator + 1d10" num teste enfrentado (`system-catalog.js:14`;
  `regras.mjs:348` já tem o situacional `pechinchar`). O efeito da vitória não está escrito: sem a fonte, nenhum valor
  esperado de desconto.

## 1. G3: as regras puras

As regras num módulo puro compartilhado com o servidor, como o `regras-grade.mjs`:
`foundry-sistema/scripts/compartilhado/regras-trocas.mjs`; os testes em `tests/sistema/trocas.test.mjs`.

**Preço** (reaproveita `custoDaCompra` e `ofertaDaLoja`):

| Caso | Esperado |
|---|---|
| Arma de 100eb, 1 unidade | 100 |
| Bateria a 50eb o lote de 8, 3 unidades | 19 (18,75 para cima) |
| Munição de fuzil a 1eb o lote de 10, 30 unidades | 3 (sem o erro do ponto flutuante) |

A venda ao NPC segue os casos de `regras.test.mjs:891-899` (125eb a 50% dá 62; a oferta não passa do dinheiro da loja).
O preço é sempre inteiro e nunca negativo.

**Barganha** (só a estrutura até a dúvida fechar): 16 contra 15 vence quem pechincha; 15 contra 15 vence o defensor
(`system-rules.js:485`); quem não é Fixer não ganha Operator; uma barganha só por versão da oferta.

**Conferência da oferta** (`conferirOferta`, devolve null ou o motivo em português):

| Entrada | Esperado |
|---|---|
| Item que não está mais na ficha | recusa |
| Quantidade maior que a pilha, 0, −1, 1,5, NaN ou "1e3" | recusa (`Number.isSafeInteger`) |
| O mesmo id duas vezes na mesma oferta | recusa (o caminho para duplicar) |
| Item de A listado no lado de B | recusa |
| A e B são o mesmo ator | recusa |
| eb negativo, fracionário ou acima do saldo | recusa |

A conferência do saldo roda também na execução (a lição do C57).

**Versão:** toda mudança dá `versao + 1` e limpa as duas confirmações; `confirmar(oferta, lado, versao)` com versão
velha é recusado; pronta só com as duas confirmações na versão de agora; a função não muda a entrada.

**Conservação** (`executarTroca` puro, sobre os dois estados): a soma dos eb de A e B igual antes e depois; a quantidade
de cada item (tipo, nome, catálogo) também; levar 7 de 10 deixa 3 na origem e soma 7 no destino; soma na pilha do mesmo
nome só pelo `mesmaPilha`, e acima do teto divide (o `pilhasDoItem` do C113); roda em todo item do catálogo (as lições
dos ciclos 220 e 231); o item entra como cada caminho o entrega (só com o id, sem a flag `catalogo`: a lição do 241).

**Lugar na grade:** o item recebido vai pelo `arrumar` com os itens de quem recebe como `fixos`; mochila P (4×4) cheia
mais um computador 2×2 vai para "Para organizar" (decidir: recusar ou "Para organizar"; "Para organizar" sempre aceita,
então um teste de "cabe" passaria sempre); o item chega guardado (`equipada = false`); no fim, `conferirLugar` em cada
item do estado final.

**O que não se troca:** o cyberware instalado; o item montado (`instaladoEm`) sozinho; a arma natural
(`ARMAS_NATURAIS`); a lesão; o veículo; o item do mundo fora de ficha.

**Quem executa:** `executorDaTroca({ mestreAtivo })` devolve o mestre ou null; nunca o dono (ao contrário do
`aplicadorDaFila`).

**A fila da wiki:** o que depende do papel de quem pede vai em `tests/isolados/api.test.js`, com o cookie de cada um. O
G4 não vê isso: a wiki local é o mestre (a lição do ciclo 240).

## 2. G4: os cenários com três navegadores

**O preparo** (as lições dos ciclos 200, 211 e 227): cada passo cria os atores dele ("C1xx Troca A" e "C1xx Troca B"),
com o dinheiro e os itens dele, e os apaga no `finally`; não usa o Nomad, o Alvo nem a cena dos vizinhos; acha os itens
pelo nome ou pela flag, nunca pela ordem do `createEmbeddedDocuments`; o segundo jogador é um usuário novo num Edge de
porta própria (a 9472 está livre; 9473 a 9478 são do C110 ao C114), aberto sob demanda e fechado no `finally`, para o
`SO_PASSOS=Troca` funcionar sozinho; espera pela condição (a cada 100 ms, sem pausa fixa) e confere no `ok` (o
`__esperar` não falha sozinho: a lição do ciclo 80).

1. **A troca que dá certo, pelos gestos de verdade** (a lição do 216): A oferece uma pistola e 50eb; B, 7 de uma pilha
   de 10; os dois travam e fecham; o mestre executa; confere o estado (seção 4) nos três navegadores.
2. **A mudança desfaz a confirmação:** A confirma e B soma 1eb: a confirmação de A some nos três; A manda pelo socket
   uma confirmação com a versão velha: o mestre recusa (a lição do 203); nada se move.
3. **A troca concorrente:** (a) o mesmo item em duas trocas confirmadas quase juntas: uma executa, a outra volta com o
   motivo; (b) A gasta ou move o item depois de confirmar: recusa, como o "mudou na mesa" do C111; (c) o clique duplo e
   a mensagem de executar mandada de novo depois do sucesso: executa uma vez só.
4. **A queda de um lado:** o navegador de B vai para `about:blank`: a troca cancela ou fica suspensa, nada se move, B
   volta e vê o estado coerente. A falha no meio: no mestre, o `createEmbeddedDocuments` lança na segunda chamada
   (trocado só no passo, devolvido no `finally`); depois, o estado é exatamente o de antes.
5. **A mesa sem o mestre:** o truque do C114 (`activeGM` nulo) só engana os jogadores; o passo também desliga a execução
   no navegador do mestre e religa no `finally` (a lição do 200). Esperado: "esperando o mestre", nada muda; o mestre
   volta e executa uma vez.
6. **O combate:** cena e combate próprios, apagados no `finally`; a troca é recusada com o motivo da regra.
7. **O NPC:** o preço, o saldo que não basta, o estoque finito que desce; a barganha com o d10 fixo entre 2 e 9 (a
   lição do 99); a aprovação no mestre; o "aprovado" falso do jogador é recusado; o preço mínimo não chega ao jogador
   (as lições dos ciclos 207 e 224: a flag e a permissão não guardam segredo).
8. **A fila da wiki entre as sessões:** como o C111: o POST, o mestre aplica; a recusa quando a mesa mudou; a
   confirmação perdida volta a "pendente" e não executa de novo.

**Os avisos esperados** são pegos dentro do passo, com o `ui.notifications.warn` trocado (as lições dos ciclos 220 e
242); senão, o passo "nenhum aviso" do fim derruba a rodada.

**O que pode ficar instável:** a ordem do socket entre três clientes (leia cada navegador com a espera dele); a fila
das notificações (no máximo 5: a lição do 82); a janela que fecha ainda no DOM (77 e 211); a ficha aberta enquanto o
item é apagado ("A nonpersisted Document cannot be updated", já instável no C26); a memória do terceiro Edge. Uma
falha nova não entra nas instáveis sem cair também no master sem a mudança.

## 3. As mutações que mais importam (onde se duplica item ou dinheiro)

Uma por vez, com o md5 de volta; cada uma precisa derrubar um passo do G3 ou do G4:

1. Tirar a marca "executada": a mensagem repetida executa duas vezes.
2. Não apagar da origem (`manterNaOrigem` sempre verdadeiro).
3. Creditar sem debitar, ou debitar só um lado.
4. A mudança na oferta não limpa as confirmações.
5. Aceitar a confirmação com a versão velha.
6. Conferir o saldo só ao montar, não ao executar.
7. Aceitar a quantidade negativa ou acima da pilha.
8. Aceitar o mesmo id duas vezes.
9. Tirar a compensação (o `catch`) com a falha provocada.
10. Qualquer cliente executa, não só o mestre.
11. O item recebido mantém o lugar da grade de origem (colide).
12. O cyberware instalado entra na troca.
13. O servidor aceita a troca pedida por quem não é dono (a regressão da wiki, com os cookies).

Cada mutação do G4 roda o G4 inteiro, com a mesa vazia; a rodada que pulou o Foundry não vale
(`QUALITY_GATES.md:290-295`). Se a mutação sobrevive, reforça-se o teste.

## 4. Conferir o estado depois, sem confiar na tela

O passo lê `game.actors` no navegador do mestre e confere: a **conservação** (eb de A, B e do NPC; cada item); a
**identidade** (cada item pelo nome e pela quantidade: um total que bate também passa quando a troca leva o item
errado); os **ids** (nenhum nos dois atores; os da origem sumiram); o **extrato** (uma linha só em cada ficha, com o
valor certo); a **grade** (`conferirLugar` contra o estado final); o **registro** ("executada" uma vez; o motivo nas
recusas); os **jogadores** (o `evaluate` de cada um chega ao mesmo estado; o DOM só nos gestos).

**Riscos:** "tudo ou nada" é compensação, não transação (por isso o passo 4); "nada mudou" lido cedo demais não testa
nada (espere o eco do socket e compare o retrato inteiro); uma troca vazia passa na conservação sem testar nada (todo
cenário tem item e eb dos dois lados); com a mesa ocupada, o G4 sai com o código 2 e a rodada não vale.
