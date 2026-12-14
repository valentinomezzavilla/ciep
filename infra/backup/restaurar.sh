#!/usr/bin/env bash
# RNF-08 (D-051): restaura un respaldo cifrado en una base. Necesita la clave PRIVADA de age
# (RESPALDO_AGE_IDENTIDAD = ruta al archivo), que no vive en el servidor: se monta solo para esto.
#
#   restaurar.sh <archivo.dump.age> <base_destino>
#
# La base destino tiene que no existir (se crea) o estar vacía. Las variables PG* indican el servidor
# y un usuario con permiso para crear bases y roles (el dueño). Después: `npm run db:rol-app` (en el
# contenedor de herramientas) para recrear el usuario de la API con su contraseña. El contenido
# clínico se lee solo con la misma CLINICAL_ENCRYPTION_KEY de cuando se hizo el respaldo.
set -euo pipefail

ARCHIVO="${1:?Uso: restaurar.sh <archivo.dump.age> <base_destino>}"
DESTINO="${2:?Uso: restaurar.sh <archivo.dump.age> <base_destino>}"
: "${RESPALDO_AGE_IDENTIDAD:?Falta RESPALDO_AGE_IDENTIDAD (ruta a la clave privada de age)}"
[ -r "$RESPALDO_AGE_IDENTIDAD" ] || {
  echo "No se puede leer $RESPALDO_AGE_IDENTIDAD: en el contenedor de respaldo el usuario es el uid 10001" >&2
  exit 2
}
[[ "$DESTINO" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || { echo "Nombre de base inválido" >&2; exit 2; }

# El rol de grupo de la aplicación lo crean las migraciones; en un servidor nuevo todavía no existe y
# los permisos del respaldo lo nombran.
psql --no-password -v ON_ERROR_STOP=1 -d postgres -q <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ciep_app') THEN
    CREATE ROLE ciep_app NOLOGIN;
  END IF;
END $$;
SQL
if [ "$(psql --no-password -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$DESTINO'")" != "1" ]; then
  createdb --no-password "$DESTINO"
fi
age --decrypt -i "$RESPALDO_AGE_IDENTIDAD" "$ARCHIVO" |
  pg_restore --no-password --exit-on-error --single-transaction --dbname="$DESTINO"
echo "restaurar: $(basename "$ARCHIVO") restaurado en la base $DESTINO"
echo "restaurar: falta recrear el usuario de la API (npm run db:rol-app) si es un servidor nuevo"
