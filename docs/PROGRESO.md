# PROGRESO

**Fase activa: 1 · Núcleo y portal CENTRO CIEP** · **Etapa actual: 4 · Admisiones y lista de espera (terminada, pendiente de aprobación)**

Última actualización: 2026-12-11

## Fases y etapas

Estados: pendiente · en curso · terminada · aprobada.

### Fase 1 · Núcleo y portal CENTRO CIEP (activa)

| Etapa | Contenido | Estado |
| --- | --- | --- |
| 0 | Plan, y creación de los archivos de trabajo | aprobada (2026-11-30) |
| 1 | Base del proyecto, Docker Compose, migraciones, `/health`, login, selector de portal, usuarios | aprobada (2026-12-01) |
| 2 | Roles, permisos, auditoría y segundo factor | aprobada (2026-12-02) |
| 3 | Profesionales, pacientes, vínculos y coberturas | aprobada (2026-12-08, el usuario autorizó continuar con la 4) |
| 4 | Admisiones y lista de espera | terminada (2026-12-08; ajustes "Adjuntar otros" el 2026-12-09 y roles el 2026-12-11), pendiente de aprobación |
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
| RF-07 | Parcial | La base y el servicio están (tabla `acceso_emergencia`, motivo obligatorio, vencimiento configurable, auditado, solo lectura). El endpoint, el control "fuera del caseload" y la notificación al Profesional Líder llegan en las Etapas 6 y 7 (D-027, D-045) |
| RF-08 | Cubierto | Consulta de auditoría por usuario, paciente, acción, categoría, resultado y fecha (días de Córdoba), paginada |
| RF-10 | Cubierto | Ficha del profesional: datos personales, matrícula, especialidades, tipo (Centro, DAI o ambos), estado y contacto; vínculo opcional con un usuario |
| RF-11 | Cubierto | Disponibilidad semanal por franjas; la base impide superposiciones del mismo día |
| RF-12 | Cubierto | Licencias, vacaciones y excepciones (se anulan, no se borran). El bloqueo efectivo de la agenda llega en la Etapa 5 |
| RF-13 | Cubierto | Listar y buscar por texto, especialidad, tipo y estado |
| RF-14 | Cubierto | Caseload e historial de asignaciones en la ficha del profesional; alcance propio en servidor |
| RF-15 | Cubierto (reserva) | Sin interfaz; la modalidad de pago se agrega en la Fase 4 como tabla propia (D-035) |
| RF-20 | Cubierto | Ficha del paciente con contacto, cobertura y observaciones administrativas; listados con el mínimo dato |
| RF-21 | Cubierto | Responsable legal o tutor mediante vínculos (A2) con marcas y vigencia |
| RF-22 | Cubierto | Institución educativa como texto, lista para el portal DAI |
| RF-23, RF-24 | Cubiertos | Siete estados, transiciones validadas, historial de solo agregado, fecha, responsable y motivo obligatorio |
| RF-25 | Cubierto | Lista de espera por prioridad (1 a 5) y antigüedad; repriorización sin perder fecha |
| RF-26 | Cubierto | Registro de aceptación, firmante y responsable de carga, vigencia, archivo privado y revocación con motivo. Desde D-043 se carga como categoría "Consentimiento" de **Adjuntar otros** |
| RF-32 | Parcial (D-043) | Adjuntos del paciente: notas, PDF, imágenes, documentos de oficina, texto y audio hasta 20 MB; los clínicos con permiso `historial_clinico` y lectura auditada. El vínculo con evolutivas e informes llega en la Etapa 6 |
| RF-27 | Cubierto | Asignación individual o equipo mínimo; finalización e historial; activa el caseload |
| RN-10, RN-12, RN-22 | Cubiertas | Historial inmutable; ingreso requiere todos los tipos vigentes configurados; espera ordenada |
| RF-28 | Cubierto | Aviso de posible duplicado por documento, con confirmación |
| RF-29 | Cubierto | Archivo lógico y reactivación; nada se elimina |
| A2 | Cubierto | `vinculo_paciente` con las cuatro marcas y vigencia |
| A5 | Cubierto | Catálogo de financiadores (con "Particular") y `cobertura_paciente` con vigencia |
| RN-11 | Cubierta | El ingreso exige fecha de nacimiento y responsable legal vigente para menores; no se acepta firma propia de un menor |
| RN-15 | Parcial | Asignaciones activan el acceso propio a pacientes, admisiones y consentimientos; finalizar o cerrar la admisión lo revoca. Falta el historial completo (Etapa 6) |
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
7. Ingresar con `recepcion@ciep.example`: crea pacientes y ve a los profesionales solo con nombre, tipo y especialidades (sin matrícula ni contacto). Con `profesional@ciep.example`: ve solo pacientes asignados y edita solo su contacto en su propia ficha.
8. Con `admin@ciep.example` (pide el segundo factor): **Auditoría** → filtrar por paciente y ver quién abrió la ficha y qué se cambió, sin datos personales en el detalle.

## Resultado de los tests de la Etapa 3 (2026-12-02)

Los resultados de la Etapa 4 y de sus ajustes están en sus secciones, más abajo.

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

`docs/DECISIONES.md`: D-001 a D-012 (Etapa 0), D-013 a D-020 (Etapa 1) y D-021 a D-029 (Etapa 2; D-021 reemplaza a D-019; D-029 es del 2026-12-01 y modifica D-025 y A1) y D-030 a D-038 (Etapa 3), D-039 a D-042 (Etapa 4) D-043 (ajuste "Adjuntar otros"), D-044 (mantenimiento), D-045 (Profesional Líder y Recepción) y D-046 (respuestas para las Etapas 5 a 9).

## Pendientes y deuda técnica

- **Antes de usar datos reales:** generar una `TOTP_ENCRYPTION_KEY` y un `APP_DB_PASSWORD` propios (los de `.env.example` son solo de desarrollo), `TRUST_PROXY=1` detrás de Caddy, y completar la Etapa 9 (HTTPS, respaldo). Con la Etapa 2 cerrada el sistema ya cumple los requisitos de auditoría y segundo factor que bloqueaban el uso de datos reales (D-018), pero **sigue siendo solo para datos ficticios hasta la revisión de seguridad de la Etapa 9**.
- Adjuntos (D-043): cifrado en la aplicación (Etapa 6) y tamaño de base y respaldos con archivos de hasta 20 MB (Etapa 9).
- RF-07 completo: endpoint y control de caseload (Etapa 6) y notificación al Profesional Líder del equipo (Etapa 7).
- Caseload (RF-14, RF-27) y asignaciones: implementados en Etapa 4. Alcance `propio` en agenda e historial completo: Etapas 5 y 6.
- Disponibilidad y licencias existen pero todavía no bloquean nada: la agenda (RN-04) las usa desde la Etapa 5.
- Sin edición de un vínculo o cobertura más allá de marcas, contacto y finalizar desde la pantalla (la API acepta más cambios).
- Especialidades y financiadores del seed son ficticios y provisorios hasta que CIEP responda.
- Cadena de hashes de la auditoría: no implementada (D-022). Se revisa si CIEP o un auditor la piden.
- El enrolamiento del segundo factor se hace con la sesión de contraseña (D-024); el alta por invitación lo mitiga.
- Sin pantalla de "mi cuenta" para que cada persona vea sus sesiones o active el segundo factor por su cuenta (la API existe; el frontend solo lo ofrece cuando es obligatorio).
- TypeScript fijado en 6.0 hasta que `typescript-eslint` soporte la 7 (D-014).
- Sin tests automáticos del frontend (solo typecheck, build y recorrido manual); se evalúa sumar tests de componentes cuando haya más pantallas.
- Falta: Docker Compose de producción, Caddy/HTTPS, respaldo y alerta de caída (Etapa 9).
- Respuestas de CIEP a P1 a P8 de la Fase 1: el usuario pidió que horario, duración de sesión, consultorios, umbrales, especialidades y plazos se administren desde un módulo "Configuración" (D-046, desde la Etapa 5); las virtuales van por Google Meet. Los valores del seed siguen siendo ficticios (D-011).
- P1 (¿el Administrador ve lo clínico?): el usuario decidió que sí (D-029); falta confirmarlo con CIEP. Es editable.
- P6 (retención de historias clínicas, consentimientos, acceso del paciente a sus datos): requiere asesor legal. Marcado en `CUMPLIMIENTO.md`.
- Servidor SMTP para recuperación de contraseña en producción (en desarrollo: Mailpit).
- Destino de la copia de respaldo fuera del servidor: recomendación en D-046 (S3 compatible, cifrado con restic, bloqueo de objetos), a confirmar en la Etapa 9 con el asesor legal; dominio del VPS sin comprar.

## Próxima tarea concreta

Esperar la aprobación de la Etapa 4. No iniciar la Etapa 5 sin autorización. Próxima: agenda y turnos, sin solapamientos, recurrencias, modalidad, grupales y check-in; la evaluación de admisión será un tipo de turno (A7).

## Ajuste de la Etapa 4 · "Adjuntar otros" (2026-12-09, D-043)

- Pedido del usuario: la sección de consentimientos pasa a ser **Adjuntar otros**, global del paciente, con texto, archivos, imágenes y audio. Decisiones del usuario: Consentimiento como categoría que el ingreso sigue exigiendo (RN-12 intacta); adjuntos del paciente visibles en su ficha y en la admisión; permisos por categoría; lista amplia de tipos hasta 20 MB, siempre como descarga.
- API: `GET/POST /pacientes/:id/adjuntos`, `GET …/adjuntos/:adjuntoId/archivo`, `POST …/adjuntos/:adjuntoId/archivar`, `GET /pacientes/:id/firmantes`, `POST /pacientes/:id/consentimientos/:consentimientoId/revocar`. Se quitaron las rutas de consentimientos de `/admisiones`. Validación de extensión y firma del contenido; MIME fijado por el servidor; descarga con `attachment`, `nosniff` y CSP `sandbox`.
- Permisos: `consentimientos` → `adjuntos` (mismos roles y alcances); lo clínico con `historial_clinico` y `LECTURA_CLINICA` antes de responder. Auditoría nueva: `ADJUNTO_CREADO`, `ADJUNTO_ARCHIVADO`, `ADJUNTOS_CONSULTADOS`, `ADJUNTO_DESCARGADO`, sin texto ni nombres de archivo en el detalle.
- Migración `20261209100000_adjuntos_del_paciente.sql`: tabla `adjunto`, `consentimiento.adjunto_id` y movimiento de los archivos existentes. Probada en los dos sentidos con un consentimiento ficticio cargado. Tipos de Kysely regenerados.
- Pruebas (PostgreSQL 16 local): API **214/214** (8 nuevas en `adjuntos.test.ts`; las de admisiones y la matriz se adaptaron a la ruta y al recurso nuevos), shared **11/11**. Lint y typecheck sin errores. Recorrido en el navegador (Chromium, sin Docker): Coordinación carga una nota con archivo y un consentimiento firmado por la madre de un menor, y lo descarga; la admisión muestra la misma sección; Recepción solo ofrece Administrativo y Consentimiento y no ve "Archivar".
- Pendiente: cifrado de los archivos en la aplicación (Etapa 6) y revisión del tamaño de la base y los respaldos con archivos de hasta 20 MB (Etapa 9). Para revocar o archivar se usa un cuadro del navegador para el motivo, como antes.

## Mantenimiento de pendientes (2026-12-09, D-044)

- A1 del prompt maestro y la matriz de la sección 11 de `fase-1-centro.md` actualizados según D-029 (el Administrador tiene todo) y D-043 (fila "Adjuntos" en lugar de "Consentimientos"); la matriz del documento coincide con la que siembran las migraciones (test `matriz-permisos`).
- `node-pg-migrate` 9.0.0 → 9.0.1: `npm audit` sin avisos. Mailpit fijado en `axllent/mailpit:v1.34.1`.
- Validación en PostgreSQL 16 (local, no Compose): migraciones desde cero, ida y vuelta de la última, API **214/214** y shared **11/11**; lint, typecheck y `format:check` global sin errores.

## Ajuste de roles · Profesional Líder y Recepción (2026-12-11, D-045)

- Pedido del usuario: sin rol Coordinación; sus tareas pasan al **Profesional Líder**, limitado a su equipo y con lo clínico de ese equipo; "Administrativo" se muestra como **Recepción**; todos los roles archivan pacientes (dentro de su alcance) y cargan adjuntos administrativos; el Profesional ve solo datos básicos de los demás profesionales.
- Migración `20261211100000_roles_profesional_lider_y_recepcion.sql`: `integrante_equipo.es_lider` (un líder por equipo), rol `COORDINACION` → `PROFESIONAL_LIDER` (mismo id) y matriz nueva de Dirección, Líder, Recepción y Profesional. La bajada restaura la matriz anterior exacta.
- API: el alcance `propio` del Líder suma los pacientes y las fichas de los integrantes de los equipos que lidera; edita por completo la ficha de un integrante salvo el vínculo con el usuario; su propia ficha, solo contacto. `POST /admisiones/equipos` acepta `liderId` (tiene que ser integrante). La ficha del profesional devuelve `edicion` (`TOTAL`, `CONTACTO` o nada) y la pantalla la respeta.
- Web: selector "Líder del equipo" al crear un equipo; la ficha del profesional habilita campos según `edicion`.
- Seed: `lider@ciep.example` (Lucía Líder) con ficha de profesional y el "Equipo infanto-juvenil (ficticio)" con Pablo y Facundo. `coordinacion@` deja de existir en bases nuevas.
- Pruebas (PostgreSQL 16 local): API **220/220** (6 nuevas en `profesional-lider.test.ts`; se adaptaron matriz, pacientes, roles, coberturas y adjuntos), shared **11/11**. Lint, typecheck y `format:check` sin errores. Seed idempotente probado dos veces.

## Cierre de la Etapa 4 (2026-12-08)

- Admisiones: consulta inicial → evaluación / espera → ingreso → alta, baja o derivación; bajas y derivaciones también desde consulta/evaluación/espera. Estados terminales no se reabren: se crea otra admisión conservando la anterior. Solo una admisión abierta por paciente.
- Ingreso: fecha de nacimiento conocida, responsable legal vigente si es menor, todos los consentimientos requeridos vigentes, profesional activo y plan inicial. El plan se registra con `plan_terapeutico.crear`, no con el permiso administrativo de admisión. Recepción y Coordinación no ganan permisos clínicos nuevos. Un profesional asignado puede cargar el plan propio; el Administrador también.
- Asignaciones por profesional o equipo: la composición inicial se copia a asignaciones trazables; finalización y cierre de admisión cortan el acceso propio. La administración completa de equipos sigue en Etapa 8.
- Adjuntos privados en PostgreSQL, sin rutas públicas: límite 5 MB, validación de tipo/firma, descarga autenticada, auditada y sin caché. El cifrado de adjuntos en la aplicación sigue pendiente para la Etapa 6; solo datos ficticios hasta la revisión de Etapa 9.
- Tipos requeridos: `configuracion.admision_consentimientos_requeridos`, lista JSON no vacía; valor provisorio `["TRATAMIENTO"]`, a validar con CIEP. Un tipo cualquiera no sustituye un consentimiento requerido. No se afirma validez legal de una firma.
- Migraciones: `20261208100000_admisiones.sql`, `20261208100100_equipos_de_asignacion.sql`, `20261208100200_consentimientos_requeridos.sql`. Tipos Kysely regenerados desde PostgreSQL real. Sin variables de entorno nuevas.
- Pruebas: suite completa API **206/206**, shared **11/11**, incluidas las 192 pruebas previas de API y 14 nuevas; las 14 de admisiones también se repitieron tras el ajuste final de la consulta del responsable. Lint, typecheck y build aprobados. Formato de todos los archivos modificados aprobado; `format:check` global informa problemas en archivos ajenos a la etapa (incluidos finales de línea Windows), sin reformatear todo el repositorio. Validación realizada en PostgreSQL 19 temporal local (no había Docker); PostgreSQL 16 de Compose queda por verificar en ese entorno (el 2026-12-09 se verificó en PostgreSQL 16 local, D-044).
- Navegador: ingreso como Coordinación, listado de admisiones ficticias, ficha de espera, cambio de prioridad y asignación de profesional, con confirmación visible. El ciclo de ingreso con consentimiento y plan, equipos y controles de acceso se cubre por integración; no se recorrió entero a mano.
- Límites: listados nuevos hasta 200 registros y selector de profesionales hasta 100; paginación/búsqueda ampliada pendiente para volúmenes mayores. La composición editable e historial de integrantes llegan en Etapa 8; el plan inicial es de solo alta/lectura, su evolución y versionado se integran en Etapa 6.

### Cómo probar la Etapa 4

1. Con el entorno habitual configurado: `npm run db:migrate`, `npm run db:rol-app`, `npm run db:seed`; reiniciar API/web si estaban levantadas.
2. Recepción o el Profesional Líder (`lider@`) → CENTRO → **Admisiones**: el seed agrega Lucas en consulta y Sofía en espera; también se puede buscar otro paciente y registrar una consulta con motivo.
3. Abrir una admisión, pasar a evaluación o espera, cambiar prioridad y asignar profesional; opcionalmente crear y asignar un equipo mínimo.
4. En **Adjuntar otros** (en la admisión o en la ficha del paciente) → **Adjuntar** → categoría **Consentimiento**, tipo **Tratamiento**, paciente adulto o responsable legal, fecha y archivo firmado ficticio. También se pueden cargar notas y archivos administrativos o clínicos (D-043).
5. El profesional asignado carga su plan inicial desde la misma admisión (o el Administrador). Recepción no puede leer ni crear el plan.
6. Recepción o el Líder completan el ingreso; si falta algún requisito el servidor explica cuál. Probar alta/baja/derivación con motivo, consultar historial y comprobar que el profesional pierde el acceso cuando termina la asignación.
7. Profesionales → ficha → **Pacientes asignados e historial**. El seed no crea consentimientos ni firmas ficticias que puedan confundirse con aceptaciones reales.
