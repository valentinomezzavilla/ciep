# PROGRESO

**Fase activa: 1 · Núcleo y portal CENTRO CIEP** · **Etapa actual: 0 · Plan (aprobada); a la espera de "aprobado, seguí con la etapa 1"**

Última actualización: 2026-11-30

## Fases y etapas

Estados: pendiente · en curso · terminada · aprobada.

### Fase 1 · Núcleo y portal CENTRO CIEP (activa)

| Etapa | Contenido | Estado |
| --- | --- | --- |
| 0 | Plan, y creación de los archivos de trabajo | aprobada (2026-11-30) |
| 1 | Base del proyecto, Docker Compose, migraciones, `/health`, login, selector de portal, usuarios | pendiente |
| 2 | Roles, permisos, auditoría y segundo factor | pendiente |
| 3 | Profesionales, pacientes, vínculos y coberturas | pendiente |
| 4 | Admisiones y lista de espera | pendiente |
| 5 | Agenda y turnos | pendiente |
| 6 | Historial clínico | pendiente |
| 7 | Asistencia, alertas y notificaciones en la app con outbox | pendiente |
| 8 | Equipos, organigrama y comunicación | pendiente |
| 9 | Panel, reportes, respaldo y cierre | pendiente |

### Fases siguientes (no se trabajan hasta que el usuario escriba "activá la Fase N")

| Fase | Prerrequisito | Estado de la validación previa |
| --- | --- | --- |
| 2 · Portal DAI (D-plan, D1 a D7) | Fase 1 aprobada + validación D0 con CIEP | D0: no aprobada |
| 3 · WhatsApp con n8n y portal de familias (I-plan, I1 a I5) | Fase 1 aprobada + validación I0 | I0: no aprobada |
| 4 · Pagos y facturación (F-plan, F1 a F6) | Fases 1 y 2 aprobadas + validación F0 con CIEP y su contador | F0: no aprobada |
| 5 · Ampliaciones posibles | No se desarrolla | n/a |

## Requisitos cubiertos

Ninguno todavía (la Etapa 0 es solo plan y documentación).

## Decisiones tomadas en la Etapa 0

Ver `docs/DECISIONES.md` (D-001 a D-012). Las más importantes: TypeScript, Kysely con migraciones SQL a mano, sesiones en servidor, `notificacion` como outbox, adjuntos cifrados a nivel de aplicación, parámetros de negocio provisorios y configurables.

## Pendientes y deuda técnica

- Respuestas de CIEP a P1 a P8 de la Fase 1 (horario del centro, duración de sesión, consultorios, umbrales de alerta, especialidades, organigrama, volumen, plataforma virtual). Mientras tanto el seed usa valores ficticios y configurables (ver D-011).
- P6 (retención de historias clínicas, consentimientos, acceso del paciente a sus datos): requiere asesor legal. Marcado en `CUMPLIMIENTO.md`.
- Servidor SMTP para recuperación de contraseña en producción (en desarrollo: Mailpit).
- Destino de la copia de respaldo fuera del servidor (se resuelve en la Etapa 9).
- Dominio y subdominio del VPS (Etapa 9).

## Próxima tarea concreta

Esperar el "aprobado, seguí con la etapa 1" (el cierre de la Etapa 0 ya está aprobado). Alcance de la Etapa 1: monorepo con workspaces, Docker Compose (db, db_test, api, web, mailpit), migraciones base, `/health`, login con sesión y bloqueo por intentos fallidos, selector de portal (DAI = "Próximamente"), alta/edición/desactivación de usuarios. Cubre RF-01 a RF-05 y RN-21. Criterio: el entorno levanta con un comando y cada usuario ve solo sus portales.
