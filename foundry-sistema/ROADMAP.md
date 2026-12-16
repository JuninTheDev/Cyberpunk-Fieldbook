# Roadmap do sistema Cyberpunk RED — Fieldbook (Foundry 14)

Ordem de trabalho: P0 → P4. Não começa uma prioridade enquanto houver problema crítico conhecido numa acima. Cada
tarefa só fecha com os portões de [QUALITY_GATES.md](QUALITY_GATES.md) passando e o [MIGRATION_STATUS.md](MIGRATION_STATUS.md)
atualizado. Os achados vêm da auditoria de 2026-10-11 e da comparação com o CORE de 2026-10-12 (o que o Foundry 12 da
mesa faz e o sistema não; método e evidências no MIGRATION_STATUS).

## Paridade com o CORE 0.92.4: o plano daqui em diante (2026-10-12)

O pedido do usuário é deixar o sistema "completo" como o Cyberpunk RED - CORE do Foundry 12. Ficam de fora os itens
de compêndio; entram só as partes do sistema.
- **Fontes:** o código do CORE 0.92.4 que a mesa usa (`cyberpunk-red-core/modules` no master) e a comparação do ciclo 22.
- **As listas P0 a P4** mais abaixo ficam como histórico. Os itens abertos delas apontam para os deste plano (→ Cn).
- **Fora deste plano:**
  - o conteúdo dos compêndios do CORE: DLCs, NPCs, arquiteturas e macros (as funções do sistema para eles, como o
    capanga, a arquitetura e as macros, estão no plano: C2, C7, C8 e C20);
  - (voltou ao plano) o Black Chrome: entra no plano desde 2026-10-26 (pedido do usuário), o C48;
  - (voltou ao plano) as armas de 2077 pelo Mission Kit: adiadas pelo usuário em 2026-10-12, entram no plano desde
    2026-10-17 (decisão do usuário, com a "regra só na mesa" da wiki): o C29, parte das armas de 2077.

**As sessões no mesmo plano** (três desde 2026-10-17: KouArt e Codex neste PC, Junin em outro; as instruções para os
agentes de IA ficam no `AGENTS.md` da raiz):
- **Estados:** `[ ]` aberto; `[~] em andamento (sessão, data)`; `[x] feito (ciclo N)`.
- **Antes de começar um item:**
  - rode `git pull`, marque `[~]` com o nome da sessão, commite e envie;
  - não pegue um `[~]` de outra sessão sem combinar com o usuário.
- **A divisão:** por item, cada sessão com o ciclo inteiro do seu. A NET (C8 e C9) é da sessão KouArt; a sessão Codex
  pega itens fora dela (decisão do usuário, 2026-10-17).
- **Uma pasta por sessão** (a worktree ou o clone de cada uma) e um teste com navegador por vez no PC: a trava do
  `tests/rodar.js` (ciclo 86).
- **Ciclos:** seguem a numeração do MIGRATION_STATUS (o próximo é o 202). É um ciclo por item, ou por parte dele, com os
  portões e o registro, e push no fim de cada ciclo.
- **A branch:** desde o C28 (ciclo 195, 2026-10-28), o `master`. O push de um ciclo põe o sistema no Foundry 14 da mesa
  sozinho, com a mesa vazia; a `sistema-v14` ficou parada no merge do C28.
- **Conflito no ROADMAP ou no MIGRATION_STATUS:** junte as duas versões; nada se apaga.
- **Só o Foundry 14** (decisão do usuário, 2026-10-19: "vamos focar todas as atualizações do sistema e etc apenas para o
  foundry 14"): o que for novo vai para o sistema do Foundry 14 e o que o liga à wiki; o Foundry 12 (a mesa antiga com o
  CORE e o módulo cpr-2077) não recebe mais mudanças. O CORE 0.92.4 continua como fonte do que falta portar, e a wiki,
  das regras.
- **O mesmo número de ciclo nas duas sessões:** antes do commit, `git fetch`. Se a outra sessão já publicou um ciclo com o
  mesmo número, ela fica com ele, e o seu passa para o seguinte ao integrar (o Facedown virou o ciclo 39 assim, depois do
  ciclo 38 da sessão Junin).

### Fase 1: o mínimo para a campanha rodar no Foundry 14 (antes da virada)

- [x] **C1. Migração de dados entre versões do sistema.** Feito no ciclo 38 (sessão Junin, 2026-10-13).
  - **Por quê:** o CORE tem (`modules/system/migrate`, com a versão em `dataModelVersion`). Aqui não há nenhuma, e
    depois da virada uma mudança de campo estragaria os atores do mundo real.
  - **O quê:** a versão dos dados no mundo e os passos em ordem, no mestre ativo (atores, tokens, itens e compêndios
    do mundo), com o aviso e o backup antes; e o `migrateData` dos modelos para as mudanças simples.
  - **Feito:** `scripts/migracao.mjs`, com os dois primeiros passos (o TeleOptics do ciclo 26 e o tipo de cyberware do
    ciclo 7). O `migrateData` fica para quando um campo do modelo mudar de nome ou de formato: o começo do arquivo diz
    quando usar cada um.
- [x] **C2. Capanga (mook) como tipo de ator.** Feito nos ciclos 36 e 37 (sessão KouArt, 2026-10-12).
  - [x] **A ficha:** curta, como a do CORE (perícias com nível, armas, armadura, cyberware): uma página só, ciclo 36.
  - [x] **O token:** solto por padrão, com o próprio HP de cada capanga: ciclo 36. O nome mudado na ficha de um token vai
    para o token na cena, como no CORE.
  - [x] **Arrastar um item** equipa ou instala: ciclo 36.
  - [x] **O combate:** igual ao do personagem (o tiro, a munição e o Death Save de cada token): ciclo 36.
  - [x] **A ficha limitada:** quem tem só a permissão Limitada vê a imagem, o nome e as notas, como no CORE
    (`cpr-mook-sheet-limited.hbs`): ciclo 37. O Observador vê a ficha inteira, sem editar.
- [x] **C3. As Roles do RED e as rolagens delas.** Feito nos ciclos 33 a 35 (sessão KouArt, 2026-10-12).
  - [x] As 10 Roles da wiki (o P0 "As Roles pelo RED"): ciclo 33.
  - A rolagem de cada habilidade, pelo item de Role do CORE (`_createRoleRoll`, `getRoleMods`) e pelo texto da wiki:
    - [x] Impacto Carismático (Rockerboy), Credibilidade (Media), a pechincha do Operator (Fixer) e o Backup (Lawman):
      ciclo 34. O Teamwork (Exec) e o Moto (Nomad) não rolam: o Moto é o bônus nas perícias de veículo (ciclo 33);
    - [x] Maker (Tech): Field, Upgrade, Fabrication e Invention Expertise, cada uma com TECH, uma perícia de TECH a
      escolher e os pontos dela: ciclo 35;
    - [x] Medicine (Medtech): a Cirurgia e a Tecnologia Médica (TECH + a perícia), com o nível que vem das especialidades
      (2 por ponto de Cirurgia, até 10; Farmacêutica + Criossistemas): ciclo 35. A Farmacêutica e os Criossistemas não
      rolam sozinhos, como no item do CORE.
  - [x] Os bônus situacionais na janela de rolagem: as rolagens de Role passam por ela (ciclos 34 e 35).
  - A Interface fica na C5.
- [x] **C4. Facedown:** COOL + Reputação + 1d10 (o `CPRFacedownRoll`). Feito no ciclo 39 (sessão KouArt, 2026-10-13): na
  aba Combate do personagem e no cabeçalho do capanga, pela janela de rolagem, com as penalidades de todas as ações.

### Fase 2: a NET

- [x] **C5. Interface:** Feito no ciclo 40 (sessão KouArt, 2026-10-13).
  - [x] as 9 habilidades (Scanner, Backdoor, Cloak, Control, Eye-Dee, Pathfinder, Slide, Virus e Zap; `CPRInterfaceRoll`),
    com os bônus dos programas (os boosters, quando ativos), a Defesa e o dano do Zap;
  - [x] as Ações de NET pelo Rank;
  - [x] a iniciativa na NET: o netrunner usa a de sempre (REF + 1d10); quem age primeiro contra o Black ICE sai da
    Velocidade (Interface + velocidade + 1d10 contra SPD + 1d10), e o ICE entra no topo da fila. A iniciativa do Black
    ICE e do demônio como atores é o C7.
- [x] **C6. Programas no combate da NET:** Feito nos ciclos 40 a 42 (sessão KouArt, 2026-10-13).
  - [x] rezzar e derrezzar, com a REZ atual (o ativo veio no ciclo 40; a REZ, que perde, volta e em 0 desativa, no 41).
    A defesa de um programa (DEF + 1d10) vai com o Black ICE, no C7: nenhum programa do RED que o netrunner usa tem DEF;
  - [x] o ataque de programa (Interface + ATK + 1d10) e o dano dele contra o que atinge, sem crítico: ciclo 41;
  - [x] aplicar o dano (os botões do mestre no cartão): no cérebro do netrunner, sem a armadura (o Shield e o Armor da
    wiki), ou na REZ de um programa ativo do alvo: ciclo 42. O dano em Black ICE entra no Black ICE, com o C7;
  - [x] os boosters: no build e somando na Interface quando ativos (ciclo 40).
- [x] **C7. Black ICE e demônio como atores:** Feito nos ciclos 43 a 46 (sessão KouArt, 2026-10-13).
  - [x] **as fichas:** Black ICE com PER, SPD, ATK, DEF e REZ; demônio com REZ, Interface, Ações de NET e Combat Number;
    com as rolagens (o número + 1d10), o token solto com a REZ na barra e o modelo da wiki (os 12 Black ICE e os 3
    demônios do RED): ciclo 43;
  - [x] a iniciativa: no topo da fila, pela wiki e pelo CORE (sem somar a SPD, que o CORE soma; ver as dúvidas no
    MIGRATION_STATUS): ciclo 43;
  - [x] o dano: o do Black ICE no netrunner (no cérebro, sem o Shield, ou num programa, que o anti-programa destrói) e o
    dos programas e do Zap na REZ do Black ICE e do demônio, com o Zap do demônio: ciclo 44;
  - [x] os programas de Black ICE do netrunner (o Black ICE próprio, de 2 slots): os 12 da tabela da wiki no compêndio de
    Netrunning, com o tipo, PER e SPD no programa: ciclo 45;
  - [x] o token "rezzado" pelo programa de Black ICE do netrunner, ao ativá-lo no deck, pelo mestre ativo, com a REZ do
    token voltando para o programa: ciclo 46.
- [x] **C8. Arquiteturas e o NET Architect dentro do sistema:** Feito nos ciclos 47 a 56, 85 e 89 a 91 (sessão KouArt,
  2026-10-13 a 2026-10-17). Em partes:
  - [x] o tipo de item arquitetura, com os andares (um conteúdo por linha: a senha, o arquivo e o nó de controle com o
    DV; o Black ICE, o demônio e o netrunner inimigo), os ramos, o DV e o mapa na ficha, como o `netarch` do CORE e o
    NET Architect: ciclo 47;
  - [x] o compêndio "Arquiteturas da NET", escondido dos jogadores: as 4 da campanha, do documento da wiki (como o build do
    cpr-2077 o lê), e os 3 exemplos do NET Architect: ciclo 48;
  - [x] a geração pelas tabelas do CORE (3d6 andares, os ramos, o lobby, a dificuldade), com um Black ICE por linha nos
    resultados de vários ICE: ciclo 49;
  - [x] o ponto de acesso nos tiles (o botão no HUD, a configuração, o marcador, o oculto) e a conexão do token (o
    alcance, com o Range Upgrade; o deck e a Interface mínima; o status e o anel), com a janela da NET mínima (quem está
    na NET, o mapa que os jogadores enxergam, o registro e o "Desconectar") e a queda ao sair do alcance: ciclo 50;
  - [x] o motor no mestre para andar e para as habilidades contra os andares (o Pathfinder, o Backdoor, o Eye-Dee, o
    Control com os comandos, o Cloak e o Virus), com as Ações NET em combate, e a janela da NET com o mapa clicável, o
    andar escolhido, as habilidades e o painel do mestre: ciclo 51;
  - [x] os inimigos no andar, que seguram a descida (o Black ICE até cair ou até o Slide; o demônio até cair), o Zap e
    o Slide contra eles (o mestre rola a defesa e a PER no nome deles) e a REZ deles no estado e no painel do mestre:
    ciclo 52;
  - [x] os ataques dos inimigos e os efeitos de cada Black ICE (a velocidade na chegada, o ataque na vez dele pelo
    painel do mestre, o dano no cérebro e nos programas, o fogo do Hellhound, o Liche e o Scorpion, o Kraken, o Wisp, o
    Skunk, o Giant e a KRASH Barrier, a desconexão insegura com o efeito): ciclo 53;
  - [x] o deck na janela (ativar e desativar, 1 Ação NET, cada programa uma vez por rodada; atacar com o programa de
    ataque ativo, o anti-programa no Black ICE e no demônio e o anti-pessoal no netrunner inimigo; o programa desativa
    depois de usado): ciclo 54;
  - [x] o combate na NET (os inimigos encontrados na iniciativa, com um token escondido; a vez deles pela janela do
    mestre; a REZ do token e a do estado juntas; a saída no reinício e com o Tile apagado; a frase da chegada sem o
    netrunner inimigo entre quem segura a descida): ciclo 55;
  - [x] o jogador rolando as próprias rolagens, pela janela de rolagem dele (a configuração "O jogador rola as rolagens
    da NET"; o mestre rola sem resposta no prazo): ciclo 56;
  - [x] os nós de controle ligados à cena (as portas, as luzes, os sons e os tokens, pela configuração do ponto, e os
    comandos na janela do netrunner que toma o nó): ciclo 85;
  - [x] os arquivos do Eye-Dee (o diário na pasta "Arquivos da NET", que o dono do netrunner abre pela janela, e o
    aviso no chat): ciclo 89;
  - [x] o editor visual (no mapa da ficha da arquitetura: arrastar move ou troca o andar, o "+" cria um): ciclo 90;
  - [x] o Scanner (achar o ponto oculto, com o DV da configuração, pelo HUD do token) e a parede entre o token e o
    ponto (a wiki: "sem parede no meio"): ciclo 91.
- [x] **C9. A NET de 2077 (Mission Kit):** feito (sessão KouArt, ciclos 95 a 105, 2026-10-17 e 18). Decisão do usuário (2026-10-17):
  "rolagens e efeitos simples". O Jack In, o Breach e o Quickhack rolam como o Agarrar (o alvo rola a defesa pela janela
  do dono), e a ligação aparece nas duas fichas. O sistema aplica o que é número: o dano direto do Synapse Burnout, o
  fogo do Overheat, o MOVE do Impair Movement e do Slow, o inconsciente e caído do System Reset. O resto (Puppet, Lure,
  Short Circuit) vai ao chat, e o mestre narra.
  - [x] o Jack In e o Jack Out (a WILL do alvo pela janela de reação, a ligação nas duas fichas, o alcance do deck
    externo e o alvo à vista): ciclo 95;
  - [x] o Breach nos Passwalls do Self-ICE: ciclo 96;
  - [x] os quickhacks (a DV pelo Rank, um por alvo por rodada, o alerta e o Synapse Burnout): ciclo 97;
  - [x] os outros efeitos simples dos quickhacks (o fogo do Overheat, o MOVE do Impair Movement e do Slow, o System
    Reset): ciclo 98;
  - [x] a expulsão (a WILL + Concentração + 1d10 do alvo que percebeu, contra a Interface + 1d10 do netrunner) e o
    alvo netrunner que sempre sabe do Jack In: ciclo 99;
  - [x] as Ações NET fora da arquitetura (o Jack In e o quickhack em combate) e o Jack Out inseguro (sair do alcance,
    os 60 minutos): ciclo 100;
  - [x] o deck na Neuroport Cyberdeck Port (20 m contra arquiteturas, 50 m contra Neuroports): ciclo 101;
  - [x] o firewall de fábrica (a wiki: com Interface Rank 1 ou 2, o Jack In pede antes Interface contra DV6, e falhar
    não alerta; do Rank 3 em diante, passa direto): ciclo 102;
  - [x] o Neuroport como arquitetura NET (o nó de controle do Holophone, DV10; o Black ICE do deck ligado a ele, que
    age no Jack Out inseguro; o vírus de quem chega ao fundo). Decisão do usuário (2026-10-17): simples, o painel com os
    andares e, no Jack Out inseguro, o cartão diz qual Black ICE do deck do alvo age; o mestre aplica, sem descer
    andares: ciclo 105;
  - [x] a conexão direta pelo Personal Link (uma Ação NET a mais, passa direto pelos Passwalls; a mais de 2 m, desliga
    à força): ciclo 104. Decisão do usuário (2026-10-17): sem rolar, com o alvo inconsciente ou agarrado, ou quando o
    dono aceita (o mestre, pelo NPC); o firewall de fábrica vale (não é um Passwall);
  - [x] o alvo que morre (o Jack Out inseguro de quem está nele) e a ligação de quem saiu da cena (o token apagado):
    ciclo 103;
  - (saiu) a RAM e o Cooling dos decks: desde a revisão da wiki de 2026-10-16, os decks com marca são cyberdecks do RED
    da qualidade deles (ciclo 93).

### Fase 3: combate e itens que ainda não agem

- [x] **C10. Briga e Artes Marciais:** feito (ciclos 131 e 141, sessão Junin, 2026-10-19 e 20). O dano pelo BODY e os golpes das Artes Marciais, com o Ataque de Precisão e a
  Recuperação de Falhas. Por partes:
  - [x] a Briga e as Artes Marciais como ataques (as armas "Unarmed" e "Martial Arts" do CORE): o dano pela tabela do BODY,
    o cyberbraço na Briga, a forma das Artes Marciais e o ponto mínimo, a metade do SP, o Ataque de Precisão e a
    Recuperação de Falhas: ciclo 131;
  - [x] os movimentos especiais (a wiki, p. 178–180): a Recuperação, de todas as formas, e os dois de cada forma (Aikido,
    Karatê, Judô e Taekwondo), com o requisito e o teste (DEX + Artes Marciais + 1d10 contra DEX + Evasão + 1d10 ou uma DV): ciclo 141
    (a rolagem e o efeito automáticos; o requisito "neste turno", o jogador confirma: decisão do usuário, 2026-10-19).
- [x] **C11. Cyberware e upgrade que atacam:** feito (ciclos 133 a 136 e 138, sessão KouArt, 2026-10-19). Por partes:
  - [x] o cyberware que é arma do CORE (os doze com `isWeapon`: os Wolvers, as Rippers, a Popup Ranged Weapon, o lança-granadas
    embutido…; no CORE, o cyberware é `attackable` e `loadable`): a arma ligada ao cyberware instalado, na aba Combate,
    sem mãos, que sai com ele: ciclo 133;
  - [x] o cyberware que é arma do Kit (a wiki, `system-2077.js`): a Gorilla Arm, a Mantis Blade, o Monowire e o Projectile
    Launch System atacam com os números da arma, como no módulo da mesa: ciclo 134;
  - [x] as regras próprias deles (a wiki), pela decisão do usuário (2026-10-19: só o que é conta): a granada no Projectile
    Launch System (lança-granadas) e as duas rolagens de lesão do Monowire, com os 6 m como nota: ciclo 138. A mão do braço
    com a Mantis Blade ou o Projectile Launch System para fora (e o sacar sem Ação) e o BODY 11 da Gorilla Arm ficam com o
    mestre;
  - [x] a arma sob o cano e a baioneta (o upgrade que ataca; o secondaryWeapon do CORE): a arma do acessório, pronta com a arma
    onde ele está equipada: ciclo 135;
  - [x] nos acessórios: o limite de slots (e um carregador por vez), os plugs do Smartgun Link e o pente que fica acima do
    máximo quando o carregador sai: ciclo 136.
- [x] **C12. Mãos livres:** feito no ciclo 87 (sessão Codex, 2026-10-17).
  - Duas mãos mais os bônus dos efeitos, menos as mãos das armas e dos escudos equipados.
  - BODY 8+ usa arma branca de duas mãos com uma.
  - Sem mãos, a nova equipagem é recusada nas fichas e no drop; guardar libera as mãos.
- [x] **C13. A falha crítica de cada arma:** feito no ciclo 88 (sessão Codex, 2026-10-17).
  - Na arma ruim, o `critFailEffect` do CORE: Emperra, Quebra, Quebra sem conserto e Cara ou coroa, pelo seletor da ficha.
  - O cartão informa a consequência da falha efetiva, inclusive acertando; o Solo pode suprimi-la.
  - A moeda e o estado da arma ficam com a mesa.
- [x] **C14. Munições especiais:** feito no ciclo 111 (sessão Codex, 2026-10-18).
  - Resistências por alvo, no navegador do dono; toxinas, sono, flashbang e gás com dano, duração e proteções próprios.
  - Incendiária sem acumular fogo; expansiva com outra lesão; Inteligente RED com segunda tentativa, nova esquiva e um
    projétil só, incluindo mirado e míssil. A Smart melhorada do Kit fica no C29.
  - EMP nos eletrônicos em uso: proteção do conjunto, escolha do mestre, estado inoperante, minuto e Desfazer, sem
    mudar instalação ou Humanidade; deck, porta e Neuroport respeitam a parada e as janelas abertas a reconferem.
- [x] **C15. Veículos no combate:** feito (ciclo 117, sessão Codex).
  - dano no SDP menos SP, com ablação da munição e sem bônus ou lesão crítica; Desfazer pela diferença;
  - armas instaladas vinculadas ao upgrade e ao veículo, preparação única e recarga impedida enquanto dirige;
  - vidro blindado por janela (15/30 HP), cobertura e explosivos; Tech conserva a cobertura que atravessa;
  - um veículo em uso por vez, inclusive entre os da família; a ida e volta da wiki conserva os vínculos por ID.

### Fase 4: ficha e inventário

- [x] **C16. Usar droga** (o `snort` do CORE): feito no ciclo 124 (sessão Codex, 2026-10-18).
  - gasta a dose, liga o efeito pela duração, e vêm o efeito secundário e o vício;
  - também: o Medscanner e o Techscanner que não acumulam, e a luz da lanterna no token.
  - os prazos persistem e expiram pelo relógio e ao voltar ao mundo; doses adicionais estendem sem duplicar o bônus;
  - scanners não acumulam também com o implante. Lanterna e sinalizador têm alcance de 100 m (decisão do usuário);
    o sinalizador gasta uma unidade e dura uma hora. A luz original do token é preservada.
- [x] **C17. Pilhas:** feito no ciclo 129 (sessão Codex, 2026-10-19), pelo `stackable` do CORE 0.92.4.
  - juntar ao soltar, inclusive do diretório e compêndio: o primeiro item de mesmo tipo e nome, com a condição literal
    de upgrades do CORE (decisão do usuário; equipamento e roupa só juntam se o destino tem upgrades);
  - dividir munição, equipamento, roupa e droga nas fichas de personagem, capanga e contêiner, com a metade para cima
    como sugestão. O original conserva o ID e o UID; a cópia tem outro ID, sistema e efeitos, com o catálogo;
  - permissões, cancelamento, consumo durante a criação e recuperação de operações recusadas conferidos no Foundry.
    Ao juntar conteúdo instalado, ficam só os upgrades do destino, como no CORE (ver as dúvidas).
- [x] **C18. Armadura:** feito no ciclo 137 (sessão Codex, 2026-10-20). Maior SP atual por local, com a fonte identificada;
  ablação de todas as camadas, Desfazer por item e botões de ablar e consertar nas fichas de personagem e capanga.
- [x] **C19. Lesão crítica fora do ataque:** feito no ciclo 142 (sessão Codex, 2026-10-20). Corpo ou cabeça pela ficha,
  paliativo e tratamento nas duas fichas, Cybertecnologia na DV escolhida e suspensão do +1 da lesão no Death Save até o "Voltou".
- [x] **C20. Macros e favoritos:** feito no ciclo 139 (sessão KouArt, 2026-10-20). Arrastar arma, perícia ou item para a
  barra (a macro do ataque, com o modo no texto dela; a do teste; a que abre a ficha), e os favoritos (a ★ das perícias e
  dos itens) no painel da aba Combate.
- [x] **C21. Cyberware:** feito (ciclos 82 a 84 e 145, sessão KouArt, 2026-10-20).
  - [x] a base com os slots das opções (instalar dentro da base, como a montagem da wiki): ciclos 82 a 84;
  - [x] a terapia, que devolve Humanidade até o máximo (e a de dependência, que tira o vício por um ano): ciclo 145;
  - [x] a ciberpsicose (o estado pela EMP de agora, o aviso quando piora e a Humanidade negativa, a extrema): ciclo 145.
- [x] **C22. Moradia, estilo de vida, moda e Trauma Team** (o `lifestyle` do CORE): feito no ciclo 140 (sessão KouArt, com o Antigravity, 2026-10-20). A wiki guarda, e o cpr-2077 manda na
  ficha "Na mesa".
- [x] **C23. Mais de uma Role, e perícias novas:** feito (ciclos 118 a 120, sessão KouArt). Por partes:
  - [x] a segunda Role da criação (a wiki de 2026-10-17, "Duas Roles na criação", regra da mesa; o criador guarda a
    `roleSecundaria`, com o Rank, as habilidades, o Lifepath e a oficina) no modelo, nos derivados das duas (a Interface
    do Netrunner, o Moto do Nomad, a Consciência de Combate do Solo, as perícias do Medtech), no import da wiki (o
    `?roles=2`), no envio da ficha e na migração da mesa (a lista `roles`): ciclo 118;
  - [x] a ficha: a aba Role com as duas (o Rank, as habilidades e as rolagens de cada uma) e o cabeçalho: ciclo 119 (o
    painel acrescenta a segunda, e o "Tirar" a tira);
  - [x] a Role ativa, como no CORE: resolvida pelo desenho (decisão do usuário, 2026-10-18: a principal no cabeçalho, as
    duas na aba Role, a Interface do Netrunner, seja ele a principal ou a segunda; sem o seletor);
  - [x] as perícias novas, como no CORE (o nome e o STAT): ciclo 120 (o "+ PERÍCIA", o grupo Próprias e a migração da
    mesa).

### Fase 5: mestre e mesa

- [x] **C24. Contêiner** (o ator `container` do CORE): feito (ciclos 122, 130 e 132, sessão KouArt). Por partes:
  - [x] o ator e a ficha: os tipos (loja, saque, esconderijo, personalizado) com as permissões do CORE, os itens por
    categoria com o preço, o dinheiro com o extrato, as configurações do mestre, pôr e pegar de graça (inteiro ou uma
    parte), o estoque infinito e a trava (o jogador não move o token sem a permissão): ciclo 122;
  - [x] a loja que vende: comprar (inteiro ou uma parte) pelo preço, o dinheiro de quem compra e o registro das trocas nos
    dois extratos: ciclo 130;
  - [x] a loja que compra: o jogador arrasta o item para a loja; a oferta pela porcentagem de cada tipo (o "Configurar a
    loja" do CORE), até o dinheiro da loja: ciclo 132.
- [x] **C25. O Painel Tático dentro do sistema:** feito (ciclo 125, sessão KouArt, 2026-10-18; o pedido do usuário para a primeira
  sessão da Morana no Foundry 14): o HUD com o retrato por estado de ferimento, os vitais, os atributos, as armas, as
  ações, os painéis e o estilo de cada jogador, como o módulo da mesa.
- [x] **C26. Conveniências:** feito (sessão KouArt, ciclos 144 e 148, 2026-10-20 e 21): o `/red`, a DV no HUD e na régua e a iniciativa crítica com o Antigravity; os estados do CORE e as chaves do Fluxo com o Codex.
  - [x] o `/red` no chat (rolagem com o crítico do d10): ciclo 144;
  - [x] o DV no HUD do token e na régua: ciclo 144;
  - [x] a iniciativa crítica como configuração: ciclo 144 (o padrão desligado; pergunta ao usuário);
  - [x] os estados do CORE (caído, agarrado…): ciclo 148 (com o Codex; os estados sem conta na wiki ficam com o mestre);
  - [x] as chaves do Fluxo que faltam: "Resolver os ataques", "O jogador rola os próprios dados" e "Dano: manual": ciclo 148 (com o Codex).

### Fase 6: plataforma e wiki

- [x] **C27. O resto do cpr-2077:** feito na parte do Foundry 14 (sessão KouArt, com o Codex, ciclos 146 e 147, 2026-10-21); o histórico do ledger pede mudar o cpr-2077, que não recebe mais mudanças.
  - [x] "Atualizar da wiki", o retrato e os avisos de envio: ciclo 147 (com o Codex);
  - [x] a campanha da wiki de cada mundo, e o crossover: ciclo 146 (com o Codex);
  - [ ] o histórico do ledger na migração: fica fora (pede mudar o cpr-2077; é decisão do usuário).
- [x] **C28. A sistema-v14 no master**, com a instalação automática no Foundry 14 do servidor: feito no ciclo 195
  (sessão KouArt, 2026-10-28; pedido do usuário: "Do C28"). Antes, era à mão, pelo `servidor/instalar-sistema-v14.sh`.
  - o merge da `sistema-v14` no `master`, com os três conflitos juntados (o `AGENTS.md`, o `CLAUDE.md` e a lista de campos
    do `api-personagens.js`, que no master tinha o `jogo` a mais);
  - a cada minuto, o `servidor/atualizar.sh` compara a versão do `foundry-sistema/` do master (e a do documento das
    arquiteturas da campanha) com a instalada, e o `servidor/atualizar-sistema.sh` instala no Foundry 14: na hora com o 12
    no ar; com o 14 no ar, só com a mesa dele vazia, e ele volta com o mesmo mundo aberto (o `--world` do Foundry, pelo
    `iniciar-foundry.sh`); o erro registra uma vez e espera outra versão;
  - a barra lateral do mestre na wiki diz "sistema do Foundry 14 esperando a mesa vazia".
- [x] **C29. A wiki do master de 2026-10-17 ("uma regra só na mesa": o Mission Kit sobre o RED).** O que os testes de
  referência acusaram na integração do ciclo 93 (QUALITY_GATES, "Falhas conhecidas desde a integração do master").
  Decisão do usuário (2026-10-17): depois do C9, o catálogo de 2077 pela loja vem primeiro:
  - [x] a NET (da sessão KouArt): o Scanner como 1 Ação NET, o Breach no lugar do Backdoor, a 10ª habilidade de
    Interface (o Quickhack) e o texto novo do ponto de acesso: ciclo 94;
  - [x] as Roles: as do RED pelo criador novo e os situacionais de Role: ciclo 109 (o sistema já seguia o criador; os
    testes de referência ganharam o texto novo). A segunda Role da criação vai com o C23;
  - [x] o TeleOptics de 2077, que saiu da wiki (o passo 1 da migração e o passo da janela de rolagem): ciclo 107 (o de
    2077 vale o do RED, como diz a revisão da wiki);
  - [x] a fundação e as opções sem os cyberópticos e as placas de 2077: ciclo 108 (sem o encaixe das placas; o
    Neuroport é a única fundação de 2077);
  - [x] o catálogo de 2077: a loja da wiki, os tamanhos dos compêndios e o efeito de falha das armas: ciclo 106 (o
    catálogo já era o da loja nova desde o build do ciclo 94; os testes de referência ganharam os números da wiki nova);
  - [x] as armas de 2077 pelo Mission Kit (decisão do usuário, 2026-10-17: entram no plano; 2026-10-18: agora, sessão
    KouArt), nos ciclos 110 a 116: os modos Power, Smart e Tech e as regras de cada modelo pela wiki, o teste Smart sem o Smart Link e os dois
    canos. Os testes que falham desde o ciclo 32 voltam a passar. Por partes, um ciclo cada:
    - [x] Smart: a ligação (o Personal Link do Neuroport ou o Subdermal Grip), o +1 e o fim do teste Smart; os dois canos
      da Palica pelo dano; os dois alvos da Kappa no tiro comum: ciclo 110 (saíram as duas configurações do ataque Smart);
    - [x] a munição Smart melhorada (a segunda chance com 14 + 1d10; sem as penalidades de visão): ciclo 112 (quem atacou
      rola, no computador dele; na área, contra a DV dela);
    - [x] as balas por tiro (as 3 balas e o dano com menos; a Zhuo): ciclo 113;
    - [x] Power: o ricochete com −4 (−2 com o Ballistic Coprocessor) e a lesão crítica com 10 de dano bônus: ciclo 114 (o
      cartucho ricocheteia da superfície; saíram a tabela de autofogo e o dado a menos do suplemento);
    - [x] Tech: carregar na Ação de Movimento, CDT 1, a cobertura fina e a metade do SP: ciclo 115 (o botão Carregar;
      saíram a carga e a rajada do suplemento, a janela da cobertura e a configuração da arma que esfria);
    - [x] o resto das regras de cada modelo (o tiro mirado da Unity, o BODY e a lesão da Carnage, a Burya, o ferrolho da
      Grad, a Nekomata, a Omaha): ciclo 116 (a Lexington do Kit não tem regra própria nem autofogo).
- [x] **C30. Os lados do cyberware e o membro natural (a wiki do master de 2026-10-17 e 18):** feito (ciclos 121 e 126,
  sessão Junin, 2026-10-18). A wiki recusava (409) importar no Foundry 14 o personagem com lado no cyberware até o
  importador declarar o suporte (`?locais=1`, desde o ciclo 121). Por partes:
  - [x] o lado de cyberbraço, cyberperna e cyberolho (esquerdo ou direito; `personagem-cyberware.js` da wiki) no
    modelo, na ficha do item, no import da wiki (o `?locais=1`) e no envio da ficha (o `local`, e o `cyber` com o tipo,
    o tamanho e os slots, como o cpr-2077): ciclo 121 (também a migração da mesa e os `dentroIds`);
  - [x] o membro natural: a peça única (Wolvers, Talon Foot e as outras da lista da wiki) num braço ou numa perna sem
    cyberbraço ou cyberperna daquele lado, uma por membro, sem fundação (a wiki manda `natural: true`; o CORE usa a
    base Meat Arm ou Meat Leg): ciclo 126 (também a opção que só entra na fundação do lado dela e a migração da mesa
    sem a Meat Arm e a Meat Leg).

### Fase 7: o que a comparação de 2026-10-22 achou

Pedido do usuário (2026-10-22): listar o que ainda falta e o que seria bom ter, e seguir melhorando o sistema com as
funções do CORE. A comparação foi feita de novo, por partes (as configurações, os ganchos e o chat; os itens e as
rolagens; os atores e as fichas; as regras da wiki sem automação), contra o CORE 0.92.4 (`cyberpunk-red-core/modules`
do master) e a wiki (`system-rules.js`). O CHANGELOG da 0.93 deu as ideias do "bom de ter".

**O que o CORE 0.92.4 tem e o sistema não:**
- [x] **C31. HP e Humanidade dentro do máximo:** feito no ciclo 153 (sessão KouArt, com um worker, 2026-10-22): o atual
  nunca passa do máximo (o CORE, `cpr-actor.js:370-380`), e com o HP cheio, o máximo que muda (BODY, WILL, um item ou
  efeito) leva o atual junto (`cpr-character-sheet.js:162-169`). Antes, o Desfazer e a cura à mão deixavam passar, e quem
  subia o BODY ficava ferido.
- [x] **C32. A ficha do personagem, o que falta do CORE:** feito no ciclo 154 (sessão KouArt, com um worker,
  2026-10-22). O "+" que cria um item em branco
  em cada lista (`cpr-actor-sheet.js:1693-1702`); a busca de perícias e itens (`:1660-1683`); descarregar a arma
  (`cpr-loadable.js:57-62`) e trocar a munição na ficha (hoje só no Painel Tático); e, ao apagar um item com o que está
  instalado nele, perguntar se apaga junto ou só tira (`cpr-container.js:11-21`).
- [x] **C33. A mesa e o chat:** feito no ciclo 152 (sessão KouArt, com um worker, 2026-10-22): o modo de rolagem do
  Foundry (pública, só o mestre, às cegas, só para si) nos cartões das rolagens avulsas (`cpr-chat.js:21-50`,
  `hide-blind-rolls.js`); "Mostrar aos jogadores" no clique direito da imagem das fichas (`cpr-imageContextMenu.js`);
  a ficha do token solto que foi apagado (`close-unlinked-sheet-on-delete.js`), que o Foundry 14 já fecha. Ficaram de
  fora as etiquetas do modo no cartão (`cpr-chat.js:418-445`) e a NET (ver as dúvidas).
- [x] **C34. Os detalhes do CORE:** feito (ciclos 158 a 161 e 166, sessões Codex e KouArt). Um ciclo por parte:
  - [x] parte 1, a ficha: feito no ciclo 166 (sessão KouArt, com um worker, 2026-10-25): a aba de efeitos do ator; o +1 à mão na penalidade do Death Save;
    expandir e recolher as listas;
  - [x] parte 2, as configurações (ciclos 158, 159 e 161, sessão Codex, 2026-10-24): a lesão repetida (desligado, avisar, rolar de novo: o
    `preventDuplicateCriticalInjuries`); as perícias do capanga por nível, base ou total; a confirmação ao apagar item e o
    jogador que cria itens;
    - [x] Jogadores podem criar itens (ciclo 158, sessão Codex, 2026-10-23): opção do mundo desligada por padrão como
      no CORE; o mestre continua criando. Botão e ação respeitam dono e opção atual nas fichas de personagem e capanga.
      G1 e G2 passam; G3, 406/406; G4 completo, 240/240; 11 mutações caem.
    - [x] Perícias do capanga por nível, base ou total (ciclo 159, sessão Codex, 2026-10-24): escolha por navegador,
      Base por padrão, com o atributo preparado e os bônus persistentes da perícia no Total, como o CORE. A coluna
      não muda o total interno, a ordem nem a rolagem. G1 e G2 passam; G3, 409/409; G4 completo, 241/241; 16 mutações caem.
    - [x] Lesões repetidas (ciclo 161, sessão Codex, 2026-10-24): off permite outra cópia, warn cria e avisa, reroll
      busca outra. O padrão fica reroll pela wiki; exclusões e lesões certas de golpes/perigos mantêm seus limites.
      O Monowire avisa só na escolha e conserva o cartão quando reroll recusa uma colisão.
    - [x] Confirmação ao apagar item (ciclo 161, sessão Codex, 2026-10-24): opção por navegador, ligada por padrão;
      instalação e conteúdo continuam exigindo confirmação. Nas fichas de personagem, capanga e contêiner, relê
      permissões e montagem após as esperas; o token solto preserva o modelo. Aviso se atualiza se a raiz muda de lugar.
      Validação final: G1 e G2 passam; G3, 431/431; G4 completo, 250/250; 49 mutações detectadas.
  - [x] parte 3, a mesa (ciclo 160, sessão Codex, 2026-10-24): SP editável na barra do token, escolha da armadura
    monitorada por local, árvore dos instalados no diretório e imagem padrão por tipo. O track só muda a barra;
    o dano conserva o maior SP vestido do C18. Busca e permissões nativas são preservadas; ícones locais conservam
    imagens explícitas. G1 e G2 passam; G3, 419/419; G4 completo, 245/245; 29 mutações caem.
- [x] **C35. Gerar a cena da arquitetura:** feito no ciclo 174 (sessão KouArt, com um worker, 2026-10-25) com os Tiles, como o CORE (`cpr-netarch.js:64-400`). Hoje o ponto de
  acesso é um Tile numa cena que já existe.

**As regras da wiki com número que o sistema ainda não aplica** (fonte: `system-rules.js`):
- [x] **C36. Estabilizar e a cura natural:** feito no ciclo 165 (sessão KouArt, com um worker, 2026-10-25) (p. 222–223, `:552`): TECH + Primeiros Socorros ou Paramédico contra DV10,
  13 ou 15 pelo ferimento; o mortal estabilizado volta a 1 HP, inconsciente por 1 minuto; descansar um dia devolve HP
  igual ao BODY (o Skin Weave e o Subdermal Armor, +1 SP por dia; o Reinforced Antibodies, o dobro).
- [x] **C37. Arremessar:** feito no ciclo 168 (sessão KouArt, com o Codex, 2026-10-25) (p. 177, `:535`): DEX + Atletismo + 1d10, até 25 m, contra a DV da linha do lança-granadas;
  a granada de mão pela área.
- [x] **C38. Os perigos do ambiente:** feito no ciclo 156 (sessão Junin, com o Codex, 2026-10-23) (p. 180–181, `:555-563`):
  a janela "Perigo do ambiente" do mestre (o `/perigo` e o botão no HUD do token) aplica a queda, o fogo pela intensidade
  (2, 4 ou 6), a eletrocução, o afogamento e a asfixia ("Sem ar"), o veneno, a droga como arma e a radiação, com o cartão,
  o Desfazer e o que acontece a cada turno.
- [x] **C39. Gastar IP:** feito no ciclo 155 (sessão KouArt, com o Codex, 2026-10-22) (p. 411, `:712`): o custo de subir perícia (20 × o nível novo, o dobro nas difíceis) e Rank
  (60 × o Rank novo), um nível por vez, pelo extrato.
- [x] **C40. Veículos fora do dano:** feito no ciclo 157 (sessão Junin, com o Codex, 2026-10-23) (p. 189–192, `:538`): a
  direção sob pressão no começo do turno, as manobras pela ficha, a batida (na janela de perigos) e desviar a pé.
- [x] **C41. O resto:** feito nos ciclos 162 a 164 (sessão Codex) e 167, 169 e 170 (sessão Junin).
  - [x] parte 1, correr (ciclo 162, sessão Codex, 2026-10-24): a Ação de Movimento a mais (`:501` e `:514`). Botão
    nas abas Perícias e Combate e no capanga, com confirmação do Movimento prévio e da Ação disponível. O MOVE
    preparado dá o extra (×2) e o limite total do turno (×4); caído, agarrado e quem dirige não correm. Revalida
    ficha, dono e turno depois da pergunta; o cartão preserva recursos e a posição do token. O gasto de ações é
    confirmado pela mesa, como nas outras ações da ficha. G1 e G2 passam; G3, 444/444; G4 completo, 253/253;
    31 mutações detectadas. A régua continua no C44.
  - [x] parte 2, o escudo humano (ciclo 163, sessão Codex, 2026-10-24): a partir do agarrão (`:537`), uma Ação
    para ativar; reação opcional em lugar da esquiva, com dano, armadura, lesões e munição na vítima. Corpo a corpo
    e cabeça não oferecem interposição; na área, a vítima recebe uma vez. Cadáver tem PV persistentes de BODY,
    com Desfazer por diferença e tokens exatos. G1/G2 passam; G3, 473/473; G4 completo, 260/260; 60 mutações detectadas.
  - [x] parte 3, a Reputação ao conhecer alguém (`:539`) (ciclo 164, sessão Codex, 2026-10-24): Reconhecimento
    nas abas Perícias/Combate e no capanga, um d10 simples abaixo do nível; empate falha, má fama usa magnitude.
    Facedown, Sorte, recursos e extrato preservados; dono/UUID e ficha relidos após esperas, modo do chat respeitado.
    G1/G2 passam; G3, 491/491; G4 completo, 264/264; 50 mutações detectadas.
  - [x] parte 4, o hospital e a instalação de cyberware (ciclos 167, 169 e 170, sessão Junin, 2026-10-25)
    (`:564`), o Cryopump e o Cryotank (`system-catalog.js:218-228`). Decisões do usuário (2026-10-25): instalar como a
    wiki (o lugar, no mínimo o da peça, e o custo pelo extrato) ou com um Medtech do grupo, que rola em vez de pagar; a
    retirada com cirurgia destrói a peça se falhar; a conta do hospital numa janela do mestre; a estase completa do
    Cryopump e do Cryotank. Um ciclo por parte:
    - [x] a instalação e a retirada com a cirurgia (ciclo 167, sessão Junin, 2026-10-25): a janela do "Instalar"
      (onde, quem opera e a perda) e a do "Instalado" (só tirar ou a cirurgia); o ripperdoc cobra o lugar (100, 500 ou
      1.000eb), o Medtech rola TECH + Cirurgia contra DV13, 15 ou 17; a cirurgia que falha não instala e, na retirada,
      destrói a peça. Shift e a peça sem lugar pulam a janela.
    - [x] a conta do hospital (ciclo 169, sessão Junin, 2026-10-25): o botão "HOSPITAL" das lesões (só o mestre) abre
      a janela com a maior DV da visita (50, 100, 500 ou 1.000eb), as noites no leito (100eb) e o Trauma Team da ficha (o
      Executivo inclui a visita); cobra pelo extrato, com o cartão e o Desfazer.
    - [x] o Cryopump e o Cryotank (ciclo 170, sessão Junin, 2026-10-25): "ESTASE" junto do ferimento, com os
      dispositivos dos Medtechs; o Cryopump gasta a carga (recarga 50eb), o Cryotank pede Tecnologia Médica DV13; sem
      Death Save enquanto a bolsa (15 HP) ou o tanque (30 HP) tiver HP, que levam o dano antes (o Desfazer devolve); no
      tanque, o descanso do C36 cura no dobro.

**O que seria bom ter** (do CORE 0.93 e das integrações; cada um só se a mesa quiser):
- [x] **C42. Dice So Nice:** feito no ciclo 186 (sessão KouArt, 2026-10-26; o usuário confirmou que a mesa usa): os dados
  dos cartões do sistema no DSN (cada rolagem já ia no cartão dela; faltava a Humanidade da droga de rua) e as cores do
  preset do CORE 0.92.4 (`dice-so-nice-preset.js`), sem as faces da Q-Workshop (a permissão é do projeto do CORE).
- [x] **C43. Da 0.93**, um ciclo por parte (o CHANGELOG da 0.93 e o código em `fvtt-cyberpunk-red-core-dev/`):
  - [x] parte 1, as fórmulas: feito no ciclo 172 (sessão KouArt, com o Codex, 2026-10-25): os modificadores `red` e `dmg` nas fórmulas
    (`/r 1d10red`, `2d6dmgab2cd10`) e o crítico configurável por arma e munição;
  - [x] parte 2, a mesa (ciclo 171, sessão Junin, 2026-10-25): o "Marcador de turno" do mundo, com os quatro do CORE 0.93
    e o do Foundry; os upgrades com modificador negativo no ataque, no SDP e nos assentos (nunca abaixo de 0);
  - [x] parte 3, as janelas: feito nos ciclos 184 e 185 (sessão KouArt, 2026-10-26; o 185 com um worker): o tema do
    sistema no resto do Foundry (a configuração do CORE, ligada por padrão) e o navegador de itens e atores (sem o
    carrinho: a loja da wiki já é o carrinho).
- [x] **C44. A régua com Andar e Correr:** feito no ciclo 173 (sessão KouArt, com um worker, 2026-10-25) (o `drag-ruler.js` do CORE), junto da DV que ela já mostra.

**Pedido do usuário fora da comparação com o CORE** (2026-10-25):
- [x] **C45. Tokens dinâmicos:** feito nos ciclos 176, 178 e 179 (sessão Junin, 2026-10-25; o conserto da pasta do cortador no 188): a imagem do token muda pela direção em que ele está virado, pela arma equipada, pelo
  ferimento e por caído/inconsciente, com o giro automático do Foundry 14 (`core.tokenAutoRotate`) e a imagem em pé
  (`lockRotation`). Decisões do usuário (2026-10-25), pela folha de exemplo: 8 direções em vista de cima 3/4 (Parado,
  Caminhando e Mirando, com a tabela de ângulos calibrável); armado ou não (Mirando); parado e ferido, a pose de ferido
  leve ou grave; andando ou mirando, as 8 direções; mortal, inconsciente e estase, Incapacitado; morto, Morto; o
  Caminhando só durante o movimento, na tela de cada um; as imagens por uma pasta com nomes padronizados e uma janela no
  ator, e um cortador de folha (com fundo transparente). Fora por agora: Correndo, Salto, Agachado e Levantando. Um ciclo
  por parte:
  - [x] parte 1, o conjunto de imagens, a escolha da imagem e a gravação no token (ciclo 176, sessão Junin, 2026-10-25):
    a janela no HUD do token (a pasta pelos nomes padronizados, a grade e a calibração), a pose pelo estado com os recuos,
    a imagem no mesmo update do movimento e pelo mestre quando o ator muda; o capanga de token solto herda;
  - [x] parte 2, o Caminhando durante o movimento, as transições e a pré-carga (ciclo 178, sessão Junin, 2026-10-25):
    a classe do token do sistema desenha o quadro de cada trecho na tela de cada um, sem gravar; a direção troca na hora e
    o estado com a transição da configuração (glitch por padrão); a pré-carga dos conjuntos;
  - [x] parte 3, o cortador da folha (ciclo 179, sessão Junin, 2026-10-25): a folha transparente em grade, as linhas de
    8 direções e as de poses, a faixa do rótulo, a caixa comum, os quadros em WebP com os nomes padronizados e o conjunto
    preenchido.
- [x] **C46. Veículos como atores** (pedido do usuário, 2026-10-25: o veículo com token próprio, como a mesa da wiki do
  master faz no M17). O modelo híbrido: o ator Veículo é a presença na cena (o token, a ficha, o alvo do ataque; o de
  NPC guarda o próprio estado, e o do personagem espelha o item, a parte 2); o item na ficha do personagem continua como a posse (a frota, a
  loja da wiki, a família do Nomad, o envio "Na mesa") e aponta para o ator. Assim a wiki e a loja não mudam. O CORE
  0.92.4 e a 0.93 têm o veículo só como item. Um ciclo por parte:
  - [x] parte 1, o ator e a ficha: feito no ciclo 175 (sessão KouArt, com o Codex, 2026-10-25): o tipo de ator Veículo, a ficha, o token com
    o SDP na barra e fora da iniciativa, o ataque direto no token do veículo pelas regras do C15 (o SDP menos o SP, sem
    +5 nem lesão, sem esquiva) com o Desfazer, e o veículo de NPC a partir do catálogo;
  - [x] parte 2, a ligação com o item: feito no ciclo 177 (sessão KouArt, com o Codex, 2026-10-25): "Pôr na cena" a partir do veículo da
    ficha do personagem cria (uma vez) o ator Veículo ligado a ele e põe o token na cena. Decisão de desenho (2026-10-25,
    para não migrar nada): o item continua sendo onde o estado fica (o SDP, a blindagem, os vidros, os upgrades e as
    armas montadas, que a wiki, a loja e o C15 já usam), e o ator ligado é o espelho dele na cena: o dano no token do
    veículo e a ficha do ator gravam no item, e o item atualiza o ator. Sem passo de migração: os veículos que já existem
    ganham o ator quando forem postos na cena, com o estado de agora;
  - [x] parte 3, a tripulação: feito no ciclo 180 (sessão KouArt, com o Codex, 2026-10-25): embarcar, descer, o motorista, mover junto e os ocupantes protegidos pelo veículo (os
    vidros, a cobertura), como a mesa da wiki;
  - [x] parte 4, o resto pelo ator: feito no ciclo 181 (sessão KouArt, com um worker, 2026-10-26): as armas pelo assento, a direção, as manobras e a batida pelo veículo, e a régua do
    C44 pelo MOVE dele.
**Pedidos do usuário de 2026-10-26** (fora da comparação com o CORE; ordem dele: C47, C48, C49):
- [x] **C47. O Rebuild do Mission Kit:** feito no ciclo 182 (sessão Junin, 2026-10-26) (Kit p. 31–32; `system-2077.js`, Rebuilds): as armas de
  2077 já seguem o Kit (o C29, ciclos 110 a 116); falta o Rebuild, o acessório de 1.000eb e 2 slots que transforma uma
  arma de fogo do RED em Power, Smart ou Tech (só um por arma; não em arma exótica, que o leva num slot só se tiver um
  livre; o Tech não serve em lança-granadas nem em lança-foguetes; 1 hora para pôr ou tirar).
- [x] **C48. O Black Chrome no sistema:** feito nos ciclos 183, 187, 189 e 190 (sessão Junin, 2026-10-26; depois do C47): os 176 itens da loja nos compêndios
  (convertidos do CORE, `black-chrome_*` e `dlc_black-chrome-plus`), a importação e os pedidos entregando, e as regras
  novas que eles pedem (dano direto no HP, Combinação, cyberdedos, Linear Frames...), um ciclo por parte. Decisão do
  usuário: os itens e as regras.
  - [x] Parte 1, os itens: feita no ciclo 183 (sessão Junin, 2026-10-26): os 179 itens dos pacotes do CORE no
    catálogo (os 176 da loja e três fora dela), três compêndios (armas, cyberware, moda e equipamento), a importação
    e os pedidos entregando, e o lote da munição (a sucata em 50, a caça pequena em 100).
  - [x] Parte 2, as armas: feita no ciclo 187 (sessão Junin, 2026-10-26): a Combinação (o outro modo como arma ligada,
    sem gastar Ação; emperrar num não emperra o outro, menos na Sternmeyer), o dano direto no HP, as de arremesso que
    continuam dividindo o SP, a munição sucata (−1d6 em quem tem SP 1 ou mais), a Pepper Shaker (só autofogo e
    supressivo, 6 balas), os explosivos (não atacam; o dano pelo cartão, com a regra de cada um) e as granadas Shuriken
    Tornado e Arachnid. O CDT 2 do arremesso fica com a mesa (o sistema não conta os ataques da rodada).
  - [x] Parte 3, o cromo: feita no ciclo 189 (sessão Junin, 2026-10-26): os cyberdedos no cyberbraço pela mão modular
    (5 e 8 dedos, sem gastar os slots do braço; decisão do usuário), os quadros lineares (o externo com os Interface Plugs
    e sem mudar o HP nem o Death Save, como a wiki; o interno com BODY e os enxertos; o +2 do Fūma) e a aparência de moda
    da armadura (Guarda-roupa e Estilo DV13, Percepção DV15).
  - [x] Parte 4, os veículos: feita no ciclo 190 (sessão Junin, 2026-10-26): os 31 do CORE num compêndio, com o tipo
    de cada um, o chassi blindado e os vidros de fábrica, o "não aceita o upgrade" e o Acesso Nômade na frota da família.
- [x] **C49. Ícones próprios:** feito nos ciclos 191 e 192 (sessão Junin, 2026-10-26; depois do C48): os estados no token (os do sistema e os do
  Foundry), os botões do HUD e da ficha e as imagens padrão dos itens, no estilo neon de 2077 (traço fino em ciano,
  vermelho e amarelo, com brilho; decisão do usuário).
  - [x] Parte 1, os estados no token e as imagens padrão: feita no ciclo 191 (sessão Junin, 2026-10-26).
  - [x] Parte 2, os botões do HUD e da ficha: feita no ciclo 192 (sessão Junin, 2026-10-26).

**O que a verificação de 2026-10-28 achou** (pedido do usuário: "verifique o que falta para completar o sistema do
Foundry 14 e termine"; o plano C1–C49 está feito, menos o C28, do usuário):
- [x] **A entrega dupla dos pedidos da wiki** (o achado do registro do ciclo 186): feito no ciclo 193 (sessão KouArt,
  2026-10-28). A entrega de cada minuto e a do mestre no mesmo pedido viram uma só.
- [x] **C50. As lesões com conta:** feito no ciclo 194 (sessão KouArt, 2026-10-28): o Crânio rachado (o que passa da armadura na cabeça ×3
  em vez de ×2) e as Costelas quebradas (no fim do turno em que andou mais de 4 m a pé, o dano bônus da lesão de novo,
  direto no HP), pela tabela de lesões da wiki (`system-rules.js:33` e `:50`). O README as tinha em "Ainda não faz".

**Pedido do usuário de 2026-10-30** (pela sessão que abriu a sessão Junin: "implemente o combate desarmado e coloque-o no
HUD de combate, junto com o agarrar"):
- [x] **C51. O combate desarmado e o agarrão no Painel Tático:** feito no ciclo 196 (sessão Junin, 2026-10-30): a Briga e
  as Artes Marciais sem precisar do item na ficha (`desarmado.mjs`), a mão livre do agarrão, o "tomar um objeto" (a wiki,
  p. 177: "Quem vence agarra ou toma um objeto"), o BODY 11 das duas Gorilla Arms no Estrangular e no Derrubar (o Kit) e,
  no Painel Tático, a linha do desarmado com os botões do agarrão de cada lado.
  - [x] a revisão do HUD inteiro, itens 1 a 3 (os que o usuário aprovou, 2026-10-30): feitos no ciclo 197: os glifos neon
    no painel, os estados e o movimento da Defesa (Levantar, Correr, Cobertura) e os movimentos das Artes Marciais. Ficaram
    de fora (não pedidos): Arremessar e Descarregar nas armas do painel, os botões de HP que param em 0 (o sistema aceita
    HP negativo), a "Unarmed" criada sozinha no painel de Equipamento e o contador de Ação e Movimento do turno.

**Pedido do usuário de 2026-11-01** ("a animação dele andando é muito rápida [...] aprimorasse essa animação do token
andando para que seja mais fluido e dê para ver realmente o token se movendo e trocando a animação"):
- [x] **C52. O andar do token dinâmico:** feito no ciclo 198 (sessão KouArt, 2026-11-01): o token com o conjunto ligado
  anda no ritmo de uma caminhada (a configuração "Token dinâmico: velocidade do andar", padrão 3 casas por segundo; o
  Foundry 14 anima o movimento a 6), com os passos (a configuração "Token dinâmico: passos": o Caminhando e o Parado
  alternados a cada meia casa, com a folha que já existe) e um balanço leve, tudo na tela de cada um, sem gravar.
  - [ ] (só se o usuário quiser desenhar) um segundo quadro de passo, o outro pé, para um andar de quatro tempos: uma
    linha nova na folha, no cortador e na janela.

**Pedido do usuário de 2026-11-01** ("uma ferramenta para criar tokens padronizados dentro dos moldes que já existem
usando a I.A do gpt [...] se encaixe perfeitamente nos cortes, tenham todos os msm lados [...] só mudaria o personagem";
escolheu o ChatGPT, sem a API):
- [x] **C53. A folha feita no ChatGPT e o encaixe no molde:** feito no ciclo 199 (sessão KouArt, 2026-11-02): o cortador
  acha cada figura inteira (sem cortar pela grade) e põe cada uma na sua posição, com a mesma escala (a do Parado) e os
  pés na mesma linha, em quadros de 256 × 256 para todo personagem; tira o fundo liso (o verde do ChatGPT) e avisa do
  que falta ou está virado. E o kit do ChatGPT: o molde cinza para baixar e o prompt para copiar.
  - [ ] (só se o usuário quiser) a geração pela API da OpenAI, com um botão "Gerar" no cortador: pede a chave dele e
    custa por imagem.

**A auditoria de 2026-11-16** (no master 4ee2b608; pedido do usuário em 2026-11-17, "Sim, fase 1": a fase 1 do plano
de conserto, a parte do sistema e dos testes):
- [x] **C54. O G4 que não engana:** feito no ciclo 200 (sessão KouArt, 2026-11-17). A parte do Foundry pulada não conta como
  passo aprovado (o resultado diz que não vale como portão e sai com o código 2); sem resposta da wiki online, a mesa do
  servidor não conta como vazia; e o caso da cura natural que faltava (o HP acima do máximo não desce).
- [x] **C55. O ataque de área sem quebrar:** feito no ciclo 200 (sessão KouArt, 2026-11-17). O explosivo e o fogo supressivo
  com um contêiner, um Black ICE ou um demônio por perto davam TypeError (eles não têm perícias) depois de gastar a bala.
- [x] **C56. O remetente verdadeiro no socket:** feito no ciclo 200 (sessão KouArt, 2026-11-17). Os pedidos ao mestre usavam
  o usuário escrito na mensagem: um jogador, pelo console, se passava pelo mestre na NET e nos ataques.
- [x] **C57. A compra no contêiner dentro da fila:** feito no ciclo 200 (sessão KouArt, 2026-11-17). Com dois cliques
  rápidos, o saldo era conferido antes da primeira compra terminar e ficava negativo.
- [x] **C58. O pedido da wiki com um item que falta:** feito no ciclo 200 (sessão KouArt, 2026-11-17). Cobrava o total e
  marcava entregue sem o item; agora não entrega nem cobra, e a wiki mostra o erro.
- [ ] **C59. O G4 estável:** os passos que caem às vezes no master 4ee2b608, sem mudança nenhuma (QUALITY_GATES,
  "Instáveis conhecidas"): a lanterna do C16, os dois do C26 ("A nonpersisted Document cannot be updated") e o token
  dinâmico do C45, parte 2. No ciclo 200, o andar do token dinâmico do C52 também caiu uma vez.

**A fase 2 da auditoria de 2026-11-16** (pedido do usuário em 2026-11-23, "Sim, fase 2"; a parte do sistema e dos testes):
- [x] **C60. O G4 que não trava e não esconde:** feito no ciclo 201 (sessão KouArt, 2026-11-23). Um prazo por passo (o passo
  que não termina vira falha, em vez de parar a rodada); a trava sem a corrida de duas sessões esperando o mesmo teste
  morto e com um teto de espera; os avisos do sistema que se perdiam ao recarregar a página; o 403 e o 409 liberados só
  onde o passo os espera.
- [x] **C61. Os laços no tempo do mundo e no updateUser:** feito no ciclo 201 (sessão KouArt, 2026-11-23). As drogas e as
  munições percorriam todos os atores e tokens a cada rodada; a tripulação refazia todas as cenas a cada flag gravada por
  qualquer usuário.
- [x] **C62. A Humanidade máxima pela fórmula:** feito no ciclo 201 (sessão KouArt, 2026-11-23). O cyberware com a fórmula de
  perda e a média 0 não baixava a Humanidade máxima (system-rules.js:579: "cada peça reduz o máximo em 2").
- [x] **C63. A versão do sistema e os documentos:** feito no ciclo 201 (sessão KouArt, 2026-11-23). O system.json parado na
  0.2.0, o README e o MIGRATION_STATUS dizendo que a campanha está no Foundry 12, e as dúvidas já resolvidas.
- [x] **C64. Os termos das munições como os da wiki:** feito no ciclo 202 (sessão KouArt, 2026-11-23). A fase 3 da
  auditoria trocou, na wiki, "Resistir a Tortura/Drogas" por "Resistir Tortura/Drogas" (o nome da perícia) e "faz
  Cybertech" por "faz Cybertecnologia"; o texto das munições que não causam dano, no sistema, tem de ser o da wiki.
- [x] **C65. O mestre pede um teste aos jogadores:** feito no ciclo 203 (sessão KouArt, 2026-11-23). Pedido do usuário:
  "uma função no foundry para que o mestre possa pedir testes para os jogadores". A janela do mestre (a perícia, a família
  ou o STAT, a DV da escala da wiki, quem rola, quem vê), o cartão do chat que se atualiza a cada rolagem e o jogador
  rolando no computador dele.

**As modificações de armas** (pedido do usuário em 2026-11-23: "um sistema completo de modificação de armas, que podem dar
vantagens para as armas em algumas situações ou gerais... tornar cada arma única, para que os jogadores tenham apego";
na wiki e no Foundry, ligados como a ficha). As decisões do usuário (2026-11-23): é regra da casa, declarada na wiki e
ligada à Invention Expertise do Tech (RED p. 147–148); os acessórios do livro não mudam; slots próprios de modificação
(2 em toda arma, a branca também; 1 na exótica e na ruim; um defeito, sorteado, dá +1, até 3); a modificação é
permanente (só o Tech tira, e tirar destrói); nenhuma dá bônus fixo no ataque, no máximo uma de ataque por arma (+1
numa situação) e a arma soma até +3 por rolagem; as marcas de história só contam história. A lista inicial das
modificações foi aprovada pelo usuário em 2026-11-23 (entra no C68): as 26 da proposta, que vivem na wiki
(`system-modificacoes.js`, a fonte única do catálogo e da loja).
- [x] **C66. As regras das modificações e os situacionais pela arma:** feito no ciclo 204 (sessão KouArt, 2026-11-23). As regras
  puras (a condição e o efeito de cada modificação, o teto, o mesmo efeito que não soma duas vezes, os slots) e o
  situacional da arma que aparece só no ataque com ela.
- [x] **C67. As modificações no Foundry:** feito no ciclo 205 (sessão KouArt, 2026-11-24). A rolagem, a ficha do item e o
  cartão do ataque.
- [x] **C68. A página da regra da casa, o catálogo e a loja:** feito no ciclo 206 (sessão KouArt, 2026-11-24). A wiki, o
  build e os pedidos.
- [x] **C69. A identidade da arma no Foundry:** feito no ciclo 207 (sessão KouArt, 2026-11-24). O nome próprio, o diário
  (abates, críticos, primeiro sangue, sessões e os marcos), a nota do mestre e a volta para a wiki.
- [x] **C70. O Arsenal e a bancada da arma na wiki:** feito no ciclo 208 (sessão KouArt, 2026-11-24). A bancada de cada arma no
  jeito da aba Cyberware (o esboço "Bancada da arma" de 2026-11-24, aprovado pelo usuário: "Gostei de como está, só
  adapte o visual para o visual da wiki"): a arma em holograma, os slots de acessório e de modificação, o defeito, o teto
  e o que cabe em cada slot livre, e a identidade; com a ida e a volta para o Foundry.
- [x] **C71. A oficina do mestre:** feito no ciclo 209 (sessão KouArt, 2026-11-24). Criar uma modificação sem programar e
  os defeitos escondidos.
- [x] **C72. A economia:** feito nos ciclos 211 e 212 (sessão KouArt, 2026-11-25). O Tech que instala (o teste pelo C65),
  o presente do mestre, o Night Market e o teto por campanha: a parte 1 (o Tech que instala) no ciclo 211, e a parte 2 (na
  wiki: o presente do mestre, a vitrine do Night Market e o teto por campanha) no ciclo 212.
- [x] **C73. O risco:** feito no ciclo 213 (sessão KouArt, 2026-11-25). A arma quebrada, a relíquia e reforjar (e a
  modificação instável, da oficina).
- [x] **C74. A bancada da arma no Foundry:** feita no ciclo 210 (sessão Codex, 2026-11-25); pedido do usuário (2026-11-24): "uma tela onde vc pode ver a arma e as
  modificações e itens equipadas nela... através de uma tela de modificação da arma". A aba Bancada da ficha da arma, com
  os dados da bancada da wiki (o C70): o acessório entra arrastando do inventário; a modificação, só pelo Tech ou pelo
  mestre.
- [x] **C75. Pôr o upgrade na arma sem depender do arrasto:** feito no ciclo 216 (sessão KouArt, 2026-11-26). Pedido do usuário
  (2026-11-26): no inventário do personagem "não é possível arrastar" o upgrade até a bancada; "um botão que mostre todos os
  upgrades que o personagem tem no inventário e podem ser colocados naquela arma". O arrasto da lista de upgrades, o
  "Escolher do inventário" da bancada, o "Instalar em…" do inventário e o atalho para a bancada na lista de armas.
- [x] **C76. O marcador do ponto de acesso só na visão do jogador:** feito no ciclo 214 (sessão KouArt, 2026-11-26).
  Pedido do usuário (2026-11-26): o marcador da NET aparecia "mesmo que o jogador não tenha visão do tile"; "só possa ver
  se ele tiver na visão". O marcador fica na camada de interface, por cima da névoa: agora some fora da visão do token,
  como as portas do Foundry, e o clique no lugar dele não pega. O mestre sempre vê; a cena sem a visão dos tokens mostra
  para todos.

As decisões do usuário de 2026-11-26 sobre as dúvidas do C68 ao C75 ("Aplique todas as sugestões"), em quatro itens:

- [x] **C98. A montagem segue a regra da wiki:** feito no ciclo 220 (sessão KouArt, 2026-11-26). A armadura vestida e a NET
  (os programas e o hardware) arrastam da ficha (o cyberware e as lesões não); o acessório no Foundry cabe só onde a
  Montagem da wiki deixa (a classe no nome, o de baixo do cano só em arma de duas mãos, a exótica sem acessório); o
  Compensador só em arma com autofogo; o cabo balanceado dá +1 no arremesso (situacional, no teto de +3).
- [x] **C99. A quebra, o conserto e a oficina:** feito no ciclo 221 (sessão KouArt, 2026-11-26). O "Quebrar" do
  mestre na ficha da arma (o EMP, a história); o custo do conserto sai do dinheiro do personagem quando o mestre aprova; o campo da DV da instalação na oficina (21 de padrão).
- [x] **C100. A loja da wiki:** feito no ciclo 222 (sessão KouArt, 2026-11-26). A loja de criação sem as
  modificações Caras; o presente do mestre entregue na hora; o aviso do teto também nos "Pedidos da campanha"; o prazo da vitrine pelo relógio do servidor.
- [x] **C101. A modificação da oficina não chega antes da hora:** feito no ciclo 224 (sessão KouArt, 2026-11-26):
  chegava (o Foundry manda os itens do mundo a todos os navegadores); a lendária passou a nascer na ficha de quem a recebe.
  Um passo do G4 confere se o navegador do jogador recebe os dados da modificação criada na oficina (o item do mundo sem permissão); se recebe, o sistema conserta.

**Pronto, para cada item:**
- G1 a G4 passando, com teste de referência da regra (G3) e passo novo no cenário (G4);
- o MIGRATION_STATUS com o ciclo.

No fim de tudo, uma sessão de teste com a mesa.

**Os efeitos na mesa** (pedido do usuário em 2026-11-26: "efeitos mais bonitos para o RPG, por exemplo, quando o
personagem atirar fazer um efeito de tiro com som, granadas com efeito, brigas e etc."). O plano da equipe de efeitos
(`fx-visual`, `fx-audio`, `fx-coreografia`, `fx-assets`) está em `foundry-sistema/efeitos-plano/PLANO.md`, com os anexos.
As decisões da fase 1 foram aceitas pelo usuário em 2026-11-26 ("Aceito todas"): o sistema desenha e toca sozinho, sem
módulo (o Sequencer e o JB2A só como opção); o tiro soa no clique; o disparo para quem vê o atirador e o desfecho só para
quem vê o cartão; o sangue estilizado; o tremor só perto e nunca no modo fotossensível; os sons só CC0, CC-BY ou nossos;
o teto de 10 MB no git. Os números a partir do C78 são do plano e se reservam um por vez, como o protocolo manda.

- [x] **C77. Os consertos do que existe:** feito no ciclo 215 (sessão KouArt, 2026-11-26). O `'texto'` do socket só vindo
  de um mestre e só para quem vê o cartão; o texto em cima do token só na visão do jogador (como o C76); a animação de
  hoje respeitando quem vê o cartão; o `foundry.utils.srcExists`; o ramo do Diwako fora (não há Diwako no 14); a pasta
  `efeitos/` no `instalar.mjs`, com o `CREDITOS.md` e o `LICENCAS.csv` conferido pelo G3.
- [x] **C78. A regra pura da coreografia e o catálogo:** feito no ciclo 217 (sessão KouArt, 2026-11-26). O
  `regras-coreografia.mjs` (puro): o evento v1 a partir do resumo do cartão e das posições, os perfis de todas as 198
  armas do catálogo (pela classe, pela arma especial, pelo cyberware de origem, pela classe de 2077 e pela munição, e os
  do mestre por cima), o roteiro de cada modo (o tiro, o autofogo, o supressivo, o cartucho, o explosivo, as granadas sem
  dano, o corpo a corpo, o arremesso, e os do agarrão, do corpo, da NET e da recarga para as fases seguintes), os níveis,
  o teto e a validação. O `catalogo-efeitos.mjs`: cada chave termina no `proprio:`, e o `srcPermitido` só aceita os
  caminhos de dentro do servidor. Nada aparece na mesa ainda: quem toca é o C79 em diante.
- [x] **C79. O diretor, o transporte e as configurações:** feito no ciclo 218 (sessão KouArt, 2026-11-26). O
  `coreografia.mjs`: o cartão do resultado leva o evento (a flag `efeito`), e cada navegador toca o dele quando o
  cartão chega até ele, uma vez, pela visão dele e no nível dele; o socket `efeito`, só do mestre ativo, para o que o
  mestre manda à parte; a fila (até 3 esperando, as mais velhas viram só o texto); a falha vira um contador. O texto em
  cima do token saiu do socket do combate. "Efeitos na mesa" ganhou o Reduzido e virou o teto da mesa; "Efeitos neste
  navegador" (novo) é de cada um. Por enquanto só o texto toca: o desenho e o som são o C80 e o C81.
- [x] **C80. O palco PIXI: o tiro e o impacto:** feito no ciclo 219 (sessão KouArt, 2026-11-26). O
  `tocador-pixi.mjs` desenha o roteiro em cada navegador, sem módulo: o clarão do cano e o chão que acende, o traçante
  com a largura e a cauda de cada classe (o rastro no fuzil de precisão), a faísca, o sangue estilizado, a poeira, o
  glitch e o eco da esquiva no token, o retículo com "CRÍTICO", "SP −N" e "FLATLINE", e a marca da bala, que some em 4
  s; o tiro que erra para na primeira parede. No `canvas.primary`, sob a névoa; um conjunto de contêineres por roteiro,
  destruído no fim e na troca de cena. O "Rever o efeito" no cartão. Sem a luz de verdade do clarão (a decisão 12, que o
  usuário respondeu depois: o C102).
- [x] **C102. A luz do clarão (a decisão 12):** feito no ciclo 223 (sessão KouArt, 2026-11-26). O usuário respondeu
  "Sim": o clarão do cano acende uma luz de verdade por 0,1 s (2 m; 3 m no clarão grande), em cada navegador, que revela
  quem atira no escuro para quem tem a linha de visão até ele. Uma luz por vez, nunca um documento (nada se grava na
  cena); sem a luz no Reduzido, no modo fotossensível e no token que o mestre escondeu.
- [x] **C81. O motor de som:** feito no ciclo 225 (sessão KouArt, 2026-11-27). O usuário disse "Comece". O
  `sons.mjs` toca o passo `som` do roteiro em cada navegador, sem módulo: o barramento "Efeitos de combate" (o volume
  de cada aparelho e um limitador, antes do "Ambiente" do Foundry), o pitch e a variação pela semente do evento (o mesmo
  tiro em todos), o volume pela distância e o pan (sem o `playAtPosition`, que dava o volume 1 ao mestre), o crítico e
  a morte para todos, as vozes (16, 10 no celular), o áudio travado e o contexto suspenso descartados, a pré-carga. "Sons
  na mesa" (do mestre) e "Volume dos efeitos de combate" (de cada um). O banco (`efeitos/sons/banco.json`) vai vazio:
  os arquivos são o C103.
- [x] **C103. O banco de sons da fase 1:** feito no ciclo 226 (sessão KouArt, 2026-11-27). O usuário disse "Sim pode baixar
  todos, vamos fazer a sessão de audição assim q vc baixar tudo" e marcou na página da audição um conjunto para cada som
  (100 conjuntos para os 37 sons do motor). O banco tem 36 sons e 102 arquivos (586 KB), em Ogg Opus mono, da Free Firearm
  Sound Library e da Kenney (CC0) e gerados por nós, pela receita `build/sons-receita.mjs` e pelo `build/sons.mjs` (o
  ffmpeg no PC); o `LICENCAS.csv` diz de onde saiu cada tomada. A explosão leve ficou sem som na 1ª rodada (nenhum
  candidato serviu) e ganhou o seu no ciclo 229, numa 2ª rodada da audição: o pop e o chiado, gerado por nós (37 sons,
  105 arquivos).
- [ ] **C82 a C97:** os itens do plano (o disparo antes da defesa; a rajada e as armas de 2077; os explosivos; as granadas que duram; o corpo a corpo; o
  agarrão; o corpo e a morte; a NET, da sessão KouArt; o cyberware e a recarga; os veículos; quem ouve; os perfis do
  mestre; o Sequencer como opção; as folhas de sprite; o polimento; o VFX experimental do 14).

## P0: dados, integridade das regras e compatibilidade básica

- [x] **Servidor da mesa real fora do alcance do sistema v14.** O `servidor/atualizar-modulo.sh` rodava todo
  `foundry-*/instalar.mjs` com a pasta de dados do Foundry 12 do servidor, e o `servidor/atualizar.sh` disparava isso a
  cada mudança em `foundry-*/`. Agora os dois ignoram o `foundry-sistema/`. (Ciclo 0)
- [x] **`instalar.mjs` só instala num Foundry 14**, pela versão no log do Foundry ao lado da pasta Data (ou
  `FOUNDRY_VERSAO=14`). (Ciclo 0)
- [x] **Trabalho guardado no branch `sistema-v14`**, sem push. (Ciclo 0)
- [x] **Humanidade máxima pelo cyberware instalado** (desvio de regra): 10 × EMP, menos 2 por peça com perda de
  Humanidade maior que 0, menos 4 por borgware. Fonte: wiki (system-rules.js, "cada peça reduz o máximo em 2") e o
  CORE (`_calcMaxHumanity`). (Ciclo 1)
- [x] **Munição** (desvio de regra, achado ao escrever o teste da borracha): o conversor transformava a ablação 0 do
  CORE em 1 (borracha, biotoxina, veneno, fumaça, gás lacrimogêneo e paintball), e a borracha causava lesão crítica.
  Fonte: a tabela de munição da wiki (system-catalog.js): a borracha "não causa lesão crítica nem ablação", e a
  biotoxina e a venenosa "não causam ablação". (Ciclo 4)
- [x] **Tipo do cyberware trocado ao salvar a ficha do item** (dados, achado no ciclo 7): as chaves de
  `TIPOS_CYBERWARE` não eram as do catálogo (`cyberEye`, `cyberAudioSuite`, `cyberwareInternal`, `cyberwareExternal`).
  O select mostrava a primeira opção, e mudar qualquer campo gravava o tipo como `fashionware`. Agora as chaves batem, e
  a ficha do item garante o valor atual entre as opções de todo select. (Ciclo 7)
- [x] **Munição que não causa dano** (Ciclo 5): a wiki diz que biotoxina, veneno, EMP, flashbang, sonífera e gás
  lacrimogêneo "não causam dano", e a fumaça só cobre a área, mas o sistema aplicava o dano da arma. Agora quem é pego
  não leva dano, e o cartão diz o efeito com o texto da wiki. Os testes de resistência automáticos ficam para o P2.
- [x] **Bônus de Role nas perícias que valem sempre** (desvio de regra, achado na comparação com o CORE; Ciclo 23): no
  Foundry 12, o item de Role soma o Rank em perícias, e aqui nada somava. Quem migrasse ficava com essas perícias menores
  que na mesa. Fonte: a wiki (system-catalog.js e system-2077.js) e os itens de Role do CORE e do cpr-2077
  (`foundry-2077/build/roles.mjs`):
  - **Nomad, Moto:** o Rank em Conduzir Veículo Terrestre, Pilotar Veículo Aéreo e Marítimo, e Tecnologia de Veículos
    Terrestres, de Aeronaves e Marítimos;
  - **Face, a especialização:** o Rank em duas perícias (Siren: Conversação e Cuidados Pessoais; Rockerboy: Tocar
    Instrumento e Manha; Model: Atuação e Comércio);
  - **a especialização vem da wiki:** a importação e a migração guardam a escolhida (o `resultado.role.especializacao`
    do criador; a ficha "Na mesa" não a manda), e a aba Role a mostra e troca;
  - **ficam para a janela de rolagem (P1), porque são situacionais:** o Investigator do Lawman (o Rank em Educação e
    Percepção, e nas perícias da especialização, com pista de caso ativo) e o Netrunner de 2077 (o Rank de Interface nos
    testes técnicos enquanto corre a NET). No Foundry 12, o do Lawman se marca na janela de rolagem.
- [x] **Editor de Dor** (desvio de regra, achado na revisão de 2026-10-12): zerava também o −4 de mortalmente ferido.
  Fonte: a wiki ("Pain Editor: Ignora penalidades de Seriously Wounded", system-catalog.js) e o CORE
  (`getWoundStateMods`). Agora tira só o −2 de gravemente ferido. (Ciclo 31)
- [x] **Desinstalar cyberware devolvia a Humanidade** (desvio de regra, achado na revisão de 2026-10-12): dava para
  tirar e pôr de novo para rolar a perda outra vez. Fonte: a wiki ("Humanidade, terapia e drogas": cada peça reduz o
  máximo, e a Humanidade volta pela terapia) e o CORE (`uninstallCyberware` só recalcula o máximo). (Ciclo 31)
- [x] **O master na branch** (Mission Kit, Black Chrome, visual novo): o build quebrava no grupo `neuroport` do Kit, e
  os testes de regra caíam para 29 de 31. Agora o conversor de 2077 segue o Kit. (Ciclo 31)
- [x] **As armas de 2077 pelo Mission Kit** (feito no C29, ciclos 110 a 116, e o Rebuild no C47, ciclo 182; adiado pelo usuário em 2026-10-12; fora do plano de paridade) (desvio de regra desde a integração da revisão, ciclos 31 e 32): a wiki
  trocou as regras do suplemento de fã pelas do Kit, e os modos dos ciclos 17 e 18 ainda seguem o suplemento:
  - os modos de cada classe: a Power (+5 na lesão crítica e o Ricochete a −4, −2 com o Ballistic Coprocessor), a Smart
    (+1, e só dispara conectada pelo Personal Link ou pelo Subdermal Grip) e a Tech (Carregar gasta a Ação de Movimento;
    carregada, o próximo ataque é de CDT 1, atravessa cobertura fina e ignora metade do SP);
  - as regras de cada arma que a wiki guarda em `regras` (as balas por tiro e o dano com menos, a carga da Burya e da
    Omaha, o BODY mínimo, a lesão de quem dispara sem cromo) e o +1 em tiro único entre 13 e 50 m (Nowaki, Masamune,
    Kyubi);
  - os Rebuilds e a segunda chance da munição Smart melhorada.

  As armas já entram com a classe, a origem e as regras próprias na flag `arma2077` (Ciclos 12 e 31). O
  `foundry-2077/scripts/armas2077.mjs` do master tem a implementação do Foundry 12.
- [x] **As Roles pelo RED** (→ C3) (desvio de regra desde a integração da revisão, ciclo 32; Ciclo 33): a wiki do master
  voltou às 10 Roles do RED. O Face e o Corpo viraram Rockerboy e Exec, e as especializações de 2077 saíram do criador:
  - fica o Moto do Nomad (o texto do RED na wiki e o item do CORE); saem a especialização do Face e os situacionais de
    2077 (o Investigator do Lawman, a Interface do Netrunner);
  - a Role antiga (Face, Corpo) vira a do RED de onde vinha, pelo `roleAliases` da wiki: na importação, na migração e
    na ficha que já tinha "Face";
  - os opcionais da wiki (o Investigator, o desconto do clã do Nomad) ficam com o mestre (MIGRATION_STATUS, dúvidas).

## P1: bugs, testes de regressão e confiabilidade

- [x] **Portões de qualidade** (Ciclo 2):
  - testes unitários das regras puras com `node --test`: rolagem, dano, armadura, lesão, Death Save, defesa, autofogo e área;
  - ESLint com versão exata pelo npx, sem node_modules;
  - o cenário do Foundry 14 falhar com aviso de compatibilidade vindo do sistema;
  - teste da parede no fogo supressivo;
  - versão exata e hash conferido do que o build baixa (js-yaml da CDN, foundryvtt-cli do npm).
- [x] **Combate** (Ciclo 3):
  - as habilidades do Solo (Consciência de Combate) como a wiki descreve: Reação de Iniciativa, Ataque de Precisão,
    Ponto Fraco, Deflexão de Dano, Recuperação de Falhas e Detecção de Ameaça. O Ponto Fraco e a Deflexão valem uma vez
    por rodada do combate, e o Desfazer devolve o que o ataque gastou;
  - −6 MOVE (mínimo 1) do mortalmente ferido;
  - o ataque de um jogador sem mestre na mesa para antes de gastar a bala e de rolar.
- [x] **Lacunas de teste** (Ciclo 6): escudo (com o explosivo que passa do escudo destruído), "responder pelo
  jogador", corpo a corpo com esquiva, armadura pesada, janela do mestre para a defesa de NPC e os erros da importação.
  A munição de borracha ganhou teste no ciclo 4.
- [x] **A janela de rolagem nos testes de atributo e de perícia** (achado na comparação com o CORE; Ciclo 24): no Foundry
  12, todo teste passa pela janela do CORE, e os três módulos da mesa dependem dela (o Fluxo, o NET Architect e o Painel
  Tático: "confere os modificadores, põe Sorte e confirma"; Ctrl pula). Agora a ficha abre a janela, com:
  - o modificador avulso (o que o mestre manda somar);
  - os modificadores comuns do livro, pela tabela da wiki (RED p. 130, system-rules.js): noite ou pouca luz e nunca fez
    antes (−1); tarefa complexa, sem as ferramentas certas, dormiu mal e tensão extrema (−2); exausto, muito bêbado ou
    sedado, em segredo e encoberta por fumaça ou escuridão (−4); perícia complementar e tempo extra (+1);
  - os efeitos situacionais, ligados ou não na hora: os que hoje ficam de fora (Audição Amplificada, Image Enhance, o
    Sandevistan ligado, Dedos esmagados), o Investigator do Lawman e o Netrunner de 2077 (P0, acima);
  - a Sorte na própria janela (vem com a preparada na ficha, ciclo 20).
- [x] **A janela de rolagem no ataque e na iniciativa** (Ciclo 25): os botões de ataque da ficha abrem a janela antes de
  gastar a bala; a luneta de precisão (+1 em tiro único ou mirado a 51 m ou mais, wiki) vem marcada quando vale e entra
  sozinha sem a janela; a iniciativa de quem tem um situacional (o Sandevistan, +3 ligado por padrão, como o CORE) abre
  a janela, e sem ela o +3 entra.
- [x] **A janela de rolagem no resto** (Ciclo 27): no computador do jogador, a esquiva e a Concentração que o mestre
  pede (dentro do prazo: a janela fecha quando ele desiste ou responde por ele), o dano que ele rola e o Death Save do
  começo do turno; na ficha, o botão do dano e o do Death Save. Com isso, o P1 fecha.
- [x] **Notado na divisão do combate:** feito no ciclo 151 (sessão KouArt, 2026-10-22; confirmado lendo o código: o
  Desfazer soma o HP de volta, então o clique duplo devolvia duas vezes; agora, um clique por vez em cada botão do cartão,
  e só o alvo cuja lesão saiu fica marcado) (ciclo 149, sem reprodução; conferir antes de mudar): o "Rolar a lesão" do cartão
  marca o alvo mesmo quando a lesão não foi criada (uma criação recusada impede tentar de novo naquele cartão); o
  Desfazer confere o `desfeito` no começo e grava no fim (dois cliques ao mesmo tempo podem passar os dois).
- [x] **C116. A campanha da wiki que não se resolve:** feito no ciclo 242 (sessão KouArt, 2026-11-29; o usuário disse "Sim,
  blinde o sistema"). Visto na mesa: o mundo `protocolo` tinha a "Campanha da wiki" como `protocolo` (o id do mundo; o
  da campanha é `morana`), e a volta para a wiki e os pedidos pararam sem nenhum aviso. Agora o Mundo do Foundry de uma
  campanha vale na configuração (e vira o id dela), e o mestre ativo recebe um aviso quando a campanha não se resolve.
- [x] **C117. O G4 que não vê a mesa de uma campanha:** feito no ciclo 243 (sessão KouArt, 2026-11-29; o usuário disse
  "Sim, corrija"). O `mesaOcupada` (`tests/lib/foundry.js`) lê o `/api/estado` anônimo da wiki, que mostra 0 pessoas num mundo
  ligado a uma campanha (o `tableFor` esconde a mesa de quem não joga nela); o `/api/status` da mesa mostrava 1. O G4
  rodaria com gente na mesa do servidor. Agora ele pergunta também o `/api/status` do Foundry, no endereço que a wiki dá.

## P2: fichas, inventário, equipamento, armas e combate

- [x] **Tipos de item que o importador descartava** (bloqueador da migração da campanha):
  - [x] equipamento, roupa e droga, com a quantidade, o uso da montagem da wiki e os efeitos do equipamento pelo uso
    (Ciclo 8);
  - [x] cyberdeck e programa, com os programas no deck (Ciclo 9);
  - [x] acessório de arma e hardware de cyberdeck (os upgrades), no lugar da montagem (Ciclo 10);
  - [x] veículo (os da família do Nomad, com os upgrades) (Ciclo 11);
  - [x] o conteúdo de 2077 que a loja da wiki vende: armas-2077, netrunning-2077 e cyberware-2077 (Ciclo 12).
- [x] **Volta da ficha para a wiki e pedidos da loja** (bloqueador da migração):
  - [x] a ficha volta para a wiki a cada mudança ("Na mesa"), no formato do cpr-2077 (Ciclo 13);
  - [x] a entrega dos pedidos da loja aprovados pelo mestre (Ciclo 14).
- [x] **O estado de jogo da campanha** (bloqueador da migração): "Importar da mesa" monta o ator pela ficha que o
  Foundry 12 manda para a wiki (Ciclo 15). Procedimento no MIGRATION_STATUS.
- [x] **Da wiki, a janela "Personagens da wiki"** (botão na aba de Atores): Importar, Importar da mesa, abrir a ficha,
  aprovar e recusar pedidos (Ciclo 16).
- [x] **Da wiki, o Foundry 12 e o 14 juntos** (o pedido do usuário de 2026-10-15): cada Foundry com o seu vínculo na
  wiki (o 14 manda `geracao: 14`); a janela diz onde o personagem está e importa de novo quando o ator do 14 sumiu; o
  ator apagado avisa a wiki (Ciclo 57; a parte da wiki também no master, para o usuário publicar).
- [x] **Da wiki, o resto:** (→ C27, ciclos 146 e 147) "Atualizar da wiki", os avisos de envio, o retrato e a campanha da wiki
  de cada mundo, com o crossover.
- [x] **A mesa no servidor e a migração** (Ciclo 31):
  - o endereço da wiki deduzido de `mesa.<domínio>`, como o cpr-2077;
  - só o ator ligado ao personagem entrega pedidos e manda a ficha (a wiki recusa o "ator antigo");
  - o pacote das cenas: as cenas, os diários e as playlists do mundo do Foundry 12 num módulo, com os arquivos.
- [x] **Black Chrome** (conteúdo: fora do plano de paridade; o C48, feito): os 176 itens da loja. Agora é o C48 (pedido do usuário de
  2026-10-26), em partes: os itens entram desde o ciclo 183 (a importação e os pedidos entregam), e as regras das armas
  desde o 187, o cromo desde o 189 e os veículos desde o 190.
- [x] **Inventário:** (C16, ciclo 124) usar uma droga (gasta a dose, liga o efeito pela duração e pede o teste de vício); o Medscanner
  e o Techscanner que, pela wiki, não acumulam com outro; a luz da lanterna e do sinalizador no token.
- [x] **Na rolagem, a Sorte** (Ciclo 20): os pontos preparados na ficha entram no próximo teste, +1 cada, e saem da
  Sorte; o ↺ do começo da sessão.
- [x] **Na rolagem, o resto:** (→ C4 e C10; o Facedown no ciclo 39, a Briga e as Artes Marciais nos ciclos 131 e 141) Briga e Artes Marciais (dano pelo BODY), com o Ataque de Precisão e a Recuperação de
  Falhas do Solo; Facedown (COOL + Reputação + 1d10, como o CORE).
- [x] **As rolagens das Roles** (→ C3; ciclos 34 e 35, com as Roles do RED) (o CORE rola pelo item de Role; aqui só o Solo tinha efeito):
  - Impacto Carismático do Face (Rank + 1d10 contra DV 8, 10 ou 12) e Credibilidade da Media (Rank + 1d10);
  - Barganha do Corpo (o Operator do Fixer: COOL + Comércio + Rank + 1d10, teste enfrentado);
  - as especialidades do Tech (Field, Upgrade, Fabrication e Invention Expertise);
  - Cirurgia e Tecnologia Médica do Medtech: só ele tem as duas perícias, que hoje não existem para rolar (TECH + 2 por
    ponto de Cirurgia; TECH + os pontos de Farmacêutica e de Criossistemas, como a wiki e o CORE 0.92.3).
- [x] **Na ficha, o que o CORE e o Painel Tático têm:** lesão crítica à mão (C19, ciclo 142) e macros na barra (C20,
  ciclo 139). O conserto da armadura com um clique está na ficha do item (ciclo 70) e nas de personagem e capanga
  (C18, ciclo 137).
- [x] **Inventário, o resto do CORE:** (→ C17, ciclo 129) juntar itens iguais ao soltar na ficha e dividir uma pilha,
  conforme a decisão de reproduzir literalmente o CORE. As mãos livres foram feitas no ciclo 87 (C12).
- [x] **A ficha nova** (Ciclo 19), no visual do modelo de ficha da mesa: o painel geral em três colunas, as abas
  Combate, Equipamento, Cyberware, Role, NET e Vida, o apelido e o Lifepath (com a importação da wiki), as perícias de
  família pela ficha e o tema escuro com as fontes embutidas, também na ficha do item. A aba Role mostra as
  especialidades (Solo, Tech, Medtech) com os nomes em português e os pontos editáveis, o que dá para redistribuir a
  Consciência de Combate.
- [x] **A ficha, o resto do visual e da Role** (Ciclo 20): os cartões do chat no visual da ficha e a conferência dos
  pontos de Role pelo Rank.
- [x] **O visual novo** (o pedido do usuário de 2026-10-15, com as maquetes dele em `Exemplos/`, fora do git): feito
  pela sessão KouArt, ciclos 58 a 62, em partes, cada uma com os mesmos textos e ganchos que os testes leem. As funções
  das maquetes que o sistema não tem ficaram como pergunta ao usuário (MIGRATION_STATUS, dúvidas):
  - [x] a janela da NET, além da maquete (que não cobre tudo): o topo com a conexão e o netrunner (a Interface, a Sorte
    preparada, as Ações NET em losangos e a desconexão insegura); os avisos lado a lado; o mapa com a cor do que manda
    em cada andar e um cabo até o andar de onde se chega; ao lado, quem está na NET, o painel do mestre, o andar
    escolhido (com a barra de REZ) e o deck; embaixo, as habilidades com a base da rolagem e o registro com a hora:
    ciclo 58;
  - [x] os cartões do chat: a mensagem inteira como o cartão da maquete (a faixa na cor do tipo, o tipo e quem rolou na
    linha de cima), os dados em caixas com o total grande (no lugar do bloco de rolagem do Foundry), o crítico numa
    etiqueta, e no resultado do ataque as etiquetas de cada alvo e a barra de HP: ciclo 59;
  - [x] a ficha, parte 1: as abas Combate, Equipamento e Cyberware em duas colunas (à esquerda os números em grande:
    a Iniciativa e os vitais, os Eurodólares e a munição, a Humanidade; à direita as listas), e as lesões críticas
    também na aba Combate: ciclo 60;
  - [x] a ficha, parte 2: as abas Role (a Role em grande à esquerda; as especialidades com os pontos em caixas), NET
    (a Interface em grande e os cyberdecks à esquerda; as habilidades em cartões e os programas) e Vida (o Lifepath em
    cinco painéis): ciclo 61;
  - [x] as fichas dos itens: o tipo na cor dele, o resumo e as etiquetas no alto; as abas Detalhes, Descrição e
    Efeitos; os campos em células; o uso em três botões (a ficha da arquitetura não mudou): ciclo 62.
- [x] **As funções das maquetes que o sistema não tem** (todas, até o ciclo 84) (a decisão do usuário de 2026-10-15: "cada um vira um item"; a
  lista da dúvida no MIGRATION_STATUS). Cada uma é um ciclo, com os portões; as que tocam regra seguem a wiki
  (`system-rules.js`), e as que a contrariam esperam a decisão da mesa, sem mudar a regra antes. As marcas: (interface)
  é só a ficha ou o cartão chamando o que o sistema já faz; (regra: …) diz o que a wiki tem; (decisão da mesa) é o que
  a wiki não tem ou contraria.
  - **No chat:**
    - [x] "Aplicar dano" no cartão do dano rolado à parte: nos alvos marcados (T), no corpo, com a armadura e o +5 do
      crítico, como o fluxo do ataque faz, e o "Desfazer": ciclo 64;
    - [x] "Rolar a lesão" no cartão do dano crítico rolado à parte: a tabela do corpo (p. 187) em cada alvo marcado,
      uma vez por alvo: ciclo 64;
    - [x] "Adicionar ao combate" no cartão da iniciativa: coberto pelo "Rolar iniciativa" da ficha, que põe o ator na
      fila e rola lá (o Foundry já não deixa uma iniciativa solta para adicionar): ciclo 65;
    - [x] "Aplicar" na perda de Humanidade rolada à parte: o botão do mestre no cartão tira o total da Humanidade atual do
      dono uma vez, e o cartão diz o que mudou (a instalação continua aplicando sozinha): ciclo 73;
    - [x] ~~"+ Sorte" no cartão do teste já rolado~~: não entra (a decisão do usuário de 2026-10-15: a Sorte só antes
      de rolar, como a wiki);
    - [x] ~~"Rolar de novo" no cartão do teste~~: não entra (a decisão do usuário de 2026-10-15: o RED não tem).
  - **Na ficha:**
    - [x] "Rolar iniciativa" na aba Combate: entra no combate (o do mestre cria um, se não houver) e rola na fila, pela
      iniciativa do sistema; quem já rolou naquele combate não rola de novo: ciclo 65;
    - [x] ~~o local do acerto (cabeça, corpo, aleatório)~~: não entra (a decisão do usuário de 2026-10-15: o acerto é no
      corpo, e a cabeça só pelo tiro mirado, −8, como a wiki; o "Mirar" da ficha já faz);
    - [x] "Proteger-se" (a cobertura, p. 182; a decisão do usuário de 2026-10-16: só a marca): o botão na Defesa da aba
      Combate marca o token "Em cobertura", e o cartão do tiro contra ele avisa o mestre, que decide: ciclo 79;
    - [x] "Agarrar" (a wiki, "Agarrar e arremessar", p. 177; a decisão do usuário de 2026-10-16: o alvo resiste pela
      janela do dono, como a esquiva): DEX + Briga + 1d10 dos dois lados, o empate do defensor; agarrados, os dois com
      −2 em todas as ações; "Soltar": ciclo 80;
    - [x] o resto do agarrão (a mesma página): Estrangular (o BODY de quem agarra direto no HP; abaixo de 0, fica com 1
      e desmaia; três rodadas seguidas, desmaia), Derrubar (o BODY, o alvo cai e o agarrão acaba), Escapar (o teste de
      agarrar vencido, uma Ação) e os botões na ficha do capanga: ciclo 81;
    - [x] a correção rápida e o tratamento da lesão, na aba Combate e na ficha da lesão (wiki, p. 128 e 223: TECH + a
      perícia + 1d10 superando a DV da lesão; a correção tira o efeito até o fim do dia, com o "Voltou", e na lesão sem
      tratamento resolve de vez; o tratamento cura e não pode ser em si mesmo): ciclo 77;
    - [x] a Sorte usada na sessão no cabeçalho (o máximo menos a que resta; o ↺ zera): ciclo 66;
    - [x] a quantidade com − e + no inventário (equipamento, roupas e drogas; sem passar de 0): ciclo 67;
    - [x] "Usar" a droga (ciclo 78; regra, conferida na wiki em 2026-10-16: ao tomar, WILL + Resistir Tortura/Drogas + 1d10 contra a
      DV do efeito secundário, e falhar dá o efeito secundário e o vício; algumas custam Humanidade, como o Black Lace,
      2d6; doses a mais estendem o efeito primário): gasta a dose, liga o efeito primário e rola o secundário;
    - [x] "Usar" no equipamento de ativação à mão (liga e desliga os efeitos dele; na linha do inventário e na ficha do
      item; nenhum dos 46 do catálogo tem efeito, vale para os feitos à mão): ciclo 71;
    - [x] a fundação e as opções do cyberware, parte 1 (a wiki, `system-catalog.js` e `system-2077.js`): os slots de
      cada fundação no catálogo, o encaixe (o mesmo tipo; o Sensor Array recebe as do Cyberaudio; as placas base de 2077,
      as de placa), a opção que entra na fundação ao instalar e a árvore na aba Cyberware: ciclo 82;
    - [x] a fundação e as opções do cyberware, parte 2: a migração (a decisão do usuário de 2026-10-16: cada opção já
      instalada na primeira fundação compatível do mesmo ator, os slots das fundações pelo catálogo, e a que não couber
      "sem fundação", marcada na ficha) e a importação da wiki (a opção na fundação dela, pelo criador e pela ficha "Na
      mesa"): ciclo 83;
    - [x] a fundação e as opções do cyberware, parte 3: "+ Opção" na fundação e a escolha da fundação na ficha da opção
      (o "Instalar opção" da maquete); o "+ Fundação" é o "Instalar" de cada fundação: ciclo 84;
    - [x] as notas de ciberpsicose na aba Cyberware e as notas da Role (dois campos de texto novos no personagem, vazios
      por padrão): ciclo 68;
    - [x] "Conectar" e "Desconectar" na aba NET: o token do ator no ponto de acesso mais perto, com as conferências do
      clique no marcador (a arquitetura, o deck e o Rank, o alcance), "Abrir a NET" e a desconexão segura: ciclo 69;
    - [x] os slots do deck em caixas (no painel da Interface) e o estado de cada programa (guardado, carregado, ativo);
      o "Rodar" é o botão "Ativo" de sempre: ciclo 72;
    - [x] a arquitetura onde o netrunner está, ao vivo, na aba NET (os andares como ele os conhece, com o estado de
      cada um; a ficha se redesenha quando o estado do ponto muda): ciclo 76.
  - **Na ficha do item:**
    - [x] "Consertar" na armadura: o SP volta ao máximo, e o chat diz que o personagem consertou (a wiki só diz "até
      ser reparada", p. 186; a decisão do usuário de 2026-10-16: o mestre narra o conserto): ciclo 70;
    - [x] "Atacar" e "Recarregar" na ficha da arma de um personagem (o fluxo da ficha dele) e o SP de cada local da
      armadura em caixas, com o "−1" (o "Ablate"; sem passar de 0): ciclo 74. Os "acertos recebidos" das maquetes ficam
      de fora: o sistema não os conta (o SP gasto já diz);
    - [x] "Rodar" e "Restaurar REZ" na ficha do programa (liga e desliga no deck, como o "Ativo" da aba NET; a REZ
      atual e a volta ao máximo): ciclo 75;
    - [x] "Rolar Humanidade" no cyberware de um ator (a perda rolada sem instalar, no cartão do "Aplicar"): ciclo 73;
    - [x] "Instalar opção" no cyberware: o seletor da fundação na ficha da opção, ciclo 84. "Usar" a droga na ficha dela: ciclo 78.
      A correção rápida e o tratamento na ficha da lesão: ciclo 77. O "Largar" do equipamento não entra (a decisão do
      usuário de 2026-10-16: o botão do uso e o ✕ já cobrem).
- [x] **Extrato de Eurodólares, IP e Reputação** (Ciclo 21), como o ledger do CORE no Foundry 12: o botão de cada um no
  cabeçalho abre a janela com o menu (somar, subtrair, definir, com o motivo) e o histórico (quem mudou, a mudança
  direta); o mestre tira linhas, desfazendo ou não a mudança; a importação, a migração e a loja da wiki escrevem as
  linhas delas.
- [ ] **Na migração, o histórico do ledger do Foundry 12:** (→ C27) a ficha "Na mesa" só manda o saldo, e o extrato começa com
  ele. Trazer o histórico exige que o módulo da mesa (cpr-2077) mande as `transactions`, o que mexe no Foundry 12 da
  campanha (decisão do usuário).
- [x] **Do Fluxo de Combate** (pedido do usuário, 2026-10-12: "trabalhe melhor no fluxo de combate", com o módulo
  `foundry-fluxo-de-combate/` de exemplo):
  - [x] a janela de reação do alvo no visual do sistema, como a "Ataque!" do Fluxo: quem ataca e quem é atacado, a
    arma e a distância, cada escolha com a conta (a esquiva média, a DV, os PV do escudo) e a barra do tempo; fechada
    no X ou sem resposta no tempo, vale a escolha padrão, rolada direto (Ciclo 28);
  - [x] um ataque por vez no mestre (a fila), como o Fluxo (Ciclo 29);
  - [x] as configurações do Fluxo que faltavam: quem vê o cartão do resultado e esconder ou não o total do ataque até a
    defesa (Ciclo 29);
  - [x] texto e animação no token: o texto para quem vê o cartão; a animação com o Sequencer e o JB2A, e o som do
    Diwako, quando estão ativos (Ciclo 29);
  - [x] o Reflex Tuner (wiki: depois de ser atingido, +1 para se esquivar pelo resto da rodada) (Ciclo 30).
- [x] **Do Fluxo de Combate, as chaves que faltam** (→ C26, ciclo 148) (opções; o comportamento padrão delas já é o do sistema):
  "Resolver os ataques" (liga e desliga a automação), "O jogador rola os próprios dados" (desligada, o mestre rola a
  defesa e o Death Save; o dano já tem "Quem atacou rola o dano") e "Dano: manual".
- [x] **Acessórios:** (→ C11, ciclos 135 e 136) o limite de slots (hoje a ficha só mostra "5 de 3"); os plugs que o Smartgun Link exige; a arma sob o cano (lança-granadas e espingarda) como
  segunda arma (feita no ciclo 135, C11 parte 3); o pente que fica acima do máximo quando o carregador sai.
- [x] **Veículos no combate:** (C15, ciclo 117) o dano no SDP, as armas instaladas (metralhadora, lança-chamas), o vidro blindado como
  cobertura, e a regra de que só um veículo da família fica com o Nomad por vez.
- [x] **Armas de 2077, os modos de cada classe** (bloqueador da migração, Ciclo 17; pelo suplemento de fã, e o Kit
  está no P0): o Ricochete da Power (DV da tabela
  de autofogo, um dado a menos, +2 do Ballistic Coprocessor); a Carga e a Rajada Tech (a janela pergunta a cobertura, o
  que atravessa, a ablação 4 ou 2, as balas da rajada de cada arma, a arma que esfria uma rodada); o teste Smart (10 ou
  12 + 1d10, só com o Smart Link), com as três configurações do cpr-2077 (os mesmos padrões).
- [x] **Armas de 2077, as regras de cada modelo que o texto deixa claras** (Ciclo 18): os dois canos da Palica (teste
  Smart 12 + 1d10) e da Testera (4d6), com 2 cartuchos; os dois alvos da Kappa; a coronha recolhida da Dian (−1, pelo
  botão da ficha); as 7 balas do autofogo da Lexington. As que só disparam cartucho não mostram o Ricochete.
- [x] **Cyberware que é arma** (→ C11) (Wolvers, Mantis Blade, Gorilla Arm, o lança-granadas embutido): os do CORE atacam desde o
  ciclo 133 (C11, parte 1), e os do Kit, com os números da arma, desde o 134, e as regras deles que são conta desde o 138.
- [x] **Efeitos das munições especiais:** (C14, ciclo 111) os testes de resistência da biotoxina, do veneno, da sonífera, do flashbang e
  do gás; o fogo da incendiária; a segunda lesão da expansiva; a munição inteligente; o EMP, que desliga os itens
  eletrônicos (o CORE marca cada item e tem a macro "Get EMP'd").

## P3: Netrunning, cyberware, NPCs e ferramentas do mestre

- [x] **NET:** (→ C5 a C8, feitos nos ciclos 40 a 56, 85 e 89 a 91) o NET Architect dentro do sistema (Interface, programas, Black ICE, dano no cérebro).
- [x] **Cyberware:** (→ C21, ciclos 82 a 84 e 145) base e slots ao instalar (com as opções na base, como a montagem da wiki: ciclos 82 a 84), terapia e ciberpsicose.
- [x] **NET de 2077:** (→ C9, ciclos 95 a 105) a RAM e o Cooling do deck (saíram com a revisão da wiki de 2026-10-16: ciclo 93), os quickhacks e os daemons.
- [x] **NPCs:** (→ C2 e C7, feitos nos ciclos 36 e 37 e 43 a 46) ficha de capanga (mook), Black ICE e demônios como atores.
- [x] **Ferramentas do mestre:** (→ C24 e C25, ciclos 122, 125, 130 e 132) o Painel Tático dentro do sistema (feito no ciclo 125); o contêiner do CORE (loja, saque e esconderijo, com
  o registro das trocas).
- [ ] **Conteúdo fora do livro básico:** (conteúdo: fora do plano de paridade) os DLCs do CORE 0.92.4 (o Black Chrome é o C48, feito; as tabelas de arquitetura da NET entraram no ciclo 49) e as
  macros e cenas do CORE. A loja da wiki não vende esses itens; se o mestre deu algum no Foundry 12, a migração avisa
  item a item. Converter o que a mesa usar.
- [x] **C118. O presente do mestre pela loja da wiki:** feito no ciclo 244 (sessão KouArt, 2026-11-30; o pedido do usuário:
  "adicione uma forma do mestre dar itens da loja da wiki para um jogador sem que ele pague nada"). O Dar no catálogo do
  mestre (quem recebe, só em jogo na campanha; a quantidade ou o lado; um recado) manda o pedido da loja com o presente
  (o do C72): aprovado, sem cobrar, fora do limite de 5 pedidos do jogador; o Foundry do mundo da campanha entrega sem
  conferir o dinheiro, com a "Recompensa do mestre" no extrato e o aviso de presente.

## P4: refatoração, desempenho, acessibilidade e documentação

- [x] Dividir o `combate.mjs` (pedidos pelo socket, modos, cartão): ciclo 149 (com o Codex), em `scripts/combate/`.
- [ ] Tradução para inglês (hoje, o arquivo `en` aponta para o português).
- [x] Acessibilidade das fichas: teclado e leitor de tela (desde o ciclo 19, a ficha é sempre escura): ciclo 150 (com o Codex), nas fichas do
  personagem, do capanga e do item; as outras janelas ficam como estavam.
- [x] Ícones próprios no lugar dos genéricos do Foundry: o C49 (os estados e as imagens padrão no ciclo 191, os botões no 192).
- [ ] Conveniências do CORE: (→ C26) a régua que mostra o DV da arma pela distância e o DV no HUD do token (feitos no ciclo 144; o ataque já calcula
  o DV sozinho); falta só o "Hardened" (Danger Gal Dossier p. 150, fora da wiki: só se a mesa quiser).
- [x] **C104. Os testes mais rápidos, sem perder o que conferem:** feito no ciclo 227 (sessão KouArt, 2026-11-27): o G4 de
  836 s para 654 s e o G1 de 13 s para 3 s, com os mesmos passos; achou o C105. O usuário pediu
  "otimizar todos os testes para q sejam mais rápidos mas n percam a eficácia e eficiência". Medir onde vai o tempo (o G1,
  o G4, os cenários da wiki, os isolados) e cortar a espera que não confere nada (as pausas fixas, o que se repete), sem
  tirar nem afrouxar teste; as mutações de antes continuam morrendo.
- [x] **C105. O contêiner não dá os atores novos aos jogadores:** feito no ciclo 228 (sessão KouArt, 2026-11-27). Achado pelo C104:
  o contêiner criado sem permissão ganha o "dono: todos" pelo `updateSource` do `_preCreate` (o documentos.mjs), que
  mudava o valor inicial do campo do Foundry; daí em diante, até recarregar a página, todo ator criado sem permissão (o
  personagem, o capanga, o alvo do ataque) nascia com todos os jogadores como donos.
- [x] **C106. A suíte inteira da wiki sem as falhas que um cenário deixa para o outro:** feito no ciclo 230 (sessão KouArt,
  2026-11-27): só as duas falhas conhecidas deste PC ficam. O usuário disse "Pode investigar". Com todos os cenários juntos (`node tests/rodar.js`), o `criador`, os
  `jogadores`, a `base`, a `reversao` e 17 passos do v14 caíam; sozinhos, só a `reversao` caía.

## O inventário em grade, o mesmo na wiki e no Foundry (C107 a C114)

Pedido do usuário (2026-11-28): um inventário de quadrados, os itens iguais na wiki e no Foundry, e o que se mexe num lado
muda no outro. O plano inteiro está em `foundry-sistema/inventario-plano/PLANO.md`, com as 10 decisões aceitas pelo
usuário ("Aceito todas"): a grade é o limite, sem peso nem penalidade; o lugar decide o uso (o corpo é o equipado; os
bolsos, o cinto e a mochila, o carregando; o esconderijo da moradia e o porta-malas, o guardado); a mesa manda e a wiki
pede, por uma fila no servidor; no conflito, a mesa ganha; nada some ("Para organizar"). As partes da wiki (as páginas, o
`server.js`, os `api-*.js`) se confirmam com o usuário antes de cada fase.

- [x] **C107. As regras da grade, puras:** feito no ciclo 231 (sessão KouArt, 2026-11-28). O usuário disse "Sim, comece". O
  `scripts/compartilhado/regras-grade.mjs` (o Foundry, o servidor e a página da wiki usam o mesmo): os tamanhos por
  categoria, os lugares do personagem (pela moradia, pelos veículos e pela mochila), cabe, colide, girar, o uso de cada
  lugar, as pilhas e o arrumar. Ninguém chama ainda.
- [x] **C108. A grade no ator:** feito no ciclo 232 (sessão KouArt, 2026-11-28; o usuário disse "Sim, siga"): a flag `grade` com o `rev`, o uso que segue o lugar, "Para organizar" e a migração que
  arruma os atores de hoje sem mudar o uso.
- [x] **C109. A aba Inventário no Foundry:** feito nos ciclos 233 (a aba e a tela) e 234 (o contêiner em grade e o arraste
  entre fichas) (sessão KouArt, 2026-11-28; "Sim, siga"). o `grade-ui.mjs` (arrastar, girar, dividir, teclado), o contêiner e o saque com
  a grade.
- [x] **C110. A volta rápida para a wiki:** feito no ciclo 235 (sessão KouArt, 2026-11-28; o usuário disse "Pode"): o
  inventário em menos de 2 s, a grade e os lugares no "Na mesa", e a grade só de leitura na wiki.
- [x] **C111. Da wiki para o Foundry:** feito no ciclo 236 (sessão KouArt, 2026-11-28; o usuário disse "Yes, go ahead"): o `api-inventario.js` (a fila de operações, a conferência no servidor, o SSE); o
  Foundry aplica, confirma ou recusa.
- [x] **C112. A grade que se mexe na wiki:** feito no ciclo 237 (sessão KouArt, 2026-11-28; o usuário disse "Continue"): o estado projetado, o "pendente", a recusa com o motivo, o celular e o teclado.
- [x] **C113. O Foundry fechado e a importação:** feito nos ciclos 238 (a pilha acima do teto, a fila com a mesa fechada, o
  pedido da loja) e 239 (a grade antes da importação) (sessão KouArt, 2026-11-28; "Pode prosseguir", "Part 2"). a fila que esvazia ao abrir o mundo, a grade da montagem que vai na
  importação, o pedido da loja que chega em "Para organizar".
- [x] **C114. Sem o mestre e em combate:** feito no ciclo 240 (sessão KouArt, 2026-11-28; o usuário disse "Pode continuar"): o jogador dono aplica sem o mestre; a trava das mudanças de uso em combate e a do
  esconderijo durante a sessão.
- [x] **C115. A mochila média e a grande, e os tamanhos revistos:** feito no ciclo 241 (sessão KouArt, 2026-11-29; o usuário
  deixou comigo o preço da mochila M e da G e os tamanhos: "Vc decide", "por tamanho q vc acha condinzente"): a M (50eb,
  5×5) e a G (100eb, 6×6) no catálogo e na loja, a regra da casa; a Grapple Gun 2×1.

## As trocas entre os jogadores e os NPCs (C119 a C127)

Pedido do usuário (2026-12-03): "crie um sistema de trocas entre os jogadores e NPCs", planejado antes por uma equipe de
11 (6 de UX). O plano inteiro está em `foundry-sistema/trocas-plano/PLANO.md`, com os anexos da equipe em `equipe/`. O
usuário disse "faça o 1 e 2": o Entregar e Pagar e a troca dos dois lados (as fases 1 e 2 do plano), com as decisões 1 a
8 pela recomendação da equipe. O NPC (a banca e a pechincha) e a troca pela wiki ficam para depois. Quem executa é
sempre o mestre ativo, pelo socket, tudo ou nada; sem ele, a troca espera.

- [x] **C119. As regras da troca, puras:** feito no ciclo 245 (sessão KouArt, 2026-12-03). O
  `compartilhado/regras-troca.mjs` (a versão, as travas, a assinatura do item, a conferência da oferta, os itens presos,
  o plano com o aplicar e o desfazer em memória). Ninguém chama ainda. O `regras-preco.mjs` do plano ficou para quando o
  NPC for pedido: a troca entre jogadores não tem preço, só os eb que cada lado põe.
- [x] **C120. O executor atômico:** feito no ciclo 246 (sessão KouArt, 2026-12-03). O `trocas/executar.mjs`: o mestre
  ativo, na fila do inventário dos dois, confere de novo, descarrega a arma, cria as cópias, acerta os eb com o extrato e
  só então apaga os originais; o passo que falha desfaz os anteriores na ordem inversa. A mochila sai vazia pela grade;
  o que não cabe vai para "Para organizar". Juntar a pilha igual de quem recebe e o `carregada` órfão do `levarItem`
  ficaram para o C121.
- [x] **C121. Entregar e Pagar:** feito no ciclo 247 (sessão KouArt, 2026-12-03). O `trocas/entregar.mjs`: o botão
  Entregar de cada item da aba Equipamento, o arraste até o token ou até a ficha do colega, e o PAGAR junto do Extrato,
  sem aceite; o pedido vai pelo socket ao mestre ativo, que confere o dono; o cartão no chat (ou só para o mestre, com o
  Discreto) com o Desfazer do mestre; sem o mestre, o aviso; em combate, vale com o lembrete. A cópia empilhável junta
  com a pilha igual de quem recebe. O `carregada` órfão do `levarItem` ficou nos achados de fora.
- [x] **C122. A janela da troca:** feito no ciclo 248 (sessão KouArt, 2026-12-04). O `trocas/troca.mjs` (o estado numa
  configuração do mundo que só o mestre ativo escreve, as ações pelo socket, a execução pelo C120, uma vez, com o recibo)
  e a `trocas/janela.mjs`: o TROCAR, o convite de 60 s, os dois lados, travar a oferta (qualquer mudança solta as duas
  travas), fechar negócio com o resumo, os itens presos; o realce e a região status do que o outro mudou, sem mover o
  foco; os botões com 44 px e as colunas empilhadas no celular. Sem o mestre, espera; em combate, não começa; quem sai
  do mundo leva a troca.
- [x] **C123. O Balcão do mestre e o registro:** feito no ciclo 249 (sessão KouArt, 2026-12-04). A aba Balcão na barra
  lateral, só do mestre, com o número do que espera; a chave Livres/Só com o mestre/Travadas; a fila (acima de 500eb,
  com cyberware ou com item de trama), com Aprovar e Recusar com a frase; o registro (as últimas 200) com o Estornar; a
  marca de item de trama na ficha do item, só do mestre. O contrapropor com preço fica para o NPC (o C124).

Depois (2026-12-04), o usuário disse "pode continuar, e quanto as decisões, pode seguir com as suas recomendações": o
NPC (a fase 3 do plano), com as decisões 9 a 12 pela recomendação. A 9 pede o ganho da pechincha pela tabela do
Operator (RED p. 157–159), que não está na wiki nem no CORE: até o usuário pôr na wiki, quem escolhe o desconto da
pechincha vencida é o mestre (a dúvida no MIGRATION_STATUS). A troca pela wiki (C126 e C127) veio com o "Pode começar"
(2026-12-04). Em 2026-12-08, "siga suas recomendações" confirmou as decisões 1 a 13 e as quatro que a execução pediu
(14 a 17 do PLANO: o Entregar e o Pagar fora da chave Travadas, a frase do Recusar no lugar da contraproposta entre
jogadores, o estorno com item faltando recusado inteiro, a wiki que só combina a troca).

- [x] **C124. A banca do NPC e a janela Negociar:** feito no ciclo 250 (sessão KouArt, 2026-12-04). O "Abrir banca" na
  ficha do contêiner (o vendedor, a fala, o jeito "com o mestre" ou o balcão aberto, e o modelo, que compra a 50%: as
  decisões 10 e 11); o NEGOCIAR (também para quem só observa a banca) e a janela Negociar: a prateleira, os seus itens,
  o negócio com a diferença numa frase e o saldo depois. O mestre refaz a conta: o preço velho é recusado. "Com o
  mestre", o negócio espera no Balcão (Aprovar, Recusar com a frase: termina, e a cesta fica); o balcão aberto fecha
  sozinho, com o resumo. O estoque infinito dá sem perder; o caixa da banca acaba (a decisão 12).
- [x] **C125. A pechincha e a contraproposta:** feito no ciclo 251 (sessão KouArt, 2026-12-04). O Fixer pechincha pela
  janela Negociar (COOL + Negociação + Operator + 1d10; a rolagem vai junto, e o negócio espera o mestre até no balcão
  aberto); no Balcão, o mestre vê a tabela e a pechincha, rola o vendedor (o Fixer pela pechincha, os outros COOL +
  Negociação; o empate é do vendedor) e contrapropõe um preço (os atalhos de 10% e 20%) com a fala, ou aprova pela
  tabela, ou recusa. Quem negocia lê a contraproposta (a tabela riscada, o preço novo, a fala) e aceita ou desiste. Uma
  pechincha por negócio: até um negócio fechar, a banca cobra a tabela. O ganho pelo Rank (a decisão 9) é do mestre até
  a tabela do Operator estar na wiki (a dúvida no MIGRATION_STATUS).

Depois (2026-12-04), o usuário disse "Pode começar" para a troca pela wiki (a fase 4 do plano, a decisão 13): a proposta
entre as sessões, guardada pela wiki e feita pelo mestre ativo quando o mundo abre. Mexe em arquivos da wiki com o ok
dele.
- [x] **C126. A fila das trocas na wiki:** feito no ciclo 252 (sessão KouArt, 2026-12-04). O servidor da wiki guarda a
  troca entre as sessões (`api-trocas.js`, as rotas `/api/trocas`): o jogador propõe do personagem dele ao de um colega
  da mesma campanha (os itens da ficha da mesa, os eb e o recado), o outro muda o lado dele e aceita; a mudança solta o
  aceite do outro (a versão); com os dois na mesma versão, a troca fica pronta. Cada um vê só as ofertas; o item
  oferecido fica reservado (outra troca e a fila do inventário o recusam) e os eb, prometidos; a proposta sem resposta sai
  em 7 dias. Com a mesa da campanha aberta, nada se propõe, muda ou aceita pela wiki (a pronta também não se cancela). O
  mestre ativo faz as prontas quando o mundo abre (`trocas/wiki-trocas.mjs`, a ação `daWiki`): pelo Balcão, o executor,
  o recibo e o registro, e responde à wiki (feita, com o recibo, ou recusada, com o motivo). A tela da wiki é o C127.
- [x] **C127. A troca na página da wiki:** feito no ciclo 253 (sessão KouArt, 2026-12-04). A aba **Trocas** da ficha da
  wiki: propor a um colega da campanha que está na mesa do 14 (só os itens que se trocam, pela regra do sistema; a pilha
  com − e +; os eb e o recado), as duas ofertas ("Você dá" e "Você recebe", com quem aceitou), mudar o seu lado, aceitar,
  retirar, recusar ou desistir com uma frase, e as terminadas. A ficha aberta muda sozinha quando o outro lado mexe (o
  `event: troca` no SSE da ficha). No celular, as ofertas ficam uma embaixo da outra. O mestre vê as trocas da campanha
  em Personagens, junto dos pedidos, e cancela com a frase. O servidor ganhou `/api/trocas/colegas`.
- [x] **C128. As notas secretas do contêiner só para o mestre:** feito no ciclo 254 (sessão KouArt, 2026-12-08). O
  achado do plano das trocas (seção 11): a ficha do contêiner enriquecia as notas com `secrets: ator.isOwner`, e o
  contêiner nasce com todos os jogadores donos (como no CORE), então o bloco secreto das notas da banca e do saque
  aparecia ao jogador. Agora o segredo é só do mestre (`secrets: game.user.isGM`).

## O visual Espectro do inventário (C129 a C132)

Pedido do usuário (2026-12-10): retrabalhar o visual do inventário, com tema cyberpunk, na wiki e no Foundry. Uma equipe
(referências, direção de arte, usabilidade, jogabilidade, viabilidade técnica e uma banca) montou cinco direções num
canvas; o usuário escolheu a 2, o **Espectro**: o holograma ciano, a grade em vidro com pontos nos cantos, a silhueta do
corpo com os encaixes em volta, o painel do item ("scan") e, no celular, as abas com a contagem e a barra "Segurando". A
mecânica da grade (C107 a C115) não muda. O HTML do item que os testes conferem fica (as classes e a ordem dos
atributos); o `.grade-lugar` continua sem padding, gap nem transform. As partes da wiki (a aba Inventário do
`criador.js` e o `wiki.css`) vão com o ok do usuário ("Vamos com ele").

- [x] **C129. A pele do Espectro na grade:** feito no ciclo 255 (sessão KouArt, 2026-12-10). O `grade.css` no visual novo (o
  vidro, os pontos nos cantos, a moldura com cantos no `.grade-bloco`, os quadrados maiores, a quantidade legível, a
  sombra que diz "cabe" e "não cabe" com símbolo e texto, o foco visível, o movimento reduzido e as cores forçadas), o
  `data-tipo` e a sigla do item de um quadrado no botão, a ocupação de cada lugar no rótulo ("5/8") e a ajuda curta.
- [x] **C130. O painel do item:** feito no ciclo 256 (sessão KouArt, 2026-12-10). Escolher um item mostra o "scan" dele (o
  nome, o pente e a munição carregada, o SP, o dano, o tamanho e o lugar) com Girar, Dividir e Abrir, o que também dá
  ao toque o girar e o dividir, que hoje só existem pelo teclado e pelo Shift + clique.
- [x] **C131. A silhueta do corpo:** feito no ciclo 257 (sessão KouArt, 2026-12-10). Os encaixes do corpo em volta de uma
  silhueta, com as linhas de ligação, o "VAZIO" na arma sem munição e o SP nos encaixes da cabeça e do tronco; no
  celular, volta a ser a lista.
- [x] **C132. A wiki e o celular:** feito no ciclo 258 (sessão KouArt, 2026-12-10). A grade da wiki com os dados da mesa (o
  tipo, o pente e o SP, pela linha que o Foundry já manda), as abas dos lugares com a contagem, a barra "Segurando" com
  Girar, Dividir e Cancelar, e os quadrados onde o item cabe acesos ao pegá-lo.

## O inventário em largura total (C133 e C134)

Pedido do usuário (2026-12-10): tirar da página do inventário a coluna do retrato, dos atributos e dos vitais, usar o
espaço para o inventário e pôr as informações que importam ao arrumar. A equipe (jogabilidade, regras, mestre, layout e
usabilidade) concordou: o que decide onde pôr cada item é a arma em mãos com o pente, a munição compatível à mão e a
guardada, o SP, o BODY e o dinheiro; o resto da coluna é ruído nesta aba.

- [x] **C133. O quadro de prontidão:** feito no ciclo 259 (sessão KouArt, 2026-12-10). Uma função pura compartilhada
  (`compartilhado/prontidao.mjs`): cada arma que vai junto (o uso equipado ou carregando) com o lugar, o pente, a munição
  carregada, a munição compatível à mão e a guardada (a mesma conta do `municaoCompativel`: o tipo aceito e a Smart
  melhorada), as recargas e o aviso da arma sem munição à mão. Na coluna da aba Inventário do Foundry; o tipo aceito e o
  tipo da munição vão à wiki pela linha da mesa (dado novo, nenhuma regra nova).
- [x] **C134. A wiki em largura total:** feito no ciclo 260 (sessão KouArt, 2026-12-10). Na aba Inventário da ficha da wiki, a
  coluna do lado some (como no Cyberware e no Arsenal); a faixa compacta (HP, SP, BODY, eb) fica à vista; o quadro de
  prontidão vai em cima da grade; a ajuda longa vira "Como mexer"; na tela de 1401 px ou mais, "Para organizar" vira a
  coluna da direita; no celular, o botão de voltar ao topo não tapa o Segurando.
- [x] **C135. O saque do coldre e o recarregar com o que está junto:** feito no ciclo 261 (sessão KouArt, 2026-12-10). As
  duas decisões do mestre do ciclo 259 (2026-12-10): o coldre é "fácil acesso", e sacar dele para uma mão livre não custa
  Ação (a wiki deixa em combate; guardar continua custando); e o recarregar usa só a munição que está com o personagem
  (a mesma conta do quadro de prontidão: nem o esconderijo, nem o porta-malas, nem "Para organizar").
- [x] **C136. Os erros do inventário que a equipe achou:** feito no ciclo 262 (sessão KouArt, 2026-12-10). A revisão da
  equipe de 2026-12-10: a pilha vazia que vira uma unidade ao juntar; juntar pilhas na ficha do Foundry; o BODY da grade
  sem o quadro linear; a recusa das mãos sem o motivo; e a prévia da wiki sem as travas de combate e da mesa aberta.
- [x] **C137. "Mover para…" no painel do item:** feito no ciclo 263 (sessão KouArt, 2026-12-10). O pacote de usabilidade da
  revisão de 2026-12-10 (os itens 6 a 12), que o mestre escolheu: um botão leva o item ao primeiro espaço livre do lugar
  escolhido (as mãos, o coldre, a mochila, o esconderijo), sem arrastar; serve ao celular, ao teclado e ao leitor de tela.
- [x] **C138. Desfazer:** feito no ciclo 264 (sessão KouArt, 2026-12-10). No Foundry, desfazer o último movimento (e o ARRUMAR)
  por alguns segundos; na wiki, cancelar um pedido que ainda espera a mesa.
- [x] **C139. Recarregar pelo quadro de prontidão:** feito no ciclo 265 (sessão KouArt, 2026-12-10). A arma vazia ou com pouca
  munição no quadro ganha o botão de recarregar, na ficha do Foundry.
- [x] **C140. A munição que serve acende:** feito no ciclo 265 (sessão KouArt, 2026-12-10). Tocar na arma do quadro marca na
  grade a munição compatível, onde quer que esteja (para achar as "+N guardadas").
- [x] **C141. Os consumíveis no quadro:** feito no ciclo 265 (sessão KouArt, 2026-12-10). Uma linha "À mão" com as granadas, as
  drogas e os kits que estão com o personagem.
- [x] **C142. A munição à mão por tipo:** feito no ciclo 265 (sessão KouArt, 2026-12-10). No quadro, a munição à mão de cada
  arma separada por tipo ("18 básica · 12 AP"), porque a recarga usa um tipo só.
- [x] **C143. Os detalhes da grade:** feito no ciclo 266 (sessão KouArt, 2026-12-11). A busca da ficha marca os itens da grade;
  o motivo da recusa aparece perto do item; o selo de pendente não some com o item escolhido; o leitor de tela diz onde o
  cursor está.

O inventário refeito (2026-12-15): o usuário achou o inventário feio e mal distribuído na página; a equipe do inventário
apresentou três propostas, e ele escolheu a 2, a Vitrine (o personagem no centro, os itens em neon com uma cor por tipo).
Depois liberou as imagens do Meshy (até 96 créditos), a regra dos itens de uso e os kits.

- [x] **C144. O cartão Vitrine:** feito no ciclo 267 (sessão KouArt, 2026-12-15). Cada item com a silhueta da família dele (uma
  função compartilhada e os desenhos em SVG), em neon com a cor do tipo, no lugar de um ícone para o tipo inteiro; a
  variante da munição (AP, INC) e o pente à vista no item.
- [x] **C145. As imagens dos itens grandes:** feito no ciclo 267 (sessão KouArt, 2026-12-15). As imagens
  ganharam das silhuetas na amostra: entraram as 98 famílias (65 créditos do Meshy), sem as silhuetas em SVG.
- [x] **C146. A página da Vitrine:** feito no ciclo 267 (sessão KouArt, 2026-12-15). O personagem no centro com os encaixes dos
  lados, no celular, no notebook, no full HD, no ultra-wide e na janela do Foundry, usando a página inteira.
- [x] **C147. O toque, o teclado e o painel:** feito no ciclo 267 (sessão KouArt, 2026-12-15). No celular, rolar com o dedo em cima
  de um item não o arrasta (segurar levanta); o painel com uma ação principal; o teclado abre o painel.
- [x] **C148. Os itens de uso só com o personagem:** feito no ciclo 267 (sessão KouArt, 2026-12-15). A decisão do mestre de
  2026-12-15: a droga e o item de uso só funcionam se estiverem com o personagem, como a munição (o C135).
- [x] **C149. Os kits de missão:** feito no ciclo 267 (sessão KouArt, 2026-12-15). Guardar a arrumação com um nome e aplicá-la de
  novo, mostrando antes o que vai, o que não cabe e o que falta; recusado em combate.

Os dois pacotes que esperavam o mestre (2026-12-15): ele escolheu 13B, 14B, 15B, 16B, 17A, 18A, 19A e 20B entre as opções
de cada um.

- [x] **C150. A arma do cyberware e a mão (18A):** feito no ciclo 268 (sessão KouArt, 2026-12-15). Aberta, a arma do cyberware que a regra diz ("a mão do braço não segura
  nada") ocupa a mão do braço dela; abrir e fechar não gasta Ação.
- [x] **C151. O painel Grupo (13B):** feito no ciclo 268 (sessão KouArt, 2026-12-15). Todos os personagens lado a lado, para o mestre, no Foundry e na wiki.
- [x] **C152. O saque da cena (14B):** feito no ciclo 268 (sessão KouArt, 2026-12-15). Juntar num saque o que os NPCs derrotados carregam; o mestre confere antes de abrir.
- [x] **C153. As travas das drogas e dos remédios (20B):** feito no ciclo 268 (sessão KouArt, 2026-12-15). O Airhypo, o Medtech e o limite por dia travam o Usar, e só o
  mestre libera.
- [x] **C154. À vista ou escondido, Revistar e Apreender (19A):** feito no ciclo 268 (sessão KouArt, 2026-12-15). Mãos e costas à vista; coldre e bolsos escondem só o que é
  ocultável; a mochila esconde tudo até revistarem. Apreender tem devolução.
- [x] **C155. O pacote de recompensa (15B):** feito no ciclo 268 (sessão KouArt, 2026-12-15). Os eddies divididos e os itens num saque para o grupo repartir.
- [x] **C156. O que mudou desde a última sessão (16B):** feito no ciclo 268 (sessão KouArt, 2026-12-15). A foto do inventário ao fechar a sessão e a lista ao preparar a
  próxima.
- [x] **C157. O item com segredo (17A):** feito no ciclo 268 (sessão KouArt, 2026-12-15). O nome público na ficha e o verdadeiro só com o mestre, que revela a um ou a todos.

O menu do inventário, pedido pelo usuário em 2026-12-16:

- [x] **C158. O menu de contexto do inventário:** feito no ciclo 269 (sessão KouArt, 2026-12-16). O botão direito num item ou num
  lugar da grade (a ficha, o contêiner e a wiki) abre um menu com o que se faz com ele ali.
- [x] **C159. O aviso ao dividir uma pilha:** feito no ciclo 270 (sessão KouArt, 2026-12-16). "Retire os upgrades" só aparece
  quando há upgrade na pilha.
- [x] **C160. A mochila criada no Foundry:** feito no ciclo 271 (sessão KouArt, 2026-12-16). A média e a grande no compêndio Equipamento, e o campo
  Mochila na ficha do equipamento (o tamanho P, M, G ou próprio), sem código.
- [x] **C161. O conteúdo preso à mochila:** feito no ciclo 271 (sessão KouArt, 2026-12-16). O que está dentro continua dentro quando ela sai das costas
  e vai junto quando ela muda de mãos (entrega, troca, saque, revista, contêiner).

## Fora do plano: o que só existe no CORE 0.93

A pasta `fvtt-cyberpunk-red-core-dev/` é a 0.93, de desenvolvimento; a mesa usa a 0.92.4. Pelo CHANGELOG, isto entrou
depois e a mesa não tem: o navegador de documentos com o carrinho de compras (a loja da wiki faz esse papel), os
modificadores `red` e `dmg` nas fórmulas, o crítico configurável por arma e munição (aqui a munição já diz o que não
causa lesão), a Sorte caseira do JonJon, os marcadores de turno e o tema estendido ao Foundry. Entram só se o usuário
pedir. Desde 2026-10-25, quase tudo entrou pelo C43 (as fórmulas e o crítico no ciclo 172, os marcadores de turno no
171, o tema no 184 e o navegador, sem o carrinho, no 185); de fora ficam o carrinho e a Sorte caseira do JonJon.

## Decisões tomadas

- **2026-10-20, paliativo e Death Save (C19):** o usuário confirmou suspender o +1 da lesão durante a correção rápida
  e devolvê-lo no "Voltou", sem apagar a regra do item.

- **2026-10-18, dano no SDP (C15):** o usuário confirmou dano menos SP, ablação normal da munição quando atravessa,
  Chassis blindado SP13 e ausência de bônus ou lesão crítica no SDP. O vidro segue a cobertura da wiki.

- **2026-10-17, mãos livres (C12):** o usuário confirmou seguir a wiki para BODY 8+ empunhar arma branca de duas
  mãos com uma e para o escudo ocupar uma mão; a conta básica segue o CORE 0.92.4.

- **2026-10-11, migração da campanha:** pela ficha "Na mesa" que o Foundry 12 manda para a wiki ("Importar da
  mesa"), e não pela conversão dos atores do Foundry 12. Decisão do usuário.

- **2026-10-12, TeleOptics:** a regra da wiki, e não a do CORE: o do RED dá +1 no tiro mirado contra alvo a 51 m ou mais;
  o de 2077, +1 no tiro único ou no mirado, a 51 m ou mais. O CORE (a mesa do Foundry 12) dava +1 no mirado e no tiro
  único, sempre. Decisão do usuário (Ciclo 26).

- **2026-10-11, arma branca contra SP ímpar:** vale SP efetivo 6 para SP 11, como o CORE e o Fluxo de Combate (o que a
  mesa usa hoje). A wiki diz "ignoram metade do SP (arredondado p/ cima)", e o texto também cabe na leitura 5.
  Decisão do usuário.
