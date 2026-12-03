# As trocas: referências e padrões (UX)

Anexo da equipe de UX ao plano das trocas entre jogadores e NPCs. Pesquisa em 2026-12-03, sobre o origin/master do
ciclo 244. Só planejamento: nada aqui é código.

## 1. O resumo

Quase todo jogo com troca chegou ao mesmo desenho: **uma janela de dois lados** ("eu dou" e "eu recebo"), **as duas
pessoas aceitam**, **qualquer mudança desfaz o aceite** e **uma tela final** mostra o que sai e o que entra antes de
fechar. Os golpes famosos (o item trocado no último segundo, o zero que some da quantidade) nasceram onde esse desenho
falhou. Na nossa mesa o golpe importa menos que o **erro honesto** e a **corrida entre a wiki e o Foundry**, mas a
defesa é a mesma. Do lado do NPC, os jogos usam um número (atitude, reputação, perícia) para mexer no preço; numa mesa de
RPG esse número é o **mestre**, e a ferramenta deve propor, nunca decidir no lugar dele.

## 2. As mesas virtuais

| Referência | O que faz | O que tiramos |
|---|---|---|
| **Item Piles** (Foundry) | Troca entre jogadores, mercadores com preço e quantidade, pilhas no mapa. A página do pacote não detalha o fluxo da troca. | O mercador como ator com estoque e preço já existe em nós (o contêiner-loja, `conteiner.mjs`). Não instalar: o nosso sistema é próprio, e o Item Piles traz o modelo dele de moeda e de item. |
| **Traffick** (Foundry, 5e) | O mestre abre a sessão de troca; cada jogador edita o **próprio** lado e aprova; **toda edição limpa as aprovações**; o mestre controla o lado do mercador e aperta **Executar troca**. Preço opcional: cotação por item, "pechinchar" por porcentagem, troco. | É a referência mais próxima da nossa mesa: o mestre como lado do NPC e como quem executa. Copiar o "editar limpa o aceite" e o "o mestre executa" na troca com NPC. |
| **Foundry de fábrica** | Arrastar um item de uma ficha para outra **copia** o item (não move). | Nós já movemos (`levarItem`). A troca precisa mover os dois lados juntos, ou nada. |
| **CORE do Cyberpunk RED** | O vendedor compra por uma porcentagem do preço (ex.: 50%). Não achamos troca entre atores. | Já temos (`venderParaALoja`, com o extrato dos dois). |
| **Roll20** | Sem troca: tira de uma ficha e cria na outra à mão. | O que acontece quando não há ferramenta: o mestre vira o caixa. |
| **Owlbear Rodeo** | Não achamos nada de inventário nem de troca. | (nenhum) |

## 3. Os padrões dos jogos

### 3.1 A janela de dois lados com o aceite duplo
**O que é:** WoW, Diablo II, Guild Wars, RuneScape e Path of Exile: cada um põe o seu lado; os dois aceitam; só então
troca. No Diablo II, mudar qualquer coisa tira o aceite do outro.
**Por que funciona:** ninguém recebe nem perde sem ver os dois lados ao mesmo tempo, e o aceite vale para *aquela* oferta.
**Na mesa:** cabe na troca entre jogadores (dois PJs, os dois com a ficha). **Recomendação:** adotar, com o aceite preso
a uma versão da oferta (mudou, o aceite cai).

### 3.2 O golpe do último segundo e as defesas
**O golpe:** no WoW, o golpista tira o item ou troca por um parecido no instante em que o outro aceita; jogadores pedem
que, depois de um aceite, a oferta trave. **As defesas que os jogos acharam:**
- **A tela final de confirmação** (RuneScape): uma segunda tela só com o resumo, onde nada se muda. A Jagex avisou de
  jogadores que perderam um zero na quantidade por clicar rápido.
- **O aviso do item tirado** (RuneScape): onde o item estava fica um sinal vermelho, e aceitar pede outra confirmação.
- **A espera depois de uma retirada** (Path of Exile): o aceite fica bloqueado por 3 s depois que um item sai.
- **Ver cada item antes de aceitar** (Path of Exile): o item do outro fica cinza até você passar o mouse nele.
- **O nome, não só o ícone** (FFXIV): reclamação de que a janela só mostrava ícones e escondia o erro.
**Na mesa:** golpe entre amigos é raro (e, se acontecer, é jogo: é Cyberpunk), mas o erro honesto e a mudança que chega
da outra ponta (a wiki mexeu enquanto o Foundry mostrava) são certos. **Recomendação:** o aceite preso à versão, o resumo
final em texto (nome, quantidade, eb) e o destaque do que mudou desde a última olhada. Não copiar o "passar o mouse em
cada item": não existe no celular.

### 3.3 O contrato (a troca sem os dois ao mesmo tempo)
**O que é:** no EVE, quem cria o contrato põe os itens e o pagamento em custódia; até alguém aceitar, pode cancelar e
tudo volta; o correio deixa uma garantia.
**Por que funciona:** troca sem os dois estarem conectados, sem confiança, e o que está em custódia não some nem duplica.
**Na mesa:** é o caso da wiki entre as sessões (o jogador propõe no celular de noite, o outro aceita no dia seguinte).
**Recomendação:** a proposta guardada como um pedido, com os itens **reservados** (não saem da ficha, mas não podem ir
para outra troca nem ser vendidos) até aceitar, recusar, cancelar ou vencer. Sem a garantia do correio: é pesado demais.

### 3.4 O preço que muda com a relação (o NPC)
- **Fallout 1/2:** a perícia de barganha mexe só no preço do mercador; reputação e talentos ajustam; cada mercador tem
  a própria "perícia".
- **Baldur's Gate 3:** o multiplicador vem da atitude do mercador com aquele personagem, da Persuasão e da dificuldade;
  vale o de quem abriu a conversa; dar ouro sobe a atitude.
- **Escape from Tarkov:** o nível de lealdade de cada mercador sobe com o nível, a reputação (missões) e o dinheiro
  gasto, e destrava o estoque.
- **Cyberpunk 2077:** o item que pede mais Street Cred aparece em vermelho, à vista mas sem poder comprar.
**Por que funciona:** a relação com o NPC vira algo que se vê e que se ganha.
**Na mesa:** o NPC é o mestre, que pode mudar de ideia por um bom papo. Um número automático compete com a cena.
**Recomendação:** um ajuste de preço **por NPC** (ou por NPC e personagem) que o mestre põe e muda, mostrado ao jogador
como frase ("o Bacon gosta de você: −10%"), nunca como fórmula. A rolagem de pechincha fica para a equipe de mecânicas
(a perícia de comércio do RED) e, se existir, é uma **sugestão** que o mestre aceita ou não. O "vermelho à vista" do
2077 é bom para a loja do NPC: mostra o que existe e por que ainda não dá.

### 3.5 O comércio com o NPC como conversa
BG3 abre a troca de dentro do diálogo e o Traffick deixa o mestre "abrir a loja" com uma saudação. **Na mesa:** a troca
com NPC é cena, não caixa eletrônico. **Recomendação:** a troca com NPC nasce de uma conversa (no Foundry, o mestre abre;
na wiki, pelo NetWire do NPC), e a contraproposta do mestre aparece como mensagem do NPC, com a voz dele.

## 4. O celular e o teclado

- **Dois lados não cabem lado a lado em 360 px.** Duas abas ou dois blocos empilhados ("Você dá" / "Você recebe"), e uma
  **barra fixa embaixo** com o saldo (itens e eb dos dois lados) e o botão de aceitar, sempre à vista.
- **Arrastar não pode ser o único jeito** (WCAG 2.2, critério 2.5.7): toque no item e "Pôr na troca", como o
  tocar-e-tocar que o inventário já usa (PLANO do inventário, 3.3). A quantidade da pilha por − e +, e um campo.
- **Teclado:** as mesmas setas e Enter da grade; o aceite nunca no Enter solto (um Enter a mais não pode fechar a troca).
- **Notificação:** a proposta chega como no NetWire (o selo de não lido), e o resumo cabe numa linha ("Rafa quer a sua
  Pistola Média por 300 eb").
- **O botão de aceitar** grande, longe do de recusar, e desabilitado por um instante quando a oferta muda (a espera do
  Path of Exile, curta).

## 5. Os anti-padrões

1. **Copiar em vez de mover** (o Foundry de fábrica): duplica item.
2. **Mudar a oferta sem desfazer o aceite** (o golpe do WoW).
3. **Só ícones** na confirmação (a reclamação do FFXIV): na grade, item parecido confunde.
4. **Duas trocas para um negócio** ("me passa primeiro que eu te pago depois"): o RuneScape ensina que é golpe; nós
   fazemos tudo numa troca só, atômica.
5. **O preço automático contra o mestre:** o número decide e o mestre tem de desfazer à mão.
6. **O mestre como caixa de tudo** (o Roll20): toda troca entre PJs passando pela aprovação dele trava a sessão.
7. **Esconder o que não pode trocar:** o item preso (instalado, em combate, do mestre) deve aparecer travado e dizer por
   quê, como o vermelho do 2077.

## 6. As 5 recomendações principais

1. **Uma tela de troca com dois lados, o aceite dos dois preso à versão da oferta e um resumo final em texto.** Qualquer
   mudança derruba os aceites e destaca o que mudou.
2. **A troca é um pedido guardado, com os itens e os eb reservados até fechar** (o contrato do EVE): serve ao vivo no
   Foundry e assíncrono na wiki, e não duplica nem some item na sincronia.
3. **Com o NPC, o mestre é o outro lado** (o Traffick): ele edita o lado do NPC, contrapropõe com a voz do NPC e executa.
   A ferramenta sugere o preço; o mestre decide.
4. **A relação com o NPC à vista, em palavras** (atitude, desconto, o que ainda não vende), posta pelo mestre por NPC.
5. **Celular primeiro:** abas "Você dá / Você recebe", barra fixa com o saldo e o aceite, tocar-e-tocar no lugar do
   arraste, e cada troca numa linha do extrato dos dois.

## 7. As dúvidas que só o usuário decide

1. **A troca entre PJs precisa do mestre?** (livre, só aviso a ele, ou aprovação como na loja)
2. **Troca pela wiki durante a sessão?** O inventário só deixa mexer no esconderijo com o Foundry fechado; a troca segue
   a mesma trava ou vale sempre?
3. **O preço do NPC:** fixo pelo mestre, um ajuste por relação, ou uma rolagem de pechincha (a perícia do RED)?
4. **A troca com NPC fora da sessão,** pelo NetWire, com o mestre respondendo depois: sim ou só na mesa?
5. **Vence?** A proposta parada some em quanto tempo (fim da sessão, 24 h, nunca)?
6. **Trapaça é jogo?** Se um PJ quiser enganar o outro (item com defeito escondido, `defeito-escondido.mjs`), a tela
   mostra a verdade ou o que o personagem sabe?

## 8. As fontes

- Item Piles: https://foundryvtt.com/packages/item-piles
- Traffick: https://foundryvtt.com/packages/traffick
- TransferStuff (o Foundry copia ao arrastar): https://foundryvtt.com/packages/transfer-stuff
- CORE do Cyberpunk RED, venda ao vendedor por porcentagem: https://gitlab.com/cyberpunk-red-team/fvtt-cyberpunk-red-core/-/issues/455
- R. Talsorian, a economia do RED (escambo na escassez): https://rtalsoriangames.com/2020/11/06/cyberpunk-red-alert-the-economy/
- Roll20, sem transferência entre fichas: https://app.roll20.net/forum/permalink/10135475 e https://wiki.roll20.net/Transmog
- WoW, o golpe da janela de troca: https://us.forums.blizzard.com/en/wow/t/trading-scamming-exploit-is-out-of-control-need-answers/2048987
- Anti Trade Scam (addon do WoW): https://www.curseforge.com/wow/addons/anti-trade-scam
- Guild Wars, golpes e a janela: https://wiki.guildwars.com/wiki/Scam e https://wiki-en.guildwars.com/wiki/Trade_window
- RuneScape, o aviso oficial e o item tirado: https://secure.runescape.com/m=news/trade-scam-warning e https://oldschool.runescape.wiki/w/Item_scamming
- Diablo II: Resurrected, mudar desfaz o aceite: https://maxroll.gg/d2/resources/trade-guide e https://eu.support.blizzard.com/en/article/295520
- Path of Exile, ver cada item e a espera de 3 s: https://mobalytics.gg/poe-2/guides/trading e https://www.pathofexile.com/forum/view-thread/56541/filter-account-type/staff
- FFXIV, só ícones na janela: https://forum.square-enix.com/ffxiv/showthread.php?p=2528571
- EVE, os contratos: https://wiki.eveuniversity.org/Contracts
- Fallout, barganha: https://fallout.fandom.com/wiki/Barter_(Fallout) e https://fallout.fandom.com/wiki/Barter_(Fallout_3)
- Baldur's Gate 3, atitude e preço: https://bg3.wiki/wiki/Trading_and_item_pricing
- Escape from Tarkov, lealdade: https://guildorder.com/games/tarkov/wiki/trader-loyalty-system e https://commonsensegamer.com/?p=15121
- Cyberpunk 2077, o vermelho e o Street Cred: https://www.gamepressure.com/cyberpunk-2077/traders/z5df38
- WCAG 2.2, 2.5.7 (arrastar): https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements

Limites: a página do Item Piles não detalha o fluxo da troca (a documentação dele não abriu); Owlbear, Disco Elysium e o
Diablo IV não deram nada útil; os números de Tarkov e do 2077 mudam com as versões (usamos só o padrão, não o número).
