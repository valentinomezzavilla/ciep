#!/usr/bin/env bash
# RNF-08 (D-051): volcado de la base, cifrado con la clave PÚBLICA de age (el servidor no puede
# descifrarlo), copia local con retención y copia fuera del servidor con rclone. No guarda ni copia
# ninguna clave: CLINICAL_ENCRYPTION_KEY y la clave privada de age se guardan aparte.
#
# Variables: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE (la base), RESPALDO_AGE_DESTINATARIO (clave
# pública "age1…"), RESPALDO_REMOTO (destino rclone, p. ej. "remoto:ciep-respaldos"; vacío = solo local),
# RESPALDO_DIAS_LOCAL (días que se guardan en el servidor; 7 por defecto) y RESPALDO_PING_URL (opcional:
# URL de un monitor tipo Healthchecks que avisa si el respaldo no corre o falla).
# Los logs solo llevan nombres de archivo y tamaños: nada de datos.
set -euo pipefail

: "${PGHOST:?Falta PGHOST}" "${PGUSER:?Falta PGUSER}" "${PGPASSWORD:?Falta PGPASSWORD}"
: "${PGDATABASE:?Falta PGDATABASE}" "${RESPALDO_AGE_DESTINATARIO:?Falta RESPALDO_AGE_DESTINATARIO}"
DIR="${RESPALDO_DIR:-/respaldos}"
DIAS="${RESPALDO_DIAS_LOCAL:-7}"
FECHA="$(date -u +%Y%m%dT%H%M%SZ)"
ARCHIVO="$DIR/ciep-$FECHA.dump.age"

avisar() {
  if [ -n "${RESPALDO_PING_URL:-}" ]; then
    curl -fsS -m 10 --retry 3 -o /dev/null "${RESPALDO_PING_URL}$1" || true
  fi
}
fallo() {
  rm -f "$ARCHIVO.parcial"
  echo "respaldo: FALLÓ ($FECHA)" >&2
  avisar /fail
}
trap fallo ERR

avisar /start
mkdir -p "$DIR"
umask 077
# Formato "custom": comprimido y restaurable por partes. Conserva dueños y permisos (las tablas
# clínicas y la auditoría dependen de ellos: sin DELETE para la aplicación).
pg_dump --format=custom --compress=6 --no-password | age --encrypt -r "$RESPALDO_AGE_DESTINATARIO" -o "$ARCHIVO.parcial"
mv "$ARCHIVO.parcial" "$ARCHIVO"
TAMANO="$(du -h "$ARCHIVO" | cut -f1)"
echo "respaldo: $(basename "$ARCHIVO") ($TAMANO)"

if [ -n "${RESPALDO_REMOTO:-}" ]; then
  # Solo sube: no borra nada del destino (la retención y el bloqueo contra borrado son del bucket).
  rclone copy --no-traverse --immutable "$ARCHIVO" "$RESPALDO_REMOTO"
  echo "respaldo: copiado a ${RESPALDO_REMOTO%%:*}:"
else
  echo "respaldo: AVISO: sin RESPALDO_REMOTO, la copia queda solo en el servidor" >&2
fi

find "$DIR" -maxdepth 1 -name 'ciep-*.dump.age' -mtime "+$DIAS" -print -delete | sed 's#.*/#respaldo: borrado local #'
avisar ""
