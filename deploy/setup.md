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

## 5. Conferir

- `https://relgov.seu-dominio.org.br` abre com cadeado e mostra o login.
- De outra máquina, `nc -zv IP-DA-VPS 5432` não conecta: o banco não está exposto.
- `systemctl status relgov` mostra o serviço ativo.
- Rode cada rotina uma vez e confira a tela "Em pauta" e o e-mail:

  ```bash
  sudo -u relgov /opt/relgov/deploy/cron.sh legislators 900
  sudo -u relgov /opt/relgov/deploy/cron.sh agenda 900
  ```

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

## Atualizações

Como usuário `relgov`: `/opt/relgov/deploy/deploy.sh`.
