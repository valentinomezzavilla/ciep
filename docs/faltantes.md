# Faltantes · decisiones que conviene mirar

Cuando el usuario pregunta **"qué falta"** o **"qué quedó pendiente"**, la respuesta es el contenido de este archivo (decisiones abiertas que conviene revisar). El detalle técnico de pendientes y deuda está en `docs/PROGRESO.md`. Se actualiza al cerrar cada etapa.

Última actualización: 2026-12-01 (cierre de la Etapa 2).

## Decisiones que conviene que mires

1. **D-025 · Nadie edita los permisos de un rol que tiene asignado.** Con un solo administrador no se pueden cambiar desde la interfaz los permisos del rol Administrador. CIEP necesita al menos dos personas que gestionen roles.
2. **D-022 · Sin cadena de hashes en la auditoría.** Obligaría a serializar todas las transacciones que auditan. Si un superusuario de la base quita el trigger, no se detecta. Se revisa si CIEP o un auditor la piden.
3. **A1 · El Administrador sí puede otorgar permisos clínicos a un rol**, porque A1 pide que sea configurable sin tocar código. Queda auditado y marcado como `cambioClinico`. Pendiente de CIEP (P1): ¿el Administrador debe ver lo clínico?

Detalle en `docs/DECISIONES.md` (D-021 a D-028).
