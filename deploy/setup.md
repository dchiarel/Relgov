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
