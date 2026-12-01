# PROGRESO

**Fase activa: 1 · Núcleo y portal CENTRO CIEP** · **Etapa actual: 3 · Profesionales, pacientes, vínculos y coberturas (terminada, a la espera de aprobación)**

Última actualización: 2026-12-02

## Fases y etapas

Estados: pendiente · en curso · terminada · aprobada.

### Fase 1 · Núcleo y portal CENTRO CIEP (activa)

| Etapa | Contenido | Estado |
| --- | --- | --- |
| 0 | Plan, y creación de los archivos de trabajo | aprobada (2026-11-30) |
| 1 | Base del proyecto, Docker Compose, migraciones, `/health`, login, selector de portal, usuarios | aprobada (2026-12-01) |
| 2 | Roles, permisos, auditoría y segundo factor | aprobada (2026-12-02) |
| 3 | Profesionales, pacientes, vínculos y coberturas | **terminada** (2026-12-02), a la espera de "aprobado, seguí con la etapa 4" |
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
| RF-02 | Cubierto | Bloqueo temporal tras 5 intentos fallidos (15 min, configurable); cuentan también los fallos del segundo factor |
| RF-03 | Cubierto | Selector con los portales habilitados del usuario |
| RF-04 | Cubierto | DAI figura como "Próximamente" (`portal.disponible = false`); el servidor responde `PORTAL_NO_DISPONIBLE` |
| RF-05 | Cubierto | Crear, editar y desactivar usuarios con acceso y rol por portal; invitación por correo; reenviar invitación; reactivar; reiniciar el segundo factor |
| RF-06 | Cubierto | Roles editables (crear, editar, archivar) con matriz recurso × acción × alcance; la matriz de la sección 11 está sembrada como datos |
| RF-07 | Parcial | La base y el servicio están (tabla `acceso_emergencia`, motivo obligatorio, vencimiento configurable, auditado, solo lectura). El endpoint, el control "fuera del caseload" y la notificación a Coordinación llegan en las Etapas 6 y 7 (D-027) |
| RF-08 | Cubierto | Consulta de auditoría por usuario, paciente, acción, categoría, resultado y fecha (días de Córdoba), paginada |
| RF-10 | Cubierto | Ficha del profesional: datos personales, matrícula, especialidades, tipo (Centro, DAI o ambos), estado y contacto; vínculo opcional con un usuario |
| RF-11 | Cubierto | Disponibilidad semanal por franjas; la base impide superposiciones del mismo día |
| RF-12 | Cubierto | Licencias, vacaciones y excepciones (se anulan, no se borran). El bloqueo efectivo de la agenda llega en la Etapa 5 |
| RF-13 | Cubierto | Listar y buscar por texto, especialidad, tipo y estado |
| RF-14 | **No** | El caseload necesita las asignaciones (RF-27): Etapa 4 (D-032) |
| RF-15 | Cubierto (reserva) | Sin interfaz; la modalidad de pago se agrega en la Fase 4 como tabla propia (D-035) |
| RF-20 | Cubierto | Ficha del paciente con contacto, cobertura y observaciones administrativas; listados con el mínimo dato |
| RF-21 | Cubierto | Responsable legal o tutor mediante vínculos (A2) con marcas y vigencia |
| RF-22 | Cubierto | Institución educativa como texto, lista para el portal DAI |
| RF-28 | Cubierto | Aviso de posible duplicado por documento, con confirmación |
| RF-29 | Cubierto | Archivo lógico y reactivación; nada se elimina |
| A2 | Cubierto | `vinculo_paciente` con las cuatro marcas y vigencia |
| A5 | Cubierto | Catálogo de financiadores (con "Particular") y `cobertura_paciente` con vigencia |
| RN-11 | Parcial | La ficha informa `esMenor` y `tieneResponsableLegalVigente`; la exigencia para el ingreso la aplica la Etapa 4 |
| RN-15 | Parcial | El alcance `propio` se aplica a pacientes y a la edición de contacto del profesional. El caseload llega en la Etapa 4 (hasta entonces el Profesional no ve pacientes: falla cerrado). Falta el historial (Etapa 6) |
| RN-16 | Cubierta | Administrativo/Recepción sin permisos clínicos por defecto (test de la matriz) |
| RN-17 | Cubierta (mecanismo) | Dirección con lectura clínica; `auditarLecturaClinica` registra antes de responder y falla si no puede registrar. Se monta en los endpoints clínicos de la Etapa 6 |
| RN-21 | Cubierta | Sin rol en un portal no se ingresa a él (`PORTAL_NO_HABILITADO`), validado en el servidor |
| RNF-01 | Parcial | argon2id para contraseñas; HTTPS se configura en la Etapa 9 |
| RNF-02 | Cubierto | Sesión en servidor, vence a los 30 min sin actividad (y 12 h absolutas); cierre remoto propio y por Administrador |
| RNF-03 | Parcial | CSRF, Origin, cabeceras (helmet), consultas parametrizadas, validación zod, límite de intentos, accesos denegados auditados. Revisión OWASP completa antes de cada entrega |
| RNF-04 | Parcial | El `detalle` de la auditoría y los logs no llevan datos personales ni clínicos (con test). Falta aplicarlo a lo clínico en las Etapas 3 a 6 |
| RNF-05 | Cubierto (lo existente) | Auditoría de solo agregado: trigger y permisos de base. Registra accesos, cambios de usuarios y roles, segundo factor, denegaciones y consultas a la auditoría. Exportaciones y lecturas clínicas se suman con sus módulos |
| RNF-11 | Parcial | UTC en la base, `America/Argentina/Cordoba` en pantalla (`@ciep/shared/fechas`) |
| A1 | Cubierto, con cambio | Dirección con lectura clínica; configurable desde la interfaz. Por decisión del usuario (2026-12-01, D-029) el **Administrador tiene todos los permisos, también los clínicos**, en lugar del valor por defecto original |
| A10 | Cubierto | TOTP obligatorio para Administrador y Dirección, con códigos de respaldo y reinicio por un administrador |
| A11 | Parcial | `/health` (API y base) y logs sin datos personales. Falta la alerta documentada (Etapa 9) |

## Cómo probarlo

```bash
cp .env.example .env     # una vez (si ya tenés .env, copiá las variables nuevas de .env.example)
npm install              # una vez
npm run up               # levanta todo; en otra terminal: npm run db:seed
```

Si una pantalla o ruta nueva no aparece, reiniciá los contenedores de desarrollo: `docker compose restart api web` (D-038).

Recorrido corto (usuarios y datos ficticios; contraseña = `SEED_PASSWORD` del `.env`):

1. Ingresar con `coordinacion@ciep.example` → CENTRO. El menú muestra **Pacientes**, **Profesionales** y **Financiadores**.
2. **Pacientes**: 4 pacientes ficticios; el listado solo muestra nombre y documento. Buscar por apellido o por `90100001` (con o sin puntos). Abrir la ficha de **Lucas Ficticio**: datos, madre como responsable legal y de pago, y cobertura vigente.
3. **Nuevo paciente** con el documento `90.100.001`: avisa del posible duplicado con el botón "Es otra persona, crear igual".
4. En la ficha de Lucas: **Agregar vínculo** (persona nueva o ya cargada, con marcas), **Finalizar** un vínculo, **Agregar cobertura** (no deja superponer dos del mismo financiador) y **Archivar** (motivo opcional; en el listado aparece con "Ver archivados").
5. **Profesionales**: filtrar por especialidad o tipo; abrir la ficha de **Marta Psicopedagoga**: editar disponibilidad semanal, registrar y anular una licencia, archivar y reactivar. El botón **Especialidades** administra el catálogo.
6. **Financiadores**: crear, editar y desactivar; "Particular" es del sistema.
7. Ingresar con `recepcion@ciep.example`: crea pacientes y ve a los profesionales solo con nombre, tipo y especialidades (sin matrícula ni contacto). Con `profesional@ciep.example`: no ve ningún paciente (hasta la Etapa 4) y edita solo su contacto en su propia ficha.
8. Con `admin@ciep.example` (pide el segundo factor): **Auditoría** → filtrar por paciente y ver quién abrió la ficha y qué se cambió, sin datos personales en el detalle.

## Resultado de los tests (2026-12-02)

- `npm test`: **API 192 de 192** (integración contra PostgreSQL real con el usuario de base de la aplicación; sumó 65: profesionales, disponibilidad, licencias, pacientes, duplicados, listados mínimos, archivo, alcance propio, vínculos, financiadores y coberturas) y **shared 11 de 11** (esquemas de persona, documento y franjas).
- Los tests de las Etapas 1 y 2 (127) siguen pasando. Un test detectó y se corrigió un error real: al editar un vínculo, las marcas omitidas se reseteaban a falso por un valor por defecto del esquema.
- `npm run lint`, `npm run typecheck` y `npm run build`: sin errores. `npm run format:check`: solo falla `README.md` desde antes de esta etapa (se formateó al actualizarlo).
- Recorrido manual en el navegador (Chrome, contra Docker): lista de pacientes, ficha con vínculos y cobertura, aviso de duplicado al crear un paciente, lista de profesionales y editor de disponibilidad semanal. Verificado. No se recorrieron a mano las pantallas de financiadores, licencias, el diálogo de vínculos ni el de cobertura (los cubren los tests de la API).

## Migraciones nuevas

| Archivo | Contenido |
| --- | --- |
| `20261201100000_auditoria_y_roles_de_base.sql` | Rol de grupo `ciep_app` y permisos por defecto; `evento_auditoria` con trigger de solo agregado e índices |
| `20261201100100_segundo_factor_y_emergencia.sql` | `usuario_totp`, `codigo_respaldo_2fa`, `sesion.segundo_factor_en` e `intentos_2fa`, `configuracion`, `acceso_emergencia` (solo agregado) |
| `20261201100200_matriz_de_permisos.sql` | 51 permisos y la matriz completa por rol; `rol.activo`; código de rol con dígitos; nombre de rol único |
| `20261201120000_administrador_todos_los_permisos.sql` | El Administrador recibe todos los permisos con alcance "todos" (D-029) |
| `20261202100000_personas_profesionales_pacientes.sql` | `persona`, `especialidad`, `profesional`, `profesional_especialidad`, `disponibilidad`, `licencia`, `paciente`, `financiador` (con "Particular"), `cobertura_paciente` y `vinculo_paciente`, con `EXCLUDE` contra superposiciones |
| `20261202100100_permisos_financiadores.sql` | Recurso `financiadores` en la matriz |

Cambios de entorno: `DATABASE_URL` pasa a ser el usuario `ciep_api` de la aplicación; `MIGRATION_DATABASE_URL` es el dueño (migraciones, seed, tipos). Variables nuevas: `APP_DB_USER`, `APP_DB_PASSWORD`, `TOTP_ENCRYPTION_KEY`, `TOTP_ISSUER`. Comando nuevo: `npm run db:rol-app`. Detalle del modelo: `docs/modelo-datos.md`.

## Decisiones tomadas

`docs/DECISIONES.md`: D-001 a D-012 (Etapa 0), D-013 a D-020 (Etapa 1) y D-021 a D-029 (Etapa 2; D-021 reemplaza a D-019; D-029 es del 2026-12-01 y modifica D-025 y A1) y D-030 a D-038 (Etapa 3).

## Pendientes y deuda técnica

- **Antes de usar datos reales:** generar una `TOTP_ENCRYPTION_KEY` y un `APP_DB_PASSWORD` propios (los de `.env.example` son solo de desarrollo), `TRUST_PROXY=1` detrás de Caddy, y completar la Etapa 9 (HTTPS, respaldo). Con la Etapa 2 cerrada el sistema ya cumple los requisitos de auditoría y segundo factor que bloqueaban el uso de datos reales (D-018), pero **sigue siendo solo para datos ficticios hasta la revisión de seguridad de la Etapa 9**.
- RF-07 completo: endpoint y control de caseload (Etapa 6) y notificación a Coordinación (Etapa 7).
- Caseload (RF-14, RF-27) y asignaciones: Etapa 4. Mientras tanto el Profesional no ve pacientes. Alcance `propio` en agenda e historial: Etapas 5 y 6.
- Disponibilidad y licencias existen pero todavía no bloquean nada: la agenda (RN-04) las usa desde la Etapa 5.
- Sin edición de un vínculo o cobertura más allá de marcas, contacto y finalizar desde la pantalla (la API acepta más cambios).
- Especialidades y financiadores del seed son ficticios y provisorios hasta que CIEP responda.
- Actualizar A1 en `PROMPT_CIEP_MAESTRO.md` y la sección 11 de `fase-1-centro.md` según D-029 (el Administrador tiene todo).
- Cadena de hashes de la auditoría: no implementada (D-022). Se revisa si CIEP o un auditor la piden.
- El enrolamiento del segundo factor se hace con la sesión de contraseña (D-024); el alta por invitación lo mitiga.
- Sin pantalla de "mi cuenta" para que cada persona vea sus sesiones o active el segundo factor por su cuenta (la API existe; el frontend solo lo ofrece cuando es obligatorio).
- `npm audit`: 3 avisos de severidad moderada en `minimatch`/`glob` por `node-pg-migrate` (herramienta de desarrollo; no corre en producción). Revisar al actualizar.
- TypeScript fijado en 6.0 hasta que `typescript-eslint` soporte la 7 (D-014).
- Sin tests automáticos del frontend (solo typecheck, build y recorrido manual); se evalúa sumar tests de componentes cuando haya más pantallas.
- Imagen de desarrollo: Mailpit sin versión fijada (`latest`).
- Falta: Docker Compose de producción, Caddy/HTTPS, respaldo y alerta de caída (Etapa 9).
- Respuestas de CIEP a P1 a P8 de la Fase 1 (horario del centro, duración de sesión, consultorios, umbrales de alerta, especialidades, organigrama, volumen, plataforma virtual). El seed usa valores ficticios y configurables (D-011). La duración del acceso de emergencia (120 min) también es provisoria.
- P1 (¿el Administrador ve lo clínico?): el usuario decidió que sí (D-029); falta confirmarlo con CIEP. Es editable.
- P6 (retención de historias clínicas, consentimientos, acceso del paciente a sus datos): requiere asesor legal. Marcado en `CUMPLIMIENTO.md`.
- Servidor SMTP para recuperación de contraseña en producción (en desarrollo: Mailpit).
- Destino de la copia de respaldo fuera del servidor (Etapa 9) y dominio del VPS.

## Próxima tarea concreta

Esperar el "aprobado, seguí con la etapa 4". Alcance de la Etapa 4: admisiones por estados con fecha, responsable y motivo (RF-23, RF-24, RN-10), lista de espera ordenada (RF-25, RN-22), consentimientos (RF-26, RN-12), asignación de profesional o equipo y caseload (RF-27, RF-14) —que además activa el alcance "propio" de pacientes (D-032)— y la exigencia de responsable legal para menores (RN-11). Criterio: una admisión recorre todos sus estados con motivo y responsable.
