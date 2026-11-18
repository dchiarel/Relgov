#!/usr/bin/env bash
# Atualiza o aplicativo na VPS. Rodar como o usuário relgov.
set -euo pipefail
cd /opt/relgov
git pull --ff-only
npm ci
npm run build
set -a
. /etc/relgov.env
set +a
node scripts/migrate.mjs
sudo systemctl restart relgov
echo "Publicado: $(git log -1 --format='%h %s')"
