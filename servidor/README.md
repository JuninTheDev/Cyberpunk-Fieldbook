cyber25host# Wiki e mesa online: o servidor

A wiki e o Foundry rodam num servidor gratuito da Oracle, sempre ligados, com endereço fixo:

- `https://wiki.SEUDOMINIO`: a wiki. Os jogadores entram direto. O mestre entra por `https://wiki.SEUDOMINIO/mestre`.
- `https://mesa.SEUDOMINIO`: o Foundry. A wiki mostra se a mesa está aberta e tem o botão **Entrar na mesa**.

Você continua editando no PC. Para mandar uma mudança para o servidor, dê dois cliques em **`publicar.bat`**. Ele confere se o OneDrive não estragou nenhum arquivo, envia para o GitHub e avisa quando a versão nova estiver no ar (em até 1 minuto).

A mudança é feita uma vez só. Siga os passos na ordem.

## 1. Domínio

Compre um domínio. Por exemplo, `nightcity.com.br` no [registro.br](https://registro.br) (cerca de R$ 40 por ano) ou um `.com` na Cloudflare (cerca de US$ 10 por ano).

Deixe o painel de DNS aberto: no passo 3 você cria os endereços apontando para o servidor.

## 2. Servidor na Oracle

1. Crie a conta em [cloud.oracle.com](https://cloud.oracle.com), no plano Free Tier.
   - **Região:** escolha **Brazil East (São Paulo)** ou **Brazil Southeast (Vinhedo)**. Ela não pode ser trocada depois.
   - Eles pedem um cartão só para conferir. O que está em "Always Free" não é cobrado.
2. **Recomendado:** em *Billing → Upgrade and Manage Payment*, passe a conta para **Pay As You Go**.
   - Continua grátis dentro dos limites do Always Free.
   - Evita a Oracle recuperar máquinas paradas e a falta de máquina ("Out of capacity").
   - Crie também um alerta de orçamento de R$ 1 (*Billing → Budgets*), para saber se algo sair do grátis.
3. Crie a máquina em *Compute → Instances → Create instance*:
   - **Image:** Canonical Ubuntu **24.04**.
   - **Shape:** Ampere → `VM.Standard.A1.Flex`, com **2 OCPUs e 12 GB** (sobra; o grátis vai até 4 e 24).
   - **Networking:** crie uma VCN nova com sub-rede pública e marque *Assign a public IPv4 address*.
   - **SSH keys:** *Generate a key pair for me* → **Download private key**. Guarde o arquivo `.key` fora da pasta da wiki (por exemplo, em `Documentos\chaves`). Quem tem esse arquivo entra no servidor.
   - **Boot volume:** 100 GB (o grátis vai até 200).
   - Se aparecer "Out of capacity", tente outro *Availability domain* ou mais tarde.
4. Anote o **IP público** da máquina, na página dela.
5. Abra as portas da web:
   - Vá em *Networking → Virtual cloud networks* → a sua VCN → a sub-rede pública → *Security Lists* → *Default Security List* → *Add Ingress Rules*.
   - Preencha: *Source CIDR* `0.0.0.0/0`, *IP Protocol* TCP, *Source Port Range* vazio, *Destination Port Range* `80`.
   - Repita para a porta `443`.

## 3. Endereços no DNS

O DNS é configurado **onde você comprou o domínio**, e não na Oracle. As telas *DNS management*, *Private resolver* e *Manage rules* da Oracle não são usadas.

No painel de DNS do domínio, crie estes registros, todos apontando para o IP do servidor:

| Tipo | Nome | Valor |
|---|---|---|
| A | `wiki` | IP do servidor |
| A | `mesa` | IP do servidor |
| A | `@` (o domínio puro) | IP do servidor |
| CNAME | `www` | o seu domínio |

Na Cloudflare, deixe a nuvem **cinza** (*DNS only*): o próprio servidor cuida do HTTPS.

## 4. Montar o servidor

Aqui o seu PC conversa com o servidor pelo **SSH**: você digita comandos no PowerShell do PC, e eles rodam no servidor. O arquivo `.key` que a Oracle deu ao criar a máquina funciona como a senha dessa conexão.

Separe uns 20 minutos. Leva uns 10 de espera; o resto são as perguntas, todas no começo.

### Antes de começar

- **O código novo precisa estar no GitHub.** O servidor baixa a wiki de lá. Se `publicar.bat` ainda não rodou desde que a pasta `servidor/` apareceu, rode agora.
- **O DNS do passo 3 já deve estar criado.** Se ainda não espalhou pela internet, tudo bem: o servidor tenta o HTTPS de novo sozinho.
- **Tenha à mão:**
  - o **IP público** da máquina (página da máquina na Oracle → *Public IP address*);
  - a **senha do mestre** que você quer usar;
  - o site [foundryvtt.com](https://foundryvtt.com), logado, aberto em outra aba.

### 4.1. Guardar a chave

A chave baixada está em *Downloads*, com um nome parecido com `ssh-key-2026-10-05.key`. Ela vai para a pasta `.ssh` do seu usuário, que fica fora do OneDrive. A sua pasta Documentos está dentro do OneDrive, e chave não deve ir para a nuvem.

1. No VS Code, abra o terminal: menu *Terminal → New Terminal*. Ele já abre na pasta da wiki.
2. Rode, um por vez (troque o nome do arquivo pelo seu):

   ```
   mkdir -Force $HOME\.ssh
   Move-Item "$HOME\Downloads\ssh-key-2026-10-05.key" "$HOME\.ssh\oracle.key"
   icacls "$HOME\.ssh\oracle.key" /inheritance:r /grant:r "$($env:USERNAME):R"
   ```

   O `icacls` deixa só você ler a chave; o SSH do Windows recusa uma chave que outros usuários do PC possam ler. A resposta deve ser "Arquivos processados com êxito: 1".

### 4.2. Mandar o instalador e entrar no servidor

Nos comandos abaixo, troque `IP` pelo número do IP público da máquina (por exemplo, `ubuntu@163.176.10.20`). Não digite a palavra `IP`.

O terminal precisa estar na **pasta principal da wiki** (onde ficam o `server.js` e o `publicar.bat`), e não dentro de `servidor/`. Se estiver dentro dela, rode `cd ..` antes.

1. Copie o instalador para o servidor:

   ```
   scp -i "$HOME\.ssh\oracle.key" servidor\instalar.sh ubuntu@IP:
   ```

   - Os **dois-pontos no fim** fazem parte do comando: significam "na pasta inicial do servidor".
   - **Na primeira vez**, ele pergunta `Are you sure you want to continue connecting (yes/no)?`. Digite `yes` e Enter.

2. Entre no servidor:

   ```
   ssh -i "$HOME\.ssh\oracle.key" ubuntu@IP
   ```

   Deu certo quando o começo da linha muda para algo como `ubuntu@nome-da-maquina:~$`. A partir daí, o que você digita roda **no servidor**.

### 4.3. Rodar o instalador

No servidor, rode:

```
sudo bash instalar.sh
```

Ele faz as perguntas na ordem:

1. **Domínio:** só o domínio, sem `wiki.` nem `https://` (por exemplo, `edgerunnersstorys.app`).
2. **Repositório no GitHub:** aperte Enter.
3. **Senha do mestre:** é a senha para entrar como mestre na wiki.
   - Ao digitar, **nada aparece na tela**. É normal no Linux; digite e aperte Enter.
   - A senha precisa ter pelo menos 10 caracteres, sem espaço, aspas, `$`, crase ou barra invertida.
   - Ou aperte Enter para ele gerar uma. Ela aparece no fim; **anote**.
4. **Link do Foundry:** pegue o link **só agora**, porque ele vale 5 minutos.
   - Na aba do foundryvtt.com: sua conta → *Purchased Licenses*.
   - Escolha a versão **12** (a mesma do seu PC) e o sistema **Linux/NodeJS**.
   - Clique em **Timed URL**: o link vai para a área de transferência.
   - No terminal, cole com **clique direito** (ou Ctrl+V) e aperte Enter. Ele baixa o Foundry na hora.
   - Se o download falhar, o instalador continua sem o Foundry. Depois, rode `sudo bash instalar.sh` de novo, com um link novo: o resto é mantido.
5. **Chave do GitHub:** ele mostra uma linha que começa com `ssh-ed25519`.
   1. Selecione a linha inteira com o mouse e copie (Ctrl+C no terminal do VS Code).
   2. No GitHub, abra o repositório `JuninTheDev/Cyberpunk-Fieldbook` → *Settings* → *Deploy keys* → **Add deploy key**.
   3. Em *Title*, escreva `servidor da mesa`. Em *Key*, cole a linha. **Não marque** *Allow write access*: o servidor só lê.
   4. Clique em **Add key** e volte ao terminal.
   5. Aperte Enter. Se ele mostrar a chave de novo, o GitHub ainda não salvou: confira e aperte Enter outra vez.

Depois de "GitHub: acesso ok", **não há mais perguntas**. Em uns 5 a 10 minutos, ele:

- atualiza o Ubuntu;
- instala o Node.js e o Caddy (HTTPS automático);
- libera as portas 80 e 443;
- baixa a wiki do GitHub;
- liga a wiki e o Foundry, que voltam sozinhos se o servidor reiniciar;
- liga a atualização pelo GitHub (a cada minuto) e o backup diário (às 4h30).

No fim aparece **Pronto**, com os dois endereços (e a senha do mestre, se ele gerou). Se aparecer o aviso de reinício do Ubuntu, rode `sudo reboot`: a conexão cai e, em 1 minuto, tudo volta sozinho.

Para sair do servidor e voltar ao PC, digite `exit`.

### Se der erro

| Mensagem | O que fazer |
|---|---|
| `UNPROTECTED PRIVATE KEY FILE` | Rode de novo o `icacls` do 4.1. |
| `Permission denied (publickey)` | A chave não é a desta máquina, ou o usuário não é `ubuntu`. Confira o arquivo `.key` e o comando. |
| `Connection timed out` | O IP está errado ou a máquina está parada. Confira na página da máquina, na Oracle. |
| `No such file or directory` no `scp` | O terminal não está na pasta da wiki. Abra o terminal pelo VS Code, com a pasta da wiki aberta. |
| O instalador parou com erro | Copie as últimas linhas e me mande. Rodar `sudo bash instalar.sh` de novo é seguro: ele mantém o que já fez. |

## 5. Foundry: primeira vez

**Faça isto logo**, porque até lá qualquer um que abrir o endereço vê a tela de configuração:

1. Abra `https://mesa.SEUDOMINIO`, cole a chave de licença e aceite os termos.
2. Em *Configuration*, defina a **Administrator Password**.

A licença do Foundry vale para uma mesa por vez. A partir de agora, jogue pelo servidor e não pelo Foundry do PC.

## 6. Trazer os dados do PC

Feche o Foundry do PC e dê dois cliques em **`servidor\enviar-para-servidor.bat`**.

- Ele pede o servidor (`ubuntu@IP`) e o arquivo da chave, e lembra dos dois para a próxima vez.
- Ele pergunta o que enviar:
  - **Dados da wiki:** personagens e retratos, códigos dos jogadores, as campanhas (com o Publicar e as regras da loja de cada uma) e as Notícias de Night City.
  - **Os PDFs dos livros:** no servidor, só o mestre abre.
  - **A pasta Data do Foundry:** mundos, sistemas, módulos e imagens. Pode demorar, se houver muitas imagens.
- O servidor guarda uma cópia do que já tinha antes de receber.
- Os módulos **Cyberpunk RED: 2077**, **NET Architect** e **Fluxo de Combate** são gerados e instalados de novo no servidor, com a versão do GitHub, em até uns 2 minutos. O Evasion Workflow sai da pasta de módulos (o Fluxo de Combate faz o mesmo).

## 7. Conferir

- `https://wiki.SEUDOMINIO`: a wiki dos jogadores, com a mesa na barra lateral.
- `https://wiki.SEUDOMINIO/mestre`: entre com a senha do mestre.
  - Na barra lateral aparecem **Sair do modo mestre**, **Baixar backup** e a versão no ar.
- `https://mesa.SEUDOMINIO`: lance o mundo e confira se os usuários e as senhas dos jogadores vieram.
- **Importar da wiki, no Foundry:**
  - Funciona sozinho no navegador em que você entrou como mestre na wiki.
  - O endereço da wiki é descoberto pelo endereço da mesa (Configurações do módulo → Endereço da wiki, vazio).
- **Mande aos jogadores** o link da wiki. Os códigos continuam os mesmos, mas cada um digita o código de novo uma vez, porque o endereço mudou.

## Depois da mudança

- **Use a wiki online** para Publicar, criar códigos e mexer em personagens.
  - A wiki do PC (`node server.js`) vira só um lugar de teste: o que você publicar nela não chega aos jogadores.
- **Para mudar páginas, lore ou regras:** edite no PC e rode o `publicar.bat`.
- **`abrir-online.bat` e o `cloudflared` não são mais necessários.**
- **Recomendado: tire a pasta da wiki do OneDrive.** O GitHub já é o backup, e o OneDrive é quem volta arquivos para versões antigas.
  - Feche o VS Code e mova a pasta para fora do OneDrive (por exemplo, `C:\Users\kouar\Documents\Cyberpunk Fieldbook`, se Documentos não estiver sincronizado).
- **Backup no PC:** o servidor faz um backup por dia (dados da wiki, mundos do Foundry e a configuração do servidor) e guarda 14 dias, mas só lá dentro. Se a máquina da Oracle se perder, eles se perdem junto. Para ter uma cópia fora dele:
  - Dê dois cliques em **`servidor\baixar-backup.bat`**. Ele traz o mais recente para `C:\Users\kouar\Backups\Night City Fieldbook` (fora do OneDrive) e guarda os 8 últimos.
  - Ele traz também o pacote dos arquivos soltos do Foundry (`arquivos-<data>.tar`) e guarda os 2 últimos.
    - O pacote leva os mapas, vídeos, músicas e retratos da pasta Data, a pasta `modules/Mapas` e as imagens que ficaram dentro do sistema CORE.
    - Leva também a mídia da mesa da wiki (`dados/mesa/<campanha>/midia/`); as cenas dela vão no backup diário.
    - O servidor só faz um pacote novo quando um desses arquivos muda.
  - **Para não precisar lembrar:** no terminal da pasta da wiki, rode `servidor\baixar-backup.bat -Agendar` uma vez.
    - O Windows passa a baixar sozinho todo domingo ao meio-dia, ou na primeira vez que o PC ligar depois disso. O registro fica em `registro.txt`, na mesma pasta.
    - Para desligar: `servidor\baixar-backup.bat -Desagendar`.
  - Ele usa o servidor e a chave que o `enviar-para-servidor.bat` salvou. Também dá para baixar pela wiki: barra lateral → **Baixar backup** (só o backup diário, sem o pacote dos arquivos).
  - **Ele confere o que baixou** (desde a fase 2 da auditoria de 2026-11-16): o `.sha256` que o servidor grava ao lado e o `tar`, que tem de se ler inteiro. Certo, avisa o servidor, e a barra lateral do mestre mostra "cópia fora há N dias" (em vermelho depois de 8). O **Baixar backup** da wiki também conta.
  - **O que o backup diário leva:** os dados da wiki, os mundos e a configuração dos Foundry e a do servidor (o `/etc/fieldbook.env`, com a senha do mestre e as chaves da IA; o Caddyfile; os serviços; o sudo). Guarde a cópia do PC fora de pastas compartilhadas.
  - **Com a mesa vazia, o Foundry para por alguns segundos** às 4h30, para os mundos saírem inteiros, e volta com o mesmo mundo aberto. Com gente na mesa, copia ligado, e o registro avisa que o banco pode ter saído pela metade.
- **Backup completo, antes de uma mudança grande** (como a troca para o Foundry 14):
  - Com a mesa vazia, rode `sudo bash /srv/fieldbook/wiki/servidor/backup-completo.sh`.
  - Ele guarda o programa e a pasta de dados do Foundry inteiros, os dados da wiki e a configuração dos serviços em `/srv/backups/foundry12-completo-<data>.tar`, com o `.sha256` ao lado.
  - O Foundry para por alguns segundos e volta na tela de configuração. Depois, inicie o mundo como sempre.

## Saber quando algo cair

Sem um monitor, você só descobre que a wiki ou a mesa caiu quando um jogador reclama. O [UptimeRobot](https://uptimerobot.com) (gratuito) confere a cada 5 minutos e manda e-mail quando cai e quando volta:

1. Crie a conta e clique em **New monitor** → tipo **HTTP(s)**.
2. Crie um monitor com a URL `https://wiki.SEUDOMINIO/api/estado` e o nome "Wiki".
3. Crie outro com a URL `https://mesa.SEUDOMINIO/api/status` e o nome "Mesa".
4. Em *Alert contacts*, deixe o seu e-mail marcado.

Se a Oracle desligar a máquina, os dois avisam juntos: entre no painel da Oracle e ligue a máquina de novo (*Start*). Tudo volta sozinho.

## Manutenção

Entre no servidor com `ssh -i "$HOME\.ssh\oracle.key" ubuntu@IP`, no PowerShell do PC.

| Para | Comando |
|---|---|
| Ver o que foi publicado e quando | `cat /srv/fieldbook/dados/atualizacoes.log` |
| Reiniciar a wiki / o Foundry | `sudo systemctl restart fieldbook` / `sudo systemctl restart foundry` |
| Ver erros da wiki / do Foundry | `journalctl -u fieldbook -n 50` / `journalctl -u foundry -n 50` |
| Gerar o módulo agora (derruba quem estiver na mesa) | `sudo bash /srv/fieldbook/wiki/servidor/atualizar-modulo.sh --agora` |
| Trocar a senha do mestre, o domínio ou instalar o Foundry | `sudo bash /srv/fieldbook/wiki/servidor/instalar.sh` (Enter mantém o resto; as outras linhas do `/etc/fieldbook.env`, como as chaves da IA, ficam) |
| Refazer só os serviços, o sudo da atualização, a swap e a cópia do backup | `sudo bash /srv/fieldbook/wiki/servidor/servicos.sh` (o registro avisa quando o `servicos.sh` ou o `backup.sh` mudam) |
| Publicar de novo uma versão recusada | `sudo rm /srv/fieldbook/dados/.commit-recusado` (no minuto seguinte, a atualização tenta) |
| Reiniciar o servidor todo | `sudo reboot` (tudo volta sozinho) |

- **Atualizar o Foundry:** dentro da versão 12, pela própria tela de configuração dele (*Update Software*).
  - **Para o Foundry 14, não use essa tela.** O sistema Cyberpunk RED - CORE só funciona até o 12, e o 14 exige outro Node.
  - A troca é uma instalação nova, ao lado da atual, depois do backup completo (veja abaixo).
- **Atualizações de segurança do Ubuntu:** são automáticas.

### Foundry 14, ao lado do 12

O Foundry 14 fica em `/srv/foundry14`, com o Node 24 em `/opt/node24`, a mesma porta e o mesmo endereço (`mesa.SEUDOMINIO`). Ele não roda junto com o 12: ligar um desliga o outro, porque a licença vale para uma mesa por vez. O Foundry 12 continua inteiro, para abrir o mundo antigo quando precisar.

**Trocar pela wiki:** entre como mestre; na barra lateral, embaixo do estado da mesa, os botões **Foundry 12 · 14** mostram qual está no ar (aceso). Clique no outro e confirme: a wiki liga esse e desliga o atual (a mesa fica fora do ar por alguns segundos), e ele continua sendo a mesa quando o servidor reinicia. Com alguém conectado, a wiki avisa quantos vão cair e pede uma segunda confirmação. Os botões aparecem com os dois Foundry instalados e a troca vale depois de rodar uma vez o `instalar-foundry14.sh` (ele libera no sudo só os comandos da troca, para o usuário `mesa`).

| Para | Comando |
|---|---|
| Preparar ou atualizar o Foundry 14 (zip baixado em `/srv/foundry14`; sem zip, mantém o instalado; não liga) e liberar a troca pela wiki | `sudo bash /srv/fieldbook/wiki/servidor/instalar-foundry14.sh` |
| Instalar o sistema do master no Foundry 14 agora, sem esperar a mesa esvaziar (derruba quem estiver nela) | `sudo bash /srv/fieldbook/wiki/servidor/instalar-sistema-v14.sh` |
| Gerar também o "Arquivo da mesa" (as cenas do mundo do 12) | `sudo bash /srv/fieldbook/wiki/servidor/instalar-sistema-v14.sh --pacote edgerunners-storys` |
| Trocar de mesa (o mesmo que o botão da wiki): o 14, ou de volta o 12 | `sudo systemctl enable --now foundry14 && sudo systemctl disable foundry` / `sudo systemctl enable --now foundry && sudo systemctl disable foundry14` |
| Só ligar um por agora (ao reiniciar o servidor, volta o que estiver habilitado) | `sudo systemctl start foundry14` / `sudo systemctl start foundry` |
| Ver erros do Foundry 14 | `journalctl -u foundry14 -n 50` |

- O zip vem da sua conta (foundryvtt.com → Purchased Licenses → versão 14, Linux). O link vale poucos minutos: baixe direto no servidor, em `/srv/foundry14`.
- Na primeira vez, o Foundry 14 recebe a licença e a senha de administrador do 12.
- O backup diário já leva os mundos, a configuração e os arquivos soltos do Foundry 14.
- A atualização automática pelo GitHub instala os módulos (`foundry-*/`) só no Foundry 12. Com o 14 no ar, ela gera os módulos do 12 sem parar nada e não liga o 12 (o `receber.sh` e o `instalar.sh` também não).
- **O sistema do Foundry 14 se instala sozinho** (desde o C28, quando a `sistema-v14` entrou no master): a cada minuto, o `atualizar.sh` compara a versão do `foundry-sistema/` do master (e a do documento das arquiteturas da campanha, que entra num compêndio) com a instalada, e o `atualizar-sistema.sh` instala a nova.
  - **Com o 12 no ar,** o 14 está parado: instala na hora.
  - **Com o 14 no ar,** espera a mesa dele esvaziar (a barra lateral do mestre mostra "sistema do Foundry 14 esperando a mesa vazia"). Aí para o 14 por alguns segundos, instala e liga de novo, com o mesmo mundo aberto (o `iniciar-foundry.sh` abre o mundo que estava aberto, pelo `--world` do Foundry).
    - **Sem resposta do 14** (travado, a memória no limite ou ligando), também espera: não se sabe quem está na mesa. O módulo do Foundry 12 faz o mesmo com o 12.
    - **Com uma sessão marcada na Agenda,** espera de 1 hora antes do começo até 30 minutos depois do fim (sem duração, 4 horas), mesmo com a mesa vazia.
  - **Se der erro,** registra uma vez no `atualizacoes.log` (o resto em `/srv/fieldbook/dados/sistema-ultimo-erro.log`), liga o 14 de novo e espera a próxima versão. Para tentar de novo a mesma, rode o `instalar-sistema-v14.sh`.
  - **A marca** fica em `/srv/fieldbook/dados/.sistema-instalado`. Apagar a marca faz o sistema se instalar de novo no minuto seguinte (com a mesa vazia).

### Como funciona por dentro

| Onde | O quê |
|---|---|
| `/srv/fieldbook/wiki` | A cópia do GitHub. Nunca edite aqui: a atualização apaga mudanças locais. |
| `/srv/fieldbook/dados` | Personagens, retratos, códigos, campanhas (Publicar e regras da loja de cada uma) e Notícias de Night City. Ficam fora do git e entram no backup. |
| `/srv/foundry/app` e `/srv/foundry/data` | O programa do Foundry 12 e os dados dele. |
| `/srv/foundry14/app` e `/srv/foundry14/data` | O Foundry 14 e os dados dele, ao lado do 12 (o Node 24 fica em `/opt/node24`). |
| `/srv/backups` | Os backups diários (14 dias), os pacotes dos arquivos soltos (os 3 últimos) e os backups completos. |
| `/etc/fieldbook.env` | A configuração da wiki: senha do mestre, endereço da mesa, as chaves da IA e os limites opcionais (`NETWIRE_IA_LIMITE`, `NETWIRE_TETO_MENSAL_USD`, `DISCO_MIN_LIVRE_MB`: com menos que isso livre no disco, padrão 300 MB, a wiki para de gravar personagens; cada jogador cria, apaga ou manda retrato até 30 vezes por hora). |
| `/etc/caddy/Caddyfile` | Os endereços e o HTTPS. |

| Script | Para que serve |
|---|---|
| `instalar.sh` | Monta ou refaz o servidor. |
| `atualizar.sh` | Roda a cada minuto e puxa o GitHub, como o usuário `mesa` (o sudo libera só reiniciar a wiki e parar e ligar os Foundry). Mudou o `server.js` ou a API: confere a sintaxe antes e, depois, que a wiki respondeu; se não, volta para a versão de antes e não tenta de novo a mesma. Com jogadores na mesa da wiki, essa publicação espera eles saírem, no máximo 6 horas (à mão, `atualizar.sh --ja` não espera). |
| `servicos.sh` | Os serviços (a wiki no Node 24), o sudo da atualização, a swap, a rotação do registro e a cópia do backup em `/usr/local/sbin`. O `instalar.sh` chama no fim. |
| `atualizar-modulo.sh` | Gera o módulo cpr-2077 e instala os outros (`foundry-*/instalar.mjs`); sozinho, só com a mesa vazia. |
| `atualizar-sistema.sh` | Instala no Foundry 14 o sistema do master (`foundry-sistema/`); sozinho, só com a mesa do 14 vazia. |
| `backup.sh` | Faz o backup diário (com o `.sha256`) e, quando algum mapa ou retrato muda, o pacote dos arquivos soltos. Roda como root da cópia `/usr/local/sbin/fieldbook-backup`, que só o `servicos.sh` troca. |
| `backup-completo.sh` | Faz o backup completo do Foundry e da wiki (à mão, antes de uma mudança grande). |
| `receber.sh` | Recebe o envio do PC. |
| `iniciar-foundry.sh` | Liga o Foundry (o 12 com o Node do sistema; o 14 com o Node 24). |
| `instalar-foundry14.sh` | Prepara o Foundry 14 ao lado do 12: swap, Node 24, programa, dados, o serviço `foundry14` e o sudo da troca de mesa pela wiki. |
| `instalar-sistema-v14.sh` | Instala agora no Foundry 14 o sistema do master (o `atualizar-sistema.sh --agora`) e, com `--pacote`, o "Arquivo da mesa". |
| `enviar-para-servidor.ps1` | Faz o envio, do lado do PC. |
| `baixar-backup.ps1` | Traz o backup e o pacote dos arquivos mais recentes para o PC (no PC; `-Agendar` para toda semana). |
