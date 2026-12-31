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

## Etapa 1 · Fase 1 (2026-11-30)

### D-013 · Permisos mínimos ya como dato en la Etapa 1
- **Decisión:** las tablas `permiso` y `rol_permiso` se crean en la Etapa 1, sembradas solo con el recurso `usuarios` (matriz sección 11: Administrador V C E A, Dirección V). La ausencia de fila significa "sin acceso"; `alcance` admite `todos` o `propio` (se descarta `ninguno` como valor).
- **Motivo:** la gestión de usuarios (RF-05) necesita un control de permisos desde el primer día; así no hay un chequeo de rol fijo en el código que luego haya que reemplazar. La Etapa 2 completa la matriz, la interfaz de roles y el alcance `propio`.
- **Descartado:** comparar el código del rol en el middleware (provisorio y difícil de quitar).

### D-014 · TypeScript 6.0 fijado (no 7)
- **Decisión:** `typescript ~6.0.3` en todo el monorepo.
- **Motivo:** `typescript-eslint` aún declara compatibilidad con TypeScript menor que 6.1; con la versión 7 `npm install` falla por dependencias entre paquetes.
- **Seguimiento:** subir a 7 cuando `typescript-eslint` lo soporte.

### D-015 · Alta de usuarios por invitación, sin contraseña inicial
- **Decisión:** el administrador no define contraseñas. Al crear un usuario queda `PENDIENTE` sin `password_hash` y recibe por correo un enlace de un solo uso (72 h) para definirla; al usarlo pasa a `ACTIVO`. Las recuperaciones usan el mismo mecanismo con 60 min. Los tokens se guardan con hash SHA-256 y un token nuevo invalida los anteriores.
- **Motivo:** nadie, ni el administrador, conoce la contraseña de otra persona; no hay contraseñas temporales circulando.
- **Descartado:** contraseña temporal generada por el administrador.

### D-016 · Inicio de sesión sin pistas y bloqueo temporal
- **Decisión:** correo inexistente, contraseña errónea, cuenta inactiva, pendiente o bloqueada dan **la misma respuesta** (401, mismo mensaje) y tardan lo mismo (verificación contra un hash ficticio). 5 intentos fallidos bloquean 15 minutos (configurable por variables de entorno); al vencer el bloqueo se reinician los intentos. Recuperación de contraseña siempre responde 204. Límite por IP: 10 intentos por minuto en login.
- **Motivo:** evitar la enumeración de cuentas (OWASP). El costo es que el usuario bloqueado no ve un aviso específico; el mensaje le sugiere recuperar la contraseña o hablar con un administrador.

### D-017 · Mismo origen, CSRF por cabecera y validación de Origin
- **Decisión:** el navegador solo habla con el origen del frontend (en desarrollo Vite reenvía `/api`; en producción lo hará Caddy). Cookie `ciep_sid` httpOnly, SameSite=Lax y Secure en producción. Toda petición que modifica datos exige `X-CSRF-Token` (ligado a la sesión) y, si el navegador envía `Origin`, debe ser `APP_URL`.
- **Motivo:** defensa en profundidad contra CSRF sin abrir CORS.
- **Sesión:** vence a los 30 min sin actividad y a las 12 h como máximo absoluto; la renovación se escribe como mucho cada 30 s.

### D-018 · Auditoría y segundo factor quedan para la Etapa 2
- **Decisión:** en la Etapa 1 todavía no existen `evento_auditoria` ni el TOTP. Los roles Administrador y Dirección ya tienen `requiere_2fa = true`, pero **no se hace cumplir hasta la Etapa 2**. Mientras tanto la base solo tiene usuarios ficticios y ningún dato clínico ni personal real.
- **Riesgo aceptado y acotado:** no usar el entorno con datos reales hasta cerrar la Etapa 2.

### D-019 · Un solo usuario de base de datos en la Etapa 1
- **Decisión:** API y migraciones usan el mismo usuario de PostgreSQL. La separación (rol de migraciones con todos los permisos y rol de la aplicación sin UPDATE/DELETE en la auditoría) se hace en la Etapa 2 junto con la tabla de auditoría.
- **Motivo:** la restricción solo tiene sentido cuando existe la tabla a proteger.

### D-020 · Entorno de desarrollo y pruebas
- **Decisión:** `docker compose up` levanta base, base de pruebas (en memoria, puerto 5433), Mailpit, migraciones, API y web. Los tests de integración corren desde la máquina del desarrollador contra la base de pruebas, aplican las migraciones al iniciar y limpian solo los usuarios entre tests (los catálogos de portales, roles y permisos son parte de las migraciones).
- **Motivo:** tests sobre PostgreSQL real (las restricciones del diseño viven en la base) sin tocar los datos de desarrollo.

## Etapa 2 · Fase 1 (2026-12-01)

### D-021 · Dos usuarios de base de datos (reemplaza a D-019)
- **Decisión:** las migraciones, el seed y los tipos usan el usuario dueño (`MIGRATION_DATABASE_URL`); la API usa `ciep_api` (`DATABASE_URL`), miembro del rol de grupo `ciep_app` que crean las migraciones. `ciep_app` tiene SELECT/INSERT/UPDATE/DELETE sobre las tablas, pero **solo SELECT/INSERT** sobre `evento_auditoria` y `acceso_emergencia`, no ve `pgmigrations` y no puede cambiar el esquema. Las tablas nuevas heredan los permisos por `ALTER DEFAULT PRIVILEGES`; las de solo agregado los revocan en su migración. El login `ciep_api` lo crea `npm run db:rol-app` (idempotente) con `APP_DB_PASSWORD`: ninguna contraseña vive en una migración.
- **Motivo:** AD-05. Además del trigger (que frena incluso al dueño), la aplicación ni siquiera tiene el permiso. Un fallo de la API no puede reescribir la auditoría.
- **Costo:** quien migra tiene que correr también `db:rol-app` (el `migrate` de Compose ya lo hace). Los tests usan dos conexiones: la del dueño para preparar datos y la de la aplicación para la API.
- **Descartado:** un solo usuario con REVOKE (el dueño siempre conserva los permisos); contraseña fija en la migración (secreto en el repo).

### D-022 · Auditoría: forma, transacción y sin cadena de hashes
- **Decisión:** `evento_auditoria` guarda usuario, acción (catálogo cerrado en `@ciep/shared`), categoría, resultado (OK, FALLIDO, DENEGADO), portal, recurso, paciente, IP y un `detalle` jsonb de hasta 4 KB. `usuario_id` y `paciente_id` son referencias lógicas **sin clave foránea**, para que el registro sobreviva a cualquier cambio en esas tablas. `auditar()` recibe la conexión o la transacción: los cambios se registran en la misma transacción del hecho, así que no queda un cambio sin registro ni un registro de algo que no pasó. El `detalle` lleva solo identificadores y **nombres** de campos (nunca el valor de un correo, nombre o contenido clínico); el correo tipeado en un login fallido no se guarda. Los intentos fuera de permiso (`PERMISO_DENEGADO`) y las consultas a la propia auditoría también se registran.
- **Cadena de hashes (pendiente de D-010):** **no se implementa.** Obligaría a serializar todas las transacciones que auditan (bloqueo global) a cambio de detectar manipulación por parte de un superusuario de la base, que ya está fuera del modelo de amenaza que cubren el trigger y los permisos. Se revisa si CIEP o un auditor externo lo pide; se agregaría una columna `hash` sin romper nada.
- **Descartado:** clave foránea a `usuario` (impide la limpieza en tests y ata la auditoría a otra tabla); registrar el correo en los intentos fallidos.

### D-023 · Lectura clínica: auditar antes de responder
- **Decisión:** `auditarLecturaClinica` (en `core/audit`) es un middleware que escribe `LECTURA_CLINICA` con usuario, paciente e IP **antes** de que corra el controlador; si el registro falla, la petición falla con 500 y no se entrega contenido. Los endpoints clínicos de la Etapa 6 en adelante lo montan después de `exigirPermiso`. Tiene test con una ruta de prueba y con la base de auditoría caída.
- **Motivo:** RN-17 y D-010.

### D-024 · Segundo factor TOTP (A10)
- **Decisión:** se exige si algún rol activo del usuario tiene `requiere_2fa` o si el usuario ya lo activó. Tras la contraseña la sesión nace **a medias** (`sesion.segundo_factor_en` nulo): `autenticar` responde 403 `SEGUNDO_FACTOR_REQUERIDO` en todo salvo `/auth/me`, `/auth/logout` y `/auth/2fa/*`, y no se revelan portales ni permisos. El secreto se cifra con AES-256-GCM (`TOTP_ENCRYPTION_KEY`, 32 bytes, fuera de la base). Ventana de ±1 paso (30 s); cada código sirve una vez (`usuario_totp.ultimo_paso`, comparado en la base: dos pedidos simultáneos no pasan). 10 códigos de respaldo de un solo uso, solo con hash, que se muestran una vez. Los fallos suman al mismo contador de bloqueo que la contraseña (5 fallos = 15 min y se cortan las sesiones). Reinicio por un administrador (`usuarios.editar`, no sobre uno mismo): borra secreto y códigos y corta sesiones. Al dar un rol que exige el segundo factor a alguien que no lo tiene activado, o al marcar un rol como exigente, se cortan las sesiones abiertas para que lo active al volver a entrar.
- **Riesgo aceptado:** el primer enrolamiento se hace con la sesión abierta con contraseña (no hay otro canal). Mitiga que el alta es por invitación por correo: la primera contraseña la define la persona.
- **Descartado:** SMS/correo como segundo factor (menos seguro); códigos de respaldo en claro.

### D-025 · Roles editables: reglas de seguridad
- **Decisión:** los roles comparten el recurso `usuarios` de la matriz ("Usuarios y roles"): ver/crear/editar/archivar roles exige esa acción. Reglas: (1) **nadie edita los permisos de un rol que tiene asignado** (no se puede otorgar acceso a uno mismo; otra persona con permiso lo hace); (2) el rol Administrador conserva siempre `usuarios` ver/crear/editar/archivar con alcance "todos" (para no dejar al sistema sin administración); (3) Administrador y Dirección siempre exigen segundo factor; (4) los roles del sistema no se archivan; un rol propio solo se archiva sin usuarios; (5) los cambios aplican al instante (los permisos se leen en cada petición); (6) todo cambio se audita con los permisos agregados, quitados y de alcance cambiado, y los cambios sobre recursos clínicos se marcan `cambioClinico`.
- **A1:** el Administrador **sí puede** otorgar permisos clínicos a un rol por configuración (A1 pide que sea configurable sin tocar código), pero (1) obliga a que lo haga alguien distinto del titular del rol, y (6) deja rastro destacado. **Consecuencia práctica:** con un único administrador, los permisos del rol Administrador no se pueden cambiar desde la interfaz hasta que otra persona con otro rol que gestione roles lo haga; CIEP debería tener al menos dos personas con esa capacidad.
- **Descartado:** impedir que el Administrador otorgue permisos clínicos (contradice A1); permitir editar el propio rol (autootorgamiento).

### D-026 · Matriz de permisos, catálogo y alcance
- **Decisión:** el catálogo recurso/acción vive en `@ciep/shared` (`CATALOGO_PERMISOS`) y en `permiso`; un test verifica que coinciden. La matriz de la sección 11 está sembrada en la migración `20261201100200` y un test la compara contra una copia independiente de la tabla de la documentación. Se agregó el recurso `profesionales_datos_basicos` para la fila "V (datos básicos)" del Administrativo: la Etapa 3 devuelve la ficha completa si el rol tiene `profesionales.ver` y solo los datos básicos si tiene únicamente éste. "Editar sus datos de contacto" del Profesional es `profesionales.editar` con alcance "propio". El alcance se entrega al servidor con cada sesión (`alcanceDe`) para que los módulos de pacientes, agenda e historial limiten a "lo propio" (RN-15); el middleware `exigirPermiso` solo comprueba que el permiso exista.
- **Códigos de rol:** el código de un rol propio se deriva del nombre (sin tildes, mayúsculas, dígitos permitidos; con sufijo numérico si se repite); se relajó el CHECK de `rol.codigo` para admitir dígitos.

### D-027 · Acceso de emergencia sentado en la base
- **Decisión:** tabla `acceso_emergencia` (solo agregado, sin clave foránea a `usuario` ni a `paciente` hasta la Etapa 3) y el servicio `concederAccesoEmergencia` / `tieneAccesoEmergenciaVigente`. Motivo obligatorio de al menos 10 caracteres (CHECK en la base y en el servicio). La duración sale de `configuracion.acceso_emergencia_minutos` (120, provisorio por D-011); un valor inválido vuelve a 2 horas. El motivo vive en `acceso_emergencia` y **no** en la auditoría (puede contener datos sensibles); la auditoría guarda el vínculo y la duración. Es solo lectura: no habilita edición.
- **Pendiente para otras etapas:** el endpoint, el chequeo de "fuera del caseload" (Etapa 6, cuando existan pacientes y asignaciones) y la notificación a Coordinación por la outbox (Etapa 7).

### D-028 · Dirección de IP y entorno
- **Decisión:** la IP se guarda como IPv4 limpia (sin el prefijo `::ffff:`). En producción detrás de Caddy hay que dejar `TRUST_PROXY=1` para registrar la IP real del cliente y no la del proxy.
- Tras sumar dependencias (`otplib`, `qrcode`) hay que recrear los volúmenes de `node_modules` de Compose (ver README).

### D-029 · El Administrador puede hacer todo y edita cualquier rol (reemplaza partes de D-025 y el valor por defecto de A1)
- **Decisión (usuario, 2026-12-01):** (1) quien tiene permiso para editar roles puede editar **cualquier** rol, incluido el que tiene asignado: se elimina la regla "nadie edita el rol que tiene asignado" de D-025. (2) El rol **Administrador tiene por defecto todos los permisos** del catálogo con alcance "todos", clínicos incluidos: reemplaza el valor por defecto de A1 ("el Administrador no ve lo clínico"), que era una decisión pendiente de CIEP (P1). Migración `20261201120000`.
- **Se mantiene:** el valor sigue siendo configurable desde la interfaz; el Administrador conserva siempre la gestión de usuarios y roles y el segundo factor es obligatorio (A10); todo cambio de rol queda auditado con `cambioClinico`; **toda lectura clínica queda auditada** igual que la de cualquier otro rol (RN-17, D-023), incluida la del Administrador; Administrativo/Recepción siguen sin lo clínico (RN-16).
- **Aviso:** `PROMPT_CIEP_MAESTRO.md` (A1) y la matriz de `fase-1-centro.md` (sección 11) todavía dicen lo contrario. Por esta decisión explícita del usuario rige D-029; conviene actualizar A1 en el prompt maestro. Es dato configurable, no estructura: revertirlo es editar el rol o aplicar el Down de la migración.
- **Riesgo asumido:** el Administrador es la cuenta con más alcance sobre datos de salud mental; lo acotan el segundo factor obligatorio y la auditoría de cada lectura. Conviene que CIEP limite la cantidad de personas con ese rol.

## Etapa 3 · Fase 1 (2026-12-02)

### D-030 · Persona como base común y documento no único
- **Decisión:** `persona` (nombre, apellido, documento, nacimiento, correo, teléfono, domicilio) es la base de pacientes, profesionales y responsables; `paciente` y `profesional` la extienden con la misma clave. El documento **no es único**: RF-28 pide advertir, no bloquear. Al crear un paciente con un documento ya cargado (aunque esté archivado) la API responde 409 `POSIBLE_DUPLICADO` con lo mínimo para decidir (nombre, apellido, documento, si está archivado) y se confirma con `confirmarDuplicado`. Lo mismo al cargar un responsable nuevo (`PERSONA_EXISTENTE`). El número se guarda sin puntos, guiones ni espacios y tipo y número van juntos o ninguno (un menor puede no tener documento todavía).
- **Motivo:** un adulto responsable de varios hermanos es una sola persona (A2); y un DNI mal tipeado no debe impedir el alta.
- **Descartado:** índice único por documento (impide cargar errores corregibles y homónimos con documento temporal).

### D-031 · Paciente: archivo lógico, sin estado de admisión todavía y ficha auditada
- **Decisión:** `paciente` no tiene columna `estado`: el estado de admisión (RF-23) lo agrega la Etapa 4 sobre `admision`. Se archiva con `archivado_en` (RF-29, RN-18): se oculta del listado, se conserva todo y se puede reactivar; un paciente archivado no admite cambios de ficha, vínculos ni coberturas hasta reactivarlo. **El listado muestra solo nombre y documento** (RNF-04); contacto, observaciones, nacimiento y cobertura solo en la ficha. **Abrir la ficha queda auditado** (`PACIENTE_FICHA_CONSULTADA`, con paciente e IP) y por eso el filtro por paciente de RF-08 tiene sentido; el listado no se audita. El `detalle` de la auditoría lleva solo nombres de campos y ids (nunca documento, contacto, observaciones ni número de afiliado). Las observaciones son **administrativas**: lo clínico va al historial (Etapa 6).
- **Descartado:** `estado` provisorio (se rediseñaría en la Etapa 4); auditar también el listado (ruido sin valor).

### D-032 · Alcance "propio" falla cerrado hasta que existan las asignaciones
- **Decisión:** con `pacientes.ver` de alcance "propio" (Profesional) solo se ven los pacientes del caseload, y el caseload (`asignacion_paciente`, RF-27) llega en la Etapa 4. Hasta entonces `idsDePacientesPropios` devuelve vacío: **el Profesional no ve ningún paciente** (la ficha responde 404, no confirma ni que exista). La Etapa 4 reemplaza solo el cuerpo de esa función. RF-14 (ver el caseload de cada profesional) pasa a la Etapa 4 por la misma razón.
- **Profesionales:** `profesionales.ver` da la ficha completa; quien solo tiene `profesionales_datos_basicos.ver` (Administrativo) recibe nombre, tipo, estado y especialidades, sin matrícula, documento ni contacto, y no puede buscar por matrícula. `profesionales.editar` con alcance "propio" (Profesional) permite editar **solo correo, teléfono y domicilio de la ficha vinculada a su propio usuario** (`profesional.usuario_id`). Disponibilidad, licencias y especialidades exigen alcance "todos".

### D-033 · Vínculos (A2) y coberturas (A5)
- **Decisión:** `vinculo_paciente` y `cobertura_paciente` con vigencia (`desde`/`hasta`); **no se borran, se finalizan**. Una `EXCLUDE` en la base impide dos vínculos de la misma persona con el mismo paciente que se superpongan, y dos coberturas del mismo financiador que se superpongan (409 `VINCULO_SUPERPUESTO` / `COBERTURA_SUPERPUESTA`). Un paciente puede tener **coberturas simultáneas de financiadores distintos** (obra social y particular); cuál rige para un turno lo resuelve la Etapa 5 (A6). Las marcas `es_responsable_legal`, `es_responsable_pago`, `accede_portal` y `recibe_avisos` son independientes; `accede_portal` y `recibe_avisos` solo se guardan (las usan las Fases 3 y 4). RN-11: la ficha informa `esMenor` (18 años, fecha de hoy en Córdoba; `null` sin fecha de nacimiento) y `tieneResponsableLegalVigente`; **la exigencia para el ingreso la aplica la Etapa 4**.
- **Descartado:** una tabla por tipo de relación (tres tablas para lo mismo); borrar vínculos y coberturas (la facturación y la auditoría los necesitan).

### D-034 · Catálogos: financiadores y especialidades
- **Decisión:** nuevo recurso de permisos **`financiadores`** (la matriz de la sección 11 no lo traía): Administrador todo, Dirección y Administrativo ver, Coordinación ver/crear/editar; migración `20261202100100`. "Particular" es parte del sistema: no se renombra ni se desactiva. Un financiador desactivado no se ofrece para coberturas nuevas pero conserva las existentes. Las **especialidades** se administran con los permisos de `profesionales`. El seed carga valores **ficticios y provisorios** (D-011) hasta que CIEP responda sus especialidades y financiadores (P5, y P2 de la Fase 4).

### D-035 · Profesional: tipo, usuario vinculado y modalidad de pago
- **Decisión:** `tipo` ∈ CENTRO, DAI, AMBOS (una sola ficha si trabaja en los dos portales). `usuario_id` es opcional y único: vincula la ficha a un usuario y habilita el alcance "propio". Se inactiva (`estado`), no se elimina. RF-15: la modalidad de pago se agrega en la Fase 4 como tabla propia que referencia `profesional(persona_id)`; no hay nada en esta etapa.

### D-036 · Fechas sin hora y "hoy" en Córdoba
- **Decisión:** las columnas `date` se leen como texto "AAAA-MM-DD" (parser del driver) para que el día no se corra según la zona del servidor; `apps/api/src/core/time` concentra la conversión y calcula "hoy" en la base con `America/Argentina/Cordoba`. La disponibilidad semanal se guarda en minutos desde las 00:00 (hora de Córdoba) y la base impide franjas superpuestas del mismo día.

### D-037 · `acceso_emergencia` queda sin clave foránea a `paciente` (completa D-027)
- **Decisión:** se mantiene como referencia lógica, igual que la auditoría: es un registro de solo agregado que debe sobrevivir a cualquier cambio en la tabla de pacientes.

### D-038 · Entorno de desarrollo: reiniciar los contenedores tras cambios grandes
- **Decisión:** en Docker sobre macOS los observadores de archivos de `api` (tsx) y `web` (Vite) pueden no ver cambios hechos desde el host. Si una pantalla o ruta nueva no aparece: `docker compose restart api web` (documentado en el README).

### D-039 · Etapa 4 autorizada y estados de admisión (2026-12-08)
- El usuario aprobó la Etapa 3 y autorizó seguir con la 4. Una admisión abierta por paciente; historial de estados de solo agregado con responsable y motivo obligatorio. Baja, alta y derivación son terminales; una nueva consulta crea otra admisión. Prioridad 1 es la mayor, 5 la menor. Repriorizar conserva la antigüedad.
- Crear/cambiar estados se serializa mediante bloqueo del paciente; un doble envío no duplica transiciones. El ingreso exige fecha de nacimiento para no asumir que una persona de edad desconocida es adulta.

### D-040 · Consentimientos y plan inicial (2026-12-08)
- Consentimiento: tipo, firmante, vigencia, responsable de carga, adjunto privado PDF/PNG/JPEG hasta 5 MB; revocación conserva documento y motivo. Menores no firman por sí mismos; el responsable debe tener vínculo legal vigente en la fecha de aceptación. La aceptación legal/formato sigue pendiente de CIEP y su asesor.
- Tipos obligatorios como dato: `admision_consentimientos_requeridos`, inicialmente `["TRATAMIENTO"]`, provisional. Todos deben estar vigentes; configuración ausente/vacía/inválida falla cerrado. No se admite cualquier tipo como sustituto.
- Para no conceder permisos clínicos a Recepción ni Coordinación, `plan_inicial_admision` es de solo alta/lectura mediante permisos `plan_terapeutico` y lectura auditada antes de responder. El profesional debe estar asignado (o tener alcance todos). Versionado y plan completo: Etapa 6. No se duplicó el contenido en observaciones administrativas.
- Adjuntos en `bytea` para que el respaldo transaccional los incluya; el cifrado en la aplicación se completa en Etapa 6. No se usan URLs externas o carpetas públicas.

### D-041 · Asignaciones, equipos mínimos y caseload (2026-12-08)
- Asignaciones con vigencia e historial por paciente/profesional. Solo Centro o Ambos activos. El equipo mínimo tiene composición inicial; al asignarlo se crea una asignación por integrante y se conserva `equipo_id` como procedencia. La operación es atómica: si alguien ya está asignado se rechaza todo, sin concesiones parciales.
- Finalizar asignación o cerrar admisión revoca el alcance propio; profesionales inactivos y pacientes archivados quedan fuera. Jerarquías, organigrama, cambios de integrantes y comunicación no se implementan hasta Etapa 8. Al extender equipos deberá conservarse el acceso como dato de asignación, sin reactivar asignaciones históricas.


### D-042 · Identidad visual basada en el logo de CIEP Camenas (2026-12-08)
- El usuario entregó `CIEP.png` (logo con cuatro arcos coral, violeta, amarillo y celeste y texto en carbón) y pidió basar todo el sistema en él. Paleta de la interfaz en `apps/web/src/styles.css` (variables `--coral`, `--violeta-logo`, `--amarillo`, `--celeste` más derivadas). Los pasteles del logo quedan para acentos (identidad de portal, selección de texto, foco); el violeta se oscurece (`#7a4a8a`, ≥ 4,5:1 sobre blanco) para botones, enlaces y navegación activa. Tipografía Figtree autoalojada en `apps/web/src/fonts`.
- Logo recortado y optimizado en `apps/web/public` (`logo-ciep.png`, `marca-ciep.png`). El original queda en la raíz. Solo CSS y marcado: sin cambios de rutas, permisos ni datos.
- Pendiente: el logo es un PNG de baja resolución, conviene pedir a CIEP el vector (SVG) y un favicon cuadrado; el nombre de pantalla "CIEP Camenas" y el pie del logo ("Centro de Rehabilitación e Inclusión Escolar") deben confirmarse con CIEP.
- Segunda pasada (2026-12-08): movimiento solo para comunicar estado (150 a 260 ms, salida suave; aparición de contenido y diálogos, indicador de carga con arco, retroceso al presionar botones; se anula con `prefers-reduced-motion`), selects y archivos con estilo propio, barra fija con enlace "Saltar al contenido", pie de diálogo fijo y barra de navegación en su propia fila bajo 72 rem.

### D-043 · "Adjuntar otros": adjuntos generales del paciente (2026-12-09)
- **Pedido del usuario:** en lugar de una sección solo de consentimientos, una sección **"Adjuntar otros"** global, que acepte texto, archivos, imágenes y más. Decidió (2026-12-09): (1) "Consentimiento" queda como una categoría más y el ingreso lo sigue exigiendo (RN-12 sin cambios); (2) los adjuntos pertenecen al **paciente** y se ven desde su ficha y desde la admisión; (3) permisos **según categoría**; (4) lista amplia de tipos, **hasta 20 MB**, siempre como descarga.
- **Modelo:** tabla `adjunto` (categoría, título, nota y/o archivo, archivo lógico). `consentimiento` conserva firmante, tipo, vigencia y revocación, y apunta a su archivo (`adjunto_id`), como preveía el modelo (`ADJUNTO respalda CONSENTIMIENTO`). Se migran los consentimientos existentes.
- **Permisos:** ADMINISTRATIVO y CONSENTIMIENTO → recurso `adjuntos` (renombre de `consentimientos`, mismos roles y alcances). CLINICO → `historial_clinico`: Recepción no lo ve ni sabe que existe; cada listado o descarga con contenido clínico registra `LECTURA_CLINICA` antes de responder (RN-17). El alcance "propio" usa las asignaciones vigentes (RN-15). Un consentimiento no se archiva: se revoca.
- **Archivos:** PDF, imágenes (PNG, JPEG, GIF, WebP, HEIC), Word, Excel, PowerPoint, OpenDocument, texto, CSV y audio (MP3, M4A, OGG/Opus, WAV). El servidor comprueba la extensión **y** la firma del contenido, fija el MIME, y descarga siempre con `Content-Disposition: attachment`, `nosniff` y CSP `sandbox`. El límite de 28 MB del cuerpo JSON aplica solo a `POST /pacientes/:id/adjuntos`; el resto sigue en 100 kB. Sin video (no se pidió; 20 MB alcanzan para poco).
- **Alternativas descartadas:** reemplazar consentimientos por adjuntos libres (perdía firmante y vigencia, y contradecía RN-12); dos tablas sin relación; tratar todo como clínico (Recepción no vería ni un DNI escaneado) o todo como administrativo (expondría lo clínico); aceptar cualquier archivo.
- **Pendiente:** los archivos siguen en `bytea`, como D-040. El cifrado en la aplicación sigue para la Etapa 6; con 20 MB por archivo conviene revisar en la Etapa 9 el tamaño de la base y de los respaldos (la especificación sugiere almacenamiento fuera de la base). Solo datos ficticios hasta entonces. Adelanta parte de RF-32 (adjuntos en el historial); su vínculo con evolutivas e informes queda para la Etapa 6.

### D-044 · Mantenimiento de pendientes de la Etapa 4 (2026-12-09)
- El usuario pidió "seguir con lo pendiente". No es la aprobación de la Etapa 4 (la regla exige "aprobado, seguí con la etapa 5"), así que solo se resolvieron pendientes que no dependen de CIEP ni de etapas futuras: documentación de D-029 en A1 y la sección 11, `node-pg-migrate` 9.0.1 (corrige los avisos de `glob`/`minimatch`, misma versión mayor) y Mailpit fijado en `v1.34.1` en lugar de `latest`.
- Descartado: `npm audit fix --force` u `overrides` (forzaban versiones que la herramienta no declara) y adelantar trabajo de las Etapas 5 a 9 (pantalla "mi cuenta", paginación ampliada, cifrado, HTTPS).


### D-045 · Profesional Líder, Recepción y permisos por rol (2026-12-11)
- Pedido del usuario (respuestas 5 y 15 del repaso de faltantes): no hay rol "Coordinación". Las tareas de coordinación pasan al **Profesional Líder**, que coordina su equipo y sirve para el organigrama; "Administrativo" se llama **Recepción**; el Administrador es el usuario; Dirección son dos personas. Respuestas a las preguntas de seguimiento: el Líder hace "todo sobre su equipo" (ve y edita lo clínico de los pacientes del equipo); adjuntos administrativos "todos cargan, algunos archivan" (son documentos no clínicos: DNI, carnet de obra social, autorizaciones, constancias; los pagos son de la Fase 4). 15a: todos los roles pueden archivar pacientes (Profesional y Líder, los suyos); 15b: el Profesional ve solo datos básicos de los demás profesionales; 15c: el recurso `financiadores` queda como está.
- Modelo: `integrante_equipo.es_lider` (a lo sumo un líder por equipo, índice único parcial). El rol `COORDINACION` se renombra a `PROFESIONAL_LIDER` (mismo id, así los usuarios existentes conservan su acceso) y `ADMINISTRATIVO` muestra el nombre "Recepción" (el código no cambia para no tocar datos ni catálogo).
- Alcance `propio` del Líder: los pacientes con asignación vigente a su ficha **o a cualquier integrante de los equipos que lidera**, y las fichas de esos integrantes. Edita por completo la ficha de un integrante, salvo el vínculo con el usuario (solo con `profesionales.editar:todos`); su propia ficha, solo el contacto, igual que el Profesional.
- Matriz nueva (migración `20261211100000_roles_profesional_lider_y_recepcion.sql`, reversible con la matriz anterior exacta):
  - **Dirección**: lectura de todo (lo clínico auditado), pacientes ver y archivar, adjuntos ver, cargar y archivar, mensajes. No edita lo clínico.
  - **Profesional Líder**: lo que tenía Coordinación, pero limitado a su equipo, y además lo clínico (historial y plan) de su equipo; reglas de alerta globales (ver, crear, editar).
  - **Recepción**: pacientes, admisiones, adjuntos administrativos y consentimientos (ver, cargar, archivar) y agenda; sin lo clínico; profesionales solo datos básicos.
  - **Profesional**: lo suyo; carga adjuntos administrativos y clínicos de sus pacientes, pero no los archiva; de los demás profesionales, solo datos básicos.
- El paciente nuevo sin asignación lo ve Recepción (y Administrador/Dirección), que lo asigna a un profesional o a un equipo; desde ahí lo ve el Líder.
- Alternativas descartadas: un rol nuevo además de Coordinación (dejaba un rol que el usuario no quiere), y el alcance del Líder sobre todos los pacientes (el usuario eligió "todo sobre su equipo").
- Sigue siendo editable desde Roles sin tocar código (D-029); el organigrama completo es de la Etapa 8.

### D-046 · Respuestas del usuario para las Etapas 5 a 9 (2026-12-11)
Registradas, **no implementadas** (la Etapa 5 espera "aprobado, seguí con la etapa 5"):
1. **Módulo "Configuración"** (respuestas 1 y 2): horario del centro, duración de sesión, consultorios, especialidades, tipos de turno, umbrales de alerta, plazos, consentimientos requeridos y duración del acceso de emergencia se administran desde una pantalla, sin tocar código. Se empieza al inicio de la Etapa 5 con los parámetros de agenda y crece en cada etapa.
2. **Alertas** (3): se cuentan las inasistencias consecutivas, pero el aviso se ve dentro del panel del paciente, no como notificación en el inicio (Etapa 7).
3. **Lugares** (4): una sede con consultorios y lugares externos configurables para talleres (Etapa 5; se apoya en `sede_id`, reservado).
4. **Organigrama** (6): sigue el orden de los roles (Administrador > Dirección > Profesional Líder > Profesional, con Recepción aparte) y es editable (Etapa 8).
5. **Datos existentes** (7): están en planillas y mensajes; los carga la secretaria a mano. No se hace importador.
6. **Virtuales** (8): por Google Meet (campo de enlace en el turno). Una integración futura con un calendario que muestre presenciales, virtuales y huecos queda anotada, sin implementar y sin bloquearla; los eventos externos no deben llevar nombres de pacientes.
7. **Caídas** (9): poca tolerancia; en la Etapa 9 se suman monitoreo de disponibilidad con aviso y respaldos más frecuentes.
8. **Evolutiva** (10): siempre editable, con versionado de cada cambio (Etapa 6; nada se pisa).
9. **Retención** (12): sin límite por ahora; el paciente pide sus datos a su profesional (sin portal de pacientes). Sigue marcado para asesor legal.
10. **Coberturas** (13): varias por paciente; cada turno guarda la información completa de la cobertura usada (Etapa 5, A6; confirma D-033).
11. **Auditoría de apertura de ficha** (14): se mantiene (D-031, opción a). **Cadena de hashes** (16): no por ahora (D-022).
12. **Dominio y correo** (17, 18): el dominio no está comprado (puede ser un subdominio); el SMTP se configura cuando exista. Las contraseñas van al `.env` del servidor, nunca al chat ni al repositorio.
13. **Respaldo externo** (19): recomendado un almacenamiento compatible con S3 (por ejemplo Backblaze B2) con cifrado del lado del servidor de CIEP antes de subir (restic), bloqueo de objetos contra borrado y retención de 30 copias diarias y 12 mensuales. La transferencia internacional de datos de salud (Ley 25.326) queda para el asesor legal (Etapa 9).
14. **Marca** (20): solo existe el logo en PNG; el favicon se genera a partir de él. El nombre visible "CIEP Camenas" sigue a confirmar.

### D-047 · Agenda y turnos: criterios de la Etapa 5 (2026-12-11)
Opciones más simples y seguras ante ambigüedades de RF-40 a RF-49 (CLAUDE.md, punto 5):
- **Superposiciones en la base:** RN-01, RN-02 y RN-03 se garantizan con restricciones `EXCLUDE` (profesional, consultorio y paciente por rango), que ignoran los turnos cancelados y reprogramados. El servicio las verifica antes para explicar el conflicto y sugerir el horario libre más cercano (14 días); la base es la última barrera contra dos altas simultáneas (409 `AGENDA_CONFLICTO`). Un turno grupal ocupa un consultorio una sola vez (RN-02, "salvo los participantes de un mismo turno grupal").
- **Horario (RN-04):** el horario de la sede (módulo Configuración) rige para los turnos en la sede **y para los virtuales**; en un **lugar externo** (talleres, D-046 #3) no rige, pero sí la disponibilidad y las licencias del profesional, siempre. Un turno no cruza la medianoche. Se acepta agendar hasta 30 minutos en el pasado (carga de un turno que ya empezó); antes, no.
- **Reprogramar (RN-05):** no se mueve el turno: el original queda `REPROGRAMADO` con motivo y se crea uno nuevo que apunta a él (`reprogramado_desde`). En una serie, "esta y las siguientes" corre todas la misma cantidad de días y las pasa a la hora nueva (RN-06).
- **Cancelar (RN-09):** con motivo y origen. Si cancela el centro, cada participante queda "cancelado por el centro" (no cuenta como falta); si cancela el paciente, "ausente con aviso". En un taller no se cancela por un paciente: se lo quita del turno con motivo (A8).
- **Admisión (A7):** solo un paciente con admisión en `INGRESO` recibe turnos comunes. La evaluación de admisión exige una admisión abierta (consulta inicial, evaluación o espera), no se repite y pasa la admisión a `EVALUACION` con su historial y auditoría. Cerrar una admisión **no** cancela sola los turnos futuros (pendiente, ver faltantes).
- **Cobertura (A6, D-046 #10):** el turno guarda por paciente la cobertura elegida (obligatoria si tiene más de una vigente) y, al finalizar o registrar la asistencia, una copia completa (financiador, nombre, plan, afiliado) de la que estaba vigente ese día. Si cambia después, el turno conserva lo que se usó.
- **Alcance "propio":** en la agenda es por profesional: el suyo y, para el Líder, el de los integrantes de sus equipos. Quien agenda con alcance propio solo puede elegir pacientes de su caseload. Un turno tiene un único profesional responsable; quien atendió efectivamente se registra al finalizar (A6).
- **Check-in (RF-48):** llegada, inicio y fin solo el día del turno; un turno virtual se inicia sin "llegada". La ausencia no se registra antes del día del turno.
- **Profesionales DAI:** no reciben turnos del Centro (tipo `DAI`); los de tipo `AMBOS`, sí.
- **Series:** hasta un año, cada 1 a 4 semanas. Si alguna fecha choca, se informa cuáles y se puede "agendar igual las demás" (`omitirConflictos`).
- **Sin borrado:** el rol de la aplicación no tiene `DELETE` sobre las tablas de agenda; todo cambio queda en el turno y en la auditoría (sin datos personales en el detalle).
- **Alternativas descartadas:** verificar superposiciones solo en el servidor (carrera entre dos altas), editar la fecha del turno en el lugar (perdía el historial que pide RN-05), aplicar el horario de la sede a los lugares externos (impedía talleres fuera de horario) y un turno por participante en los talleres (complicaba RN-02 y el cupo).

### D-048 · Historial clínico: versiones, cifrado y acceso (Etapa 6, 2026-12-14)
Opciones más simples y seguras ante ambigüedades de RF-07, RF-30 a RF-37, RN-07, RN-08 y RN-15 a RN-18 (CLAUDE.md, punto 5):
- **Entradas y versiones:** evolutivas e informes son `entrada_clinica`; el contenido (título y texto) vive en `version_entrada`, una fila por versión. Editar agrega una versión y mueve `version_actual`; nada se pisa (RF-34). Las tablas de versiones (también `version_plan`) son de solo agregado: un trigger rechaza UPDATE y DELETE incluso al dueño de la base, y el rol de la aplicación no tiene esos permisos. La aplicación tampoco puede borrar entradas, planes ni adjuntos (RN-18): se archivan con motivo. Una edición puede llevar motivo y `versionBase`; si otra versión entró mientras tanto, 409 `VERSION_DESACTUALIZADA`.
- **Evolutiva (RN-07, RF-31):** solo sobre un turno `FINALIZADO`, para un participante activo con asistencia `PRESENTE`, y la escribe el profesional que atendió (`profesional_atendio_id`, o el responsable si no se registró otro; A6). Una sola evolutiva vigente por paciente y turno (índice único parcial); si se archiva, se puede cargar otra. La fecha y la especialidad salen del turno.
- **Informe:** título, texto, fecha no futura y, opcional, una especialidad del autor. Los adjuntos de una entrada son adjuntos clínicos con `entrada_id` (RF-32); los suma solo el autor.
- **Quién escribe y edita (RN-08 con D-046 #8):** escribir exige una ficha profesional vinculada al usuario (`SIN_FICHA_PROFESIONAL`), porque la entrada se firma con ella. Edita y archiva **solo el autor, sin límite de tiempo**, y siempre dentro de su permiso `historial_clinico.editar`. El Líder y el Administrador leen y escriben lo suyo, pero no editan lo de otros.
- **Plan terapéutico (RF-33):** uno por paciente, versionado igual que las entradas: resumen, objetivos con estado (pendiente, en curso, logrado, suspendido) y fecha de revisión. La primera versión exige `plan_terapeutico.crear`; las siguientes, `editar`. El plan inicial de la admisión (Etapa 4) pasa a ser la versión del plan que lleva `admision_id`; la API de la admisión no cambia.
- **Acceso (RF-36, RN-15 a RN-17):** permiso por rol (`historial_clinico` y `plan_terapeutico`) y alcance: `todos`, o `propio` = caseload (sus asignaciones y, para el Líder, las de los integrantes de sus equipos). Sin permiso: 403 auditado; fuera del alcance: 404. Cada lectura de contenido (cronología, versiones, plan) se audita **antes** de responder; si no se puede auditar, no se responde.
- **Emergencia (RF-07, CU-13):** la pide quien tiene `historial_clinico.ver` sobre un paciente fuera de su alcance, con motivo (10 caracteres o más). Da lectura de la cronología, las versiones, el plan y los adjuntos clínicos hasta que vence (`acceso_emergencia_minutos`); no permite escribir ni exportar. La búsqueda devuelve nombre y los tres últimos dígitos del documento, excluye el caseload propio y se audita sin el texto buscado. La notificación al Líder del equipo llega con la outbox de la Etapa 7.
- **Cifrado (D-040):** el contenido clínico (versiones de entradas y del plan, texto y archivo de los adjuntos clínicos y administrativos) se cifra en la aplicación con AES-256-GCM y una clave propia, `CLINICAL_ENCRYPTION_KEY`, distinta de la de TOTP y fuera de la base y de sus respaldos. Cada contenido lleva como dato asociado su fila y su versión (`entrada:<id>:<n>`): copiado a otra fila no se descifra. Un byte de versión de clave deja lugar a rotarla más adelante. Los títulos de los adjuntos, las fechas y quién escribió quedan en claro, para listar y auditar.
- **Legado:** `npm run db:cifrar-legado` (idempotente, con el usuario de migraciones) cifra los adjuntos que quedaron en claro y convierte cada plan inicial de la Etapa 4 en una versión cifrada del plan, con su autor y su fecha; la fila vieja queda sin contenido y marcada. Docker Compose lo corre después de migrar.
- **Cronología y filtros (RF-30, RF-35):** entradas (con sus adjuntos), adjuntos clínicos sueltos y cambios del plan, de la más nueva a la más vieja. Filtros: fechas, tipo, profesional y especialidad; los adjuntos sueltos y los cambios del plan no tienen especialidad, así que ese filtro los deja afuera. Lo archivado se ve con "Ver archivadas".
- **PDF (RF-37):** se arma en el servidor (pdfkit) con el contenido vigente de lo que se ve con los filtros (sin lo archivado ni las versiones anteriores), el plan vigente y un pie de "confidencial". Se audita como `EXPORTACION` con la cantidad de registros y los nombres de los filtros usados. La emergencia no exporta.
- **Alternativas descartadas:** guardar el contenido en `entrada_clinica` y copiar la versión anterior al editar (dos lugares para la misma verdad), cifrar con `pgcrypto` (la clave viajaría a la base en cada consulta y quedaría en sus logs), una clave por paciente (más complejidad sin un requisito que la pida) y el plazo de 48 h de RN-08 (D-046 #8 lo quita).

### D-049 · Asistencia, alertas y notificaciones: criterios de la Etapa 7 (2026-12-14)
Opciones más simples y seguras ante ambigüedades de RF-50 a RF-56, RN-13, RN-14, A3/A4 y RF-66 (CLAUDE.md, punto 5):
- **Pedido del usuario:** "aprobado, seguí con la etapa 7 y 8" (2026-12-14). Aprueba la Etapa 6 y autoriza hacer las dos etapas seguidas: cada una se cierra con su commit y su sección de cierre (A.9), y se presentan juntas al final.
- **Reglas (RF-52):** dos tipos, **faltas consecutivas** (1 a 20) y **días sin asistir** (7 a 365), con nombre, activa/inactiva y, en faltas, si las ausencias avisadas suman. El tipo no cambia una vez creada. Valores iniciales provisorios (P2): "Tres faltas seguidas" y "Un mes sin asistir". Las configuran Administrador y Profesional Líder (matriz); Dirección las ve. Están en **Alertas → Reglas** (el Líder no entra a Configuración).
- **Evaluación (RN-13):** solo pacientes con admisión en INGRESO y no archivados. Corre en la misma transacción que cada registro de asistencia (finalizar, ausencia, cancelación por el paciente) y una vez por día (`tarea_diaria`, intentada cada 15 minutos; si una corrida quedó a medias más de una hora, se retoma). Crear o editar una regla activa la evalúa enseguida. Las faltas se cuentan desde la última asistencia por fecha del turno; **las cancelaciones del centro y las ausencias en días de licencia del profesional no suman ni cortan la racha**; una cancelación futura del paciente no cuenta hasta que llega el día. Los días sin asistir se cuentan desde la última asistencia o, si nunca vino, desde el ingreso (no descuentan licencias: anotado).
- **Una alerta por regla (RN-14):** índice único parcial `(paciente, regla) WHERE estado = 'ABIERTA'`. Una alerta solo cambia para cerrarse, una vez (trigger); la aplicación no borra.
- **Riesgo de abandono (RF-54):** se deriva de tener alertas abiertas; no es una columna aparte que pueda quedar desincronizada.
- **Cierre (RF-56):** automático cuando el paciente vuelve a asistir después de abrirse la alerta y ya no cumple la regla (`RETOMO_ASISTENCIA`); **sin efecto** con motivo; o **baja por abandono**, que pasa la admisión en curso a BAJA (con historial, RN-10), finaliza asignaciones y cierra todas las alertas abiertas del paciente en la misma transacción. Exige editar alertas y admisiones de ese paciente. Si el paciente deja de estar en tratamiento por otra vía, la evaluación cierra sus alertas sin efecto. La baja **no** cancela turnos futuros (sigue D-047; faltantes).
- **Gestiones (RF-55):** medio (llamado, mensaje, correo, entrevista, otro), fecha y hora (no futura) y resultado. De solo agregado y con el resultado **cifrado en la aplicación** (puede contener datos sensibles); consultar el detalle de una alerta se audita (`ALERTA_CONSULTADA`). Las registra quien puede crear alertas (Profesional y Líder, su alcance); cierran el Líder (su equipo) y el Administrador.
- **Notificaciones (A3/A4, RF-66):** `notificacion` es la bandeja de salida y se escribe en la transacción del hecho. En la Fase 1 el único canal es "en la app", que se entrega al crearse (la fila es lo que ve el destinatario); reintentos, contacto externo y estados quedan listos para la Fase 3. Clave de idempotencia por hecho y destinatario. Título y cuerpo los arma el servidor **sin datos del paciente ni contenido clínico**; el nombre del paciente se resuelve al listar, solo para el destinatario. Cada uno ve y marca solo las suyas; no se borran.
- **D-046 #2 contra el prompt maestro:** el usuario pidió que el aviso de inasistencias "se vea dentro del panel del paciente, no como notificación en el inicio"; el criterio de la Etapa 7 del prompt pide "la alerta y la notificación esperadas" (RF-53). Manda el prompt (se avisa al usuario): la alerta se ve en la ficha del paciente y en **Alertas**, no en el inicio, y además llega a la campanita del profesional y su Líder. Se puede apagar desde **Configuración → Alertas** (`alertas_notificar`) sin tocar código.
- **Destinatarios:** los usuarios de los profesionales con asignación vigente y los Líderes de los equipos que integran, si su rol puede ver alertas. El acceso de emergencia (RF-07) avisa a los Líderes de los equipos del paciente; si no tiene equipo con Líder, a quienes pueden consultar la auditoría. Nunca al propio solicitante.
- **Asistencia tardía (D-047, faltantes 9):** un turno de un día pasado que quedó programado, en espera o en atención se puede **finalizar después** ("Registrar que asistió"), con el paciente presente por defecto; queda auditado con `tardio`. Habilita la evolutiva como cualquier turno finalizado.
- **Indicadores (RF-51):** por paciente, presentes, ausencias con y sin aviso, canceladas por el centro, porcentaje = presentes / (presentes + ausencias), racha de faltas y última asistencia, en la ficha (sección **Asistencia**, permiso de asistencia).
- **Alternativas descartadas:** un job externo o cron del sistema (más piezas para desplegar); abrir alertas sin índice único (duplicados con dos registros simultáneos); guardar el riesgo en el paciente; notificar con el nombre del paciente en el texto (quedaría en una futura bandeja externa); evaluar solo una vez por día (RN-13 pide también tras cada registro).

### D-050 · Equipos, jerarquía, organigrama y comunicación: criterios de la Etapa 8 (2026-12-14)
Opciones más simples y seguras ante ambigüedades de RF-60 a RF-66, RN-19 y RN-20 (CLAUDE.md, punto 5). La pregunta abierta P5 (organigrama real y acciones por nivel) sigue para CIEP:
- **Equipos (RF-60):** nombre (único entre los activos), tipo (por especialidad, por caso, por área), descripción, integrantes (profesionales activos de Centro) con cargo opcional, y Líder (D-045). Se archivan, no se borran: archivar le quita todos los efectos (alcance del Líder, jerarquía, conversación del equipo) y deja de ofrecerse en Admisiones; las asignaciones de los pacientes siguen vigentes. Quitar a un integrante marca `hasta` (se puede volver a sumar).
- **Jerarquía (RF-61, RN-19):** cada integrante tiene a lo sumo un superior directo en el equipo (una sola columna, clave foránea compuesta al mismo equipo) y no hay ciclos: lo valida el esquema compartido, la API (bloquea el equipo antes de cambiarlo) y un trigger de la base. El Líder no reporta a nadie del equipo; quien no tiene superior le reporta al Líder (así se dibuja).
- **Quién edita (matriz: equipos E propio para el Líder):** el Administrador (alcance "todos") cambia todo; el **Líder** de ese equipo cambia **cargos, "reporta a" y acciones**, pero **no** integrantes, Líder ni nombre, porque sumar a alguien ampliaría su propio alcance sobre los pacientes de esa persona (sería escalar permisos). Crear y archivar: Administrador.
- **Acciones del superior (RF-62, RN-20):** por equipo, con los valores iniciales de la sección 11 (ver agenda, reasignar pacientes y registrar licencia o reemplazo permitidas; ver evolutivas permitida **solo si el rol del superior ve el historial**; escribir en el historial no permitida). Rigen para los **superiores que no son el Líder** sobre quienes les reportan, directa o indirectamente. El Líder conserva lo que le da D-045 por su rol (decisión del usuario), sin depender de esta configuración. **RN-20:** cada acción exige además el permiso del rol del superior con cualquier alcance (agenda → ver; admisiones → editar; profesionales → editar; historial → ver o crear/editar); la jerarquía nunca agrega un permiso que el rol no tiene. Efectos: el superior ve la agenda de quienes le reportan; lee el historial de sus pacientes (auditado con `jerarquia: true`; escribir solo si se habilita y siguiendo D-048); registra o anula sus licencias; y reasigna sus pacientes a otro integrante desde el equipo (el Líder y quien edita admisiones de todos también). Con los roles actuales, un Profesional que es referente ve agenda e historial de su gente y registra licencias, pero no reasigna (su rol no edita admisiones).
- **Integrantes entre sí (faltantes 13):** un integrante **no** ve los pacientes de sus compañeros por el solo hecho de compartir equipo (como hasta ahora); los ve su Líder y, según las acciones, quien es su superior.
- **Organigrama (RF-63, D-046 #4):** del centro, en el orden de los roles (Administrador, Dirección, luego cada equipo con su Líder arriba y su jerarquía), con Recepción y otros roles aparte y la lista de profesionales sin equipo. Se edita desde cada equipo; los niveles salen de los roles. Dibujado con HTML y CSS (sin bibliotecas). Lo ven todos los que ven equipos; solo nombres y cargos.
- **Mensajes (RF-64):** una conversación por equipo (solo sus integrantes vigentes, ni siquiera el Administrador si no integra el equipo) y directas entre dos usuarios activos de CENTRO. Los mensajes **se cifran como lo clínico** porque pueden mencionar pacientes, son de solo agregado y no se editan ni se borran. La auditoría registra el envío con ids (sin texto); leer no se audita (no es la ficha clínica). Se actualiza cada 15 segundos (sin conexiones en vivo).
- **Avisos (RF-65):** a todo el centro o a un equipo. Al centro publica quien tiene mensajes → crear (todos los roles, según la matriz); a un equipo, sus integrantes, su Líder o quien edita todos los equipos. Texto sin cifrar (es para muchos) y con la advertencia de no incluir datos de pacientes. Se archivan: el autor los suyos y quien tiene el permiso nuevo **mensajes → archivar** (solo el Administrador por defecto), que además ve los avisos de todos los equipos.
- **Notificaciones (RF-66):** en la app, por la outbox de la Etapa 7: al sumarte a un equipo, al recibir un paciente reasignado, por mensajes (una sola notificación por conversación mientras no la leas; abrirla la marca leída) y por avisos. Sin texto del mensaje ni datos del paciente en el título.
- **Alternativas descartadas:** borrar integrantes (se pierde quién estuvo); permitir al Líder sumar integrantes (escalaría su alcance); aplicar las acciones de RF-62 también al Líder (contradice D-045); mensajes en texto plano; WebSockets (más piezas para una funcionalidad de prioridad media); una notificación por cada mensaje (inunda la campanita).


### D-051 · Panel, reportes, despliegue, respaldo y monitoreo: criterios de la Etapa 9 (2026-12-14)

Opciones más simples y seguras ante ambigüedades de RF-70 a RF-74, RNF-01, RNF-03, RNF-08 y A11 (CLAUDE.md, punto 5):

- **Panel por rol (RF-70):** el inicio de CENTRO arma tarjetas con los endpoints que ya existen (turnos de hoy, alertas abiertas, admisiones en curso: consulta inicial, evaluación y lista de espera) y muestra cada una solo si el rol tiene el permiso; el alcance lo aplica el servidor como en cada pantalla. Sin endpoint nuevo de "tablero": no duplica reglas de acceso.
- **Quién ve reportes:** la matriz ya tenía `reportes → ver` (Administrador y Dirección "todos"; Profesional Líder y Profesional "propio"; Recepción no). Con "propio" el reporte cuenta los turnos de su ficha profesional, de los integrantes de los equipos que lidera y de quienes le reportan con "ver agenda" (D-050). La **ocupación por consultorio** es del centro entero: solo con "todos" (403 `REPORTE_SOLO_CENTRO`).
- **Asistencia (RF-71):** por participante (A8), del profesional que atendió (A6) o el agendado; cuenta los turnos con asistencia registrada y los ya pasados sin registrar ("sin registrar"); excluye reprogramados (el turno nuevo es el que cuenta) y participantes quitados. El porcentaje es presentes / (presentes + ausencias), como en la ficha (D-049); la cancelación del centro no es falta.
- **Ocupación (RF-72):** minutos de turnos activos o realizados sobre minutos disponibles. Por profesional, la base es su disponibilidad semanal menos los días de licencia (las licencias son días enteros); por consultorio, el horario del centro (Configuración) en los de sede y sin base los lugares externos. Sin base, el porcentaje queda vacío, no 0 %.
- **Movimientos (RF-73):** ingresos, altas, bajas, derivaciones y bajas por abandono, desde el historial de estados de la admisión (solo agregado). Una baja es "por abandono" si la cerró una alerta con esa salida en la misma transacción. Sin motivos (pueden tener datos sensibles).
- **Exportación (RF-74):** CSV (separador `;`, UTF-8 con BOM, números en formato argentino, para Excel) y PDF horizontal hecho en el servidor con la leyenda "uso interno, contiene datos personales". Cada exportación se audita como `EXPORTACION` con tipo, período, agrupación, nombres de filtros y cantidad de filas (sin nombres); `Cache-Control: no-store`. Ver el reporte en pantalla **no** se audita (son cifras agregadas, como el panel). Las celdas que empiezan con `= + - @` se neutralizan (inyección de fórmulas). Período máximo: un año.
- **Despliegue (RNF-01):** imágenes propias (`Dockerfile` multietapa: `herramientas` para migraciones, `api` con Node 22 sin dependencias de desarrollo, `web` con Caddy sirviendo el frontend compilado) y `docker-compose.prod.yml`. Caddy da HTTPS automático, HSTS, CSP estricta (sin `unsafe-eval` ni scripts en línea; zod corre en modo `jitless` para no chocar con ella), `X-Frame-Options: DENY` y **no guarda log de accesos** (tendría IPs y rutas con ids). La base no publica puertos. Variables obligatorias fallan al levantar si faltan.
- **Primer Administrador:** `npm run db:crear-admin` imprime un enlace de invitación (72 h, un uso) en lugar de una contraseña inicial; se niega si ya hay un Administrador activo o pendiente (con el mismo correo pendiente reemite el enlace). Así la instalación no depende del SMTP y no hay contraseñas por defecto.
- **Respaldo (RNF-08, D-046 #7 y #13):** `pg_dump` cifrado con la **clave pública de age** antes de salir del contenedor, dos veces por día por cron del servidor, copia con `rclone --immutable` a un bucket S3 compatible con bloqueo de objetos y credenciales sin permiso de borrar, 7 días locales. Se eligió age en lugar de restic (D-046 #13): con clave pública, el servidor cifra pero no puede leer sus propios respaldos, y la clave privada vive solo fuera de él; restic necesita la contraseña en el servidor. La retención 30 diarias / 12 mensuales la hace el ciclo de vida del bucket. `probar-restauracion.sh` restaura en una base aparte y compara filas, permisos y triggers; se probó también la restauración en un servidor vacío.
- **Monitoreo (A11):** `/health` lo consulta un monitor externo con aviso (un sistema caído no avisa solo); el respaldo avisa a un monitor de tareas si falla o deja de correr; los contenedores se reinician solos y sus logs tienen tope. Guía en `infra/monitoring/README.md`.
- **Menú:** con muchos permisos (Administrador) el menú pasa a dos líneas en pantallas anchas y se desplaza en las chicas.
- **Alternativas descartadas:** un endpoint de tablero propio; auditar cada vista de reporte (llenaría la auditoría de cifras sin datos personales); XLSX (otra dependencia; el CSV abre en Excel); restic con contraseña en el servidor; respaldos sin cifrar con cifrado solo del proveedor; una contraseña inicial del Administrador en el `.env`; log de accesos de Caddy.

### D-052 · Despliegue con Coolify (2026-12-15)

El usuario pidió desplegar con **Coolify**. El prompt maestro dice "VPS de Hostinger con Docker Compose y Caddy": Coolify corre en ese mismo VPS y usa Docker Compose; agrega su propio proxy (con HTTPS) delante de Caddy. Se mantiene la instalación sin Coolify (`docker-compose.prod.yml`, `docs/DESPLIEGUE.md`) y se suma una segunda forma, sin cambiar el sistema:

- **`docker-compose.coolify.yml`**: los mismos servicios; `web` sin puertos publicados (Coolify le asigna el dominio), Caddy en `:80` sin pedir certificados (el `Caddyfile` toma la dirección de `SITIO`), `TRUST_PROXY=2` (proxy de Coolify + Caddy: se probó que la auditoría guarda la IP real y que un `X-Forwarded-For` inventado no la cambia), `migrate` con `exclude_from_hc` (termina en cada despliegue), y `respaldo` corriendo en espera para que lo dispare una **tarea programada** de Coolify (`respaldo.sh`), con sus avisos de falla.
- **Primer Administrador desde la terminal de Coolify:** el script se compila también en la imagen de la API (`node apps/api/dist/crear-administrador.js`) y usa `DATABASE_URL` si no hay `MIGRATION_DATABASE_URL`: el usuario de la API ya puede crear usuarios, emitir el enlace y auditar. Coolify no permite abrir una terminal en un contenedor que terminó (`migrate`).
- **Clave privada de respaldo por entrada estándar** (`RESPALDO_AGE_IDENTIDAD=/dev/stdin`): se pega en la terminal y no queda escrita en el servidor.
- **Recuperación:** el primer despliegue crea una base vacía; se borra con `dropdb --force`, se restaura y se vuelve a desplegar (probado).
- **Riesgo nuevo:** el panel de Coolify muestra las variables (también la clave clínica) y da terminal en el servidor: equivale a acceso de Administrador. Se documenta usarlo con segundo factor y pocas cuentas, y quitar el log de accesos de su proxy si lo tuviera.
- **Dominio:** `ciep.vezzadev.com` (subdominio del desarrollador, decisión del usuario del 2026-12-15). Registro A sin proxy de Cloudflare (otro proxy cambiaría la IP auditada). Pasar a un dominio de CIEP más adelante solo cambia `DOMINIO` y el dominio en Coolify.
- **Alternativas descartadas:** dejar a Caddy con HTTPS y puertos propios (choca con el proxy de Coolify en 80/443); usar las bases administradas de Coolify y sus respaldos (cifran con una clave que vive en el servidor, contra D-051); un contenedor de herramientas siempre encendido con la contraseña del dueño de la base (más exposición que usar el usuario de la API).

### D-053 · El Administrador ingresa sin segundo factor obligatorio (2026-12-16)

Decisión del usuario, después de avisarle que contradice A10 del prompt maestro y del riesgo: el rol Administrador deja de exigir TOTP; ingresa con correo y contraseña. Dirección lo sigue exigiendo (y Facturación desde la Fase 4).

- **Cómo:** migración `20261217100000` (`rol.requiere_2fa = false` para ADMINISTRADOR) y la regla de Roles que impedía quitarlo queda solo para Dirección. Es configurable: un Administrador puede volver a exigirlo desde **Roles** sin tocar código.
- **Quien ya lo había activado** lo sigue usando (el segundo factor también se pide si la persona lo activó); otro Administrador se lo reinicia desde **Usuarios** (RF-05).
- **Riesgo:** el Administrador tiene todos los permisos, también lo clínico (D-029). Queda protegido solo por la contraseña (argon2id, bloqueo tras 5 intentos, sesión de 30 minutos, auditoría). Se registra en `CUMPLIMIENTO.md` y `faltantes.md` con la recomendación de volver a exigirlo antes de cargar datos reales.
- **Alternativas descartadas:** quitarlo solo en desarrollo (el usuario lo quiso también en producción); quitar la exigencia también a Dirección (no se pidió).
- **Además:** botón para mostrar la contraseña en todos los campos de contraseña (pedido del usuario).

### D-054 · Fase 2: lectura de la validación D0 y plan (2026-12-21)

El usuario escribió "activá la Fase 2" y "D0 aprobada" sin cambios a `docs/fase-2-dai.md` ni respuestas a las preguntas P1 a P12. El prompt maestro (A.10) exige la D0 aprobada antes de planificar: se registra como aprobada el 2026-12-21 y se empieza por la etapa D-plan (`docs/fase-2-plan.md`).

- **Lectura de la D0:** las propuestas de `fase-2-dai.md` se toman como validadas. Las preguntas abiertas se resuelven con la opción más simple y segura (§2 del plan). Las que tocan permisos, privacidad o modelo van como "decisiones para aprobar" (§3) dentro del mismo plan: aprobar el plan las confirma.
- **Coordinación (contradicción con D-045):** el documento de la Fase 2 usa el rol Coordinación, que el usuario eliminó el 2026-12-11. Se mapea al **Profesional Líder** (alcance propio = DAI de los equipos que lidera) y al Administrador. No se crea un rol nuevo de coordinación.
- **Administrador y Dirección:** rigen D-029 (el Administrador puede todo, también en el DAI) y A1 (Dirección lee lo clínico con auditoría). La matriz de `fase-2-dai.md` §11, que les niega informes y plan, queda reemplazada por esta regla, como pide el prompt ("Dirección en el portal DAI sigue la misma regla que en la Fase 1").
- **Supuestos de mayor impacto** (ver el plan):
  - P3: el DAI ve lo mínimo, sin el historial del Centro.
  - P6: los informes siempre pasan por revisión.
  - P7: sin envío automático a terceros; cada PDF que sale queda atado a un registro de envío, con consentimiento (institución) o responsable legal (familia). ⚖
  - P11: sin formulario de postulación.
  - Ocupación del profesional compartida entre turnos y acompañamientos, impuesta por la base.
- **Alternativas descartadas:**
  - esperar respuestas de CIEP para cada pregunta (el usuario dio la D0 por aprobada);
  - un rol "Coordinación DAI" (reintroduce lo que D-045 quitó);
  - verificar solapamientos solo en el servicio (carrera entre dos pedidos);
  - mandar informes por correo desde el sistema (salida de datos de menores sin canal controlado hasta la Fase 3).

### D-055 · Criterios de la etapa D1: directorio DAI e instituciones (2026-12-21)

El usuario aprobó el plan (D-054) con sus ocho decisiones ("Aprobar y seguir D1"). Criterios que se fijaron al implementar:

- **Perfil DAI automático:** todo profesional "DAI" o "Centro y DAI" tiene perfil DAI, también los cargados en la Fase 1 o desde la pantalla del Centro (migración `20261222110000` con un trigger). Si vuelve a "Centro", el perfil queda y el directorio lo muestra inactivo; sumarlo de nuevo desde el portal DAI lo reactiva.
- **Lo que depende de las asignaciones queda cerrado hasta D2:** minutos asignados en 0 (todo DAI activo figura "disponible"), sin alcance "propio" sobre instituciones (el DAI no ve ninguna hasta tener asignaciones) y "vinculados" solo con alcance "todos".
- **Domicilio (RN-D15):** el campo no viaja si el rol no lo ve. Se audita cuando alguien consulta la ficha de otra persona (no al guardar ni al crear). Quien edita la ficha sin ver el domicilio no lo puede borrar: no se envía.
- **Documentación:** archivos cifrados como los adjuntos clínicos, mismos tipos y tope de 20 MB, siempre como descarga auditada. El aviso de vencimiento es diario, una vez por documento, a quienes pueden archivar documentación en el DAI y al propio DAI; el texto no lleva datos del documento.
- **Institución del paciente:** solo se envía si cambió, así una institución que después se archiva sigue en las fichas que la tenían. El alta rápida desde el Centro pide solo el nombre y queda "sin clasificar".
- **Recepción y comunicaciones:** el plan (§5.2) le da `dai_comunicaciones` ver y crear, y ese recurso es clínico. Es la única excepción a RN-16; se deja escrita en el test de la matriz.
- **Catálogo de especialidades en el portal DAI:** ruta propia (`/dai/profesionales/especialidades`) para no exigir un rol en el Centro.
- **Alternativas descartadas:** crear el perfil desde el servicio del Centro (otro módulo escribiendo en tablas del DAI); archivar el perfil al volver a "Centro" (pide un motivo y un usuario que la base no tiene); auditar también las respuestas de alta y edición (ruido sin valor).

### D-056 · Criterios de la etapa D2: solicitudes y asignaciones (2026-12-21)

El usuario aprobó la etapa D1 y pidió seguir con la D2 ("Aprobar y seguir D2"). Criterios que se fijaron al implementar:

- **Modelo por tramos (AD-D03):** `asignacion_dai` une paciente e institución durante un período. Cada DAI es un `tramo_asignacion` con fechas de Córdoba, ambas incluidas. La base impide que dos tramos de una asignación se superpongan (`EXCLUDE`) y que un tramo cerrado se reabra o cambie de DAI (trigger). El cronograma (`cronograma_asignacion`) es de la asignación, no del tramo: al reemplazar pasa al nuevo DAI.
- **Traspaso (RN-D10):** el reemplazo pide la fecha del primer día del nuevo DAI. El tramo anterior termina el día anterior, así que el DAI saliente deja de ver al paciente desde el traspaso. La fecha es hoy o posterior y posterior al inicio del tramo actual. Sin nuevo DAI, la asignación queda **sin cobertura** y vuelve a "sin cubrir" (RN-D17).
- **Alcance "propio" (RN-D14):** el DAI ve solo las asignaciones con un tramo suyo **vigente hoy**: ni antes de que empiece ni después del traspaso o del cierre. Lo mismo rige para sus instituciones y para los pacientes vinculados que ve. El Profesional Líder ve las de los integrantes de los equipos que lidera, también su historial, y solo asigna o reemplaza con esos DAI. Las sugerencias se acotan igual.
- **Advertencias (RF-D23, RN-D01, RN-D03):** se advierte de cinco cosas:
  - franjas fuera de la disponibilidad;
  - choque con otra asignación del DAI;
  - choque con turnos del Centro en las próximas 4 semanas;
  - licencias en esas 4 semanas;
  - documentación vencida.

  Ninguna impide asignar. Con advertencias, sin justificación la API responde 409 con la lista y no guarda nada. Con justificación (10 a 500 caracteres), los códigos y el texto quedan en el tramo o en la franja del cronograma. Las advertencias no nombran pacientes.
- **Documentación vencida:** si `dai_bloquear_doc_vencida` está activo, ese DAI no se sugiere y asignarlo falla (cierra lo pendiente de D-055).
- **Sugerencias (RN-D06):** el orden es determinístico. Va primero quien cubre todas las franjas pedidas dentro de su disponibilidad y sin chocar con su cronograma. Después desempatan, en este orden: más franjas cubiertas, zona de la institución, especialidad pedida, documentación al día, menos minutos asignados y apellido. Cada candidato trae sus motivos. Las franjas se pueden cambiar para recalcular. La decisión es de quien asigna.
- **Fechas:** asignar, reemplazar y cambiar el cronograma rigen desde hoy en adelante; no hay carga retroactiva. Cerrar acepta una fecha pasada, siempre que sea posterior al último tramo registrado, porque cortar el acceso antes es seguro. Un cambio de cronograma cierra la vigencia de lo anterior el día previo. Lo que todavía no había empezado se anula, no se borra.
- **Solicitud:** sin institución elegida, toma la de la ficha del paciente. La necesidad puede tener datos clínicos: se cifra (contexto `solicitud_dai:<id>`) y cada lectura del detalle se audita como lectura clínica. La búsqueda de pacientes para cargarla devuelve solo nombre, apellido e institución. La solicitud pasa a "cubierta" al asignarla y se cancela con motivo. Prioridad 1 es la más urgente, como la lista de espera del Centro.
- **Minutos asignados (RN-D05):** son los minutos semanales del cronograma vigente hoy en las asignaciones donde el DAI tiene un tramo vigente hoy. Con eso el directorio ya muestra "parcial" o "asignado". La ocupación compartida con la agenda del Centro sigue para D3.
- **Avisos:** en la app, sin datos del paciente. El DAI entrante recibe "acompañamiento nuevo", con enlace. El saliente recibe "termina tu acompañamiento", sin enlace porque deja de verlo. También se avisa el cambio de cronograma y el cierre.
- **Permisos:** reemplazar es `dai_asignaciones.editar`, cerrar es `dai_asignaciones.archivar` y el cronograma se cambia con `dai_cronograma.editar` (como en el catálogo del plan §5). Sugerir pide `dai_asignaciones.crear`.
- **Alternativas descartadas:**
  - Guardar el DAI en la asignación y llevar el historial aparte: se pierde la garantía de la base sobre la superposición.
  - Que el DAI vea también la asignación por empezar: lo contradice RN-D14, "asignación vigente".
  - Bloquear la asignación ante una advertencia: el documento pide confirmar con justificación.
  - Permitir asignaciones retroactivas: darían acceso a datos sobre fechas pasadas sin necesidad.

### D-057 · Criterios de la etapa D3: cronograma y acompañamientos (2026-12-24)

El usuario aprobó la etapa D2 y pidió seguir con la D3 ("Aprobar y seguir D3"). Criterios que se fijaron al implementar:

- **Ocupación compartida (RN-D02, RF-D37, AD-D09):** `ocupacion_profesional` guarda el rango ocupado de cada profesional, venga de un turno del Centro o de un acompañamiento, con un `EXCLUDE` que impide superponer dos. Triggers mantienen la tabla desde `turno` y `acompanamiento`; la aplicación no escribe en ella. La agenda del Centro responde 409 `CONFLICTO_ACOMPANAMIENTO` y sus horarios libres descuentan los acompañamientos, pero **no los muestra** (no son del Centro).
- **Generación (RF-D31, RN-D07):** una función de la base (`generar_acompanamientos`) crea las jornadas de una asignación entre dos fechas, solo dentro de un tramo y de la vigencia del cronograma, y sin duplicar. Se genera hasta un horizonte configurable (`dai_horizonte_semanas`, 4) al asignar, reemplazar o cambiar el cronograma; la tarea diaria lo extiende. El titular es el DAI del tramo.
- **Sin cobertura:** si el titular tiene licencia, un turno o otro acompañamiento a esa hora, la jornada nace (o queda) **sin cobertura**, sin ocupar su agenda, y figura en la vista "Sin cobertura". Una franja fuera de la disponibilidad no la deja sin cobertura: ya se justificó al asignar (RN-D03). Cargar una licencia avisa en la app a los Líderes del DAI; anularla y la tarea diaria vuelven a cubrir lo que se pueda.
- **Cambios en la asignación:** reemplazar, cerrar o cambiar el cronograma cancelan con motivo las jornadas programadas desde la fecha que rige (se pierden sus suplencias) y generan las nuevas. Nada se borra.
- **Registro (RF-D33, RF-D34, RN-D08, RN-D09):** registra quien cubre la jornada (el suplente si hay; si no, el titular), desde el inicio del día de la jornada hasta su fin más el plazo (`dai_plazo_registro_horas`, 48). Antes del fin responde "todavía no"; vencido el plazo, "fuera de plazo". Llegada y salida son opcionales. El DAI elige entre **realizado, paciente ausente y suspendido por la institución**; un resultado distinto de "realizado" lleva motivo, que se cifra. Las ausencias del DAI las registra coordinación (no tiene sentido que se las cargue el ausente).
- **Un solo registro y correcciones:** el resultado no se edita. El Líder o el Administrador **corrigen** (o registran una jornada que nadie cargó) con motivo, desde el inicio de la jornada; cada corrección queda en `correccion_acompanamiento`. Nadie corrige una jornada propia.
- **Sin cubrir al terminar:** una jornada sin cobertura que terminó sin suplente se registra sola como "DAI ausente con aviso" (registro automático, sin usuario), para que los reportes de D6 la cuenten.
- **Acceso (RN-D14 estricto):** registrar exige ver al paciente: tramo vigente hoy o suplencia en curso (desde el día de la jornada hasta que vence su plazo). Si un DAI deja la asignación, sus jornadas pendientes las corrige el Líder. En la agenda, una jornada cuyo paciente no se puede ver figura como "Reservado".
- **Suplente (RF-D35, CU-D09):** el Líder elige entre los DAI de sus equipos y el Administrador entre todos, sin el titular ni uno mismo. Se rechaza un suplente con licencia ese día u ocupado a esa hora; la pantalla ofrece solo los libres. El suplente recibe un aviso en la app, sin datos del paciente; quitarlo devuelve la jornada al titular si puede.
- **Novedades (RF-D36):** breves (hasta 1000 caracteres), cifradas y de solo agregado; las cargan quien cubre y coordinación.
- **Cobertura del paciente (P12, A6):** al registrar se copia la cobertura vigente solo si hay exactamente una; si hay varias o ninguna, queda vacía para la Fase 4.
- **Pacientes del DAI (P3):** lista y ficha con nombre, edad, institución, asignaciones con su cronograma y los vínculos que reciben avisos (nombre, relación y teléfono). Ver la ficha se audita. El plan de acompañamiento queda para D5.
- **Alternativas descartadas:**
  - Generar desde la aplicación: la función de la base es idempotente y no deja huecos si se corta a mitad.
  - Que la generación falle ante un conflicto: la jornada queda sin cobertura y coordinación decide.
  - Que el DAI edite su registro dentro del plazo: se pierde el rastro; la corrección deja historial.
  - Mostrar los acompañamientos en la agenda del Centro: mezcla portales y datos de pacientes del DAI.

### D-058 · Criterios de la etapa D4: uso desde el celular y sin conexión (2026-12-24)

El usuario aprobó la etapa D3 y pidió seguir con la D4 ("Aprobar y seguir D4"). Criterios que se fijaron al implementar (plan §6.4):

- **Vista Hoy (RNF-D01):** `GET /dai/hoy` trae las jornadas de hoy de quien cubre (titular o suplente) y las de días anteriores que todavía están en plazo sin registrar ("Te faltan registrar"). Llegada, salida y "realizado" son un toque cada uno. Llegada y salida solo se ofrecen el mismo día, para que la hora del toque sea la real. La lista vive solo en la memoria de la página.
- **Qué se puede hacer sin señal (RNF-D02, P9):** llegada, salida y resultado "realizado". Los otros resultados llevan un motivo y las novedades son texto libre: pueden tener datos de salud, así que necesitan conexión y no se guardan en el celular.
- **Cola cifrada en el celular (RNF-D03):** IndexedDB `ciep-sin-conexion` guarda por jornada solo el id, las horas y el resultado, cifrados con AES-GCM. La clave se crea en el navegador con WebCrypto, **no se puede exportar** y queda atada al usuario (dato adicional del cifrado). Lo guardado vence a las 12 horas (`dai_sin_conexion_vencimiento_horas`, configurable de 1 a 48) y se borra al enviarse, al salir y al entrar con otro usuario.
- **Sincronización:** `POST /dai/acompanamientos/sincronizar` recibe hasta 50 registros y responde **uno por uno** (aceptado o rechazado con código). Cada uno va en su propia transacción y vuelve a validar todo: que quien envía cubre la jornada, el plazo de RN-D09, que las horas caigan entre el inicio del día y ahora (con 5 minutos de tolerancia para el reloj del celular), que no esté ya registrada con otro resultado y que la hora del celular no tenga más de 12 horas. Es idempotente: reenviar lo mismo no escribe nada. Lo aceptado queda con `sin_conexion = true`, `hora_dispositivo` y auditoría con `{sinConexion: true}`. Lo rechazado sale de la cola y se le muestra al DAI.
- **Nada de la API en el celular (RNF-D03):** todas las respuestas de la API llevan `Cache-Control: no-store` y sin ETag. El service worker (`/sw.js`, solo en producción) guarda únicamente los archivos de la app (index.html, `/assets`, imágenes y fuentes) para que abra sin señal; nunca `/api` ni `/health`. Al instalarse precarga la app, así funciona aunque el DAI haya entrado una sola vez. Con un index.html nuevo borra los archivos viejos. La CSP de Caddy suma `worker-src 'self'` y `manifest-src 'self'`.
- **Sesión (RNF-D03):** la sesión del servidor sigue igual (30 minutos sin actividad, cierre remoto, 2FA). En el navegador se suma un bloqueo por inactividad: a los 30 minutos sin tocar la pantalla se cierra la sesión aunque no haya señal. Lo guardado sin señal **no** se borra por inactividad: se envía al volver a entrar. Al tocar **Salir** con registros pendientes se avisa que se van a borrar.
- **Sin señal al abrir:** si la app abre sin conexión y no puede confirmar la sesión, muestra "Sin conexión" con un botón para reintentar; no muestra datos.
- **Sin manifiesto de instalación:** el sistema no tiene íconos cuadrados (los logos son apaisados), así que no se agrega todavía el manifiesto para "instalar como app". La app ya funciona desde el navegador del celular y abre sin señal.
- **Alternativas descartadas:**
  - Guardar la agenda del día en el celular para verla sin señal: expone nombres de pacientes en un dispositivo personal (RNF-D03).
  - Permitir todos los resultados sin señal: el motivo puede tener datos de salud.
  - Rechazar todo el lote si un registro falla: un registro viejo frenaría los demás.
  - Guardar la clave en `localStorage` o derivarla de la contraseña: se puede leer o exige pedirla de nuevo sin señal.
  - Mantener la sesión abierta sin límite mientras no haya señal: un celular perdido quedaría con la sesión abierta.

### D-059 · Dirección ingresa sin segundo factor obligatorio (2026-12-28)

Decisión del usuario: Dirección ingresa con correo y contraseña, como los demás roles. Cambia A10 del prompt maestro y completa D-053.

- **Cómo:** migración `20261228100000` (`rol.requiere_2fa = false` para DIRECCION) y se quita la regla que dejaba fija la casilla en Roles. Se puede volver a exigir desde **Roles** sin tocar código.
- **Quien ya lo había activado** lo sigue usando hasta que un Administrador se lo reinicie desde **Usuarios** (RF-05).
- **Riesgo:** Dirección lee todo lo clínico (A1). Con D-053, ningún rol exige hoy un segundo factor. Quedan la contraseña (argon2id), el bloqueo tras 5 intentos, la sesión de 30 minutos y la auditoría. Se recomienda volver a exigirlo antes de cargar datos reales (`faltantes.md`).
- **Alternativa descartada:** cambiarlo solo en la base local; la regla de Roles lo impedía y no llegaría a producción.

### D-060 · Mapa de DAI e instituciones (2026-12-28)

Pedido del usuario: ver a los DAI y a los colegios en un mapa como el "Mapa de Contenedores" de Suelosur. El plan de la Fase 2 dejaba los mapas afuera; el usuario pidió hacerlo antes de D5, y con eso aprobó D4.

- **Quién lo ve:** "es solo para Dirección". Recurso `dai_mapa` (ver y editar) para Dirección y el Administrador, que tiene todo (D-029). Se cambia desde Roles.
- **Domicilio (cambia RN-D15):** Dirección pasa a ver el domicilio de los DAI, en el mapa y en la ficha. Sin `dai_domicilio.ver` sobre todos, el mapa trae solo instituciones.
- **Ubicación automática:** el usuario eligió buscar también los domicilios de los DAI en OpenStreetMap, avisado de que salen a un servicio externo. Lo hace el servidor, a un pedido por segundo, y manda solo la dirección. Se busca al abrir el mapa y se guarda.
- **Precisión:** primero Córdoba capital y después los alrededores. Sin altura, o fuera de la capital si la dirección no nombra la localidad, el punto queda como aproximado. Lo que no aparece se marca a mano.
- **Cambio de domicilio:** se guarda el texto buscado; si el domicilio cambia, el punto deja de valer y se busca de nuevo. No hizo falta tocar los módulos que editan personas o instituciones.
- **Producción:** la CSP de Caddy permite imágenes de `tile.openstreetmap.org`. Dependencia nueva: `leaflet` (la misma de Suelosur), que se descarga solo al abrir el mapa.
- **Alternativas descartadas:** guardar las coordenadas en `persona` (la comparten los pacientes); buscar desde el navegador (expone más datos y no respeta el límite del servicio); buscar esquinas con Overpass como Suelosur (se marca a mano).

### D-061 · Dirección puede hacer todo (2026-12-28)

Decisión del usuario: "Dirección debería poder hacer todo, incluso crear una institución". El rol recibe todos los permisos del catálogo con alcance "todos" en los dos portales, igual que el Administrador (D-029). Reemplaza la lectura de A1.

- **Qué suma:** crear, editar y archivar en todos los módulos; escribir lo clínico (historial, plan, informes), y gestionar usuarios, roles y configuración.
- **Cómo:** migración `20261228120000`, solo datos de `rol_permiso`. Se puede acotar desde **Roles**. Un recurso nuevo no se suma solo: cada migración que agregue permisos tiene que dárselos también a Dirección.
- **Se mantiene:** la auditoría de cada lectura clínica y cada cambio. El Administrador sigue siendo el único rol que no puede perder la gestión de usuarios.
- **Autoría clínica:** igual que el Administrador, para cargar una entrada del historial necesita una ficha de profesional vinculada a su usuario (es quien firma) y no edita entradas de otro autor. No es un permiso: es la regla del historial (D-048).
- **Riesgo:** con D-059, otra cuenta con todos los permisos entra solo con contraseña. Se recomienda exigirle el segundo factor antes de cargar datos reales (`faltantes.md`).
- **Alternativa descartada:** darle solo el alta de instituciones; el usuario pidió todo.

### D-062 · Arreglos de la auditoría de interfaz (2026-12-28)

Pedido del usuario ("fix de todo") sobre la auditoría técnica del frontend. No cambia permisos, datos ni la API.

- **Título de la pestaña:** dice la pantalla ("Ficha del paciente · CIEP CENTRO"), nunca el nombre del paciente, porque queda en el historial del navegador. Al cambiar de pantalla, el foco pasa al contenido (`shared/ui/useMarco.ts`).
- **Barra en el celular:** deja de estar fija y no muestra el nombre del usuario; con el texto agrandado tapaba media pantalla.
- **Descarga por partes:** las pantallas del Centro van en un archivo aparte (`RutasCentro`). El portal DAI queda en el principal a propósito: es el que tiene que abrir sin señal (D-058) y el service worker solo precarga lo que nombra `index.html`.
- **Pestañas:** son botones con `aria-pressed`, no pestañas ARIA: filtran la misma vista. Alternativa descartada: el patrón completo de pestañas con flechas, más código para el mismo resultado.
- **Confirmaciones:** `DialogoConfirmar` reemplaza los cuadros del navegador, con el motivo obligatorio donde ya lo era.

### D-063 · Barra de navegación reorganizada (2026-12-31)

Pedido del usuario: "quiero que el header quede mejor organizado". No cambia permisos, rutas ni la API.

- **Qué se ve:** en el Centro quedan a la vista Inicio, Agenda, Pacientes, Admisiones, Alertas y Mensajes. **Gestión** reúne Reportes, Equipos, Profesionales, Consultorios y Financiadores; **Sistema**, Usuarios, Roles, Configuración y Auditoría. Si a un rol le queda una sola opción en un menú, se muestra como enlace directo.
- **Cuenta:** nombre, rol, "Cambiar de portal" y "Salir" van en un menú. En el celular el botón muestra las iniciales (sigue sin mostrar el nombre, D-062).
- **DAI:** sus opciones entran en un renglón, sin agrupar.
- **Cómo:** un solo componente para los dos portales (`shared/ui/Barra.tsx`) y el `popover` del navegador, sin dependencias. Sin soporte (iOS 16 o anterior), las opciones quedan todas a la vista.
- **Alternativa descartada:** menú lateral; ocupa ancho en la agenda y cambia más de lo pedido.

### D-064 · Cada administrador puede cambiar sus propios accesos (2026-12-31)

Pedido del usuario: "quiero que se puedan editar los permisos de los usuarios ya existentes". Los de los demás ya se podían editar; los propios estaban bloqueados y, con un solo Administrador, nadie podía sumarle un portal.

- **Qué cambia:** quien puede editar usuarios edita también sus accesos desde **Usuarios**, igual que ya puede editar su propio rol (D-029).
- **Se mantiene:** el servidor rechaza el cambio si uno se queda sin ver o editar usuarios en el Centro. Nadie puede desactivarse a sí mismo. Todo cambio queda auditado.
- **Alternativa descartada:** permisos por persona; los permisos siguen siendo del rol (`rol_permiso`).

### D-065 · Criterios de interfaz comunes a los dos portales (2026-12-31)

Pedido del usuario: "quiero que veas puntos débiles del diseño y arregla eso". Se revisaron 33 pantallas en computadora y celular y se unificó lo que cambiaba de una a otra, sin tocar la identidad.

- **Listados:** el nombre abre la ficha (se quitaron las columnas "Ver"); las demás acciones van a la derecha. La paginación es un solo componente (`Paginacion`) y sus botones aparecen solo si hay más de una página.
- **Color con significado:** amarillo es "requiere atención" (`Alerta tipo="aviso"`, `.etiqueta-advertencia`), rojo es error o vencido, celeste es información y gris es un dato neutro (`.etiqueta`).
- **Formularios y filtros:** los campos sueltos tienen un ancho máximo de 36rem; en el celular los filtros completan cada renglón.
- **Textos:** los códigos internos (RN-04, A7) no se muestran en pantalla; quedan en el código y en `docs/`.
- **Pendiente:** en el celular, las tablas anchas (Usuarios, Auditoría, Reportes) se siguen desplazando hacia el costado.

### D-066 · Series de turnos por cantidad de sesiones (2026-12-31)

Pedido del usuario: "quiero que también se pueda configurar la cantidad de sesiones". Amplía RF-41 y D-047.

- **Fin de la serie:** en una fecha (como antes) o al completar una cantidad de 2 a 53 sesiones, contando la primera. Una u otra, no las dos. Sigue el tope de un año.
- **Fechas ocupadas:** con "saltar esas fechas", lo omitido no cuenta como sesión y la serie se extiende hasta completar la cantidad, sin pasar el año. Por fecha de fin no cambia nada: se agendan las demás.
- **Sin migración:** `serie_turnos.fecha_fin` guarda la fecha de la última sesión creada.
- **Alternativa descartada:** contar las fechas omitidas como sesiones; quedaban menos que las pedidas.
