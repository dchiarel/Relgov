#!/usr/bin/env bash
# Cópia diária do banco: guardada 14 dias no servidor e enviada ao OneDrive, onde fica 60 dias.
# Os arquivos só podem ser lidos pelo usuário relgov (umask 077), e a senha do banco vai por
# variável de ambiente (PGPASSWORD), não na linha de comando do pg_dump.
#
# Envio ao OneDrive (setup.md, "Cópia de segurança no OneDrive"): BACKUP_REMOTE é o destino no
# rclone — o cofre cifrado "relgov-cofre:", que cifra a cópia antes de ela sair do servidor. Depois
# de enviar e conferir, a data vai para BACKUP_STATUS_FILE; a página /api/saude acusa quando esse
# envio passa de 26 horas, e o monitor externo avisa por e-mail.
set -euo pipefail
umask 077
set -a
. "${RELGOV_ENV_FILE:-/etc/relgov.env}"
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
DIR="${RELGOV_BACKUP_DIR:-/var/backups/relgov}"
mkdir -p "$DIR"
chmod 700 "$DIR"
chmod 600 "$DIR"/*.sql.gz 2>/dev/null || true
NAME="$(date +%F).sql.gz"
FILE="$DIR/$NAME"
# Cópia que falhou ou saiu vazia é apagada: não pode ocupar o lugar de uma boa nem ir ao OneDrive.
if ! pg_dump "$URL" | gzip > "$FILE"; then
  rm -f "$FILE"
  echo "$(date -Is) ERRO: o pg_dump falhou; nenhuma cópia foi feita hoje." >&2
  exit 1
fi
if [ "$(gzip -dc "$FILE" | head -c 100 | wc -c)" -lt 100 ]; then
  rm -f "$FILE"
  echo "$(date -Is) ERRO: cópia vazia; nenhuma cópia foi feita hoje." >&2
  exit 1
fi
find "$DIR" -name '*.sql.gz' -mtime +14 -delete
echo "$(date -Is) cópia ok: $FILE"

REMOTE="${BACKUP_REMOTE:-}"
if [ -z "$REMOTE" ]; then
  echo "$(date -Is) AVISO: BACKUP_REMOTE vazio em /etc/relgov.env; a cópia ficou só no servidor."
  exit 0
fi
# "relgov-cofre:" (raiz do destino) ou "onedrive:RelGov/copias" (pasta).
case "$REMOTE" in
  *: | */) DEST="$REMOTE" ;;
  *) DEST="$REMOTE/" ;;
esac
rclone copyto "$FILE" "$DEST$NAME" --retries 3
# O cofre cifrado não guarda o resumo (hash) do arquivo: confere pelo tamanho.
rclone check "$DIR" "$DEST" --one-way --size-only --include "$NAME"
rclone delete --min-age 60d --include '*.sql.gz' "$DEST"
if [ -n "${BACKUP_STATUS_FILE:-}" ]; then
  date -Is > "$BACKUP_STATUS_FILE"
fi
echo "$(date -Is) cópia enviada ao OneDrive: $DEST$NAME"
