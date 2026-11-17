# Publicação numa VPS (Hostinger KVM 1, Ubuntu 24.04)

Antes de começar você precisa de: a VPS contratada, um domínio ou subdomínio apontando
(registro A) para o IP dela, e os dados de um servidor SMTP para enviar e-mail.

Os comandos abaixo rodam na VPS, como root, na primeira vez.

## 1. Sistema e segurança

```bash
apt update && apt upgrade -y
apt install -y unattended-upgrades ufw git curl
dpkg-reconfigure -plow unattended-upgrades   # liga as atualizações automáticas de segurança

adduser --disabled-password --gecos "" acompanha
mkdir -p /home/acompanha/.ssh && cp ~/.ssh/authorized_keys /home/acompanha/.ssh/ && chown -R acompanha: /home/acompanha/.ssh
echo 'acompanha ALL=(root) NOPASSWD: /usr/bin/systemctl restart acompanha' > /etc/sudoers.d/acompanha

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

O PostgreSQL do Ubuntu já escuta só em `localhost`. Crie o banco (troque a senha):

```bash
sudo -u postgres psql -c "create user acompanha with password 'UMA-SENHA-FORTE';"
sudo -u postgres psql -c "create database acompanha owner acompanha;"
```

## 3. Variáveis

Crie `/etc/acompanha.env` a partir do `.env.example`, com `DATABASE_URL` apontando para o
banco acima, `APP_URL=https://acompanha.seu-dominio.org.br`, um `CRON_SECRET` novo
(`openssl rand -base64 32`) e os dados SMTP. Depois:

```bash
chown root:acompanha /etc/acompanha.env && chmod 640 /etc/acompanha.env
mkdir -p /var/log/acompanha /var/backups/acompanha && chown acompanha: /var/log/acompanha /var/backups/acompanha
```

## 4. Aplicativo

```bash
mkdir -p /opt/acompanha && chown acompanha: /opt/acompanha
sudo -u acompanha git clone <endereço-do-repositório> /opt/acompanha
cd /opt/acompanha
sudo -u acompanha npm ci
sudo -u acompanha npm run build
sudo -u acompanha bash -c 'set -a; . /etc/acompanha.env; set +a; node scripts/migrate.mjs --admin seu-email@fecomercio-rs.org.br --name "Seu Nome"'   # anote a senha provisória mostrada

cp deploy/acompanha.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now acompanha
cp deploy/Caddyfile /etc/caddy/Caddyfile   # edite o domínio antes
systemctl reload caddy
crontab -u acompanha deploy/crontab
```

## 5. Conferir

- `https://acompanha.seu-dominio.org.br` abre com cadeado e mostra o login.
- De outra máquina, `nc -zv IP-DA-VPS 5432` não conecta: o banco não está exposto.
- `systemctl status acompanha` mostra o serviço ativo.
- Rode cada rotina uma vez e confira a tela "Em pauta" e o e-mail:

  ```bash
  set -a; . /etc/acompanha.env; set +a
  curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/legislators
  curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/agenda
  ```

- Rode `deploy/backup.sh` e restaure a cópia num banco vazio, para provar que ela serve:

  ```bash
  sudo -u postgres createdb teste_restauracao
  gzip -dc /var/backups/acompanha/$(date +%F).sql.gz | sudo -u postgres psql -q teste_restauracao
  sudo -u postgres psql teste_restauracao -c "select count(*) from users;"
  sudo -u postgres dropdb teste_restauracao
  ```

- No celular, entre com o e-mail e a senha provisória, troque a senha e use "Adicionar à tela inicial".

## Atualizações

Como usuário `acompanha`: `/opt/acompanha/deploy/deploy.sh`.
