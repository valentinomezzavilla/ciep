#!/usr/bin/env bash
# RNF-08 (D-051): prueba de restauración. Restaura un respaldo en una base descartable, compara la
# cantidad de filas de cada tabla con la base de origen y borra la base de prueba. Sale con error si
# algo no coincide. Pensado para correr cada trimestre (y después de cambios grandes).
#
#   probar-restauracion.sh [archivo.dump.age]     (sin archivo: el más reciente de RESPALDO_DIR)
#
# Compara contra PGDATABASE: tiene sentido con un respaldo recién hecho (si no, las diferencias
# son lo que cambió desde entonces). Necesita RESPALDO_AGE_IDENTIDAD, como restaurar.sh.
set -euo pipefail

DIR="${RESPALDO_DIR:-/respaldos}"
ARCHIVO="${1:-$(ls -1t "$DIR"/ciep-*.dump.age 2>/dev/null | head -n 1)}"
[ -n "$ARCHIVO" ] && [ -f "$ARCHIVO" ] || { echo "No hay respaldo para probar" >&2; exit 2; }
ORIGEN="${PGDATABASE:?Falta PGDATABASE}"
PRUEBA="ciep_prueba_restauracion"

dropdb --no-password --if-exists "$PRUEBA"
trap 'dropdb --no-password --if-exists "$PRUEBA" || true' EXIT
"$(dirname "$0")/restaurar.sh" "$ARCHIVO" "$PRUEBA" >/dev/null

conteos() {
  psql --no-password -d "$1" -tA -v ON_ERROR_STOP=1 <<'SQL'
SELECT format('SELECT %L || ''|'' || count(*) FROM %I.%I', table_name, table_schema, table_name)
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name
\gexec
-- Permisos y triggers: la auditoría de solo agregado y lo clínico sin DELETE dependen de ellos.
SELECT 'permisos|' || c.relname || '|' || coalesce(c.relacl, acldefault('r', c.relowner))::text
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
ORDER BY c.relname;
SELECT 'trigger|' || t.tgrelid::regclass || '|' || t.tgname
FROM pg_trigger t
WHERE NOT t.tgisinternal
ORDER BY 1;
SQL
}
A="$(conteos "$ORIGEN")"
B="$(conteos "$PRUEBA")"
TABLAS="$(echo "$B" | grep -cv '^\(permisos\|trigger\)|' || true)"
FILAS="$(echo "$B" | grep -v '^\(permisos\|trigger\)|' | awk -F'|' '{s += $2} END {print s + 0}')"
TRIGGERS="$(echo "$B" | grep -c '^trigger|' || true)"
if [ "$A" = "$B" ]; then
  echo "prueba de restauración: OK ($(basename "$ARCHIVO"): $TABLAS tablas, $FILAS filas, $TRIGGERS triggers y los permisos iguales a $ORIGEN)"
else
  echo "prueba de restauración: DIFERENCIAS entre $ORIGEN y el respaldo $(basename "$ARCHIVO"):" >&2
  diff <(echo "$A") <(echo "$B") >&2 || true
  exit 1
fi
