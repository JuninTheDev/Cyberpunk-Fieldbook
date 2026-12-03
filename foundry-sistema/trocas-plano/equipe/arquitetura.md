# Trocas: a arquitetura técnica (anexo do arquiteto)

Base lida: `C:/Users/kouar/wt-trocas`, origin/master 74443134 (o ciclo 244, o C118). Os números dos itens foram
reorganizados no `PLANO.md` (seção 9): lá o Entregar e Pagar entram antes da janela.

## 1. O resumo

- **A troca é um documento com versão, e o mestre ativo é o único que a grava e a executa.** O jogador não muda o ator
  do outro (`transferirItem` recusa `!destino.isOwner`, `scripts/conteiner.mjs:28`). Toda mudança vai pelo socket do
  sistema ao mestre ativo, que confere o `remetente` (o C56). O estado fica numa configuração do mundo que só o mestre
  escreve; o `onChange` redesenha a janela em todos os clientes.
- **Tudo ou nada por um plano com diário.** O mestre cria antes as cópias (ids gerados antes, `keepId`), acerta os eb e
  só no fim apaga os originais; cada passo se confere; na falha, desfaz na ordem inversa. O plano e os passos feitos
  ficam gravados: outro mestre, ou o mesmo depois de recarregar, termina ou desfaz. O modelo já existe em pequeno no
  `transferirItem` e na resposta guardada do `wiki-inventario.mjs`.
- **As regras num arquivo puro em `compartilhado/`,** como a grade: o Foundry, o servidor (fase da wiki) e a página.
- **A primeira versão é só no Foundry.** A wiki reaproveita a fila e o SSE do `api-inventario.js` e só começa com a
  confirmação do usuário.

## 2. O que se reaproveita

| O que | Onde | Uso |
|---|---|---|
| `levarItem`/`transferirItem` (a árvore `arvoreDe`, a pilha, a compensação) | `scripts/conteiner.mjs` | Viram passos com desfazer; o `levarItem` continua chamando os mesmos. |
| `naFilaDoInventario` | `scripts/pilhas.mjs` | A execução na fila dos dois atores, no cliente do mestre. |
| `pegarDoConteiner`, `venderParaALoja`, `custoDaCompra`, `ofertaDaLoja`, `categoriaDoPreco` | `conteiner.mjs`, `regras.mjs` | O estoque, o preço e a compra da banca. |
| O pedido ao mestre, com resposta e prazo | `tripulacao.mjs:290-310, 480-490`; `instalacao-mod.mjs:148-170` | O modelo do socket. |
| `consentir` | `combate/socket.mjs` | O sim ou não do mestre pelo NPC. |
| `mudarComExtrato` | `documentos.mjs:209` | Os eb, com a linha no extrato de cada lado. |
| `receberNaGrade`, `gradeParaUso`, `aoCriar`, "Para organizar" | `inventario-grade.mjs`, `compartilhado/regras-grade.mjs` | O lugar no destino. |
| `limiteDaPilha`, `juntarPilhas`, `mesmaPilha` | `regras-grade.mjs`, `regras-inventario.mjs` | A pilha respeita o teto (C113). |
| `emCombate`, `MOTIVO_DO_COMBATE` | `wiki.mjs:660`, `regras-grade.mjs:460` | A trava do combate. |
| A rolagem "pechinchar" | `regras.mjs:348`, `rolagens.mjs` | A pechincha do Fixer. |
| `defeito-escondido.mjs` (chave `arma.uuid`, `regras-oficina.mjs:161`), `identidade.mjs` | | A arma trocada leva o defeito e entra no diário. |
| A fila, o `lockOn`, o `writeJsonAtomic`, o SSE | `api-inventario.js`, `api-personagens.js:564` (`notifySheet`) | A fase da wiki. |

O CORE 0.92.4 não tem troca entre jogadores (`cpr-container-sheet.js` só tem o "trade-with" do contêiner). A regra vem
da wiki: `system-rules.js:687` ("Pechinchar é do Fixer"), o Operator em `system-catalog.js:14` e as categorias de preço.

## 3. O modelo de dados

### 3.1 A troca

Configuração do mundo `trocas` (`scope: 'world'`, `config: false`), `{ trocas: { [id]: Troca }, registro: [...] }`. Só
o mestre ativo escreve, numa fila local.

```
Troca = {
  id, versao, estado, origem: 'foundry'|'wiki', criada, atualizada, criador,
  lados: { a: Lado, b: Lado },
  loja: null | { conteiner, vendedor, precos: { [itemId]: { lista, combinado } }, pechincha: { por, total, contra, desconto } | null },
  aprovacao: { precisa, por, quando, motivo },
  execucao: null | { por, desde, plano: [Passo], feitos: [n], originais: { [id]: toObject }, erro },
  motivo, historico: [{ quando, quem, acao, versao }]
}
Lado = { ator, nome, img, oferta: { itens: [{ id, qtd, assinatura, nome, img, tipo, tamanho }], eb }, aceitou: versao|null }
```

- **Os estados:** `proposta` → `aceita` (os dois na mesma `versao`) → `aprovada` (quando precisa do mestre) →
  `executando` → `concluida`; finais `recusada`, `cancelada`, `falhou` (com o diário para o mestre consertar).
- **A versão:** toda mudança faz `versao + 1` e apaga os dois aceites; o pedido de versão velha é recusado.
- **A assinatura do item:** o tipo, o nome, a quantidade, o `pente.value`, os ids e nomes do que está instalado, o
  `grade.rev`. Na execução, calcula-se de novo; mudou → recusa com o motivo e volta a `proposta`. Na pilha, vale a
  quantidade oferecida ≤ a atual.

### 3.2 O NPC que negocia

O estoque é o contêiner-loja que já existe. O `DadosConteiner` (`scripts/dados.mjs:250`) ganha
`comercio: { vendedor: '' /* id do ator NPC */, venda: 100, regatear: true }` (valores iniciais, sem migração). O
preço de um item na flag `precoNaLoja` do item da loja (público). Fora: a flag no ator NPC (mistura o estoque com o
equipamento de combate) e o diário (sem tipo nem validação, chega inteiro ao jogador: a lição do 224). Não há preço
mínimo secreto no Foundry (as lições dos ciclos 207 e 224); um segredo de verdade vai para o servidor, como o
`defeitos.json`.

### 3.3 O registro

As 200 trocas concluídas mais recentes no `registro`; o cartão "Troca concluída"; a linha "Troca #id com Fulano" no
extrato de cada lado; o evento `troca` no diário da arma (`identidade.mjs`); na fase da wiki, também o
`campanhas/<id>/trocas.json`.

## 4. A execução no Foundry 14

### 4.1 Quem executa

- **Com o mestre:** o mestre ativo (`souOMestreAtivo`, `combate/apoio.mjs:16`), que grava `execucao.por` e `desde`.
  Outro mestre só assume se esse sair (`activeGM` muda): lê o diário e termina ou desfaz.
- **Sem o mestre:** a troca pode ser proposta, editada e aceita, mas fica em `aceita` com "esperando o mestre". No
  `ready` e a cada 60 s, o mestre ativo executa as que esperam (como o `entregarPedidos`). A alternativa, um contêiner
  de passagem com todos os jogadores donos, não é atômica e é fácil de burlar pelo console.
- **A exceção da loja:** se o mesmo usuário é dono dos dois lados (os jogadores são donos dos contêineres, como no CORE)
  e a troca não precisa do mestre (preço de lista, sem pechincha), o próprio jogador executa, como o "Comprar" de hoje.
  A regra pura `quemExecuta(troca, usuarios)` decide.

### 4.2 O tudo ou nada

O Foundry 14 não tem transação entre documentos; o `createEmbeddedDocuments` pode devolver `[]` ou gravar só parte (a
lição do C17): cada passo se confere em seguida.

1. Dentro de `naFilaDoInventario([A, B])`, grava `executando`, o plano (`planoDaTroca`, puro, com os ids gerados antes)
   e os `originais` (o `toObject` de cada parte da árvore).
2. Confere de novo com os atores de verdade: as assinaturas, o dinheiro, o combate, se algum item está preso em outra.
3. **Cria** as cópias nos destinos (`keepId`, sem equipar) e confere. As pilhas nascem como itens novos; juntar com a
   pilha existente é um passo final, que pode falhar sem perder nada.
4. **Dinheiro:** só o saldo líquido, com `mudarComExtrato` nos dois lados; nunca negativo; a loja paga no máximo o que
   tem (`ofertaDaLoja`).
5. **Apaga** os originais (a árvore inteira) e confere. Na loja com estoque infinito, o original não sai
   (`manterNaOrigem`).
6. Depois: junta as pilhas até o teto, troca a chave do defeito escondido (PUT da nova, DELETE da antiga), anota o
   diário da arma, manda o cartão e grava `concluida`.

Na falha, desfaz na ordem inversa (recria os originais pelo snapshot, devolve o dinheiro com "Troca desfeita", apaga
as cópias). Cada passo marca `feitos` e pode rodar de novo sem duplicar (`items.has(id)`), como o uid
`pedido:<id>:<n>`. Se nem o desfazer funciona, fica `falhou` com o diário, e a tela do mestre mostra o que ficou com
quem. O estado intermediário é "os dois lados têm", nunca "ninguém tem".

### 4.3 O que vai junto com o item

- **A arma carregada:** vai descarregada, como na venda (`conteiner.mjs:157`); as balas voltam para quem deu, ou vão
  junto se a pilha estiver na oferta. Hoje o `levarItem` copia o `system.carregada`, que aponta para um item da ficha de
  origem e fica órfão no destino: um defeito que já existe e pede teste próprio.
- **A pilha carregada numa arma que fica:** fica o documento com 0 balas, para o pente saber o tipo.
- **Os mods e acessórios instalados:** vão na árvore (`instaladoEm`); o mod de arma é permanente e não se oferece
  sozinho; o upgrade solto pode.
- **O cyberware instalado:** não se oferece (como no CORE).
- **Os programas no deck, as armas no veículo, as opções na fundação:** vão na árvore.
- **A mochila (Carryall) e o veículo:** vão vazios; o conteúdo vai para "Para organizar" de quem deu (o `reconciliar`);
  a oferta avisa antes.
- **O lugar no destino:** quem recebe pode escolher; sem escolha, o `aoCriar` põe no primeiro livre do uso; sem lugar,
  "Para organizar".
- **O `wikiUid`:** fica no item; o `entregues` de quem deu já tem o uid, então o "Atualizar da wiki" não o recria
  (`wiki-atualizacao.mjs:89`).

### 4.4 As travas

- **Em combate:** com um dos lados num combate ativo, a troca não começa nem executa (o motivo do C114).
- **O item preso:** com a troca em `aceita`, `aprovada` ou `executando`, os ganchos `preUpdateItem` e `preDeleteItem` de
  todos os clientes recusam ("está numa troca"); os passos do executor passam com a opção `cprfTroca`. O
  `wiki-inventario.mjs` também recusa, com motivo, as operações da wiki nesses itens. Um item só fica preso em uma troca
  aceita por vez (`itensPresos(trocas)`).
- **A permissão:** o jogador só oferece itens do ator de que é dono (`testUserPermission(..., 'OWNER')`), só desse
  ator (nunca do diretório nem de compêndio), e só aceita pelo lado dele. Pelo NPC, responde o mestre.

## 5. A wiki (a fase que mexe no que é do usuário)

- **Novos:** `api-trocas.js` (criado pelo `api-personagens.js`, como o `api-inventario.js`); a gravação em
  `campanhas/<id>/trocas.json` (um por campanha), pelo `lockOn` e pelo `writeJsonAtomic`.
- **As rotas:** `/api/trocas` (GET: as minhas, ou as da campanha para o mestre; POST: nova); `/api/trocas/<id>` (PUT da
  oferta com a `versao`; versão velha → 409); `/aceitar`, `/recusar`, `/cancelar`, `/aprovar` (o mestre); `/executada` e
  `/falhou` (o Foundry). O `ROUTES` (`api-personagens.js:1398`) ganha `trocas`.
- **O servidor confere** com o mesmo `regras-troca.mjs`, contra o estado projetado (o "Na mesa" + as operações pendentes
  do inventário + as trocas aceitas). O outro jogador só vê o retrato do que foi oferecido, montado pelo servidor a
  partir do `doc.mesa.itens` do dono; o `api-inventario.js` recusa operações em itens presos.
- **O tempo real:** sem conexão nova (o servidor tem 1 GB): um `event: troca` nos streams que já existem (o
  `notifySheet` da página e o `/api/inventario/eventos` do Foundry).
- **No Foundry:** `scripts/wiki-trocas.mjs`, como o `wiki-inventario.mjs` (ouve, pergunta a cada 15 s, executa pelo
  mesmo executor, confirma com a resposta guardada). Com a mesa fechada, a troca fica `aceita` e espera.
- **Os arquivos do usuário que mudam:** `api-personagens.js`, `api-inventario.js`, `criador.js`, `arquivos-publicos.js`
  (servir `regras-troca.mjs` e `regras-preco.mjs`) e `sw.js`. O `server.js` não muda.

## 6. O código compartilhado (puro, para o G3)

- **`compartilhado/regras-troca.mjs`** (sem `game` e sem DOM): `ESTADOS`, `transicao(troca, acao, { lado, usuario,
  versao })`, `mudarOferta`, `aceitar`, `prontaParaExecutar(troca, { aprovacao })`, `quemExecuta`,
  `quemRespondePeloLado`, `assinaturaDoItem`, `conferirOferta(itens, dinheiro, oferta, { emCombate })`,
  `itensPresos(trocas)`, `saldoDaTroca`, `planoDaTroca(troca, estadoA, estadoB, ids)` e `aplicarPlano`/`desfazerPlano`
  em memória (o G3 prova o tudo ou nada e que rodar de novo não duplica).
- **`compartilhado/regras-preco.mjs`:** recebe o `precoDaUnidade`, o `custoDaCompra`, o `ofertaDaLoja`, o
  `categoriaDoPreco` e o `quantidadeDe` do `regras.mjs`, que os reexporta (o G3 confere que são a mesma função); novas:
  `precoNaLoja(item, comercio, { desconto })` e `resultadoDaPechincha({ total, contra, fixer, rank })`.

## 7. Os riscos

- **A corrida entre a conferência e a remoção:** a trava dos ganchos, a assinatura conferida de novo antes de apagar e o
  combate travado.
- **Dois mestres, ou o mestre que cai:** um escritor só, o `execucao.por`, o diário.
- **Item duplicado ou perdido:** criar → dinheiro → apagar; ids gerados antes; a recuperação pelo diário.
- **O item do mundo que vaza:** a oferta só aceita item embutido no ator; a janela não mostra a ficha do NPC; o defeito
  escondido muda de chave; a nota do mestre vai junto, como hoje.
- **A pilha:** o `transferirItem` de hoje soma sem limite; na troca, a pilha nasce nova e se junta até o
  `limiteDaPilha`.
- **A permissão:** o jogador dono do contêiner muda o estoque pelo console (risco aceito; o mestre é a fonte de
  confiança); a configuração do mundo chega a todos (a troca não é segredo).
- **O tamanho da configuração:** os snapshots só durante a execução; as concluídas viram resumo; o que passa de 24 h sai.
- **O G4 com três navegadores** (o C114 já abre o terceiro Edge na 9473).
- **O `entregarPedidos` não usa `naFilaDoInventario`:** a troca espera a entrega no mesmo ator (ou a entrega entra na
  fila).

## 8. As decisões (com a recomendação do arquiteto)

1. A aprovação do mestre (`trocasAprovacao`): só com NPC e na pechincha; entre jogadores, a dupla confirmação basta.
2. Sem o mestre: a troca aceita espera.
3. Em combate: trava.
4. A arma: vai descarregada.
5. A mochila e o veículo: vazios.
6. O dono da arma no diário: a troca muda o dono e anota; o saque não muda.
7. A pechincha: só o Fixer; falta a fonte do desconto (proposta da casa pela margem: 1–4, 10%; 5–9, 20%; 10+, 30%;
   uma por troca); para quem não é Fixer, o mestre ajusta à mão.
8. O teto Premium sem Fixer (RED p. 385): avisa e não trava, como o teto do C72.
9. A troca é vista por todos os clientes do Foundry: aceitar (não é segredo).
10. A wiki: começar só no Foundry e abrir depois, com a confirmação de cada parte.
11. A distância entre os tokens: sem limite automático.

## 9. Os itens que o arquiteto propôs

C119 as regras puras; C120 o executor atômico (sem tela); C121 o estado e o socket; C122 a tela da troca entre
jogadores; C123 a tela do mestre e o registro; C124 o comerciante NPC; C125 a pechincha; C126 a fila das trocas na
wiki; C127 a troca na página da wiki. O `PLANO.md` (seção 9) põe o Entregar e Pagar no C121 e junta o estado e a
janela no C122, pela prioridade da jogabilidade.

Os arquivos críticos: `foundry-sistema/scripts/conteiner.mjs`, `compartilhado/regras-grade.mjs` (o modelo do
`regras-troca.mjs`), `wiki-inventario.mjs` e `tripulacao.mjs` (o modelo do executor e do socket), `dados.mjs` (o
`DadosConteiner`), `api-inventario.js` e `api-personagens.js` (a wiki).
