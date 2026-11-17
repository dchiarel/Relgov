#!/usr/bin/env bash
# Cópia diária do banco, guardada por 14 dias.
set -euo pipefail
set -a
. /etc/acompanha.env
set +a
DIR=/var/backups/acompanha
mkdir -p "$DIR"
FILE="$DIR/$(date +%F).sql.gz"
pg_dump "$DATABASE_URL" | gzip > "$FILE"
if [ "$(gzip -dc "$FILE" | head -c 100 | wc -c)" -lt 100 ]; then
  echo "$(date -Is) ERRO: cópia vazia em $FILE" >&2
  exit 1
fi
find "$DIR" -name '*.sql.gz' -mtime +14 -delete
echo "$(date -Is) cópia ok: $FILE"
