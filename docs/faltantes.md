# Faltantes · decisiones que conviene mirar

Cuando el usuario pregunta **"qué falta"** o **"qué quedó pendiente"**, la respuesta es el contenido de este archivo (decisiones abiertas que conviene revisar). El detalle técnico de pendientes y deuda está en `docs/PROGRESO.md`. Se actualiza al cerrar cada etapa.

Última actualización: 2026-12-09 (ajuste "Adjuntar otros" de la Etapa 4).

## Decisiones que conviene que mires

1. **D-022 · Sin cadena de hashes en la auditoría.** Obligaría a serializar todas las transacciones que auditan. Si un superusuario de la base quita el trigger, no se detecta. Se revisa si CIEP o un auditor la piden.
2. **D-029 · Administrador con todos los permisos (incluido lo clínico).** Decidido por el usuario el 2026-12-01. Queda por **actualizar A1 en `PROMPT_CIEP_MAESTRO.md`** y la sección 11 de `fase-1-centro.md`, que todavía dicen lo contrario. Conviene que CIEP limite cuántas personas tienen ese rol y confirme P1.
3. **D-032 resuelta en Etapa 4:** el Profesional ve solo pacientes con asignación vigente. Finalizarla o cerrar la admisión corta el acceso; sin asignaciones la lista sigue vacía.
4. **Matriz de la sección 11, a confirmar con CIEP:** (a) solo el Administrador puede **archivar pacientes** (Coordinación y Recepción tienen V C E); (b) el Profesional ve la **ficha completa de todos los profesionales**, con documento y contacto (la matriz dice "V"); (c) se agregó el recurso `financiadores`, que la matriz no traía.
5. **D-033 · Un paciente puede tener coberturas simultáneas de financiadores distintos.** Cuál rige para cada turno se define en la Etapa 5 (A6). Si CIEP prefiere una sola cobertura principal, es un cambio chico ahora y más grande después.
6. **D-031 · Abrir la ficha de un paciente queda auditado.** Da trazabilidad (RF-08 por paciente) pero genera un evento por cada apertura; Recepción la abre muchas veces por día.

7. **Etapa 4:** validar con CIEP los tipos de consentimiento requeridos (provisorio: Tratamiento), su contenido y aceptación con asesor legal. Adjuntos cifrados en la aplicación pendientes de Etapa 6; no usar datos reales. Equipos mínimos sin jerarquías hasta Etapa 8. El plan inicial lo carga un profesional asignado o Administrador, no Recepción ni Coordinación por defecto.
8. **D-043 · Adjuntar otros.** Por defecto: Coordinación carga y archiva adjuntos administrativos y consentimientos, pero solo **ve** lo clínico de sus pacientes asignados (no lo carga); Recepción carga adjuntos administrativos pero no los archiva; el Profesional ve los administrativos de sus pacientes y carga los clínicos. Se cambia desde Roles sin tocar código. Los archivos (hasta 20 MB) siguen en la base y sin cifrar en la aplicación: revisar en las Etapas 6 y 9.

## Resueltas

- **D-025 (regla del rol propio):** el usuario decidió el 2026-12-01 que quien tenga rol Administrador puede editar esos roles. Eliminada en D-029.

Detalle en `docs/DECISIONES.md` (D-021 a D-038).
