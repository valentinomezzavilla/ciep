# DECISIONES

Cada decisión lleva fecha, motivo y alternativas descartadas. Si una decisión cambia, no se borra: se agrega una nueva que la reemplaza y se indica cuál.

## Etapa 0 · Fase 1 (2026-11-30)

### D-001 · TypeScript en todo el proyecto
- **Decisión:** TypeScript en API, web y `packages/shared`.
- **Motivo:** los contratos zod se comparten entre servidor y cliente sin duplicarlos; el modelo (vínculos, estados, permisos) es grande y un error de tipo en una regla de negocio con datos de salud sale caro. El prompt exige mantener la elección en todas las fases.
- **Descartado:** JavaScript puro (menos red de seguridad en reglas críticas).

### D-002 · Kysely + migraciones SQL a mano, sin ORM
- **Decisión:** Kysely como query builder tipado, node-pg-migrate con SQL escrito a mano y kysely-codegen para los tipos.
- **Motivo:** el diseño depende de rasgos de PostgreSQL que un ORM maneja mal: `EXCLUDE USING gist` con `tstzrange` (RN-01, RN-02, RN-03), triggers que vuelven la auditoría de solo agregado, índices parciales para vigencias y, en la Fase 4, `NUMERIC(14,2)` sin pasar por coma flotante. Con SQL propio las migraciones se revisan y son aditivas por construcción. Las consultas quedan parametrizadas.
- **Descartado:** Prisma (no expresa EXCLUDE ni triggers sin SQL crudo; genera deriva entre esquema y migraciones). Drizzle (válido, pero su generación automática de migraciones compite con las escritas a mano).

### D-003 · Sesiones en servidor, no JWT
- **Decisión:** tabla `sesion`, cookie httpOnly + Secure + SameSite=Lax, token CSRF por cabecera, expiración a los 30 minutos de inactividad.
- **Motivo:** el cierre remoto de sesión (RNF-02) y la revocación inmediata son simples con sesiones y incómodos con JWT. Contradicción con `fase-1-centro.md` (admite JWT): manda el prompt.
- **Descartado:** JWT con renovación.

### D-004 · Proxy inverso: Caddy
- **Decisión:** Caddy con HTTPS automático.
- **Motivo:** configuración mínima y certificados sin mantenimiento en un VPS único.
- **Descartado:** Nginx + certbot, Traefik (más piezas para el mismo resultado).

### D-005 · Adjuntos cifrados a nivel de aplicación en volumen local
- **Decisión:** los adjuntos se guardan en un volumen del VPS, cifrados con AES-256-GCM desde la aplicación, detrás de una interfaz (`core/files`). Incluidos en el respaldo.
- **Motivo:** evita inflar la base y permite control de acceso por archivo (sección 9.2 de la doc) sin sumar un servicio. La interfaz permite pasar a almacenamiento tipo S3 sin tocar el dominio.
- **Descartado:** guardar los archivos en la base; servicio S3 desde el inicio (costo y complejidad sin necesidad hoy).
- **Estado:** confirmado con el plan aprobado; es difícil de revertir con datos cargados, por eso se decide ahora.

### D-006 · `notificacion` es la outbox (A3 y A4)
- **Decisión:** una sola tabla `notificacion` con destinatario `usuario_id` o `contacto_externo` (CHECK: exactamente uno), canal, tipo, estado, intentos y clave de idempotencia única. Se inserta en la misma transacción que el hecho que la origina.
- **Motivo:** la Fase 3 amplía esta misma tabla (n8n la consume por la API) sin migración destructiva. En la Fase 1 solo se usa el canal `APP`.
- **Descartado:** tabla de outbox separada de las notificaciones (duplica estados y complica la idempotencia).

### D-007 · Un solo vínculo persona–paciente (A2)
- **Decisión:** `vinculo_paciente` con `tipo_vinculo`, `es_responsable_legal`, `es_responsable_pago`, `accede_portal`, `recibe_avisos`, `desde` y `hasta`. Reemplaza al `responsable_legal` de la documentación.
- **Motivo:** lo usan las Fases 1, 3 y 4; evita tres tablas para lo mismo.

### D-008 · Solapamientos garantizados por la base
- **Decisión:** `EXCLUDE USING gist` sobre `tstzrange` para profesional, consultorio y paciente, ignorando turnos cancelados. Todo turno tiene al menos un `turno_participante`, y la restricción del paciente va sobre `turno_participante`.
- **Motivo:** una carrera entre dos usuarios no puede dejar dos turnos superpuestos; no alcanza con validar en código. En un turno grupal hay un solo turno en el consultorio, por lo que se cumple la excepción de RN-02 sin lógica extra.
- **Requiere:** extensión `btree_gist`.

### D-009 · Permisos como dato, con alcance
- **Decisión:** `permiso` (recurso, acción), `rol_permiso` con `alcance` (`todos`, `propio`, `ninguno`). La matriz de la sección 11 de `fase-1-centro.md`, con el ajuste A1, es el **seed**, no código. El alcance `propio` se resuelve en SQL por el vínculo con el paciente (asignación vigente, equipo o acceso de emergencia).
- **Motivo:** A1 exige que todo sea configurable por rol desde la interfaz.
- **Descartado:** reglas de permiso fijas en el código.

### D-010 · Auditoría inmutable con cadena de hashes opcional
- **Decisión:** `evento_auditoria` con trigger BEFORE UPDATE/DELETE que lanza error y sin permisos de UPDATE/DELETE para el rol de la aplicación. Las lecturas clínicas se auditan antes de responder; si el registro falla, la lectura falla. Se evalúa agregar un hash encadenado por evento para detectar manipulación (bajo costo; se decide en la Etapa 2).
- **Motivo:** RNF-05 y AD-05.

### D-011 · Parámetros de negocio provisorios y configurables
- **Decisión:** mientras CIEP no responda P1 a P5 y P8, el seed usa valores ficticios: horario de atención 8 a 20 h, sesión de 45 minutos, 3 consultorios, regla de alerta de 3 faltas consecutivas, plazo de edición de evolutiva de 48 horas, acceso de emergencia de 2 horas. Todo se cambia desde la interfaz (`configuracion`, `horario_centro`, `regla_alerta`).
- **Motivo:** no frena el desarrollo y no queda ningún valor fijo en el código.
- **Seguimiento:** `docs/PROGRESO.md`, pendientes.

### D-012 · Repositorio y despliegue de desarrollo
- **Decisión:** repositorio privado `valentinomezzavilla/ciep` en GitHub, rama `main`. Monorepo con npm workspaces. En desarrollo, el correo sale a Mailpit.
- **Motivo:** un solo lockfile y un solo comando para levantar todo. Los commits cumplen A.1.7.
