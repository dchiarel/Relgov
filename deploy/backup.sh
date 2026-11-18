#!/usr/bin/env bash
# Cópia diária do banco, guardada por 14 dias.
# Os arquivos só podem ser lidos pelo usuário relgov (umask 077), e a senha do banco vai por
# variável de ambiente (PGPASSWORD), não na linha de comando do pg_dump.
set -euo pipefail
umask 077
set -a
. /etc/relgov.env
set +a
# postgres://usuario:senha@host:porta/banco → senha em PGPASSWORD, endereço sem a senha.
if [[ "$DATABASE_URL" =~ ^(postgres(ql)?://)([^:@/]+):([^@/]+)@(.+)$ ]]; then
  export PGPASSWORD="${BASH_REMATCH[4]}"
  URL="${BASH_REMATCH[1]}${BASH_REMATCH[3]}@${BASH_REMATCH[5]}"
else
  URL="$DATABASE_URL"
fi
# A senha precisa ser só letras e números (setup.md: openssl rand -hex 24); com @ ou % o recorte falha
# e o pg_dump para com erro, que vai para o log.
DIR=/var/backups/relgov
mkdir -p "$DIR"
chmod 700 "$DIR"
chmod 600 "$DIR"/*.sql.gz 2>/dev/null || true
FILE="$DIR/$(date +%F).sql.gz"
pg_dump "$URL" | gzip > "$FILE"
if [ "$(gzip -dc "$FILE" | head -c 100 | wc -c)" -lt 100 ]; then
  echo "$(date -Is) ERRO: cópia vazia em $FILE" >&2
  exit 1
fi
find "$DIR" -name '*.sql.gz' -mtime +14 -delete
echo "$(date -Is) cópia ok: $FILE"
