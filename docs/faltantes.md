# Faltantes · decisiones que conviene mirar

Cuando el usuario pregunta **"qué falta"** o **"qué quedó pendiente"**, la respuesta es el contenido de este archivo (decisiones abiertas que conviene revisar). El detalle técnico de pendientes y deuda está en `docs/PROGRESO.md`. Se actualiza al cerrar cada etapa.

Última actualización: 2026-12-01 (cierre de la Etapa 2 y decisiones del usuario D-029).

## Decisiones que conviene que mires

1. **D-022 · Sin cadena de hashes en la auditoría.** Obligaría a serializar todas las transacciones que auditan. Si un superusuario de la base quita el trigger, no se detecta. Se revisa si CIEP o un auditor la piden.
2. **D-029 · Administrador con todos los permisos (incluido lo clínico).** Decidido por el usuario el 2026-12-01. Queda por **actualizar A1 en `PROMPT_CIEP_MAESTRO.md`** y la sección 11 de `fase-1-centro.md`, que todavía dicen lo contrario. Conviene que CIEP limite cuántas personas tienen ese rol y confirme P1.

## Resueltas

- **D-025 (regla del rol propio):** el usuario decidió el 2026-12-01 que quien tenga rol Administrador puede editar esos roles. Eliminada en D-029.

Detalle en `docs/DECISIONES.md` (D-021 a D-029).
