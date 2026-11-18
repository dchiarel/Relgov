#!/usr/bin/env bash
# Chama uma rotina do aplicativo. Uso: cron.sh agenda 900   (rota, tempo máximo em segundos)
# O segredo vai pela entrada padrão do curl (-H @-), nunca na linha de comando: assim ele não
# aparece na lista de processos (ps) para outros usuários da máquina.
set -euo pipefail
set -a
. /etc/relgov.env
set +a
printf 'Authorization: Bearer %s\n' "$CRON_SECRET" | curl -fsS -m "${2:-300}" -H @- "http://127.0.0.1:3000/api/cron/$1"
echo
