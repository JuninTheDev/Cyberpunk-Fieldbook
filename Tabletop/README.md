# Mesa da wiki

Um tabuleiro ao vivo dentro da wiki, por campanha. Tem cenas com mapa (imagem ou vídeo) e grade, tiles, tokens dos personagens e das fichas de NPC, névoa, visão pelas paredes com portas, luz e escuridão, régua com a DV por alcance, ping, rolagens do RED, iniciativa, combate (o Fluxo de Combate), chat e áudio (playlists com música e YouTube). O desenho segue o da mesa do Foundry, com as regras e os dados da wiki. A diferença principal: **o servidor decide o que cada pessoa recebe**.

**A meta é substituir o Foundry completamente** (decisão de 2026-10-20). O que falta, em ordem, está no [ROADMAP.md](ROADMAP.md).

A mesa entra pela wiki oficial: veja **Como ela está ligada na wiki**, no fim. O `testar.js` sobe a mesma wiki com dados de teste, sem mexer nos dados de verdade.

## Como testar

1. Dê dois cliques em **`testar-mesa.bat`**, ou rode `node Tabletop/testar.js`.
   - Na primeira vez, ele cria os dados de teste em `%LOCALAPPDATA%\FieldbookTeste\mesa-wiki`, fora do OneDrive. Quando o formato dos dados de teste muda, ele apaga os antigos e cria de novo.
   - São dois jogadores de mentira (Ana e Bruno), cada um com um personagem (Jax "Ferrugem", Solo; Iris "Nyx", Netrunner), com as armas e a armadura do catálogo da loja.
   - Para as armas de 2077: o Jax tem a Lexington (Power, com o Ricochete) e uma espingarda com cartucho; a Nyx tem a Chao (Smart, com a munição melhorada e o Neuroport) e a Kenshin (Tech, para carregar).
   - Para a ficha de jogo, o Jax tem:
     - 1.250eb e Humanidade 36/40 (EMP 3);
     - um armorjack médio guardado, para trocar;
     - balote para a espingarda;
     - caixas de munição com bala de verdade.
   - A ficha da wiki mostra os mesmos itens que a mesa.
   - São duas cenas: o beco e o diner do Frag Maps, que já estão no Foundry deste computador. O diner tem névoa.
   - No beco ficam dois Guarda-costas e um Netrunner escondido.
   - Com um backup completo do Foundry em `%USERPROFILE%\Backups\Night City Fieldbook`, o mundo dele entra sozinho: o mais novo do Foundry 14 (`foundry14-…`) ou, sem ele, o do 12.
     - A mesa de teste que já existe também recebe, sem perder nada, e só lê de novo quando há um backup mais novo.
2. **O mundo do Foundry à mão:** com o teste ligado, dois cliques em **`importar-mundo.bat`**, ou noutra janela:
   ```
   node Tabletop/importar-foundry.js
   ```
   - **O que vem do 14:**
     - as cenas, com o mapa, a grade, a margem, os tiles, as paredes, as portas, as luzes, a escuridão, as notas e os tokens. A cena com mais de um nível vira uma por nível;
     - as arquiteturas da NET e os pontos de acesso;
     - os atores, como fichas do mestre, com a pasta no grupo. O personagem da wiki não vira ficha: o token dele entra pelo vínculo;
     - as playlists. Os sons do mapa viram a playlist "Ambiente das cenas";
     - o diário, quando a mesa tem a aba dele. O que o jogador não podia ler fica só com o mestre.
   - **Rodar de novo não repete nada**, nem manda de novo o arquivo que já está na mesa. Se cair no meio, rode outra vez.
   - **Opções:**
     - `--listar` só mostra o que tem, sem ligar na mesa;
     - `--mundo "a; b"` escolhe os mundos (sem ele, todos os do sistema do Fieldbook), e `--cenas "A; B"`, as cenas;
     - `--tar ARQUIVO` usa outro backup (`.tar` ou `.tar.gz`), e `--dados PASTA`, a pasta Data de um Foundry;
     - `--sem-audio`, `--sem-npcs` e `--sem-diario` deixam essas partes de fora;
     - `--limite-mb N` muda o maior arquivo que vai (95 MB);
     - `--substituir` troca o que já veio. As notas e os desenhos que o mestre fez na cena ficam; os tokens voltam a ser os do Foundry.
   - **Para a wiki do servidor:** a senha do mestre vai numa variável, para não ficar no histórico do terminal. Com mais de uma campanha, entra na que está ligada ao mundo, ou na de `--campanha ID`.
     ```
     $env:MESA_SENHA = "…"; node Tabletop/importar-foundry.js --mundo protocolo --mesa https://wiki.SEUDOMINIO
     ```
   - **Do Foundry 12:** `--tar "…\foundry12-completo-2026-10-12.tar" --mundo edgerunners-storys`.
3. **Mestre:** neste computador, a wiki fica em `http://localhost:8010` e a mesa em `http://localhost:8010/mesa`.
4. **Jogador:** abra `http://localhost:8010/mesa` numa **janela anônima** (Ctrl+Shift+N) e clique num dos jogadores de teste. Só no teste, o botão **Testar como jogador** faz o mesmo.
5. **A ficha da wiki:** mexa no Jax na mesa e abra a ficha dele na wiki (Personagens). Ela mostra o mesmo de lá, em até 30 segundos:
   - o HP;
   - o dinheiro que você deu;
   - a armadura que ele vestiu;
   - a munição no pente.

   O HP mexido na ficha também volta para a mesa.
6. **Celular na rede de casa:** `$env:HOST='0.0.0.0'; node Tabletop/testar.js`. O terminal mostra o endereço.
7. **Começar de novo:** `testar-mesa.bat --limpar`.
8. **Depois de mudar o código da mesa:** feche a janela do teste (Ctrl+C) e rode de novo. O servidor carrega o código e a página uma vez só, quando liga: até reiniciar, ele entrega a página daquele momento. A página aberta mostra **A mesa foi atualizada** quando o servidor volta com código novo.

Teste automático (não abre navegador): `node --test Tabletop/` (79 testes).

## O que dá para fazer

**A tela** (a mesa limpa, como o Foundry 14):

- **O mapa ocupa a tela toda.** O resto flutua por cima dele.
- **Barra da direita:** a faixa de ícones (Chat, Combate, Fichas ou Personagem, Áudio e Cena) abre a aba por cima do mapa, e o mapa não encolhe.
  - **Recolher:** clique no ícone da aba aberta, na seta de baixo ou aperte **B**. O navegador lembra.
  - Recolhida, o ícone do Combate ganha uma bolinha quando a iniciativa muda.
- **Chat:** o registro ocupa a aba toda, com a caixa de mensagem embaixo.
  - O botão **Rolar** abre a bandeja: o teste de perícia, os dados e a lesão crítica. **Rolar**, no cartão do token, abre a bandeja com ele.
  - Com a barra recolhida, a caixa fica no canto do mapa, e as mensagens novas aparecem por cima dela e somem em uns 9 segundos. O mouse em cima segura, e o ataque esperando a defesa fica até resolver.
  - Com o chat fora de vista, o ícone dele ganha uma bolinha quando chega mensagem.
- **Canto de cima:** o menu ≡ (voltar para a wiki, a campanha, a conta e os atalhos) e a cena. O mestre troca a cena por ali, e **Levar todos** leva os jogadores para ela.
- **Canto de baixo:** a conexão, quem está na mesa e o som.
- **Ferramentas** (a coluna da esquerda):
  - só com ícone, em grupos: as de todos, as do mestre e as da vista;
  - ao passar o mouse, aparecem o nome, o atalho e como usar;
  - as opções da ferramenta escolhida abrem ao lado, como antes.
- **O token escolhido** (clique nele) ganha um HUD junto dele no mapa, como o Token HUD do Foundry. O HUD some enquanto o token é arrastado.
  - **O HP:** − e +, ou escreva o número; "−5" e "+5" somam.
  - **Os botões:** Atacar, Rolar e Lanterna. O mestre também tem Esconder e Pôr no combate.
  - **O cartão** abre na aba **Token** da barra: as armas e a munição, o ataque e, para o mestre, o dano à mão, a aparência e a nota. Abre pelo botão do HUD ou por um duplo clique no token.
- **O Painel Tático** (como o módulo do Foundry), na base do mapa: o retrato do personagem em pé sobre a barra (uma imagem por estado de ferimento), o HP (−5 −1 +1 +5, o número, a roda do mouse), a armadura, a Humanidade, a Sorte, o Death Save, os atributos (um clique rola), as armas (ATK abre o ataque na barra, DMG rola o dano, ↻ recarrega), a iniciativa, o Fim do turno, o Facedown e as perícias (a ★ põe a perícia no painel).
  - **Quem aparece:** o token escolhido (o seu; o mestre, qualquer personagem ou NPC) ou, sem nenhum, o seu personagem. O alfinete fixa um.
  - **H** recolhe e abre (o navegador lembra). O jogador começa com ele aberto; o mestre, recolhido. Aberto, o HUD junto do token some, e o chat do canto e os avisos sobem.
  - **O retrato** (o botão do painel, o botão direito no retrato, ou Fichas → **Retrato do painel**): uma imagem para cada estado (Sem ferimentos, Levemente, Gravemente e Mortalmente Ferido, Morto). O estado sem imagem usa a do estado mais leve, com o efeito automático (tinta, falha de sinal, o cinza do FLATLINE). O dono escolhe (o mestre também), e ajusta o modo (em pé ou moldura), o tamanho, o deslocamento e o espelho. O jogador envia só a imagem do retrato (PNG, JPEG ou WebP, até 8 MB).
  - **Fim do turno:** o jogador passa a vez do token dele (só na vez dele).
  - **O estilo** (a paleta no painel): o tema (Morana, Arasaka, Militech, Netrunner, Kang Tao, Nômade, Clássico, Monocromático) ou as cores à mão, a fonte, os cantos, a opacidade, o brilho, as linhas de varredura, as animações, o compacto, o retrato (altura, lado, efeitos), o tamanho, a posição (arraste pela alça ⋮⋮; dois cliques voltam para a base), as seções e as peças, e os botões de HP. Vale para este navegador.
    - **Compartilhar:** Copiar código gera um texto PT1:… que outro jogador cola. O código do Painel Tático do Foundry também serve.
    - **Mestre:** Usar como padrão da mesa: quem não mudou o próprio estilo passa a ver o seu. Voltar ao padrão da mesa esquece o estilo do navegador.
  - No celular, o painel fica de fora (o HUD junto do token faz o trabalho).
- **Celular:** a barra é a folha que sobe de baixo, pelo botão **Painel**. Ela abre pela metade, com o mapa em cima.
  - **A alça** no alto da folha: tocar troca metade e tela cheia; arrastar para cima enche, e para baixo baixa (da metade, fecha).
  - Com a folha aberta, o HUD do token fica acima dela.
- **A cena inteira** (0 ou a ferramenta Cena) enquadra no que sobra livre: sem a barra aberta, a pastilha e as ferramentas.

**Mestre**

- **Cenas** (aba Cena): **Criar cena** abre uma janela com o nome, a pasta e o fundo: um mapa (imagem PNG, JPEG ou WebP, ou vídeo WebM ou MP4) ou só a grade. **Configurar** abre a da cena que você vê, em abas: Básico, Grade, Luz e visão, Névoa e Som.
  - **As pastas:** como no Foundry, as cenas podem ficar em pastas, no alto da lista. O botão direito na cena tem **Pasta ▸** (pôr numa pasta, criar uma ou tirar dela); arrastar a cena para a pasta também põe. O botão direito na pasta cria uma cena nela, renomeia ou desfaz a pasta. A pasta fechada fica fechada neste aparelho; a busca abre a da cena achada.
  - **Grade:** quadrada ou sem grade (sem grade, a régua mede em linha reta e o token não encaixa).
  - **Unidade:** "m" nas cenas da mesa, "bit" nas arquiteturas da NET.
  - **Ajuste** (Configurar → Grade): olhando o mapa; a grade fica amarela até você salvar.
  - **O cartão da cena:** o clique olha a cena sem levar os jogadores; o ▶ leva todos para ela. Configurar, Fixar no alto da tela, Copiar para ▸ e Apagar ficam no botão direito do cartão (no toque, segure o dedo).
  - **Cena importada do Foundry:** vem com os tiles (o tile escondido só o mestre vê, pela metade) e com as paredes, as portas, as luzes e a luz da cena.
- **Paredes** (ferramenta W): arraste para desenhar parede, porta, porta secreta ou janela (vê, não passa). A ponta gruda na grade e nas outras paredes; Shift solta.
  - Clique numa parede para trocar o tipo ou apagar (Delete).
  - **Visão pelas paredes** (Configurar → Luz e visão): cada jogador vê só o que os tokens dele veem. **Esquecer o explorado** apaga a penumbra de todos. O explorado de cada jogador fica no servidor: aparece igual em outro aparelho.
  - **Ver como** (o olho na barra, ou a tecla O): o mapa aparece com os olhos do token escolhido (a visão, a névoa e o que a pessoa dele já explorou). De novo, volta a ver tudo.
- **Portas:** clique no ícone abre e fecha; com Shift, tranca. A porta secreta só você vê.
- **Luz** (Configurar → Luz e visão): **Luz global** deixa a cena toda clara. Sem ela, cada token vê o alcance da visão dele (30 m, se você não mudar) e o que as luzes iluminam. **Escuridão** escurece a tela de todos; as luzes abrem clareiras.
  - **Luzes** (ferramenta L): clique no mapa para pôr uma, com a luz clara, a penumbra (em metros) e a cor; clique numa para escolher, arraste para mover, Delete apaga. A escondida só você vê. O ângulo faz o cone (a direção 0 aponta para baixo e gira no sentido do relógio), e a luz pode tremular, pulsar ou falhar como neon.
- **Veículos:** a ficha de NPC do tipo Veículo (a moto do Foundry já vem assim) entra na cena com o SDP no lugar do HP, os assentos e 2 quadrados.
  - **Embarcar:** arraste o seu token para cima do veículo (ou **Entrar** no cartão, a até 2 quadrados). Cabe o número de assentos; o mestre embarca de qualquer lugar.
  - **Dentro:** o token fica no lugar do veículo (o alcance, a visão e o combate contam dali), aparece menor por cima dele e anda junto. O primeiro a entrar dirige; **Dirigir** no cartão troca.
  - **Mover:** quem dirige arrasta o veículo, e todos vão juntos (a parede segura o veículo).
  - **Descer:** arraste o token para fora (perto do veículo) ou **Descer** no cartão (um lugar livre ao lado). Tirar o veículo da cena deixa todos ao lado.
  - O veículo não entra na iniciativa (quem age é o motorista).
- **NET** (em fases; a primeira: as arquiteturas e o netrunner):
  - **A aba NET do mestre:** as arquiteturas da campanha. No alto, **Nova** e **Gerar** (uma janela: as tabelas do CORE, básica, padrão, incomum ou avançada: 3d6 andares, os ramos, o lobby; ou um dos três **exemplos** do NET Architect). As que vieram do Foundry também aparecem. Clicar na arquitetura abre o editor; o botão direito tem **Duplicar** e **Apagar**.
  - **O editor:** a grade de andares (a linha é o andar, a coluna é o ramo; o andar 1 do ramo A sai do ponto de acesso). Clique num **+** para criar um andar; arraste um andar para mover (em cima de outro, os dois trocam). O andar escolhido mostra o que há nele: senha, arquivo e nó de controle com a DV, Black ICE (os 12 do livro, com os números), demônio (Imp, Efreet, Balron) ou netrunner inimigo (uma ficha de NPC), com o nome e a descrição (o que o Eye-Dee e o Control revelam).
  - **Só o mestre recebe** as arquiteturas.
  - **O netrunner no cartão** (o dono e o mestre): o rank de Interface (a Role de Netrunner, a principal ou a segunda), as Ações NET por turno, o cyberdeck equipado com os slots, os programas dentro dele (a classe, o ATK e a REZ) e o hardware. O NPC, pela perícia Interface.
- **Luta** (como a do sistema do Foundry 14; a wiki, "Agarrar e arremessar", "Escudo humano" e "Movimentos de artes marciais"):
  - **Agarrar:** no Atacar, com Desarmado (briga), o modo **Agarrar** contra quem está a até 2 m. Os dois rolam DEX + Briga, e o empate é de quem resiste (ele rola na hora, como a esquiva do corpo a corpo).
  - **Agarrados:** os dois têm −2 em tudo (o ataque, a defesa e o teste pelo token). Quem é agarrado não anda sozinho e é arrastado; ninguém usa arma de duas mãos. No mapa, uma faixa liga os dois, com o rótulo do agarrão.
  - **O bloco Luta do cartão:** quem agarra tem **Estrangular** e **Derrubar** (o BODY dele direto no HP, sem a armadura), **Escudo humano** e **Soltar**; quem é agarrado, **Escapar** (também no HUD).
  - **Escudo humano:** os tiros em quem agarra vão no agarrado, que não esquiva (o corpo a corpo e o tiro mirado na cabeça não). Morto, ele vira um escudo com HP igual ao BODY; quebrado, o agarrão acaba.
  - **Caído e inconsciente:** caído, o token não anda até **Levantar-se** (no cartão e no HUD); inconsciente, não age nem esquiva. O mestre marca e tira no bloco Luta.
  - **Arremessar:** a arma branca ganha o modo **Arremessar** (DEX + Atletismo contra a DV do lança-granadas, até 25 m; não ignora metade do SP). A arma fica **no chão** até **pegar** (uma Ação).
  - **Artes Marciais:** cada forma da ficha (Aikido, Judô, Karatê, Taekwondo) vira uma arma no Atacar, com o dano pelo BODY e metade do SP.
    - **Os golpes:** Quebra-ossos e Ponto de pressão (no corpo ou na cabeça, −8: a lesão do golpe) e Voadora (até 4 m; o alvo cai).
    - **Os movimentos contra a DV:** Desarme, Quebra-armadura e Contra-queda são modos da arma da forma, com o alvo. Aperto de ferro, Escape de agarrão e Recuperação ficam no bloco Luta.
  - **O requisito "neste turno":** no combate, a mesa confere pelo registro do turno (quem acertou o quê, quem desviou, quanto andou), e a prévia mostra ✓ ou o que falta. O mestre confirma por cima (o acerto resolvido à mão). Fora do combate, quem age confirma.
  - **O cartão da luta** vai para o chat, com as rolagens e o HP (o de NPC, só o mestre). O mestre desfaz.
- **Áreas e desenhos** (ferramenta A, para todos), como os Measured Templates e os Drawings do Foundry:
  - **As formas:** o círculo (arraste do centro: a explosão), o cone (da ponta para onde abre; 90°, 45° para cada lado, como o cartucho), a linha (do começo ao fim, com a largura), o retângulo (de canto a canto) e o traço livre.
  - A ponta encaixa a cada meio quadrado; Shift solta. A medida aparece em metros.
  - **Escolher:** clique numa área. Ela mostra quem está dentro (o centro do token), com um anel em cada um. A sua arrasta e apaga (Delete); a cor e a medida mudam pelas opções.
  - **Quem vê:** todos na cena. O mestre pode fazer as dele só para ele ("As novas só para mim"). O jogador desenha só na cena aberta e mexe só nas dele; o mestre mexe em todas.
  - **Apagar as minhas**, e o mestre **Apagar todas**.
- **Notas** (ferramenta J): clique no mapa para pôr um alfinete.
  - **O que ele abre:** um handout (título, texto e imagem) e, se quiser, uma página da wiki. Cole o endereço da página: fica o que vem do # em diante.
  - **Quem vê:** só você; os jogadores, quando um token deles vê o ponto (a névoa e as paredes contam); ou os jogadores, sempre.
  - Clique numa nota para editar, arraste para mover, Delete apaga.
  - **Mostrar a todos** abre a nota na tela de todos os jogadores, mesmo a que só você vê no mapa.
- **Tiles** (ferramenta T): **Pôr um tile** envia a imagem ou o vídeo para o meio da tela.
  - Clique para escolher e arraste para mover; o quadrado amarelo no canto muda o tamanho. A grade encaixa; Shift solta.
  - Na barra: transparência, girar, esconder dos jogadores, para a frente ou para trás, e apagar (Delete).
- **Margem** (Configurar → Básico, em quadrados): a faixa em volta do mapa onde o token pode esperar, fora dele. A das cenas do Foundry vem junto.
- **Em jogo e a loja da campanha:** pôr o token de um personagem numa cena põe ele em jogo.
  - A criação trava para o jogador, como depois da importação no Foundry.
  - As compras viram pedidos na Loja da wiki. Você aprova lá (Personagens → Loja), e a wiki entrega na hora: confere o dinheiro, desconta, registra no extrato e põe os itens na ficha e no token (em até 4 segundos), com a arma carregada.
  - Sem dinheiro, o pedido fica aprovado com o motivo, e você tenta de novo depois.
  - O personagem ligado ao Foundry continua recebendo pelo Foundry.
- **O NPC vendedor** (o cartão do token do NPC → **Abrir banca**): o jogador compra e vende na cena, e o dinheiro e os itens vão direto para a ficha.
  - **Montar:** a fala, o que ele compra (nada, de tudo, ou só o do ramo; paga metade do preço), o dinheiro dele e a prateleira. Os itens entram pelo nome ou por categoria até um preço; cada um tem a quantidade (vazia: não acaba) e o preço.
  - **O jogador:** com o personagem a 4 m, sem parede no meio, o clique no **€$** do token (ou o aviso **Banca** embaixo do mapa) abre a janela: quantos levar, o que vender e a diferença numa frase.
  - **Com o mestre** (o padrão): o negócio chega como proposta. Você fecha, propõe outro preço (a pechincha) ou recusa, com uma fala. **Balcão aberto:** fecha sozinho pela tabela.
- **Instalar cyberware** (aba Fichas → **Ficha**, na aba Cyberware da janela): o que a loja entregou chega sem instalar.
  - Escolha onde: shopping, clínica ou hospital (a DV da cirurgia e o preço, a partir do mínimo da peça). O chipware encaixa no soquete, sem lugar.
  - **Cobrar** tira o preço do dinheiro. Desmarque quando o Medtech do grupo instala (ele rola Cirurgia contra a DV) ou já foi pago.
  - A perda de Humanidade: rolar (o servidor rola), fixa ou nenhuma. A máxima cai 2 (4 o borgware). A opção espera a base instalada.
  - Instalar pede confirmação, porque não se desfaz. O registro mostra os dados a você e ao dono.
- **Ficha de jogo** (aba Fichas → **Ficha**, em cada personagem; abre numa janela, com o ajuste na aba Registro):
  - **Os números:** a Humanidade (com o EMP), o dinheiro, os Pontos de Melhoria e a reputação.
  - **Mudar:** escolha o número, ponha quanto soma ou tira e o motivo ("pagamento do fixer", "terapia"). Vai para o extrato da ficha e para o registro, que só você e o dono do personagem veem.
  - **Limites:** o dinheiro não fica negativo; a reputação vai de 0 a 10; a Humanidade não passa da máxima.
  - **O inventário:** o uso de cada item (equipado, carregando, guardado) e a quantidade da munição e do equipamento (a granada que foi, a caixa que o grupo achou).
- **Tokens** (aba Fichas): arraste para o mapa (ou use o ⊕, que põe no centro da vista) os personagens da campanha e as fichas de NPC: as suas e o elenco do Protocolo Morana ficam na lista; as da wiki (o livro, o Mission Kit, o Black Chrome) e o token livre, na janela **Criar NPC**. **Trazer o grupo** põe os personagens que faltam, um por quadrado.
  - O NPC entra escondido, se você quiser.
- **Suas fichas de NPC** (aba Fichas, "seu" na lista): **Criar NPC** → Do zero, ou Do livro → **Usar** (uma cópia da wiki, para mudar); **Editar**, **Duplicar**, **Mover para a pasta**, **Copiar para ▸** e **Apagar** ficam no botão direito da linha (no toque, segure o dedo).
  - A ficha: nome, grupo, tipo, HP, SP, os STATs, as perícias com a base (STAT + nível; o nome em português ou em inglês), as armas, as notas e a imagem do token.
  - **Black ICE:** o SPD no REF, o REZ no HP, e ATK, DEF e PER nas perícias. **Veículo:** o SDP no HP e a velocidade de combate no MOVE.
  - O token copia a ficha quando entra na cena, com as notas na nota do mestre. Mudar ou apagar a ficha depois não mexe no token, como no Foundry.
  - Os jogadores não recebem nada das suas fichas.
  - **Do Foundry:** a importação traz os atores que não são a ficha da wiki sem mudança: as variantes (a MaxTac, os Tyger Claws), os feitos à mão (Dan, Elias Varga), o Cyberpsycho, o Black ICE Wisp e a moto. Ficam de fora os personagens (Qyan entra pela ficha da wiki), os mooks iguais aos do livro, o contêiner vazio e o modelo de Black ICE do sistema.
  - Também há o token livre: um drone, um carro, uma porta.
- **Cartão do token** (aba Token): mexa no HP (−5, −1, +1, +5 ou o número), esconda ou mostre e veja as armas do NPC. **Atualizar da ficha**, Marcar morto e Tirar da cena ficam no **Mais**.
  - **Configurar o token** (a engrenagem do cartão, ou o ⋯ do HUD): uma janela como a do Foundry, em abas. Identidade: o nome, o HP máximo (do NPC e do token livre), escondido e a nota (só sua). Aparência: a imagem, o tamanho (1 × 1 a 4 × 4) e a cor. Visão: o alcance e se enxerga no escuro (o que está no alcance aparece claro, em tom frio). Luz: a luz que o token leva. O Salvar grava tudo e fecha. O personagem usa o retrato da ficha.
- **Névoa** (ferramenta N): pinte para revelar; com Alt, cobre. Revelar tudo e Cobrir tudo ficam em Configurar → Névoa.
- **Combate** (aba Combate, como o Combat Tracker do Foundry): **Começar combate** rola a iniciativa (REF + 1d10) para todos os tokens não escondidos.
  - Empates rolam de novo.
  - **Próximo ▶** (no pé da aba) passa a vez e conta as rodadas; o ◀ volta a vez e o quadrado encerra. Quem morreu perde a vez; o Mortalmente Ferido faz o Death Save no começo da vez.
  - Para corrigir uma iniciativa, mude o número. O olho e a caveira de cada linha escondem e marcam morto; o botão direito na linha tem Ir até o token e Tirar do combate.
- **Ataque do NPC:** pelo cartão do token, como o jogador. Quando o NPC é atacado, a pergunta da defesa abre para você.
  - A defesa que um jogador ainda não decidiu aparece na aba Chat, com o total, e você pode decidir por ele.
  - **Dano à mão**, **Estabilizar**, **Marcar morto** e **Tirar Suprimido** ficam no cartão.
  - **Desfazer** no cartão do ataque volta o HP, o SP, as lesões, a bala, a carga Tech e o ferrolho.
- **Efeitos do combate:** o tiro, a explosão e o golpe aparecem no mapa, com o som, para quem os vê. Na aba Áudio, **Efeitos do combate** tem o volume (soltar toca uma prova) e o quanto aparece (**No mapa**: Automático, Completos, Reduzidos, Só o texto ou Desligados), só no aparelho de cada um. O agarrão, o Death Save, a recarga, os perigos, o quickhack e o golpe da NET também aparecem, para quem recebe o cartão no chat (a recarga, para quem vê o token). O fogo e o choque ficam no token enquanto durarem.
- **Barra de atalhos:** acima do Painel Tático, as teclas **1 a 9** atacam com uma arma, recarregam, rolam uma perícia, um atributo, o Facedown ou dados, ou dizem uma frase no chat. Começa com as armas à mão e as perícias favoritas (★). O botão direito (ou o **+**) troca, e arrastar muda de lugar. Cada personagem e cada NPC tem a sua, guardada neste aparelho. Aparece no combate ou com um token escolhido; em ≡ › Tela dá para deixar sempre ou nunca. No celular, não aparece.
- **Interface que esmaece:** sem o mouse em cima, as ferramentas, o painel e os atalhos ficam mais apagados. O chat, nunca; o painel e os atalhos, não na sua vez. Em ≡ › Tela: não, um pouco (o padrão) ou bastante.
- **Dados 3D:** os dados de cada rolagem rolam por cima do mapa, na cor de quem rolou, e param na face que saiu (o 10 e o 1 do teste chamam o segundo d10). O dano é vermelho, e a defesa, escura. Vê quem recebe o cartão no chat, que fica embaçado até eles pararem. Na aba Áudio, **Dados 3D** escolhe, só no seu aparelho: de todos, só os seus ou desligados. O som usa o volume dos efeitos do combate. A iniciativa não rola na tela, e quem pediu menos movimento ao sistema não vê os dados.
- **Token dinâmico:** a imagem do token muda com a direção em que ele anda, a arma na mão, o ferimento, a queda e a morte, com o passo quando caminha. Na ficha (a do personagem, pelo dono ou pelo mestre; a do NPC, pelo mestre), **Token dinâmico** abre a janela:
  - **Cortar uma folha** (PNG ou WebP com o fundo transparente): diga a grade e o que é cada linha. Ou **Imagens já cortadas**, com o nome padronizado (`nome_parado_045.webp`, `nome_mirando_270.png`, `nome_ferido-leve.webp`, `nome_morto.png`).
  - O tamanho, a calibração dos ângulos e a prévia ficam ao lado. O que falta usa a imagem mais parecida. Desligado, o token volta à imagem de sempre.
  - Quem anda ou ataca vira sozinho. Para virar à mão, com o token escolhido: Shift e a roda do mouse, ou o botão do HUD.
  - O personagem mira com uma arma equipada na ficha; o NPC, enquanto está no combate. A arte do NPC vale para todos os tokens dele.
- **A fumaça:** a granada de fumaça que acerta deixa a nuvem no mapa (10 × 10 m) por 20 rodadas. O mestre a move ou apaga com a ferramenta **Áreas e desenhos** (A); o desfazer do ataque também a tira.
- **Áudio** (aba Áudio), como as playlists do Foundry e o yt-jukebox:
  - **Playlists:** **Criar playlist** (no alto da aba) pede o nome e o canal; aberta, a playlist tem o campo do link e o botão de enviar. A busca acha a música ou a playlist.
    - **Enviar música:** MP3, OGG, M4A, WAV ou FLAC.
    - **Link do YouTube:** o link de um vídeo vira uma música (o título chega sozinho, um pouco depois). O link de uma playlist do YouTube, ou de um mix, traz todas as músicas dela.
  - **Canais:** cada playlist toca no canal dela, **Música** ou **Ambiente**, e os dois tocam juntos (a trilha e a chuva).
  - **Tocar:** **▶** na música toca para todos; **▶** na playlist toca a playlist inteira. O que toca fica com **■**, que para.
    - **Ordem** (Configurar a playlist): em ordem ou aleatória, e **No fim, começar de novo**.
    - **Controle:** em **Tocando agora** (só o canal que toca), pausar, continuar, ir para um ponto (arrastando a barra), próxima e parar. **Parar tudo** (no alto) para a música e o ambiente.
  - **Sem o mestre:** a música passa para a próxima mesmo com a página do mestre fechada, enquanto houver alguém na mesa. Com a mesa vazia, ela espera alguém entrar.
  - **Cada música** (o botão direito ou o ⋯):
    - **Repetir esta música** (o ambiente, um tema);
    - para cima, para baixo e **Mover para** outra playlist;
    - **Configurar…**: o nome e o volume dela, para todos;
    - **Tirar da playlist**.
  - **Cada playlist** (o botão direito ou o ⋯): **Configurar…** (o nome, o canal e a ordem) e **Apagar a playlist**.
  - **Música da cena** (Configurar → Som): a música, ou a playlist inteira, que toca quando a cena abre. Se ela já está tocando, continua de onde está.
  - **Quem avança:** a sua página. Quando a música acaba, ela pede a próxima; deixe a mesa aberta enquanto toca.
  - **Quem chega no meio** ouve do mesmo ponto que os outros.
- **Ping com Shift:** traz a tela de todos para o ponto.
- **Seu cursor e sua régua** podem ficar só com você (no pé da aba Cena).

**Jogador**

- Vê só a cena aberta e arrasta o próprio token (as setas movem um quadrado).
  - **Dar a volta:** no arrasto, Espaço ou o botão direito marca uma parada e Backspace tira. A linha muda de cor ao passar do MOVE (andar) e do dobro dele (correr). Nenhum trecho atravessa parede.
- **Ao arrastar:** a distância aparece contra o MOVE (anda MOVE × 2 m, corre o dobro), em verde, amarelo ou vermelho.
- **Régua** (R): quadrados, metros e a DV por alcance de pistola, SMG, espingarda, rifle de assalto e sniper (a tabela da wiki).
- **Áreas e desenhos** (A): o círculo da granada, o cone, a linha, o retângulo e o traço livre; clicar numa mostra quem está dentro. Você mexe só nas suas.
- **Aba Personagem:** os STATs e as perícias da ficha. Tocar numa perícia rola STAT + perícia + 1d10.
  - **Os números:** a Humanidade (com o EMP), o dinheiro, o IP e a reputação; só o mestre muda.
  - **O inventário:** cada item equipado, carregando ou guardado.
    - A armadura vestida dá o SP, e a pesada tira de REF, DEX e MOVE (já nos números).
    - Vestir outra no mesmo local tira a que estava, e cada uma guarda a própria ablação.
    - A arma guardada (em casa, no carro) não aparece no ataque.
- **Recarregar** (cartão do token): a munição sai da caixa da ficha. Com mais de uma que serve, escolha qual: o balote tira o cartucho da espingarda, e o que estava no pente volta para a caixa. Sem munição, não recarrega.
- **Só para o mestre:** a rolagem fica só entre o jogador e o mestre.
- **Visão:** com a visão ligada, vê o que o token dele vê; o que já viu fica na penumbra. No escuro, vê o alcance do token e o que está iluminado; **Acender a lanterna** (cartão do token) ilumina em volta dele, para todos. Clique na porta abre e fecha. Parede e porta fechada param o token (a linha do arrasto fica vermelha).
- **Atacar** (cartão do token): a arma da ficha, o modo (tiro, mirado, ricochete, autofogo, supressivo, cartucho, corpo a corpo, explosivo), o alvo (na lista ou no mapa), o local e a Sorte. A prévia mostra a DV pelo alcance e os ajustes da arma.
- **Armas de 2077** (Mission Kit, como o módulo do Foundry aplica): a arma mostra a classe embaixo do nome (**Power**, **Smart** ou **Tech**, ou "Rebuild" quando é um Rebuild instalado).
  - **Power:** o modo **Ricochete** (−4; −2 com o Ballistic Coprocessor), e a lesão crítica causa 10 de dano bônus em vez de 5.
  - **Smart:** +1 no ataque à distância, e só dispara com o Neuroport, Interface Plugs ou Subdermal Grip instalado (o cartão avisa "sem conexão Smart"). Com a munição **Smart melhorada**, errou a DV (ou a esquiva) por 5 ou menos: o servidor rola a segunda chance, 14 + 1d10 com as penalidades do tiro.
  - **Tech:** **carregar** no cartão (gasta a Ação de Movimento; a Burya, não). Carregada, o próximo ataque ignora metade do SP; a carga sai no tiro ou em 20 rodadas (a Omaha fica até o fim do turno).
  - **As regras de cada arma:** balas por tiro (e o dano com menos balas), a trava de balas mínimas, o dano fixo, o dano do tiro mirado (a Unity), os dois canos (a Palica), o segundo alvo a até 4 m (a Kappa), o ferrolho (a Grad: **manejar o ferrolho** antes do próximo tiro), a coronha recolhida (a Dian, −1), só Smart melhorada (a Zhuo) e a lesão de quem não aguenta o coice (a Carnage sem BODY 10, a Burya sem braço reforçado).
  - **Qualidade excelente:** +1 no ataque, em qualquer arma.
- **Espingarda com cartucho:** um ataque contra DV 13; se acertar, 3d6 (rolado uma vez) em todos à frente, até 6 m e à vista (a parede tapa). "À frente" é até 45° para cada lado da linha até o alvo escolhido. REF 8+ esquiva. Com cartucho no pente, a espingarda só faz cartucho; com balote, só tiro; sem saber a munição (NPC), os dois.
- **Defender:** quando alguém ataca o token dele, a pergunta aparece na tela, sem o total do ataque: esquivar (REF 8+ contra tiro; corpo a corpo, sempre) ou aguentar. Sem resposta em 60 segundos, aguenta.
- **Chat** (embaixo do registro): para todos, só para o mestre ou sussurro a um jogador. `/r 2d6` rola.
- **Notas:** um clique no alfinete (com a ferramenta Mover) abre a nota: o handout e, se tiver, a página da wiki. Esc fecha. O jogador só vê o alfinete que o mestre deixou ver; o "quando um token vê" aparece quando o token chega perto, como no Foundry.
- **Som:** ouve o que o mestre toca.
  - **Ligar:** o navegador só toca som depois de um clique na página. Até lá, o canto de baixo mostra **♪ Ligar o som**, e o primeiro clique liga. No celular também.
  - **Topo:** o botão mostra a música que toca e abre a aba Áudio.
  - **Volume:** a aba Áudio mostra o que toca, com o volume dele (o da música e o do ambiente), que fica só no aparelho dele.
  - **Vídeo:** o do YouTube aparece num quadro no canto da tela. O **–** esconde o quadro, e a música continua.
  - **O que ele não vê:** as playlists do mestre; recebe só o que está tocando.

**Rolagens**

- **Quem rola:** o servidor rola, pela ficha que está no servidor.
  - A ficha é a que o Foundry mandou para a wiki ("Na mesa"); sem ela, a da criação.
  - Ninguém escolhe o próprio número.
- **Regras do RED:**
  - 10 natural rola mais 1d10 e soma, e 1 natural rola e subtrai, uma vez só (p. 130);
  - Gravemente Ferido tira 2 de tudo, e Mortalmente Ferido, 4;
  - dois 6 nos dados de dano avisam a lesão crítica (+5 direto no HP);
  - **Lesão crítica** rola 2d6 na tabela do corpo ou da cabeça.
- **NPC:** a ficha do livro já traz a base (STAT + perícia), e a rolagem usa a base.

## Gestos, atalhos, condições, listas e diário

- **Vários tokens:** no Mover, arrastar no vazio escolhe os do retângulo; **Shift** + clique soma ou tira. Mover, esconder, apagar e pôr no combate valem para todos. O mapa anda com o botão direito ou o do meio (no toque, com um dedo).
- **Menu do token:** o botão direito num token (no toque, segurar o dedo) abre a ficha, atacar, combate, esconder, travar, as condições, virar, o tamanho, copiar e apagar, só o que a pessoa pode. O botão direito no vazio (no toque, segurar o dedo no vazio): ping, trazer todos, colar, desfazer. Com o mouse, segurar o clique parado faz o ping.
- **Teclado:** **Delete** apaga (com Desfazer), **Ctrl+C**/**Ctrl+V** copia o NPC para o ponto do mouse ("Guarda-costas 3"), **Ctrl+Z** desfaz (o que a própria pessoa fez no mapa; os itens do chão não voltam nem se copiam), **Tab** passa de token, **Espaço** centraliza no token da vez, **.** passa a vez (o mestre passa a de qualquer um e fica com o token da vez escolhido; o jogador encerra a dele), **H** esconde e mostra o token escolhido (o mestre), **Shift+H** recolhe e abre o Painel Tático, **Shift+Espaço** pausa (o mestre), **F** limpa a tela (sobra o mapa; a âncora no canto de cima volta, com as mensagens que chegaram; furam a tela limpa a vez, a defesa, a pausa, as mensagens do chat, as defesas que o mestre espera e, na sua vez, o Painel Tático), **?** mostra todos os atalhos. Nada dispara num campo de texto.
- **A vez e o ataque:** a faixa da vez, no alto, tem o **Próximo** (o mestre) e o **Fim do turno** (o jogador da vez), também no celular. Quem está noutra aba vê o aviso no título dela ("▶ Sua vez", "▶ Ataque!"), e o celular vibra; a pergunta da defesa abre com o foco no botão padrão. O alvo padrão do ataque é do outro lado (o personagem mira o NPC mais perto; o NPC, o personagem), e o segundo tiro vai no mesmo alvo. O cartão do ataque diz por que o alvo não esquivou (o REF abaixo de 8 contra tiro, a perna, inconsciente).
- **A Sorte:** no teste pela bandeja, o campo Sorte (só rolando pelo token do personagem, até o que ele tem); no Painel Tático, cada clique na Sorte arma +1 para o próximo teste ou ataque dali. A Sorte e o MOVE não rolam como atributo, e a roda do mouse não mexe no HP.
- **As cores:** o amarelo é a vez (a faixa e os arcos que giram no token) e a ação principal; o ciano é o escolhido (o token, a ferramenta e a aba); o vermelho, o inimigo, o dano e o que destrói. O botão pequeno de apoio é neutro. As contas nunca ficam com o vermelho, o amarelo, o laranja, o verde, o ciano ou o violeta (o sussurro); cada conta da campanha recebe uma cor que ninguém dela tem (com mais de cinco, repete a menos usada), gravada na mesa (`cores` no `mesa.json`). O mestre e o personagem sem dono são osso. A bolinha de algo novo na aba é osso; amarela quando é com você agora (o sussurro do mestre, a sua vez). A barra de HP aparece no token ferido (e no escolhido e no do mouse).
- **O que cobre o mapa:** a área livre (onde a cena se enquadra e onde o token novo entra) desconta o que flutua por cima, pela lista do `areaLivre` no `mesa.js`. Uma barra nova entra por `Mesa.obstaculo(seletor, lado, { quando, fixo })`.
- **Duas campanhas abertas:** a mesa de cada campanha abre numa aba do navegador, e uma não muda a outra. A campanha fica no endereço (`/mesa?campanha=…`) e, com a aba da barra, no `sessionStorage` da aba: recarregar volta a ela, mesmo com outra campanha aberta por último (o `localStorage` fica como o padrão de uma aba nova). As pastas abertas do diário e os grupos de NPC abertos são de cada campanha (`mesa:<campanha>:…`); a barra, o painel, o volume e o cursor, da pessoa no aparelho.
  - **O título da aba** diz a campanha e a cena ("Protocolo Morana · Beco atrás do clube · Mesa").
  - **Quem joga em duas campanhas ou mais** vê o nome da campanha na pastilha ("PROTOCOLO MORANA › cena"), que abre o menu; no menu, as **Mesas**: a desta aba marcada, e as outras com **Abrir aqui** e **↗** (noutra aba).
  - **O som toca numa aba só:** as abas da mesa combinam pelo `BroadcastChannel`. Das que têm som, toca a do último **Tocar aqui**; sem clique, a que começou primeiro. A outra fica no volume zero, no ponto certo, e o botão do som diz "♪ tocando em: Morana · Tocar aqui". A dona que fecha passa o som à outra.
- **A mesa discreta:** o que flutua no mapa (a pastilha, as ferramentas, o rodapé, o som, o HUD do token, o chat do canto) é vidro escuro com desfoque e sombra, sem moldura; a barra aberta continua opaca, para ler.
  - **≡ › Tela** liga e desliga, com palavras: a **Barra lateral** (B), o **Painel** (Shift+H), **Quem está na mesa** e o **Chat no canto** (desligado, com a barra recolhida, só as mensagens novas aparecem no canto). **Restaurar o padrão** volta ao do papel: a jogadora começa com a barra recolhida, o mestre com ela aberta. Fica lembrado no aparelho. A vez e a defesa nunca se escondem.
  - **Sem lugar no rodapé,** quem está na mesa vira o chip "3 na mesa", que abre a lista.
  - **As cores dos avisos:** o novo é osso; o que precisa de você agora (a vez, a defesa, o sussurro do mestre) é amarelo, com um clarão; o que deu errado é laranja; o vermelho é do inimigo e do dano. Na tela limpa, a âncora acende com o sussurro do mestre e pulsa na sua vez.
  - **A barra do combate** fica na linha da pílula: a rodada, os retratos na ordem (o da vez com o anel amarelo) e de quem é a vez; o mestre tem o ◀ e o chip "N defesas", que abre o chat. Sem lugar, os retratos saem e o "R1 ▾" abre a ordem numa lista.
  - **O painel começa numa linha** de 56 px: o retrato (abre a ficha), o HP, o SP, a Sorte, a arma com o pente, Atacar, Rolar e o Fim do turno. O ▴ abre o painel inteiro, e o ▾ dele volta à linha.
  - **A coluna do mestre** tem Mover, Régua, Áreas, Ping, Névoa e **Construir ▸**, que abre ao lado as paredes, os tiles, as luzes, as notas, a NET, os itens e o Ver como (a tecla de cada uma também abre). O zoom fica embaixo, à esquerda da barra.
  - **Fixar o chat** (no chat do canto) deixa o registro ali, com rolagem, sem sumir.
  - **A defesa** é um cartão embaixo, acima do painel, sem escurecer o mapa.
  - **No celular,** sem a coluna de ferramentas: o dock embaixo tem o seu personagem com o HP (abre a ficha), o Chat, o Rolar e o ⋯ (as ferramentas, a cena inteira e o seu token).
  - **A jogadora vê 15 controles** no computador: a caixa do chat no canto mostra só a mensagem (o Rolar, o Para quem, o Enviar e o Fixar aparecem quando ela escreve); a aba Combate aparece num combate e a Token com um token escolhido; o som e o volume ficam no ≡ e no ♪ do rodapé; o ping é segurar o clique (ou o P); o ícone da aba aberta recolhe a barra. O painel numa linha não tem mais o ▾: o Shift+H e o ≡ › Tela › Painel recolhem.
- **Copiar para ▸ outra campanha** (o mestre com duas campanhas ou mais): na lista de Cenas, cada cena tem o "Copiar para ▸"; na ficha de NPC do mestre, também. A cópia é independente (mudar uma não muda a outra), com o mapa, as paredes, as luzes, as notas, os NPCs (com a ficha e o rosto) e o que o mestre montou, e com o estado zerado (o HP cheio, sem condições). Os personagens dos jogadores, o explorado e os desenhos dos jogadores ficam. A música, a NET e o link das notas para o diário ainda não vão: o aviso diz o que ficou.
- **As janelas, como no Foundry:** a ficha, o item e a ficha do NPC abrem numa janela por cima do mapa, com mais lugar que a barra.
  - **Abrir:** o **Ficha** da lista do mestre, o **Abrir a ficha** do personagem da jogadora, o retrato do painel, o duplo clique no token e o "Abrir a ficha" do menu do token. Para o mestre, o token de NPC e o nome do NPC na lista abrem a ficha do NPC.
  - **A ficha:** o retrato, o nome, o HP, os STATs, a Humanidade e o dinheiro, e as abas Perícias (com a busca; o clique rola), Armas e armadura, Inventário, Cyberware e Registro (o ajuste do mestre e as mudanças). A aba escolhida fica lembrada.
  - **O item:** o nome de um item (no inventário e nas armas) abre o que o catálogo da loja diz: a categoria, o resumo, o dano, o CDT, o pente, a perícia, as mãos, o SP, o preço, o texto e o livro.
  - **A ficha do NPC:** o grupo e a página do livro, o HP do token ao vivo, a armadura, os STATs, as armas, as perícias (com a busca; aberta pelo token, o clique rola por ele) e as notas. A sua tem o **Editar**.
  - **Usar:** arraste pelo título (sem sair do mapa) e mude o tamanho pelo canto. O **–** (ou o duplo clique no título) minimiza, o clique traz para a frente, e o **×** ou o **Esc** fecha a da frente. Abrem várias ao mesmo tempo (até 8; a nona fecha a mais antiga), e abrir a mesma de novo traz a que está aberta. Cada tipo lembra o lugar e o tamanho no aparelho.
  - **No celular,** a janela ocupa a tela, acima do dock.
  - As janelas que já existiam (a nota, os itens, o inventário, o NPC, o retrato, o estilo e a arquitetura) também se arrastam pelo título.
- **O visual do Foundry:** a ficha da janela é a do sistema do Foundry 14: o retrato, ATOR:// a Role // o Rank, o nome grande, os indicadores (HP, Sorte, Humanidade, Eurodólares, IP, Reputação), as abas com ícone e os painéis. A busca do topo procura nas perícias, no inventário e nas tabelas. O item e o NPC têm o mesmo visual.
  - **A barra lateral:** as abas em quadrados à esquerda do conteúdo (recolhida, na beira da tela), o fundo e os títulos do tema do Foundry, a busca com a lupa, os grupos de NPC como pastas, as listas com o retrato quadrado e o chat com os cartões do sistema.
  - **A aba Fichas** é o diretório de Atores do Foundry: em cima, Criar NPC, Trazer o grupo, a busca e o olho (os NPCs entram escondidos); embaixo, as pastas com uma linha por ficha (o avatar, o nome, o HP e o ⊕). O resto fica no botão direito e na janela Criar NPC.
  - **O token** se configura numa janela como a Token Config do Foundry (a engrenagem do cartão ou o ⋯ do HUD), e o cartão da aba Token fica com o que se usa a toda hora.
  - **A aba Cena** é o diretório de Cenas do Foundry: em cima, Criar cena, Configurar e a busca; embaixo, um cartão de 100 px por cena, com a miniatura. O clique vê a cena, o ▶ abre para os jogadores, e o resto fica no botão direito do cartão.
  - **O HUD do token:** o clique esquerdo só escolhe o token e abre o painel dele embaixo; o botão direito (no toque, segurar o dedo) abre o HUD em volta dele, como no Foundry: à esquerda, a ficha, atacar, rolar e o cartão; à direita, esconder, as condições, o combate e a lanterna (o mestre), e o ⋯ com o resto; o nome em cima e o HP embaixo (escreva o número, ou +5 e −5). O Esc fecha.
  - **O painel do token** é o do Foundry, compacto: numa linha só, o retrato, o HP com os números (só o ícone; o nome na dica), os atributos, as armas (uma por linha) e as ações; a iniciativa num selo no topo. Sem largura (a barra aberta numa tela menor), ele fica em duas linhas.
  - **O painel do token:** clicar no token abre o painel inteiro embaixo, como o Painel Tático do Foundry; sem token escolhido, ele fica na linha. O ▴ deixa sempre inteiro e o ▾ sempre na linha (o Restaurar o padrão volta ao automático).
- **Condições:** as da mesa (morto, caído, agarrado…) aparecem sozinhas; o mestre liga as outras (cego, surdo, em chamas, envenenado, sangrando, invisível, drogado, ciberpsicose…) pelo menu. O ícone fica no token, no HUD e na lista do combate. Só mostram: a regra continua com o mestre.
- **Listas:** o personagem, o NPC e a cena se arrastam para o mapa; os NPCs ficam em grupos que abrem e fecham; cada lista tem busca. As cenas têm miniatura, a ordem que o mestre arrastar e a estrela que as fixa no alto da tela. Uma imagem do computador solta no mapa vira tile ou token.
- **Diário:** a aba Diário. O mestre escreve entradas em pastas (**Nova entrada**, no alto, com a busca), com páginas de texto ou de imagem; colar de outro lugar entra limpo, e o bloco **Segredo** fica só com ele. **Mostrar a todos** (o olho, no alto da entrada) ou **Quem lê…** (no ⋯ ou na linha de quem lê: todos, alguns, só o mestre, a entrada ou só uma página) abre na tela de quem passa a ler. O botão direito na entrada abre, mostra, edita e apaga; na pasta, renomeia e cria uma entrada nela. Arrastar uma entrada para o mapa põe uma nota ligada a ela. O importador do Foundry traz os diários sem repetir.
- **O que o jogador não recebe:** a entrada ou a página que não lhe foi mostrada, a pasta, o "quem lê", os blocos secretos, o resultado da busca nisso tudo e a ligação da nota com a página que ele não lê; dos tokens escondidos, nada (nem as condições); a trava, só no token dele. O dano à mão, o Death Save e o estabilizar de um token vão ao chat só de quem o vê: o nome do escondido ou do que está atrás da parede não chega.

## Como a mesa do Foundry funciona

Analisei o Foundry 14.369, o mesmo da mesa do servidor, em `%LOCALAPPDATA%\FieldbookTeste\foundry14-app`, com o REA (análise estática dos arquivos instalados, sem rodar o Foundry).

- **Evidências:**
  - o cliente, com 17 arquivos (socket, documentos, canvas, tokens, névoa, ping, chat, dados, combate): `ev_44c81248a312fcb5…`;
  - o servidor, com 6 arquivos: `ev_485bc8df9fb5168e…`.
- **Pastas e versão:** os caminhos abaixo são relativos à pasta do Foundry. O servidor (`dist/`) vem minificado, então cito o trecho em vez da linha.

| O que o Foundry faz | Onde está | O que a mesa da wiki faz |
|---|---|---|
| Toda mudança é um pedido `modifyDocument` pelo socket, com `{type, action, operation}`, que espera a resposta. | `client/data/client-backend.mjs:704-728`, `client/helpers/socket-interface.mjs:15-25` | `POST /api/mesa/op` com `{tipo, ...}`, que espera a resposta. |
| O servidor aplica. Erro vira `broadcast = false`. Quem pediu recebe a resposta, e os outros recebem o mesmo pacote. | `dist/database/backend/server-backend.mjs`: `s.result?.length&&s.broadcast&&e.broadcast.emit("modifyDocument",s)` | O mesmo fluxo: recusado não chega a ninguém. Mas cada um recebe **o que pode ver**, não o mesmo pacote. |
| Os outros clientes ouvem `modifyDocument` e `modifyDocumentBatch` e aplicam a mudança. | `client/data/client-backend.mjs:595-639` | Eventos `token`, `token.sumir`, `cena`, `nevoa`, `combate`, `registro`, por Server-Sent Events. |
| Arrastar um token vira um `update` com os pontos do caminho. O token anima ao receber. | `client/canvas/placeables/token.mjs:5102-5134` e `4003-4040`, `placeable-object.mjs:1482` | `token.mover` ao soltar. O token desliza na tela de todos. |
| Shift solta fora da grade. | `token.mjs:5142` (`snap: !event.shiftKey`) | Igual. |
| Cursor, régua, alvos e ping são "atividade": `userActivity`, volátil (descartada se a conexão engasgar), guardada só na memória do servidor e repassada. Quem chega pede `getUserActivity`. | `client/documents/user.mjs:207-226`, `dist/components/activity.mjs`, `client/canvas/board.mjs:1514-1520` | `POST /api/mesa/atividade`, nunca gravada, só para quem está na mesma cena. O teste confere que não vai para o arquivo. |
| Ping: Shift traz todos ("pull"); Alt é alerta. | `client/canvas/board.mjs:1868-1889` | Shift do mestre traz todos. Segurar o clique faz ping. |
| Névoa: exploração por usuário, com `shareFog`, `syncFog` e `resetFog`. | `client/canvas/perception/fog.mjs:329-330, 798, 886` | O mestre pinta a névoa (traços em ordem). O servidor usa os mesmos traços para decidir quais tokens cada jogador recebe. |
| Pausa só do mestre: o servidor confere `isGM`. | `client/game.mjs:1747`, `dist/components/activity.mjs` | Cada operação diz se é só do mestre, e o servidor confere de novo a cada pedido. |
| Grade: 2 m por quadrado (o sistema da mesa) e diagonal valendo 1 quadrado (padrão "equidistante"; o sistema não troca). | `client/game.mjs:1621-1640`, `system.json` do `cpr-fieldbook` e do CORE | Régua e movimento contam assim. |
| Socket só por websocket (socket.io). | `client/game.mjs:479` | Server-Sent Events e `fetch`, sem pacote novo, como o resto da wiki. |

**O que é observação, o que é inferência e o que fica de fora:**

- **Observado no código:**
  - o fluxo pedido → servidor → resposta a quem pediu → o mesmo pacote aos outros;
  - a atividade volátil e fora do banco;
  - os eventos de névoa e de pausa;
  - o padrão da diagonal.
- **Inferido:** que o jogador recebe os dados dos tokens escondidos e o navegador só não desenha. O servidor repassa o mesmo pacote a todos, e nos testes do Painel Tático o token escondido aparecia com `visible === true` no jogador até o primeiro redesenho. Não rodei o Foundry para capturar o tráfego.
- **Fora da análise:**
  - a checagem de permissão dentro do `modifyDocument` do servidor (`server-document.mjs`) não foi seguida passo a passo;
  - o código da visão, das paredes e da luz não foi analisado. A visão da mesa usa os números que o Foundry 12 grava em cada parede (`door`, `ds`, `sight`, `move`, conferidos nas 13 cenas do backup) e o comportamento que conheço do Foundry (a parede "limitada" só bloqueia a segunda): é inferência, não evidência do REA.
- **Nada foi copiado do Foundry:** a mesa da wiki é código novo, escrito para a wiki. A análise serviu para entender o desenho.

## O que é diferente de propósito

- **O servidor filtra para cada pessoa.**
  - O jogador nem recebe estas coisas: token escondido, token debaixo da névoa ou atrás da parede (o dele, sim), HP de NPC (só o estado de ferimento), nota do mestre, perícias e armas do NPC, a lista de cenas, as fichas de NPC, a porta secreta (para ele, é parede), o total do ataque antes de defender, o sussurro para outro e a rolagem "só para o mestre" de outro jogador.
  - É o mesmo princípio do Publicar.
  - Se o mestre esconde um token ou cobre a névoa, o jogador recebe `token.sumir`.
  - **A exceção, de propósito:** a luz de um token não escondido chega ao jogador mesmo com o token fora da vista dele. Uma lanterna no escuro se vê de longe, como no Foundry. O token em si não chega.
  - Se um jogador é desconectado pela wiki ou sai da campanha, a mesa dele fecha em até 20 segundos.
- **O servidor rola.** A conta usa a ficha do servidor.
- **As regras do RED e os dados da wiki:**
  - as perícias e a DV por alcance vêm do `system-rules.js`;
  - as fichas de NPC vêm do `mestre-npcs.js`, que só o servidor lê;
  - os personagens são os da campanha, com o retrato, o HP e a ficha do Foundry quando ela existe.
- **Sem pacote novo:** Server-Sent Events em vez de socket.io, como o resto da wiki (Node puro).

## A ficha de jogo e a ficha da wiki

- **Onde fica:** o que muda na mesa vai para a ficha do personagem (`doc.jogo`), pela mesma fila de gravação da wiki:
  - o HP, o SP com a ablação, a Sorte, as lesões, o Death Save;
  - a Humanidade, o dinheiro, o IP e a reputação, com o extrato do mestre;
  - o pente e a munição de cada arma, e o uso e a quantidade de cada item.
- **Quem mostra:** a mesa, a ficha da wiki (com "Na mesa da wiki" em cima) e a lista de Personagens mostram o mesmo número.
  - A mesa muda na hora para o dono e para o mestre.
  - A ficha da wiki aberta confere a cada 30 segundos.
- **A regra** fica num arquivo só, `personagem-jogo.js`, usado pelos três:
  - os máximos são os da ficha (a do Foundry, se ele já mandou; senão, a da criação);
  - o que vale é o mais recente entre a mesa da wiki e o Foundry.
  - **Atenção:** quando o Foundry manda a ficha depois, vale a dele inteira, e o que a mesa mudou antes deixa de valer.
- **O EMP de agora** é a Humanidade ÷ 10, para baixo (como o CORE do Foundry). O teste de EMP cai junto.
- **A penalidade da armadura pesada** sai dos STATs da ficha da criação, na mesa e na wiki. A ficha do Foundry já vem com os STATs dele.
- **Até a virada:** o Foundry continua mandando a ficha. Se mudar lá, a mesa pega em até 4 segundos. O que mudou na mesa não volta para o Foundry: ele vai ser desligado.
- **Máximo:** o HP máximo do personagem não muda pela mesa. Ele é o da ficha (BODY e WILL).

## O que esta versão ainda não tem

Está no [ROADMAP.md](ROADMAP.md), em ordem. O mais importante:

- **NET:** por enquanto, as arquiteturas e o netrunner no cartão. O ponto de acesso, a janela da NET, os inimigos, os programas e o Neuroport vêm nas próximas fases do M13 (o ROADMAP).
- **Veículos:** a perseguição, o atropelamento e o tiro no ocupante através do veículo (cobertura) ainda são do mestre, à mão.
- **Cyberware:** retirar ainda é à mão (a Humanidade e o dinheiro pelo ajuste da ficha). O lado da base é o que o jogador escolheu no pedido.
- **Luta:** a arma tomada no desarme continua na ficha de quem perdeu, marcada com quem ficou (o mestre decide depois). A mesa não conta as Ações (o golpe no lugar dos 2 ataques, o Levantar-se, o Escudo humano) nem larga a arma do Braço quebrado.
- **Cobertura:** a mesa não conta o HP da cobertura. O que atravessa cobertura (a carga Tech, o ricochete) aparece como nota no cartão, e o mestre decide.
- **Modos de visão:** só a normal e a no escuro. O mestre escolhe no cartão: o cyberware da ficha ainda não liga sozinho.
- **Imagem do mapa:** o mapa inteiro vai para os jogadores, e a névoa e a sombra da visão só cobrem na tela, como no Foundry.

## Arquivos fora desta pasta (mudados para a ficha de jogo)

Não muda nada para quem não usa a mesa: sem `doc.jogo`, tudo funciona como antes. A suíte do projeto passa:
- `node tests/validar.js`: 181 verificações e as regressões;
- `node tests/rodar.js criador cyberware foundry contas`: 65/65, 16/16, 29/29 e 36/36.

- **`personagem-jogo.js` (novo):** a regra da ficha de jogo, compartilhada pela wiki, pela API e pela mesa:
  - o HP, o SP, a Sorte, a Humanidade (e o EMP), o dinheiro, o IP e a reputação;
  - o inventário com o uso e a quantidade, e a armadura vestida com a penalidade;
  - por arma: o pente, a munição carregada, a carga Tech, o ferrolho, a coronha e a arma que saiu da mão (arremessada ou tomada: `largada` e `com`). Gravar um deles não apaga os outros. A arma vai para a mesa com as mãos (do catálogo) e o uso;
  - o que vai em cada cyberdeck (`noDeck`): os programas e o hardware, no deck da montagem ou do pedido (senão, no primeiro com slot, como o criador), e o que a mesa muda em cada programa (`doc.jogo.programas`: ativo, a REZ perdida, destruído);
  - as contas da mesa: vestir ou guardar (`comUso`), recarregar com a munição da caixa (`recarga`) e o ajuste do mestre com o extrato (`ajuste`).
- **`api-personagens.js`:**
  - `jogo` entra nos campos do servidor (o jogador não grava, e salvar a ficha não apaga);
  - o HP, o IP e o dinheiro da lista saem do `personagem-jogo.js`;
  - o IP dado pela wiki soma no da mesa, quando ela já conta;
  - `updateCharacter` exportado, para a mesa gravar pela fila.
- **`criador.js`:** a ficha mostra o que a mesa da wiki mudou (`sheetModel`, com a linha "Na mesa da wiki" e as mudanças do mestre) e confere a cada 30 segundos, com ou sem Foundry, e quando a ligação dela volta (o servidor reiniciou: o aviso que chegou enquanto ela estava fora não se perde).
- **`index.html`, `jogadores.html`, `server.js` (`playerFiles`), `sw.js` (o cache passou para `v14`):** carregam o `personagem-jogo.js`.

## Como ela está ligada na wiki

A mesa faz parte da wiki oficial desde a parte 1 da mesa nova (2026-12, o [FASE-1.md](FASE-1.md)).

- **Entrar:** pela barra lateral da wiki, em **Entrar na mesa** (`/mesa?campanha=<id>`).
  - **O mestre** entra sempre. Com a campanha no Foundry, o botão é **Preparar a mesa da wiki**, e a mesa mostra "só o mestre entra".
  - **O jogador** entra quando o mestre vira a chave: página **Campanhas**, em **Mesa**, **Wiki**. Antes disso, a página explica que a mesa ainda é no Foundry, e entra sozinha quando a chave vira.
  - Quem não entrou na wiki vê a tela do código.
- **O servidor:** o `server.js` cria a mesa com a mesma instância da API dos personagens. Se ela não carregar, a wiki liga sem ela, e `/api/mesa` responde 503.
- **A página:** sai da memória, com a versão da página e do servidor juntos (`pagina.js`). Arquivo novo entra na lista dele.
- **Os dados:** `mesa/<campanha>/` na pasta de dados (no servidor, `/srv/fieldbook/dados/mesa/`). O `mesa.json` vai no backup de todo dia; a `midia/`, no pacote `arquivos-<data>.tar`, só quando muda.
- **Desligar e atualizar:** ao receber o SIGTERM, a wiki grava o que a mesa tem pendente e sai; quem está na mesa volta sozinho. Com jogadores na mesa, a publicação que reinicia a wiki espera eles saírem, no máximo 6 horas (`servidor/atualizar.sh`; `--ja` não espera).
- **Os tetos** (o servidor tem 1 GB de memória): 8 conexões ao vivo por pessoa (a mais antiga sai, com aviso), 40 imagens por hora de cada jogador, o tamanho de cada tipo de mídia e 300 MB livres no disco.
- **Os testes:** os desta pasta e o `tests/isolados/mesa-na-wiki.test.js` rodam no `node tests/validar.js`; a tela, no `node tests/rodar.js mesa`; uma sessão inteira (o mestre e dois jogadores, a compra, o combate, a queda do servidor e o que não pode vazar), no `node tests/rodar.js sessao`; o ensaio da virada (uma campanha à parte, com um jogador no celular), no `node tests/rodar.js mesa-ensaio`, e o roteiro para jogar com gente, no `ENSAIO.md`; os consertos da onda 1 do visual (o alvo, a vez, os atalhos, a Sorte, os avisos, as cores e o toque), no `node tests/rodar.js mesa-onda1`; os da onda 0 da rodada 2 (as cores sem repetir, o ciano do escolhido, a bolinha e a tela limpa), no `node tests/rodar.js mesa-r2-onda0`; as duas campanhas abertas (o mestre com duas abas no mesmo Edge), no `node tests/rodar.js mesa-r2-onda1`.
- **As cenas do Foundry** entram com o `importar-foundry.js`, rodado onde o mundo está.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `mesa-api.js` | O servidor da mesa: operações, permissões, o filtro de cada pessoa, os eventos ao vivo, as rolagens, o chat, as paredes, a mídia (imagem, vídeo, SVG; com Range) e a ficha de jogo dos personagens (o HP, o ajuste do mestre, o uso dos itens, as fichas ao vivo). |
| `pagina.js`, `mesa-entrada.js` | A lista dos arquivos da página, com a versão; e quem entra, no navegador: a chave da campanha, o aviso de que a mesa é no Foundry e a aba que saiu. |
| `mesa-combate.js`, `mesa-regras.js` | O combate: o caminho (quem ataca, quem defende, o que vai para a ficha, o registro do turno) e as regras puras do RED e do Mission Kit (DV, armadura, autofogo, cartucho, Death Save, Power, Smart, Tech, o agarrão, o arremesso e as Artes Marciais). |
| `mesa-luta.js` | A luta: agarrar, escapar, soltar, estrangular, derrubar, o escudo humano, levantar-se e os movimentos das Artes Marciais contra a DV. |
| `mesa-net.js` | A NET, as regras puras: a arquitetura (os andares, os ramos, o pai, o Pathfinder), as tabelas do CORE e a geração, o Black ICE, os demônios e os programas (os números da wiki), o editor (mover, criar) e os exemplos. Vai para o servidor e para o navegador. |
| `mesa-netrun.js` | A NET no servidor: as arquiteturas do mestre (salvar, apagar, gerar, importar) e o netrunner de cada token. |
| `mesa-2077.js` | O perfil de 2077 de cada arma (do `system-2077.js`, como o build do Foundry) e o que a ficha diz dela e do cromo: o Rebuild, a munição carregada, a qualidade, a conexão Smart. |
| `mesa-banca.js`, `mesa-banca-tela.js` | O NPC vendedor: a banca no token, a conta do negócio, as propostas ao mestre e a janela. |
| `mesa-audio.js` | O áudio no servidor: as playlists, o que toca em cada canal e desde quando, a fila, a música da cena, o título do YouTube e a importação das playlists. |
| `mesa-tocador.js` | O tocador no navegador: toca o arquivo num `<audio>` e o YouTube no player dele, acerta a posição pelo relógio do servidor e avisa quando o navegador segura o som. |
| `mesa-painel.js` | O Painel Tático: o estado do retrato, a imagem de cada estado, o efeito de ferimento, os temas e o estilo, e o código de estilo (o mesmo PT1: do módulo do Foundry). Vai para o servidor e para o navegador. |
| `mesa-areas.js` | As áreas e os desenhos: quem está dentro do círculo, do cone, da linha e do retângulo, o contorno, o clique no traço livre e a medida em metros. Vai para o navegador e para os testes. |
| `mesa-visao.js` | A conta da visão e da luz (quem vê o quê, a porta, o passo, o que a luz alcança, o polígono da sombra), com o índice das paredes. Vai para o servidor e para o navegador. |
| `mesa-luz.js`, `mesa-luz-tela.js` | A luz: a conta (a queda, a cor, o cone, as animações), nos dois lados, e o desenho no navegador (a luz, a vista, a visão no escuro e a penumbra do explorado). |
| `mesa-explorado.js`, `mesa-nevoa.js` | O explorado: a conta das células, nos dois lados, e o que o servidor guarda de cada conta (`mesa/<campanha>/explorado/<cena>.json`). |
| `mesa-caminho.js` | O caminho de um token: as paradas, os metros, a faixa do MOVE, o deslizar na tela e o pedaço que cada um vê passar. |
| `mesa-gestos-servidor.js`, `mesa-condicoes.js` | Os gestos no servidor: vários tokens de uma vez, desfazer, colar, as condições, a trava, a pausa e a lista das cenas; e as condições (os nomes, os ícones), nos dois lados. |
| `mesa-diario.js` | O diário no servidor: as entradas, quem lê cada uma, o HTML limpo, a busca, a importação do Foundry e a nota ligada. Fica em `mesa/<campanha>/diario.json`. |
| `mesa-gestos.js`, `mesa-gestos.css`, `mesa-listas.js`, `mesa-diario-pagina.js`, `mesa-diario.css` | Na página: a escolha de vários, o menu do token, os atalhos, a pausa, a tela limpa; as listas com arrastar e busca; e a aba Diário. |
| `mesa-token-tela.js`, `mesa-ver-como.js` | O desenho do token (o corpo pronto, os anéis, o HP, o nome) e o "ver como" do mestre. |
| `mesa-efeitos.js`, `mesa-efeitos-servidor.js`, `mesa-efeitos-tela.js` | Os efeitos do combate: o que cada pessoa recebe, e o desenho e o som no navegador. A coreografia e os sons são os do sistema do Foundry 14 (`foundry-sistema/`), servidos em `/mesa-efeitos/`. |
| `mesa-arte.js`, `mesa-arte-tela.js` | Os tokens dinâmicos: a folha guardada, o giro e o armado; e, na página, o quadro que aparece, a janela e o cortador. As regras são as do sistema do Foundry 14, também em `/mesa-efeitos/`. |
| `mesa-dados.js`, `mesa-dados-tela.js` | Os dados 3D: quais dados cada cartão rolou, as formas e o movimento; e, na página, o desenho e o som. Sem biblioteca. |
| `mesa-macros.js`, `mesa-macros-tela.js` | A barra de atalhos: o que cada lugar guarda e mostra; e, na página, as teclas, o editor, o arrastar e a escolha do esmaecer. |
| `mesa.html`, `mesa.js`, `mesa.css` | A página da mesa: canvas (mapa ou vídeo, tiles, grade, névoa, visão, portas, tokens), ferramentas, painel (Rolagens com o chat, Combate, Fichas/Personagem, Áudio, Cena) e celular. Vão para os jogadores: nada de segredo aqui. |
| `importar-foundry.js` | Traz um mundo do Foundry (12 ou 14) pela API da mesa, de um backup ou da pasta Data. |
| `importar-foundry-14.js`, `importar-foundry-arquivos.js`, `importar-foundry-comum.js` | Os conversores do mundo do 14; a leitura do backup e o envio dos arquivos; e o que o do 12 e o do 14 dividem. |
| `testar.js`, `testar-mesa.bat` | A wiki de verdade (o `server.js`, sem mudar nada nele) com a mesa junto e dados de teste. |
| `mesa.test.js`, `mesa-combate.test.js`, `mesa-2077.test.js`, `mesa-ficha.test.js`, `mesa-notas.test.js`, `mesa-npcs.test.js`, `mesa-painel.test.js`, `mesa-areas.test.js`, `mesa-veiculos.test.js`, `mesa-luta.test.js`, `mesa-net.test.js`, `mesa-visao.test.js`, `mesa-audio.test.js`, `importar-foundry.test.js`, `teste-ajuda.js` | 97 testes, com dados rolados de propósito e o título do YouTube sem ir à internet. |
| `ROADMAP.md` | O caminho até substituir o Foundry. |
