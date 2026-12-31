# Modelo de datos

Modelo entidad–relación de la **Fase 1**, con los ajustes A2 a A9. Se actualiza fase por fase. Última actualización: 2026-12-14 (Etapa 9: sin cambios al modelo). El diagrama general incluye entidades previstas; el detalle de implementación al final distingue lo existente.

## Convenciones

- Claves primarias `uuid`, salvo `evento_auditoria` (`bigint`, secuencial, para tener un orden estable).
- Fechas y horas en `timestamptz` (UTC). La conversión a `America/Argentina/Cordoba` se hace solo en pantalla.
- Nombres de tablas y columnas en español, en singular y en `snake_case`.
- Nada clínico se elimina: llevan `archivado_en` y se versionan.
- `sede_id` nullable y sin lógica en `paciente`, `profesional`, `turno` y `consultorio` (AD-10).
- Las migraciones de una fase son aditivas (ver `PROMPT_CIEP_MAESTRO.md`, A.5).

## Diagrama

```mermaid
erDiagram
  USUARIO ||--o{ ACCESO_USUARIO : tiene
  PORTAL ||--o{ ACCESO_USUARIO : habilita
  ROL ||--o{ ACCESO_USUARIO : asigna
  ROL ||--o{ ROL_PERMISO : define
  PERMISO ||--o{ ROL_PERMISO : "recurso+accion"
  USUARIO ||--o{ SESION : abre
  USUARIO |o--o| PROFESIONAL : "se vincula"
  USUARIO ||--o{ EVENTO_AUDITORIA : genera

  PERSONA ||--o| PACIENTE : es
  PERSONA ||--o| PROFESIONAL : es
  PERSONA ||--o{ VINCULO_PACIENTE : "A2"
  PACIENTE ||--o{ VINCULO_PACIENTE : tiene
  FINANCIADOR ||--o{ COBERTURA_PACIENTE : "A5"
  PACIENTE ||--o{ COBERTURA_PACIENTE : tiene
  PROFESIONAL }o--o{ ESPECIALIDAD : ejerce
  PROFESIONAL ||--o{ DISPONIBILIDAD : declara
  PROFESIONAL ||--o{ LICENCIA : registra

  PACIENTE ||--o{ ADMISION : inicia
  ADMISION ||--o{ CAMBIO_ESTADO_ADMISION : historial
  PACIENTE ||--o{ CONSENTIMIENTO : firma
  CONSENTIMIENTO_TIPO ||--o{ CONSENTIMIENTO : clasifica
  PACIENTE ||--o{ ASIGNACION_PACIENTE : caseload
  PROFESIONAL ||--o{ ASIGNACION_PACIENTE : atiende
  EQUIPO ||--o{ ASIGNACION_PACIENTE : atiende

  LUGAR ||--o{ CONSULTORIO : "sede o externo"
  CONSULTORIO ||--o{ TURNO : aloja
  PROFESIONAL ||--o{ TURNO : agenda
  TIPO_TURNO ||--o{ TURNO : "A7"
  SERIE_TURNOS ||--o{ TURNO : agrupa
  TURNO |o--o| TURNO : "reprogramado_desde RN-05"
  ADMISION ||--o{ TURNO : "evaluación A7"
  TURNO ||--|{ TURNO_PARTICIPANTE : "A8"
  PACIENTE ||--o{ TURNO_PARTICIPANTE : participa
  COBERTURA_PACIENTE ||--o{ TURNO_PARTICIPANTE : "A6 copia al realizarse"

  REGLA_ALERTA ||--o{ ALERTA : dispara
  PACIENTE ||--o{ ALERTA : tiene
  ALERTA ||--o{ GESTION_ALERTA : registra

  PACIENTE ||--o{ ENTRADA_CLINICA : tiene
  TURNO ||--o{ ENTRADA_CLINICA : "origina RN-07"
  ENTRADA_CLINICA ||--o{ VERSION_ENTRADA : "RN-08"
  PACIENTE ||--o| PLAN_TERAPEUTICO : tiene
  PLAN_TERAPEUTICO ||--o{ VERSION_PLAN : "RF-33 (objetivos en la versión)"
  ADMISION ||--o| VERSION_PLAN : "plan inicial"
  ADJUNTO }o--o| ENTRADA_CLINICA : adjunta
  PACIENTE ||--o{ ADJUNTO : "D-043 Adjuntar otros"
  ADJUNTO ||--o| CONSENTIMIENTO : respalda
  PACIENTE ||--o{ ACCESO_EMERGENCIA : "RF-07"
  USUARIO ||--o{ ACCESO_EMERGENCIA : solicita

  EQUIPO ||--o{ INTEGRANTE_EQUIPO : "RN-19 superior_id, es_lider (D-045)"
  EQUIPO ||--o{ ACCION_PERMITIDA : "RF-62"
  CONVERSACION ||--o{ MENSAJE : contiene
  CONVERSACION ||--o{ PARTICIPANTE_CONVERSACION : integra
  EQUIPO ||--o{ AVISO : "RF-65 o todo el centro"
  USUARIO ||--o{ NOTIFICACION : "A3/A4 outbox"

  PERSONA { uuid id PK
    text documento
    date nacimiento
    text contacto }
  PACIENTE { uuid persona_id PK
    text estado "incluye RIESGO_ABANDONO"
    text institucion_educativa_texto
    uuid sede_id "AD-10"
    timestamptz archivado_en }
  VINCULO_PACIENTE { uuid paciente_id
    uuid persona_id
    text tipo_vinculo
    bool es_responsable_legal
    bool es_responsable_pago
    bool accede_portal
    bool recibe_avisos
    date desde
    date hasta }
  PROFESIONAL { uuid persona_id PK
    text matricula
    text tipo "CENTRO|DAI"
    uuid sede_id }
  TURNO { uuid id PK
    uuid profesional_id
    uuid profesional_atendio_id "A6"
    uuid consultorio_id
    tstzrange rango "EXCLUDE gist"
    text modalidad
    text enlace
    text estado
    uuid sede_id }
  TURNO_PARTICIPANTE { uuid turno_id
    uuid paciente_id
    tstzrange rango "EXCLUDE paciente"
    uuid cobertura_paciente_id "A6/A8"
    text asistencia "RN-09" }
  NOTIFICACION { uuid id PK
    uuid usuario_id "o contacto_externo"
    text canal
    text tipo
    text estado
    int intentos
    text clave_idempotencia UK }
  EVENTO_AUDITORIA { bigint id PK
    uuid usuario_id
    text accion
    text recurso
    uuid paciente_id
    inet ip
    timestamptz fecha "solo INSERT" }
  PROFESIONAL ||--o| PERFIL_DAI : "Fase 2 (D1)"
  PERFIL_DAI ||--o{ ZONA_DAI : trabaja
  ZONA ||--o{ ZONA_DAI : en
  PERFIL_DAI ||--o{ DOCUMENTO_DAI : "cifrado"
  ZONA |o--o{ INSTITUCION : ubica
  INSTITUCION ||--o{ CONTACTO_INSTITUCION : tiene
  INSTITUCION ||--o{ REQUISITO_INSTITUCION : pide
  INSTITUCION |o--o{ PACIENTE : "institucion_id"
  PERFIL_DAI { uuid profesional_id PK
    text titulo
    smallint radio_km
    timestamptz archivado_en }
  DOCUMENTO_DAI { uuid id PK
    text tipo
    date vence_el
    bytea contenido "cifrado"
    timestamptz avisado_en }
  INSTITUCION { uuid id PK
    text nombre
    text tipo
    uuid zona_id
    bool creada_por_migracion
    timestamptz archivada_en }
```

## Tablas de apoyo (no dibujadas)

| Tabla | Para qué |
| --- | --- |
| `configuracion.agenda_horario_centro` | Horario de atención por día de la semana (RN-04), editable desde Configuración. Implementado en la Etapa 5 como clave de `configuracion` en lugar de tabla propia |
| `configuracion` | Parámetros del sistema: plazo de edición de evolutivas (48 h), duración del acceso de emergencia (2 h), tiempo de sesión, bloqueo por intentos |
| `consentimiento_tipo` | Catálogo de consentimientos requeridos para el ingreso (RN-12) |
| `aviso` | Avisos generales o por equipo (RF-65) |
| `codigo_recuperacion` | Recuperación de contraseña, con vencimiento y un solo uso |
| `usuario_totp` y `codigo_respaldo_2fa` | Secreto TOTP cifrado y códigos de respaldo con hash (A10). Implementadas en la Etapa 2 |
| `catalogo_*` | Estados y tipos con CHECK abierto cuando la fase siguiente puede sumar valores (A9) |

## Notas por ajuste

| Ajuste | Cómo se refleja |
| --- | --- |
| A1 | Es dato del seed: `rol_permiso` del Administrador sin permisos clínicos; Dirección con lectura clínica auditada |
| A2 | `vinculo_paciente` reemplaza a `responsable_legal` |
| A3 / A4 | `notificacion` con CHECK de destinatario único y `clave_idempotencia`; es la outbox |
| A5 | `financiador` incluye "Particular"; `cobertura_paciente` con vigencia y EXCLUDE sobre (paciente, financiador, rango) |
| A6 | `turno.profesional_id` agendado y `turno.profesional_atendio_id` efectivo; la cobertura se fija al marcar realizado |
| A7 | `tipo_turno.codigo = 'EVALUACION_ADMISION'` junto a individual, grupal y taller |
| A8 | `turno_participante` con asistencia y cobertura por paciente; todo turno tiene al menos uno |
| A9 | `portal.codigo` sin CHECK cerrado; seed con `CENTRO` y `DAI` |
| AD-10 | `sede_id` nullable reservado |

## Invariantes a nivel base de datos

- **Solapamientos** (RN-01, RN-02, RN-03): `EXCLUDE USING gist` sobre profesional, consultorio y paciente con `tstzrange`, ignorando turnos cancelados y reprogramados. Requiere `btree_gist`. Implementado en la Etapa 5.
- **Auditoría de solo agregado** (AD-05): trigger BEFORE UPDATE/DELETE que lanza error y sin permisos de UPDATE/DELETE para el rol de la aplicación.
- **Sin borrado físico de lo clínico** (RN-18): sin DELETE para el rol de la aplicación en tablas clínicas.
- **Jerarquía** (RN-19): un solo `superior_id` por integrante y equipo; los ciclos se rechazan en el servicio con una consulta recursiva y tienen test.
- **Cobertura**: una sola vigente por paciente y financiador.
- **Notificación**: exactamente un destinatario (usuario o contacto externo) y clave de idempotencia única.

## Estado de implementación

### Etapa 1 (migraciones `20261130120000` y `20261130120100`)

Implementado: `portal`, `rol`, `usuario`, `acceso_usuario`, `sesion`, `codigo_recuperacion`, `permiso`, `rol_permiso`. El resto del diagrama sigue siendo plan.

Diferencias respecto del plan de la Etapa 0:

- `portal.disponible` (boolean): `false` muestra "Próximamente" (RF-04). DAI está en `false` hasta la Fase 2.
- `rol.codigo` (único) y `rol.requiere_2fa`, `rol.es_sistema`. El seed de roles forma parte de la migración (catálogo del sistema, no dato de ejemplo).
- `usuario.estado` ∈ `PENDIENTE` (invitado, sin contraseña), `ACTIVO`, `INACTIVO`. Un `ACTIVO` siempre tiene `password_hash` (CHECK). `usuario.correo` es `citext` único (no distingue mayúsculas).
- `usuario.intentos_fallidos` y `usuario.bloqueado_hasta` implementan el bloqueo temporal (RF-02).
- `sesion` guarda solo el hash SHA-256 del token, el token CSRF, IP, agente, última actividad, vencimiento absoluto y revocación.
- `codigo_recuperacion.tipo` ∈ `RECUPERACION`, `INVITACION`; se guarda solo el hash del token.
- `rol_permiso.alcance` ∈ `todos`, `propio`; la ausencia de fila significa "sin acceso" (D-013).
- Todas las claves foráneas son `RESTRICT`: nada se borra en cascada. Los usuarios se desactivan, no se eliminan.

### Etapa 2 (migraciones `20261201100000`, `20261201100100` y `20261201100200`)

Implementado: `evento_auditoria`, `usuario_totp`, `codigo_respaldo_2fa`, `configuracion`, `acceso_emergencia`, más columnas nuevas en `sesion` y `rol`, y la matriz completa de `permiso` y `rol_permiso`.

- `evento_auditoria`: `id` bigint identity, `ocurrio_en`, `usuario_id`, `accion` (mayúsculas y guiones bajos), `categoria` ∈ ACCESO, CAMBIO, LECTURA_CLINICA, EXPORTACION, EMERGENCIA, SEGURIDAD; `resultado` ∈ OK, FALLIDO, DENEGADO; `portal`, `recurso`, `recurso_id`, `paciente_id`, `ip` (inet) y `detalle` jsonb (objeto, máx. 4 KB). Sin claves foráneas (D-022). Trigger `rechazar_modificacion` en UPDATE, DELETE y TRUNCATE; el rol de la aplicación solo tiene SELECT e INSERT. Índices por fecha, usuario, paciente y acción.
- `acceso_emergencia`: usuario, paciente (sin FK hasta la Etapa 3), motivo (10 a 500 caracteres), `concedido_en`, `expira_en` (mayor que el otorgamiento) e IP. Mismas protecciones de solo agregado.
- `usuario_totp`: secreto cifrado con AES-256-GCM, `confirmado_en` (nulo = enrolamiento sin terminar) y `ultimo_paso` (anti repetición). `codigo_respaldo_2fa`: solo hash, `usado_en`.
- `sesion.segundo_factor_en` (nulo = sesión a medias) e `intentos_2fa`.
- `configuracion`: clave, valor jsonb, descripción. Clave inicial `acceso_emergencia_minutos` = 120.
- `rol.activo` y nombre único sin distinguir mayúsculas; `rol.codigo` admite dígitos. `permiso`: 17 recursos y 51 combinaciones recurso/acción (incluye `profesionales_datos_basicos`).
- Roles de base de datos: `ciep_app` (grupo, sin login) y `ciep_api` (login de la API, creado por `db:rol-app`). Ver D-021.

### Etapa 3 (migraciones `20261202100000` y `20261202100100`)

Implementado: `persona`, `especialidad`, `profesional`, `profesional_especialidad`, `disponibilidad`, `licencia`, `paciente`, `financiador`, `cobertura_paciente`, `vinculo_paciente` y el recurso de permisos `financiadores`.

- `persona`: nombre, apellido, `documento_tipo` y `documento_numero` (van juntos o ninguno; sin unicidad: RF-28 advierte), `fecha_nacimiento`, `email` (citext), teléfono y domicilio.
- `profesional` (PK = `persona_id`): `usuario_id` único y opcional, `matricula`, `tipo` ∈ CENTRO, DAI, AMBOS, `estado` ∈ ACTIVO, INACTIVO, `sede_id` reservado (AD-10).
- `disponibilidad`: `dia_semana` 1 a 7, `minuto_desde` y `minuto_hasta` (0 a 1440); `EXCLUDE` gist impide franjas superpuestas del mismo profesional y día. `licencia`: tipo, `desde`, `hasta`, motivo y anulación lógica.
- `paciente` (PK = `persona_id`): `institucion_educativa` (texto), `observaciones` administrativas, `archivado_en`, `archivado_por` y `motivo_archivo`, `sede_id` reservado. Sin `estado` hasta la Etapa 4.
- `financiador`: nombre único (sin distinguir mayúsculas), tipo ∈ OBRA_SOCIAL, PREPAGA, PROGRAMA_ESTATAL, PARTICULAR, CUIT opcional, `activo`, `es_sistema`. "Particular" lo crea la migración.
- `cobertura_paciente`: financiador, plan, número de afiliado, `vigente_desde`, `vigente_hasta`; `EXCLUDE` impide superposición por paciente y financiador.
- `vinculo_paciente` (A2): `tipo_vinculo`, las cuatro marcas, `desde`, `hasta`; `EXCLUDE` impide superponer a la misma persona con el mismo paciente; un paciente no se vincula consigo mismo.
- Todas las claves foráneas son `RESTRICT`; los registros se finalizan, anulan o archivan, nunca se eliminan.

### Etapa 4 (migraciones `20261208100000` a `20261208100200`)

- `admision`: paciente, siete estados, prioridad 1 a 5 y fecha de espera; índice parcial de única admisión abierta por paciente. El estado pertenece a la admisión, no se duplicó en paciente.
- `cambio_estado_admision`: estado, fecha UTC, usuario responsable y motivo. Trigger contra UPDATE/DELETE y permisos de aplicación de solo lectura/alta.
- `asignacion_paciente`: paciente, profesional, desde/hasta, usuario responsable y equipo de origen opcional. Unicidad parcial de asignación vigente por paciente/profesional e índice por profesional.
- `equipo` e `integrante_equipo`: nombre y composición inicial para RF-27; jerarquías y cambios de composición pendientes de Etapa 8. Una asignación de equipo se materializa por integrante conservando su origen; el diagrama general expresa la relación conceptual.
- `consentimiento`: paciente, persona firmante, tipo, vigencia, usuario/fecha de registro, revocación y motivo. Desde `20261209100000` su archivo vive en `adjunto` (`adjunto_id`, único y obligatorio). `consentimiento_tipo` no se crea: tipos requeridos configurables en JSON.
- `plan_inicial_admision`: una entrada inicial por admisión con contenido y autor/fecha, accesible solo con permiso clínico. Desde la Etapa 6 (D-048) el plan inicial es una versión de `plan_terapeutico` con `admision_id`; esta tabla queda como legado (`contenido` nulo y `migrado_en` tras `db:cifrar-legado`) y la aplicación ya no la escribe.
- `configuracion.admision_consentimientos_requeridos`: lista JSON no vacía de tipos exigidos, inicialmente `["TRATAMIENTO"]`. Sin modificaciones a las matrices de permisos de etapas previas.

### Ajuste de roles (migración `20261211100000`, D-045)

- `integrante_equipo.es_lider` (booleano, falso por defecto) con índice único parcial: a lo sumo un líder por equipo. El alcance `propio` del Profesional Líder suma los pacientes asignados a los integrantes de los equipos que lidera.
- `rol`: `COORDINACION` pasa a `PROFESIONAL_LIDER` ("Profesional Líder", mismo id); `ADMINISTRATIVO` se muestra como "Recepción". Matriz `rol_permiso` nueva para Dirección, Profesional Líder, Recepción y Profesional; la bajada restaura la anterior.

### Ajuste de la Etapa 4 · "Adjuntar otros" (migración `20261209100000`, D-043)

- `adjunto`: paciente, `categoria` ∈ ADMINISTRATIVO, CLINICO, CONSENTIMIENTO; `titulo`; `texto` opcional (hasta 10.000 caracteres); archivo opcional (`nombre_archivo`, `mime` fijado por el servidor, `tamano`, `contenido` `bytea` hasta 20 MB); `registrado_por`/`registrado_en`; archivo lógico (`archivado_en`, `archivado_por`, `motivo_archivo`). Debe tener texto o archivo; un consentimiento siempre lleva archivo. Sin DELETE para la aplicación.
- `consentimiento.adjunto_id` reemplaza a `nombre_adjunto`, `mime` y `contenido`; la migración mueve los archivos existentes conservando el id.
- Permisos: el recurso `consentimientos` pasa a llamarse `adjuntos` (mismos roles y alcances). Los adjuntos clínicos se rigen por `historial_clinico`. En la Etapa 6 `entrada_clinica` podrá referenciar `adjunto` (aditivo).


### Etapa 5 · Agenda y turnos (migración `20261212100000`, D-047)

- `lugar`: nombre único (citext), `tipo` ∈ SEDE, EXTERNO (D-046 #3), dirección, `activo`, `sede_id` reservado. En un lugar externo no rige el horario de la sede.
- `consultorio`: lugar, nombre (único por lugar sin distinguir mayúsculas), `tipo` ∈ CONSULTORIO, SALA, `capacidad` 1 a 100, observaciones, `estado` ∈ ACTIVO, INACTIVO, `sede_id` reservado.
- `tipo_turno`: código, nombre, `grupal`, `es_evaluacion`, `duracion_minutos` (10 a 480), `cupo_maximo` (solo grupales), `activo`, `es_sistema`. Sembrados: sesión individual (45 min), taller grupal (90 min, cupo 12) y evaluación de admisión (60 min, A7).
- `serie_turnos`: frecuencia en semanas (1 a 4), fecha de fin, quién y cuándo (RN-06). Reemplaza a `SERIE_TURNO` del plan.
- `turno`: tipo, profesional, especialidad, modalidad PRESENCIAL/VIRTUAL, consultorio (obligatorio solo en presencial, CHECK), `enlace` (https, solo virtual), `inicio` y `fin` (UTC), siete estados (PROGRAMADO, EN_ESPERA, EN_ATENCION, FINALIZADO, AUSENTE, CANCELADO, REPROGRAMADO), serie, `admision_id` (evaluación), observaciones administrativas, `reprogramado_desde` (único), motivo del cambio, origen de la cancelación (CENTRO, PACIENTE), `cambio_por/en`, `iniciado_en`, `finalizado_en`, `profesional_atendio_id` (A6), `sede_id` reservado. `EXCLUDE` por profesional (RN-01) y por consultorio (RN-02), sin contar cancelados ni reprogramados.
- `turno_participante` (A8): PK (turno, paciente), `estado` ACTIVO/QUITADO con motivo, `rango` y `vigente` sincronizados por trigger desde el turno, `EXCLUDE` por paciente (RN-03), llegada, `asistencia` ∈ PRESENTE, AUSENTE_CON_AVISO, AUSENTE_SIN_AVISO, CANCELADO_CENTRO (RN-09) con quién y cuándo, cobertura elegida y **copia** de la cobertura usada (financiador, nombre, plan, afiliado, fecha; A6, D-046 #10).
- Diferencias con el plan: no hay `turno_historial` (el original reprogramado se conserva y apunta al nuevo, más la auditoría) ni tabla `asistencia` separada (el resultado vive en `turno_participante`; la Etapa 7 suma lo que haga falta para alertas). El horario de la sede es una clave de `configuracion`.
- Sin DELETE ni TRUNCATE para `ciep_app` en las seis tablas. Claves nuevas de `configuracion`: `agenda_horario_centro` (lunes a viernes 8 a 20, sábado 9 a 13) y `agenda_intervalo_minutos` (15). Recurso de permisos nuevo `configuracion` (ver, editar).

### Etapa 6 · Historial clínico (migración `20261214100000`, D-048)

- `entrada_clinica`: paciente, `tipo` ∈ EVOLUTIVA, INFORME, `turno_id` (obligatorio solo en la evolutiva, CHECK; clave foránea compuesta a `turno_participante`, así el paciente tuvo que estar en ese turno), profesional (ficha del autor), especialidad, `fecha` (día de Córdoba), `version_actual`, `creada_por/en`, `actualizada_en`, archivo con motivo (`archivada_en/por`, `motivo_archivo`, juntos por CHECK). Índice único parcial: una evolutiva vigente por turno y paciente (RN-07).
- `version_entrada`: PK (entrada, número), `contenido` **cifrado** (título y texto; 30 a 200.000 bytes), autor, fecha y motivo opcional. Solo agregado (RF-34): trigger contra UPDATE y DELETE, sin esos permisos para `ciep_app`.
- `plan_terapeutico`: uno por paciente (único), `version_actual`, `fecha_revision` vigente, quién y cuándo. `version_plan`: PK (plan, número), `contenido` **cifrado** (resumen y objetivos con estado), fecha de revisión, autor, motivo, `admision_id` (único cuando hay: el plan inicial de esa admisión). Solo agregado, igual que las versiones de entradas.
- `adjunto`: suma `entrada_id` (solo con categoría CLINICO) y `cifrado`. Con `cifrado` el texto va en base64 del contenido cifrado y `tamano` es el del archivo original (el cifrado agrega 29 bytes); los CHECK cubren los dos formatos mientras quede legado.
- `plan_inicial_admision`: `contenido` admite nulo, se suma `migrado_en` (CHECK: uno u otro) y `ciep_app` pierde INSERT y UPDATE.
- `ciep_app` sin DELETE ni TRUNCATE sobre `entrada_clinica`, `plan_terapeutico` y `adjunto` (RN-18).
- Diferencias con el plan: los objetivos no son tabla propia (viajan cifrados dentro de cada versión del plan, así una versión es una foto completa); el contenido de la entrada vive solo en sus versiones.
- La bajada de la migración pierde los datos de la Etapa 6; solo sirve en desarrollo.

### Etapa 7 · Asistencia, alertas y notificaciones (migración `20261215100000`, D-049)

- `notificacion` (A3/A4): destinatario `usuario_id` o `contacto_externo` (uno solo, CHECK), `canal` ∈ APP, CORREO, WHATSAPP (APP exige usuario), `tipo`, `titulo` y `cuerpo` armados por el servidor sin datos del paciente, `enlace` interno, `paciente_id`, `recurso` y `recurso_id`, `estado` ∈ PENDIENTE, ENVIADA, FALLIDA con `intentos`, `proximo_intento_en`, `ultimo_error` y `enviada_en` (CHECK con ENVIADA), `leida_en` y `clave_idempotencia` única. Índices para la bandeja del usuario y para los pendientes.
- `regla_alerta` (RF-52): nombre único, `tipo` ∈ FALTAS_CONSECUTIVAS, DIAS_SIN_ASISTIR, `umbral` con rango por tipo (CHECK), `cuenta_ausencias_con_aviso`, `activa`, quién y cuándo. Dos reglas iniciales provisorias.
- `alerta` (RF-53, RF-54, RF-56): paciente, regla, `valor` al abrirse, `estado` ∈ ABIERTA, CERRADA, `cierre` ∈ RETOMO_ASISTENCIA, BAJA_POR_ABANDONO, SIN_EFECTO (los dos últimos con motivo), quién y cuándo cerró. **RN-14**: índice único parcial por paciente y regla mientras está abierta. Trigger: solo se cierra, una vez.
- `gestion_alerta` (RF-55): alerta, `medio`, `resultado` **cifrado**, `realizada_en`, quién la registró. Solo agregado (sin UPDATE ni DELETE para `ciep_app`).
- `tarea_diaria`: PK (tarea, fecha) para que la evaluación diaria (RN-13) corra una vez por día aunque haya varias instancias.
- `configuracion.alertas_notificar` (verdadero): avisar en la app cuando se abre una alerta (D-046 #2).
- Sin DELETE ni TRUNCATE para `ciep_app` en las cinco tablas. El riesgo de abandono no se guarda: es "tiene alertas abiertas".

### Etapa 8 · Equipos, jerarquía y comunicación (migración `20261216100000`, D-050)

```mermaid
erDiagram
  equipo ||--o{ integrante_equipo : "tiene"
  integrante_equipo |o--o{ integrante_equipo : "reporta a (superior_id)"
  equipo ||--o{ accion_equipo : "configura"
  equipo |o--o| conversacion : "del equipo"
  conversacion ||--o{ mensaje : "contiene"
  conversacion ||--o{ lectura_conversacion : "leída por"
  equipo |o--o{ aviso : "dirigido a (null = centro)"
```

- `equipo` (RF-60): suma `tipo` ∈ ESPECIALIDAD, CASO, AREA, `descripcion`, `estado` ∈ ACTIVO, ARCHIVADO con `archivado_en` (CHECK) y `actualizado_en`.
- `integrante_equipo` (RF-61): suma `cargo`, `superior_id` (clave foránea compuesta `(equipo_id, superior_id)` al mismo equipo), `desde` y `hasta` (quitar es lógico). CHECK: nadie es su propio superior; el Líder no tiene superior; quien se fue no es Líder ni tiene superior. **RN-19**: trigger que exige un superior vigente y rechaza ciclos (CTE recursiva).
- `accion_equipo` (RF-62): equipo, `accion` ∈ VER_AGENDA, REASIGNAR_PACIENTES, APROBAR_LICENCIA, VER_EVOLUTIVAS, EDITAR_EVOLUTIVAS, `permitida`, quién y cuándo. Solo guarda lo que cambia respecto del valor inicial.
- `conversacion` (RF-64): `tipo` ∈ EQUIPO (con `equipo_id` único) o DIRECTA (`usuario_a` < `usuario_b`, índice único parcial). `mensaje`: id generado por la API (contexto del cifrado), autor, `texto` **cifrado** (bytea), `creado_en`; sin UPDATE. `lectura_conversacion`: (conversación, usuario) y `leido_hasta`.
- `aviso` (RF-65): `equipo_id` (null = todo el centro), `titulo`, `cuerpo`, autor, `archivado_en` y `archivado_por`.
- Permiso nuevo `mensajes → archivar` (solo Administrador). Sin DELETE ni TRUNCATE para `ciep_app` en las tablas nuevas.

### Etapa 9 · Panel, reportes, despliegue y respaldo (sin migraciones, D-051)

- Sin tablas ni columnas nuevas. El panel (RF-70) y los reportes (RF-71 a RF-74) leen `turno`, `turno_participante`, `disponibilidad`, `licencia`, `consultorio`, `lugar`, `configuracion` (horario del centro), `cambio_estado_admision` y `alerta`. El permiso `reportes → ver` ya estaba en la matriz desde la Etapa 2.
- Las exportaciones se registran en `evento_auditoria` con la acción `EXPORTACION` y recurso `reportes` (sin nombres en el `detalle`).
- Los respaldos son volcados completos de la base (`pg_dump -Fc`) con roles de grupo, permisos y triggers; el rol `ciep_api` (con contraseña) se recrea con `db:rol-app` después de restaurar.

### Ajuste del 2026-12-16 (migración `20261217100000`, D-053)

- `rol.requiere_2fa = false` para ADMINISTRADOR (decisión del usuario): ingresa solo con contraseña; Dirección lo sigue exigiendo. Sin cambios de estructura.

### Ajuste del 2026-12-28 (migración `20261228100000`, D-059)

- `rol.requiere_2fa = false` también para DIRECCION (decisión del usuario). Sin cambios de estructura.

### Fase 2 · Mapa (migración `20261228110000`, D-060)

- `ubicacion_mapa`: una fila por institución o por perfil DAI (check: exactamente uno), con `direccion` (el texto buscado), `latitud`, `longitud` y `precision_punto` (EXACTA, APROXIMADA, MANUAL, SIN_RESULTADO). El punto vale solo si `direccion` coincide con el domicilio actual. Sin DELETE para la aplicación.

### Fase 2 · D1 · Directorio DAI e instituciones (migraciones `20261222100000` y `20261222110000`, D-054, D-055)

- `zona` (nombre único sin distinguir mayúsculas, activa) y `zona_dai` (zonas de cada DAI).
- `perfil_dai`: un perfil por profesional que trabaja en el DAI (clave = `profesional.persona_id`); se archiva con motivo y usuario (check). Un trigger lo crea cuando un profesional pasa a "DAI" o "Centro y DAI" (D-055).
- `documento_dai`: tipo, descripción, vencimiento, archivo cifrado en la aplicación (`documento_dai:<id>`), `avisado_en` para avisar una sola vez (RN-D16); se archiva con motivo.
- `institucion` (tipo JARDIN, ESCUELA_COMUN, ESCUELA_ESPECIAL, OTRA, SIN_CLASIFICAR; zona; `creada_por_migracion`), `contacto_institucion` y `requisito_institucion`, todo con archivo lógico.
- `paciente.institucion_id` reemplaza al texto `institucion_educativa`, que queda de solo lectura (AD-D08). La migración creó una institución "sin clasificar" por cada texto distinto (sin distinguir mayúsculas ni espacios).
- La aplicación no tiene DELETE ni TRUNCATE sobre perfiles, documentos, instituciones, contactos, requisitos ni zonas (RN-D18).
- Portal DAI `disponible = true`; rol de sistema `PROFESIONAL_DAI`; 15 recursos nuevos (`dai_*` e `instituciones`) con la matriz del plan §5.2; claves `dai_documento_aviso_dias` y `dai_bloquear_doc_vencida` en `configuracion`.

### Fase 2 · D2 · Solicitudes y asignaciones (migración `20261223100000`, D-056)

```mermaid
erDiagram
  paciente ||--o{ solicitud_acompanamiento : "pide"
  institucion ||--o{ solicitud_acompanamiento : "en"
  solicitud_acompanamiento ||--o{ asignacion_dai : "se cubre con"
  asignacion_dai ||--|{ tramo_asignacion : "DAI por período"
  perfil_dai ||--o{ tramo_asignacion : "acompaña"
  asignacion_dai ||--o{ cronograma_asignacion : "franjas con vigencia"
```

- `solicitud_acompanamiento` (RF-D20, RF-D26): paciente, institución, origen (FAMILIA, INSTITUCION, CENTRO, OTRO), `recibida_el`, `necesidad_cifrada` (bytea, contexto `solicitud_dai:<id>`), especialidad opcional, `franjas_pedidas` (jsonb), `prioridad` 1 a 5 (1 = más urgente), estado ABIERTA, CUBIERTA o CANCELADA. Cancelar exige motivo, usuario y fecha (check). Índice parcial de abiertas por prioridad y fecha (RN-D17).
- `asignacion_dai` (RN-D04): solicitud, paciente, institución, `desde`, `hasta`, estado ACTIVA, SIN_COBERTURA o CERRADA. Cerrar exige fecha, motivo y usuario (check, RN-D11).
- `tramo_asignacion` (AD-D03, RN-D10): asignación, DAI (`perfil_dai`), `desde`, `hasta` (fechas de Córdoba incluidas), `motivo_inicio`, `motivo_fin` (con `hasta`), `advertencias` (códigos) y `justificacion` (obligatoria si hay advertencias, RN-D03). `EXCLUDE` para que los tramos de una asignación no se superpongan; trigger que impide cambiar DAI, inicio o justificación y reabrir un tramo cerrado.
- `cronograma_asignacion` (RF-D30): día, minutos desde y hasta, `vigente_desde`, `vigente_hasta`, `anulada_en` (lo que nunca rigió), `advertencias` y `justificacion`. `EXCLUDE` sobre día, horario y vigencia dentro de la asignación (sin contar las anuladas).
- Sin DELETE ni TRUNCATE para `ciep_app` en las cuatro tablas. Acciones de auditoría nuevas: `SOLICITUD_DAI_CREADA`, `_EDITADA`, `_CANCELADA`, `ASIGNACION_DAI_CREADA`, `_REEMPLAZADA`, `_CERRADA` y `CRONOGRAMA_DAI_CAMBIADO`.
- El estado del directorio (RN-D05) ahora cuenta los minutos del cronograma vigente hoy en los tramos vigentes del DAI.
### Fase 2 · D3 · Cronograma y acompañamientos (migración `20261224100000`, D-057)

```mermaid
erDiagram
  asignacion_dai ||--o{ acompanamiento : "jornadas"
  tramo_asignacion ||--o{ acompanamiento : "titular"
  cronograma_asignacion ||--o{ acompanamiento : "franja"
  perfil_dai ||--o{ acompanamiento : "titular o suplente"
  acompanamiento ||--o{ novedad_acompanamiento : "novedades"
  acompanamiento ||--o{ correccion_acompanamiento : "correcciones"
  profesional ||--o{ ocupacion_profesional : "ocupa"
  turno ||--o| ocupacion_profesional : "origen TURNO"
  acompanamiento ||--o| ocupacion_profesional : "origen ACOMPANAMIENTO"
```

- `ocupacion_profesional` (RN-D02, AD-D09): profesional, `rango` (tstzrange), `origen` TURNO o ACOMPANAMIENTO y `origen_id` (único por origen). `EXCLUDE` por profesional y rango. La mantienen triggers `SECURITY DEFINER` desde `turno` (estados que ocupan) y `acompanamiento` (ocupa el suplente, o el titular si está cubierta; una cancelada no ocupa). La migración copió los turnos existentes. La aplicación solo lee.
- `acompanamiento` (RF-D31, RF-D33, RF-D34): asignación, tramo, franja del cronograma, titular, `fecha`, `inicio`, `fin`, estado PROGRAMADO, REGISTRADO o CANCELADO; `sin_cobertura_motivo` (LICENCIA, CONFLICTO_TURNO, CONFLICTO_ACOMPANAMIENTO); suplente con quién y cuándo; `resultado` (RN-D08) y `motivo_resultado_cifrado` (contexto `acompanamiento:<id>`); llegada y salida; quién y cuándo registró y `registro_automatico`; `sin_conexion` y `hora_dispositivo` reservados para D4; copia de la cobertura (P12); cancelación con motivo; `sede_id`. Checks de coherencia (registro, motivo, cancelación, suplente distinto del titular, salida posterior a la llegada). Índice único parcial por franja y fecha sin contar las canceladas. Trigger que impide cambiar lo que define la jornada, tocar una cancelada o volver atrás una registrada.
- `novedad_acompanamiento` (RF-D36): texto cifrado (contexto `novedad_acompanamiento:<id>`), autor y fecha. Solo agregado.
- `correccion_acompanamiento` (RN-D09): resultado anterior y nuevo, motivo, quién y cuándo. Solo agregado.
- Función `generar_acompanamientos(asignacion, desde, hasta)`: inserta las jornadas que faltan dentro de tramos y vigencias y devuelve cuántas creó.
- Sin DELETE ni TRUNCATE para `ciep_app` en `acompanamiento`; sin UPDATE en novedades y correcciones; sin escritura en `ocupacion_profesional`. Claves nuevas en `configuracion`: `dai_plazo_registro_horas` (48) y `dai_horizonte_semanas` (4). Acciones de auditoría nuevas: `ACOMPANAMIENTO_LLEGADA`, `_SALIDA`, `_REGISTRADO`, `_CORREGIDO`, `_SUPLENTE`, `_SUPLENTE_QUITADO` y `NOVEDAD_ACOMPANAMIENTO_CREADA`.

### Fase 2 · D4 · Uso desde el celular (migración `20261226100000`, D-058)

- Sin tablas nuevas. Usa `acompanamiento.sin_conexion` y `hora_dispositivo` (reservados en D3) para lo registrado sin señal. Clave nueva en `configuracion`: `dai_sin_conexion_vencimiento_horas` (12).
