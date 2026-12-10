# Publicação numa VPS (Hostinger KVM 1, Ubuntu 24.04)

Antes de começar você precisa de: a VPS contratada, um domínio ou subdomínio apontando
(registro A) para o IP dela, e os dados de um servidor SMTP para enviar e-mail.

Os comandos abaixo rodam na VPS, como root, na primeira vez.

## 1. Sistema e segurança

```bash
apt update && apt upgrade -y
apt install -y unattended-upgrades ufw git curl
dpkg-reconfigure -plow unattended-upgrades   # liga as atualizações automáticas de segurança

adduser --disabled-password --gecos "" relgov
mkdir -p /home/relgov/.ssh && cp ~/.ssh/authorized_keys /home/relgov/.ssh/ && chown -R relgov: /home/relgov/.ssh
echo 'relgov ALL=(root) NOPASSWD: /usr/bin/systemctl restart relgov' > /etc/sudoers.d/relgov

ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

Em `/etc/ssh/sshd_config`, deixe `PasswordAuthentication no` e `PermitRootLogin prohibit-password`
e rode `systemctl restart ssh`. Confirme que consegue entrar por chave numa segunda janela
antes de fechar a primeira.

## 2. Node.js, PostgreSQL e Caddy

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | bash - && apt install -y nodejs
apt install -y postgresql
apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
```

O PostgreSQL do Ubuntu já escuta só em `localhost`. Crie o banco (troque a senha). Gere a senha
com `openssl rand -hex 24`: só letras e números, para não precisar de escape na `DATABASE_URL`
nem no script de cópia (`deploy/backup.sh`).

```bash
sudo -u postgres psql -c "create user relgov with password 'UMA-SENHA-FORTE';"
sudo -u postgres psql -c "create database relgov owner relgov;"
```

## 3. Variáveis

Crie `/etc/relgov.env` a partir do `.env.example`, com `DATABASE_URL` apontando para o
banco acima, `APP_URL=https://relgov.seu-dominio.org.br`, um `CRON_SECRET` novo
(`openssl rand -base64 32`) e os dados SMTP. Depois:

```bash
chown root:relgov /etc/relgov.env && chmod 640 /etc/relgov.env
mkdir -p /var/log/relgov /var/backups/relgov && chown relgov: /var/log/relgov /var/backups/relgov
```

## 4. Aplicativo

```bash
mkdir -p /opt/relgov && chown relgov: /opt/relgov
sudo -u relgov git clone <endereço-do-repositório> /opt/relgov
cd /opt/relgov
sudo -u relgov npm ci
sudo -u relgov npm run build
sudo -u relgov bash -c 'set -a; . /etc/relgov.env; set +a; node scripts/migrate.mjs --admin seu-email@fecomercio-rs.org.br --name "Seu Nome"'   # anote a senha provisória mostrada

# Dados que já existem no computador de desenvolvimento (projetos importados do CMS, notas,
# registros, datas de nascimento): veja "Levar os dados atuais", abaixo, antes de abrir para a equipe.
cp deploy/relgov.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now relgov
cp deploy/Caddyfile /etc/caddy/Caddyfile   # edite o domínio antes
systemctl reload caddy
crontab -u relgov deploy/crontab
```

## Levar os dados atuais

Os dados de hoje estão no banco embutido do computador de desenvolvimento (`.data/dev`). Para levá-los
ao PostgreSQL do servidor, com o banco do servidor recém-criado e com as migrações aplicadas (passo 4):

1. No computador, feche o aplicativo local e apague os contatos fictícios de teste, se ainda existirem.
2. Abra um túnel para o banco do servidor (ele não fica exposto): `ssh -L 5433:127.0.0.1:5432 relgov@IP-DA-VPS`.
3. Em outra janela, no computador:

   ```bash
   npm run migrar-para-postgres -- pglite:./.data/dev postgres://relgov:SENHA@127.0.0.1:5433/relgov
   ```

A cópia é feita numa transação só, recusa um destino que já tenha dados e confere a contagem de cada
tabela; se algo falhar, nada fica gravado. As sessões de login não viajam: cada pessoa entra de novo.
Para ensaiar antes, use outro banco embutido como destino: `pglite:./.data/ensaio` (depois de rodar
`DATABASE_URL=pglite:./.data/ensaio node scripts/migrate.mjs`).

## Cópia de segurança no OneDrive

Todo dia às 3h30 o `deploy/backup.sh` faz a cópia do banco, guarda 14 dias no servidor e envia ao
OneDrive, onde ela fica 60 dias. A cópia é **cifrada antes de sair do servidor** (cofre do
`rclone`): no OneDrive ninguém lê o conteúdo, nem quem tem acesso à pasta.

1. Instale o rclone: `sudo apt install rclone` (ou o instalador de https://rclone.org/install/).
2. Autorize o OneDrive. O servidor não tem navegador: num computador com navegador e o rclone
   instalado, rode `rclone authorize "onedrive"`, entre com a conta Microsoft que vai guardar as
   cópias e copie o código que aparece. No servidor, como o usuário relgov:

   ```bash
   sudo -u relgov rclone config
   ```

   - `n` (novo) → nome `onedrive` → tipo `onedrive` → deixe `client_id` e `client_secret` vazios →
     região `global` → "Edit advanced config?" `n` → "Use web browser?" `n` → cole o código →
     escolha `OneDrive Personal or Business` e a unidade sugerida → confirme.
   - Se a conta da empresa recusar o aplicativo do rclone, a TI precisa liberá-lo (ou registrar um
     aplicativo próprio no Azure e informar `client_id`/`client_secret`).
3. Crie o cofre cifrado por cima de uma pasta do OneDrive, ainda no `rclone config`:
   - `n` → nome `relgov-cofre` → tipo `crypt` → remote `onedrive:RelGov/copias` →
     cifrar nomes `standard` → cifrar pastas `true` → senha: `g` (gerar) → segunda senha: `g`.
   - **Guarde as duas senhas geradas fora do servidor** (cofre de senhas da empresa). Sem elas,
     as cópias do OneDrive não podem ser abertas — e se o servidor for perdido, são elas que
     permitem restaurar.
4. Em `/etc/relgov.env`, acrescente:

   ```bash
   BACKUP_REMOTE=relgov-cofre:
   BACKUP_STATUS_FILE=/var/backups/relgov/ultimo-envio.txt
   ```

   e reinicie o aplicativo (`sudo systemctl restart relgov`), para a página de saúde ler o arquivo.
5. Rode uma vez e confira:

   ```bash
   sudo -u relgov /opt/relgov/deploy/backup.sh
   sudo -u relgov rclone ls relgov-cofre:        # a cópia de hoje, com o nome legível
   sudo -u relgov rclone ls onedrive:RelGov/copias   # o mesmo arquivo, cifrado
   curl -s https://relgov.seu-dominio.org.br/api/saude   # "backup": "ok"
   ```

**Restaurar a partir do OneDrive** (teste uma vez, e sempre que mudar a configuração):

```bash
sudo -u relgov rclone copy relgov-cofre:AAAA-MM-DD.sql.gz /tmp/restauracao/
sudo -u postgres createdb teste_restauracao
gzip -dc /tmp/restauracao/AAAA-MM-DD.sql.gz | sudo -u postgres psql -q teste_restauracao
sudo -u postgres psql teste_restauracao -c "select count(*) from bills;"
sudo -u postgres dropdb teste_restauracao && rm -r /tmp/restauracao
```

Num servidor novo (o antigo perdido): instale o rclone, refaça os passos 2 e 3 **usando as senhas
guardadas** (em vez de `g`, digite `y` e cole cada senha) e restaure como acima.

No `/var/log/relgov/backup.log`, a linha `ERROR : No common hash found - not using a hash for checks`
é esperada: o cofre cifrado não guarda o resumo do arquivo, e a conferência é feita pelo tamanho
(a linha seguinte deve dizer `0 differences found`).

Se o envio falhar, o erro fica em `/var/log/relgov/backup.log`, a cópia continua no servidor e,
passadas 26 horas sem envio, a página de saúde responde com erro — o monitor externo avisa.

## Mobilização das empresas

A aba Mobilização envia mensagens às empresas do Representa+ por e-mail, WhatsApp e notificação.
Cada canal só aparece como "pronto" no Novo disparo quando as variáveis dele estão no
`/etc/relgov.env`; sem elas, o canal fica "aguardando configuração" e nada sai por ele. Em
produção, o e-mail só fica pronto com `MOB_SMTP_HOST`, `MOB_MAIL_FROM` e `APP_URL` começando por
`https://` (fora de produção, sem `MOB_SMTP_HOST`, a mensagem só aparece no console do servidor).

Cada endereço recebe uma vez por disparo: o mesmo e-mail ou telefone em várias empresas gera uma
só mensagem, e o descadastro de um e-mail (ou o SAIR no WhatsApp, para o telefone) vale para todas
as empresas em que o endereço aparece. Empresas em conferência nunca entram no público.

### Dependências externas (antes do primeiro disparo real)

- TI do Representa+: o CSV das empresas, as chaves VAPID e as inscrições de notificação dos
  aparelhos, o endereço do projeto no Representa+ (usado nos links) e o texto dos termos de uso.
- Meta: número do WhatsApp, conta comercial verificada, modelos de mensagem aprovados e o webhook
  cadastrado (abaixo).
- SMTP da mobilização com SPF e DKIM publicados para o domínio do remetente (abaixo).
- Revisão jurídica: confirmar se os termos aceitos no Representa+ cobrem o envio por e-mail e por
  notificação; até lá, não disparar para a base importada.
- Rodar a fila (crontab abaixo) e os testes da fila e da confirmação uma vez contra um PostgreSQL
  real (os testes automáticos usam PGlite) antes de abrir em produção.

### Variáveis (`/etc/relgov.env`)

| Variável | Para que serve |
| --- | --- |
| `CRON_SECRET` | Segredo que a rotina da fila usa para chamar `/api/cron/mobilizacao` (o mesmo das outras rotinas). |
| `APP_URL` | Endereço público do aplicativo. Entra nos links de clique e de descadastro dos e-mails; precisa ser o endereço com HTTPS. |
| `MOB_SMTP_HOST`, `MOB_SMTP_PORT` | Servidor SMTP da mobilização, separado do SMTP dos avisos internos. A porta padrão é 587 (465 usa TLS direto). |
| `MOB_SMTP_USER`, `MOB_SMTP_PASS` | Usuário e senha do SMTP, se ele exigir autenticação. |
| `MOB_MAIL_FROM` | Remetente, por exemplo `"Fecomércio-RS <mobilizacao@seu-dominio.org.br>"`. O domínio precisa estar configurado com SPF e DKIM (abaixo). |
| `WA_PHONE_NUMBER_ID`, `WA_BUSINESS_ACCOUNT_ID` | Identificadores do número e da conta comercial na API oficial do WhatsApp (Meta). |
| `WA_TOKEN` | Token de acesso permanente da API da Meta. |
| `WA_APP_SECRET` | Segredo do aplicativo na Meta. Serve para conferir a assinatura de cada chamada recebida no webhook; sem ele, o webhook recusa tudo. |
| `WA_VERIFY_TOKEN` | Texto que você inventa e informa à Meta ao cadastrar o webhook; o aplicativo só confirma o cadastro se ele bater. |
| `WA_PUBLIC_NUMBER` | Número público do WhatsApp (só dígitos, com 55 e DDD), usado no link "falar no WhatsApp" dos modelos. |
| `MOB_HELP_CONTACT` | Opcional. Contato (e-mail ou telefone da equipe) que o robô do WhatsApp mostra quando a pessoa responde AJUDA. |
| `WA_TEST_PHONE` | Opcional. Número que recebe o "Enviar teste para mim" no WhatsApp. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Chaves da notificação (Web Push). Gere o par com `npx web-push generate-vapid-keys`; `VAPID_SUBJECT` é um contato, como `mailto:relgov@seu-dominio.org.br`. Guarde a chave privada com as demais senhas; trocar o par invalida as inscrições já feitas. |

Depois de mudar o arquivo: `systemctl restart relgov`.

### Migrações

A publicação (`deploy/deploy.sh`) já roda `node scripts/migrate.mjs`, que aplica as pendentes. As da
mobilização são, em ordem:

- `0020_gorgeous_dark_beast`: tabelas de empresas, pessoas, consentimentos, interesses em projetos, modelos, disparos e entregas, inscrições de notificação e conversas do WhatsApp.
- `0021_glorious_hairball`: refaz as chaves estrangeiras de pessoas, consentimentos e entregas.
- `0022_routine_alerts`: controle do aviso por e-mail quando uma rotina falha (no máximo um por hora).

Não há outras migrações em `db/migrations` além dessas: a `0022` é a última. Antes de publicar,
confira com `ls db/migrations | tail` e faça a cópia do banco (`deploy/backup.sh`).

### Fila de envio (crontab)

`deploy/crontab` já traz a linha abaixo; `crontab -u relgov deploy/crontab` a instala. Ela chama a
rota da fila a cada minuto, com limite de 55 segundos, e cada chamada envia um lote:

```
* * * * * /opt/relgov/deploy/cron.sh mobilizacao 55 >> /var/log/relgov/cron.log 2>&1
```

Sem essa linha, o disparo confirmado fica "Na fila" para sempre. Para testar à mão:
`sudo -u relgov /opt/relgov/deploy/cron.sh mobilizacao 55` (devolve um JSON com o que foi enviado).
Se a rotina falhar, os administradores recebem um e-mail, no máximo um por hora.

### E-mail: SPF e DKIM

O remetente de `MOB_MAIL_FROM` precisa de SPF e DKIM publicados no DNS do domínio, senão os
provedores mandam as mensagens para o spam ou as recusam.

- SPF: um registro TXT no domínio que autorize o servidor SMTP escolhido (o provedor informa o valor, algo como `v=spf1 include:<provedor> ~all`). Só pode existir um registro SPF por domínio.
- DKIM: o provedor entrega uma chave pública para publicar como TXT em `<seletor>._domainkey.seu-dominio.org.br`; as mensagens passam a sair assinadas.
- Recomendado: um registro DMARC (`_dmarc`), começando em `p=none` para acompanhar os relatórios.
- Cada e-mail leva o link de descadastro e o cabeçalho `List-Unsubscribe` de um clique; não remova.

Confira com o "Enviar teste para mim" (Novo disparo) para um endereço de Gmail e use "Mostrar original":
SPF, DKIM e DMARC devem aparecer como `PASS`.

### WhatsApp: webhook da Meta

No painel do aplicativo na Meta (WhatsApp, Configuração), cadastre o webhook:

- URL de callback: `https://relgov.seu-dominio.org.br/api/whatsapp/webhook`
- Token de verificação: o mesmo valor de `WA_VERIFY_TOKEN`.
- Campo assinado: `messages` (mensagens recebidas e atualizações de status de entrega).

A Meta assina cada chamada com o segredo do aplicativo (Configurações do aplicativo, Básico, "Chave
secreta do aplicativo"), que é o `WA_APP_SECRET`. O aplicativo confere a assinatura
(`X-Hub-Signature-256`) sobre o corpo recebido e rejeita o que não bater.

Os modelos de WhatsApp (mensagens iniciadas pela empresa) só saem depois de aprovados pela Meta;
a aba Modelos sincroniza a situação. Quem responde SAIR no WhatsApp é descadastrado.

### Notificações (push)

As inscrições vêm do navegador das pessoas (PWA do Representa+) e ficam ligadas à empresa. Cada
envio vai, no máximo, às 10 inscrições ativas mais recentes de cada empresa; inscrições que o
navegador recusa (expiradas) são desativadas sozinhas. Sem `VAPID_*`, o canal fica "aguardando configuração".

### Importar as empresas do Representa+

O CSV vem da TI (colunas: CNPJ; Razão social; Nome; Cargo; E-mail; Telefone; Município; UF;
Projetos acompanhados; Aceite). Coloque-o fora do repositório, em `.data/empresas/`, e rode no
servidor, como `relgov`, a partir de `/opt/relgov`:

```bash
sudo -u relgov bash -c 'set -a; . /etc/relgov.env; set +a; npx tsx --tsconfig tsconfig.json scripts/importar-empresas.mts .data/empresas/representa.csv'
```

Sem `--gravar` é uma simulação: nada é gravado, e o relatório (empresas e pessoas novas, linhas
com erro, CNPJ recuperado do Excel) vai para `.data/empresas/relatorio-<data>.txt`. Confira o
relatório e só então repita o comando com `--gravar`. Em desenvolvimento, o atalho é
`npm run importar-empresas -- .data/empresas/representa.csv [--gravar]` (lê o `.env.local`).
Pode rodar de novo com um arquivo mais novo: ele junta, não substitui nem desfaz o que foi decidido
no RelGov. O Aceite só vira consentimento de e-mail onde a pessoa ainda não tem registro; isso depende
de o texto dos termos do Representa+ cobrir esse uso (ver "Dependências externas", acima), e nunca
para um e-mail que já pediu descadastro em qualquer empresa. Se o arquivo traz outro e-mail para
uma pessoa achada pelo telefone, o e-mail gravado fica e o relatório avisa.

### Empresas para criar no Representa+

Empresas cadastradas ou confirmadas pelo RelGov (por exemplo, pelo robô do WhatsApp) ainda não
existem no Representa+. Em Mobilização, Empresas, o botão de planilha baixa o CSV "Empresas para
criar no Representa+" (só administradores) para a TI. Quando a TI criar essas empresas lá, devolva a
planilha (a primeira coluna é o CNPJ; pode ser a própria planilha baixada) para tirá-las da fila:

```bash
npm run importar-empresas -- --sincronizadas .data/empresas/criadas.csv          # simula
npm run importar-empresas -- --sincronizadas .data/empresas/criadas.csv --gravar  # grava
```

No servidor, use o mesmo comando com `tsx` mostrado acima, trocando o argumento.

### Demonstração

`npm run demo:mobilizacao` (no computador de desenvolvimento, nunca no servidor de produção) cria
na base de demonstração `.data/demo` empresas "[DEMO]" fictícias, consentimentos, interesses,
disparos concluídos e uma conversa de WhatsApp à espera da equipe. Os e-mails usam o domínio
reservado `exemplo.invalid` (nada chega a ninguém) e os telefones a faixa fictícia +55 51 90000-0xxx.
Pode rodar de novo sem duplicar (também atualiza uma base montada antes com os endereços antigos);
`npm run demo:seed` recria a base de demonstração inteira, já com a mobilização.

Por segurança, recusa qualquer base que não seja a de demonstração (`DATABASE_URL=pglite:./.data/demo`)
ou que tenha empresas de outra origem. `DEMO_MODE=1` desliga essa trava: use só numa base de teste
descartável, nunca no servidor de produção (`/etc/relgov.env` não deve ter `DEMO_MODE`).

## 5. Conferir

- `https://relgov.seu-dominio.org.br` abre com cadeado e mostra o login.
- De outra máquina, `nc -zv IP-DA-VPS 5432` não conecta: o banco não está exposto.
- `systemctl status relgov` mostra o serviço ativo.
- Rode cada rotina uma vez e confira a tela "Em pauta" e o e-mail:

  ```bash
  sudo -u relgov /opt/relgov/deploy/cron.sh legislators 900
  sudo -u relgov /opt/relgov/deploy/cron.sh agenda 900
  sudo -u relgov /opt/relgov/deploy/cron.sh 'agenda?parte=pauta' 300   # só pauta e avisos (a das 12h e 16h)
  ```

  A pauta é lida às 8h (rotina completa), ao meio-dia e às 16h (só pauta e avisos), porque a Câmara,
  o Senado e o Congresso publicam pautas de comissão em cima da hora. Quem atualiza uma instalação
  antiga precisa reinstalar o crontab (`crontab -u relgov /opt/relgov/deploy/crontab`).

- Rode `deploy/backup.sh` e restaure a cópia num banco vazio, para provar que ela serve:

  ```bash
  sudo -u postgres createdb teste_restauracao
  gzip -dc /var/backups/relgov/$(date +%F).sql.gz | sudo -u postgres psql -q teste_restauracao
  sudo -u postgres psql teste_restauracao -c "select count(*) from users;"
  sudo -u postgres dropdb teste_restauracao
  ```

- `https://relgov.seu-dominio.org.br/api/saude` responde `"ok": true` depois da primeira rotina.
  Cadastre esse endereço num monitor externo gratuito (UptimeRobot, Better Stack), verificando a
  cada 5 minutos e avisando por e-mail: ele acusa servidor fora do ar, banco parado e rotina diária
  que deixou de rodar (mais de 26 horas sem coleta). Falhas da rotina também chegam por e-mail aos
  administradores.
- No celular, entre com o e-mail e a senha provisória, troque a senha e use "Adicionar à tela inicial".

## Troca de legislatura

A rotina semanal de parlamentares (segunda, 5h) espelha as listas oficiais da Câmara, do Senado e da
ALRS: quem entra é cadastrado, quem sai fica "Fora de exercício" com todo o histórico, e quem foi
reeleito segue no mesmo cadastro (o código oficial de cada Casa não muda).

Na posse (1º de fevereiro do ano seguinte à eleição), não é preciso esperar a segunda-feira:

```bash
sudo -u relgov /opt/relgov/deploy/cron.sh legislators 900
```

A resposta é um JSON com o número de parlamentares lidos por Casa. Depois, confira:

- Em "Parlamentares", os novos aparecem com foto e partido; os que saíram, com o selo "Fora de exercício".
- Se uma Casa devolver menos da metade dos parlamentares ativos (fonte ainda incompleta no dia da
  posse), ninguém dela é desativado, o JSON traz um `warning` para essa Casa e os administradores recebem
  o e-mail "RelGov: lista de parlamentares incompleta". Rode a rotina de novo no dia seguinte.
- Lista vazia ou fonte fora do ar também não desativa ninguém.

## Pedidos do CMS antigo

A taxa de pedidos atendidos (página Pedidos) soma os registros do RelGov e as ações do CMS antigo.
A importação de ações já classifica cada ação pelo tipo de pedido e a liga ao parlamentar, quando a
ação é de uma pessoa só. Numa base em que as ações foram importadas antes dessa versão, rode uma vez,
depois da atualização que traz os pedidos (migração `0023_pedidos`):

```bash
sudo -u relgov bash -c 'cd /opt/relgov && set -a; . /etc/relgov.env; set +a; npx tsx --tsconfig tsconfig.json scripts/cms-pedidos.mts'
```

Ele imprime quantas ações têm pedido e quantas foram ligadas a um parlamentar. Pode rodar de novo
sem efeito colateral. Em desenvolvimento: `npm run cms:pedidos`.

## Acesso pela conta Microsoft

O acesso definitivo ao RelGov é a conta Microsoft da empresa (Microsoft Entra ID, antigo Azure AD),
o mesmo acesso seguro do CMS antigo. O projeto está apenas aguardando o registro do aplicativo no
Azure para fazer a troca. Enquanto isso, vale o login provisório com e-mail e senha, só para as
pessoas cadastradas em Administração → Acessos.

O que a TI precisa entregar, pelo canal seguro combinado com a equipe (nunca por e-mail):

- Registro do aplicativo "RelGov" no Entra ID da Fecomércio-RS, só para contas da organização.
- ID do locatário (tenant ID) e ID do aplicativo (client ID).
- Segredo ou certificado do aplicativo, com a data de validade.
- Endereço de retorno (redirect URI) no domínio do RelGov, que a equipe informa quando o local de
  publicação estiver definido.
- Quem pode entrar: o grupo do Entra ID da equipe de relações governamentais, ou a lista de
  e-mails que o administrador já mantém no RelGov.

## Atualizações

Como usuário `relgov`: `/opt/relgov/deploy/deploy.sh`.
