#!/usr/bin/env bash
# Genera las claves de una instalación nueva con Coolify (D-052), en TU computadora, no en el servidor.
#
#   bash infra/coolify/generar-variables.sh sistema.ciep.com.ar
#
# Crea la carpeta ~/Desktop/ciep-instalacion (solo legible por vos) con:
#   variables-coolify.txt   bloque para pegar en Coolify (Environment Variables → Developer view)
#   clave-respaldo-ciep.txt clave PRIVADA de los respaldos: NO va a Coolify ni al servidor
# Después de pegar las variables, guardá en el gestor de contraseñas el archivo de la clave privada y
# el valor de CLINICAL_ENCRYPTION_KEY, y borrá la carpeta. Sin esas dos claves los datos no se recuperan.
# No pisa una carpeta existente: así nunca se pierden claves ya en uso.
set -euo pipefail

DOMINIO="${1:-}"
DOMINIO="${DOMINIO#https://}"
DOMINIO="${DOMINIO#http://}"
DOMINIO="${DOMINIO%/}"
if [[ ! "$DOMINIO" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ ]]; then
  echo "Uso: bash infra/coolify/generar-variables.sh <dominio>   (por ejemplo sistema.ciep.com.ar)" >&2
  exit 2
fi
SALIDA="${CIEP_SALIDA:-$HOME/Desktop/ciep-instalacion}"
if [ -e "$SALIDA" ]; then
  echo "Ya existe $SALIDA: si esas claves ya están en Coolify, no las regeneres." >&2
  echo "Si de verdad querés empezar de cero, borrá esa carpeta a mano y volvé a correr esto." >&2
  exit 1
fi
command -v openssl >/dev/null || { echo "Falta openssl" >&2; exit 1; }

umask 077
# Se arma en una carpeta temporal y se mueve al final: si algo falla, no queda nada a medias.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Clave de respaldo (age). Si age no está instalado, se usa la imagen de respaldo del repositorio.
if command -v age-keygen >/dev/null; then
  age-keygen -o "$TMP/clave-respaldo-ciep.txt" 2>/dev/null
else
  command -v docker >/dev/null || {
    echo "Falta age (brew install age) o Docker para generar la clave de respaldo" >&2
    exit 1
  }
  docker info >/dev/null 2>&1 || {
    echo "Docker no está andando: abrilo (o corré: colima start) y volvé a intentar" >&2
    exit 1
  }
  RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
  echo "Preparando la herramienta de claves (la primera vez tarda unos minutos)..."
  docker build -q -t ciep-respaldo "$RAIZ/infra/backup" >/dev/null
  docker run --rm --entrypoint age-keygen ciep-respaldo > "$TMP/clave-respaldo-ciep.txt" 2>/dev/null
fi
PUBLICA="$(grep -o 'age1[0-9a-z]*' "$TMP/clave-respaldo-ciep.txt" | head -1)"
[ -n "$PUBLICA" ] || { echo "No se pudo generar la clave de respaldo" >&2; exit 1; }

cat > "$TMP/variables-coolify.txt" <<EOF
DOMINIO=$DOMINIO
POSTGRES_USER=ciep
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=ciep
APP_DB_USER=ciep_api
APP_DB_PASSWORD=$(openssl rand -hex 24)
TOTP_ENCRYPTION_KEY=$(openssl rand -base64 32)
CLINICAL_ENCRYPTION_KEY=$(openssl rand -base64 32)
RESPALDO_AGE_DESTINATARIO=$PUBLICA
MAIL_FROM=CIEP <no-responder@$DOMINIO>
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
RESPALDO_REMOTO=
RESPALDO_S3_PROVEEDOR=Other
RESPALDO_S3_ENDPOINT=
RESPALDO_S3_REGION=
RESPALDO_S3_ACCESS_KEY=
RESPALDO_S3_SECRET_KEY=
RESPALDO_PING_URL=
EOF

mkdir -p "$(dirname "$SALIDA")"
mv "$TMP" "$SALIDA"
trap - EXIT
echo "Listo. Carpeta: $SALIDA"
echo "1. Pegá el contenido de variables-coolify.txt en Coolify (Environment Variables → Developer view)."
echo "2. Guardá en el gestor de contraseñas clave-respaldo-ciep.txt y la línea CLINICAL_ENCRYPTION_KEY."
echo "3. Borrá la carpeta $SALIDA."
