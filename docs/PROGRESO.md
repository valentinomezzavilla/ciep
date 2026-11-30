# PROGRESO

**Fase activa: 1 · Núcleo y portal CENTRO CIEP** · **Etapa actual: 1 · Base, acceso y usuarios (terminada, a la espera de aprobación)**

Última actualización: 2026-11-30

## Fases y etapas

Estados: pendiente · en curso · terminada · aprobada.

### Fase 1 · Núcleo y portal CENTRO CIEP (activa)

| Etapa | Contenido | Estado |
| --- | --- | --- |
| 0 | Plan, y creación de los archivos de trabajo | aprobada (2026-11-30) |
| 1 | Base del proyecto, Docker Compose, migraciones, `/health`, login, selector de portal, usuarios | **terminada** (2026-11-30), a la espera de "aprobado, seguí con la etapa 2" |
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

| ID | Estado | Detalle |
| --- | --- | --- |
| RF-01 | Cubierto | Login y logout con usuario y contraseña; recuperación por correo con enlace de un solo uso |
| RF-02 | Cubierto | Bloqueo temporal tras 5 intentos fallidos (15 min, configurable); se reinicia al vencer |
| RF-03 | Cubierto | Selector con los portales habilitados del usuario |
| RF-04 | Cubierto | DAI figura como "Próximamente" (`portal.disponible = false`); el servidor responde `PORTAL_NO_DISPONIBLE` |
| RF-05 | Cubierto | Crear, editar y desactivar usuarios con acceso y rol por portal; invitación por correo; reenviar invitación; reactivar |
| RN-21 | Cubierta | Sin rol en un portal no se ingresa a él (`PORTAL_NO_HABILITADO`), validado en el servidor |
| RNF-01 | Parcial | argon2id para contraseñas; HTTPS se configura en la Etapa 9 |
| RNF-02 | Cubierto | Sesión en servidor, vence a los 30 min sin actividad (y 12 h absolutas); cierre remoto propio y por Administrador |
| RNF-03 | Parcial | CSRF, Origin, cabeceras (helmet), consultas parametrizadas, validación zod, límite de intentos. Revisión OWASP completa antes de cada entrega |
| RNF-11 | Parcial | UTC en la base, `America/Argentina/Cordoba` en pantalla (`@ciep/shared/fechas`) |
| A11 | Parcial | `/health` (API y base) y logs sin datos personales. Falta la alerta documentada (Etapa 9) |
| RF-06, RF-08, A1, A10 | **No** | Etapa 2 (matriz completa, roles editables, auditoría, segundo factor) |

## Cómo probarlo

```bash
cp .env.example .env     # una vez
npm install              # una vez
npm run up               # levanta todo; en otra terminal: npm run db:seed
```

Recorrido corto (usuarios ficticios, contraseña = `SEED_PASSWORD` del `.env`):

1. http://localhost:5173 → ingresar con `admin@ciep.example`.
2. El selector muestra **CENTRO CIEP** (Administrador) y **DAI · Próximamente**.
3. Entrar a CENTRO → **Usuarios**: lista, búsqueda y filtro por estado.
4. **Nuevo usuario** con rol en CENTRO → aparece como Pendiente y el correo llega a http://localhost:8025 con el enlace para definir la contraseña.
5. Ingresar con `profesional@ciep.example`: solo ve CENTRO y no tiene el menú Usuarios (la API responde 403).
6. Ingresar con `profesional.dai@ciep.example`: solo ve DAI · Próximamente.
7. Fallar la contraseña 5 veces con cualquier usuario: la cuenta se bloquea 15 minutos.

## Resultado de los tests (2026-11-30)

- `npm test`: **API 57 de 57** (integración contra PostgreSQL real: login, bloqueo, portales, recuperación, usuarios y permisos, sesiones, CSRF, Origin, `/health`) y **shared 3 de 3** (fechas).
- `npm run lint`, `npm run format:check`, `npm run typecheck` y `npm run build`: sin errores.
- No hay tests de fases anteriores (es la primera con código).
- Recorrido manual en el navegador: login, selector, lista de usuarios, alta con invitación recibida en Mailpit y fecha en hora de Córdoba. Verificado.

## Migraciones nuevas

| Archivo | Contenido |
| --- | --- |
| `20261130120000_acceso_base.sql` | Extensiones `citext` y `btree_gist`; tablas `portal`, `rol`, `usuario`, `acceso_usuario`, `sesion`, `codigo_recuperacion`, `permiso`, `rol_permiso` |
| `20261130120100_catalogos_base.sql` | Portales CENTRO y DAI, los 5 roles iniciales, permisos de `usuarios` y su asignación |

Detalle del modelo: `docs/modelo-datos.md`.

## Decisiones tomadas

`docs/DECISIONES.md`: D-001 a D-012 (Etapa 0) y D-013 a D-020 (Etapa 1).

## Pendientes y deuda técnica

- **Etapa 2 (bloquea usar datos reales):** auditoría de solo agregado (`evento_auditoria` + trigger + rol de base sin UPDATE/DELETE, D-019), segundo factor TOTP obligatorio para Administrador y Dirección (A10; `requiere_2fa` ya está en `rol`), matriz de permisos completa con A1 y roles editables (RF-06). Hasta entonces el sistema solo debe tener datos ficticios (D-018).
- `npm audit`: 3 avisos de severidad moderada en `minimatch`/`glob` por `node-pg-migrate` (herramienta de desarrollo que solo lee nuestras migraciones; no corre en producción). Revisar al actualizar.
- TypeScript fijado en 6.0 hasta que `typescript-eslint` soporte la 7 (D-014).
- Sin tests automáticos del frontend (solo typecheck, build y recorrido manual); se evalúa sumar tests de componentes cuando haya más pantallas.
- Imagen de desarrollo: Mailpit sin versión fijada (`latest`).
- Falta: Docker Compose de producción, Caddy/HTTPS, respaldo y alerta de caída (Etapa 9).
- Respuestas de CIEP a P1 a P8 de la Fase 1 (horario del centro, duración de sesión, consultorios, umbrales de alerta, especialidades, organigrama, volumen, plataforma virtual). El seed usará valores ficticios y configurables (D-011).
- P6 (retención de historias clínicas, consentimientos, acceso del paciente a sus datos): requiere asesor legal. Marcado en `CUMPLIMIENTO.md`.
- Servidor SMTP para recuperación de contraseña en producción (en desarrollo: Mailpit).
- Destino de la copia de respaldo fuera del servidor (Etapa 9) y dominio del VPS.

## Próxima tarea concreta

Esperar el "aprobado, seguí con la etapa 2". Alcance de la Etapa 2: completar la matriz de permisos de la sección 11 (con A1) como datos, interfaz de roles editables (RF-06), auditoría de solo agregado y consulta (RF-08), acceso de emergencia sentado en la base (se usa en la Etapa 6), TOTP obligatorio (A10) y separación de usuarios de base de datos (D-019). Criterio: la matriz se cumple en el servidor y cada acceso clínico queda auditado.
