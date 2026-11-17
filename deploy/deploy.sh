#!/usr/bin/env bash
# Atualiza o aplicativo na VPS. Rodar como o usuário acompanha.
set -euo pipefail
cd /opt/acompanha
git pull --ff-only
npm ci
npm run build
set -a
. /etc/acompanha.env
set +a
node scripts/migrate.mjs
sudo systemctl restart acompanha
echo "Publicado: $(git log -1 --format='%h %s')"
