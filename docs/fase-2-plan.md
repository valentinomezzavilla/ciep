# Fase 2 · Portal DAI · Plan (etapa D-plan)

Fecha: 2026-12-21 · Estado: **para aprobar** · Sin código.

Alcance: `docs/fase-2-dai.md` secciones 5 a 13 (RF-D, RN-D01 a RN-D18, AD-D01 a AD-D09) más los ajustes de la Fase 2 del prompt maestro. Decisión de respaldo: D-054 en `DECISIONES.md`.

## 1. Punto de partida

**Lo que ya existe y se reutiliza (Fase 1):**

- Portal `DAI` sembrado como "Próximamente" (`portal.disponible = false`). Cada usuario tiene un rol por portal (`acceso_usuario`).
- `profesional.tipo` (CENTRO, DAI, AMBOS), especialidades, disponibilidad semanal (`disponibilidad`) y licencias.
- `paciente.institucion_educativa` como texto (RF-22).
- Permisos como datos (`permiso`, `rol_permiso`, alcance todos o propio), auditoría de solo agregado, cifrado clínico (`core/crypto/clinico.ts`).
- `notificacion` como outbox, tarea diaria (`tarea_diaria`).
- Equipos con Líder y jerarquía, mensajes y avisos.
- Reportes con CSV y PDF auditados.

**Cómo se lee la validación D0.** El usuario dio la D0 por aprobada el 2026-12-21 sin cambios al documento. Por eso se toman como validadas las propuestas de `fase-2-dai.md`. Las 12 preguntas de la sección 16 se resuelven con la opción más simple y segura (tabla del §2). Las de impacto alto que tocan permisos, privacidad o modelo quedan en el §3 para que las apruebes junto con este plan.

**Coordinación no existe (D-045).** Donde `fase-2-dai.md` dice "Coordinación", el plan usa:

- el **Profesional Líder**, para lo de los DAI de los equipos que lidera;
- el **Administrador**, para todo.

"Administrativo" se muestra como **Recepción**.

## 2. Respuestas supuestas a las preguntas P1 a P12

Se cambian sin rehacer el modelo, salvo las marcadas con ★, que están en el §3.

| P | Supuesto adoptado |
| --- | --- |
| P1 Ficha del DAI | Datos que se reutilizan: persona (nombre, documento, nacimiento → edad, contacto, domicilio), especialidades (= perfil), matrícula y estado. El perfil DAI suma formación, título, años y descripción de experiencia, radio de desplazamiento (km, informativo), zonas y observaciones. Obligatorio para recibir sugerencias: al menos una franja de disponibilidad y una zona. Lo demás es opcional. |
| P2 ★ Solicitudes | Las cargan Recepción, el Líder o el Administrador. Origen: familia, institución, derivación del Centro u otro. Prioridad 1 a 5, como la lista de espera. Decide el Líder (sus equipos) o el Administrador. |
| P3 ★ Qué ve el DAI del paciente | Ve lo mínimo: nombre, edad, institución, cronograma, plan de acompañamiento y nombre, relación y teléfono de los vínculos que **reciben avisos**. No ve el historial del Centro, documento, domicilio, cobertura ni admisión. |
| P4 Cronograma y cantidad | Cronograma semanal por franjas, con vigencia. Un paciente puede tener varias asignaciones a la vez (varios DAI o varias instituciones). |
| P5 Ausencias | Una ausencia puntual se cubre con un **suplente** en ese acompañamiento. Una ausencia larga es un **reemplazo** (tramo nuevo). |
| P6 ★ Informes | Dos tipos: de seguimiento (cada 90 días, configurable) e informe a la institución. Plantilla fija por tipo, con secciones. **Siempre** los revisa el Líder o el Administrador antes de salir. |
| P7 ★ Envío a terceros | El sistema no manda correos a terceros en esta fase. Quien envía registra el envío y en ese mismo paso descarga el PDF de la versión aprobada, con el destinatario impreso. Requisitos: para la institución, un consentimiento vigente del tipo `INFORMES_INSTITUCION`; para la familia, un vínculo vigente que sea responsable legal. ⚖ Lo valida el asesor legal. |
| P8 Instituciones | Nombre, tipo (jardín, escuela común, escuela especial, otra), domicilio, zona, observaciones, contactos y requisitos como lista de textos breves. |
| P9 Llegada y salida | Se registran (opcionales) con un toque. Sin señal, rige el ajuste del prompt (§6.4). |
| P10 Carga inicial | Se carga a mano desde la interfaz. Una importación desde planillas queda fuera de la fase (faltantes). |
| P11 Postulación (RF-D09, prioridad baja) | **No entra** en la Fase 2: un formulario público con archivos suma superficie de ataque sin pedido de CIEP. Queda en faltantes. |
| P12 Relación laboral y pago | Fase 4. El acompañamiento ya guarda tipo de prestación y copia de la cobertura (como el turno, A6) para liquidar sin migraciones destructivas (RNF-D10). |

## 3. Decisiones que necesitan tu aprobación

Son difíciles de revertir (permisos, privacidad, modelo). Va la recomendación; si aprobás el plan, quedan así.

1. **Quién coordina el DAI.** El rol **Profesional Líder** recibe en el portal DAI los permisos que el documento da a Coordinación:
   - **todos:** directorio, instituciones y solicitudes;
   - **propio:** asignaciones, cronograma, acompañamientos, plan, informes y su revisión, y comunicaciones, de los DAI de los equipos que lidera (como en el Centro, D-045).

   Si CIEP tiene una sola persona que coordina a todos los DAI, se arma un equipo "DAI" que ella lidera. No se crea un rol "Coordinación".
2. **Rol nuevo "Profesional DAI"** (de sistema). Un profesional que trabaja en ambos lugares tiene un solo usuario: Profesional (o Líder) en CENTRO y Profesional DAI en DAI.
3. **Qué ve el DAI (P3):** lo del §2. Por defecto no ve el historial del Centro; se puede habilitar desde Roles. El acceso de emergencia (RF-07) sigue en el portal Centro, para quien tenga acceso a él.
4. **Administrador y Dirección.** El Administrador tiene todo también en el DAI (D-029). Dirección lee todo, incluidos plan e informes, con lectura clínica auditada (A1). Dirección no veía domicilios de los DAI (RN-D15); desde D-060 los ve.
5. **Envío de informes (P7):** lo del §2. Cada PDF que sale queda atado a un registro de envío. No hay forma de bajar un informe "para mirar" sin registrar destinatario.
6. **Un solo registro del tiempo del profesional (AD-D09, RN-D02).** Se agrega una tabla `ocupacion_profesional` con una restricción de la base que impide dos ocupaciones superpuestas del mismo profesional. Dos triggers la mantienen: uno desde `turno` (Fase 1) y otro desde `acompanamiento`.

   Es el único cambio de comportamiento en la Fase 1: a un profesional AMBOS no se le puede dar un turno encima de un acompañamiento (409 con mensaje claro). La suite de la Fase 1 tiene que seguir pasando.
7. **Institución del paciente.** Se agrega `paciente.institucion_id`. Los textos de `institucion_educativa` se migran a instituciones, sin repetir nombres iguales (sin distinguir mayúsculas ni espacios), con tipo "sin clasificar" y la marca "creada por migración".

   La columna de texto **no se borra**: queda de solo lectura, como registro del valor original. La ficha del paciente del Centro pasa a elegir la institución de una lista. Recepción y el Administrador pueden crear una institución con solo el nombre desde la ficha.
8. **Documentación vencida (RN-D16).** Avisa al DAI, al Líder y al Administrador, pero no bloquea asignaciones. Se puede cambiar en Configuración (`dai_bloquear_doc_vencida`).

## 4. Modelo de datos (migraciones aditivas)

Convenciones de la Fase 1: `uuid`, fechas en UTC, nada se borra (archivo con `archivado_en` y quién), lo clínico cifrado en la aplicación (`*_cifrado bytea`) y `sede_id` reservado donde aplica.

### 4.1 Directorio e instituciones (D1)

| Tabla | Campos principales | Notas |
| --- | --- | --- |
| `zona` | nombre (único, sin distinguir mayúsculas), activa | Catálogo que se edita en Configuración (barrios o localidades) |
| `perfil_dai` | profesional_id (PK, FK), formacion, titulo, experiencia_anios, experiencia, radio_km, observaciones, archivado_en/por, motivo_archivo | Extiende al profesional DAI o AMBOS (AD-D02). Archivar no borra historial (RF-D08) |
| `zona_dai` | profesional_id, zona_id | Muchos a muchos |
| `documento_dai` | profesional_id, tipo (TITULO, CERTIFICADO, SEGURO, ANTECEDENTES, OTRO), descripción, vence_el, archivo cifrado, nombre, mime, tamaño, sha256, cargado_por, archivado_en | Como los adjuntos (D-043/D-048), hasta 20 MB |
| `institucion` | nombre, tipo (JARDIN, ESCUELA_COMUN, ESCUELA_ESPECIAL, OTRA, SIN_CLASIFICAR), domicilio, zona_id, observaciones, creada_por_migracion, archivada_en/por | RF-D10, RF-D14 |
| `contacto_institucion` | institucion_id, nombre, cargo, telefono, correo, archivado_en | RF-D11 |
| `requisito_institucion` | institucion_id, descripcion (≤ 300), archivado_en | RF-D12 |

**Cambios en la Fase 1:**

- `paciente.institucion_id` (FK, admite nulo), con la migración del texto (§3.7).
- `portal.disponible = true` para el DAI.
- Rol `PROFESIONAL_DAI`.
- Permisos nuevos (§5).

**Disponibilidad.** El DAI usa la misma tabla `disponibilidad` de la Fase 1: una sola fuente de verdad (AD-D09).

**Estado del DAI (RN-D05).** Se calcula al consultar, no se guarda:

- **inactivo:** ficha inactiva o perfil archivado;
- **disponible:** sin minutos asignados;
- **asignado:** el cronograma vigente cubre todos los minutos de disponibilidad;
- **parcialmente asignado:** cualquier otro caso.

### 4.2 Solicitudes y asignaciones (D2)

| Tabla | Campos principales | Notas |
| --- | --- | --- |
| `solicitud_acompanamiento` | paciente_id, institucion_id, origen (FAMILIA, INSTITUCION, CENTRO, OTRO), recibida_el, necesidad_cifrada, especialidad_id (opcional), franjas_pedidas (jsonb), prioridad 1 a 5, estado (ABIERTA, CUBIERTA, CANCELADA), motivo_cancelacion, creada_por | RF-D20, RF-D26. La necesidad puede tener datos clínicos: va cifrada |
| `asignacion_dai` | solicitud_id, paciente_id, institucion_id, desde, hasta, estado (ACTIVA, SIN_COBERTURA, CERRADA), motivo_cierre, cerrada_por | RN-D04. Una asignación por paciente e institución puede repetirse en el tiempo |
| `tramo_asignacion` | asignacion_id, profesional_id, desde, hasta (fechas de Córdoba), motivo_inicio, justificacion (si hubo advertencias, RN-D03), creado_por | AD-D03, RN-D10. Restricción de la base: dos tramos de una asignación no se superponen |
| `cronograma_asignacion` | asignacion_id, dia_semana, minuto_desde, minuto_hasta, vigente_desde, vigente_hasta | RF-D30. Pertenece a la asignación, no al tramo: al reemplazar, el cronograma pasa al nuevo DAI (CU-D10). Un cambio cierra la vigencia de las filas y crea filas nuevas |

### 4.3 Acompañamientos (D3)

| Tabla | Campos principales | Notas |
| --- | --- | --- |
| `acompanamiento` | asignacion_id, tramo_id, profesional_id (titular), suplente_id, inicio, fin, estado (PROGRAMADO, REGISTRADO, CANCELADO), sin_cobertura_motivo (LICENCIA, CONFLICTO_TURNO, CONFLICTO_ACOMPANAMIENTO, FUERA_DE_DISPONIBILIDAD), resultado, llegada_en, salida_en, registrado_por/en, sin_conexion, hora_dispositivo, motivo_cancelacion, tipo_prestacion, cobertura (copia, A6), corregido_por/motivo | AD-D04, RN-D07, RN-D08. Resultados: REALIZADO, PACIENTE_AUSENTE, SUSPENDIDO_INSTITUCION, DAI_AUSENTE_CON_AVISO, DAI_AUSENTE_SIN_AVISO |
| `novedad_acompanamiento` | acompanamiento_id, texto_cifrado, autor, creada_en | RF-D36. Solo agregado: una corrección es una novedad nueva |
| `ocupacion_profesional` | profesional_id, rango (tstzrange), origen (TURNO, ACOMPANAMIENTO), origen_id | Índice derivado con `EXCLUDE` (§3.6). Los triggers ponen y quitan filas; no guarda datos de nadie |

**Cómo se generan los acompañamientos (RF-D31):**

- El cronograma genera acompañamientos hasta 4 semanas adelante (configurable). La tarea diaria va extendiendo ese horizonte.
- Nunca genera antes del inicio ni después del cierre (RN-D07).
- La generación no falla. Si el titular está de licencia, tiene un turno u otro acompañamiento, la jornada se crea **sin cobertura** con su motivo y sin ocupación, y aparece en la lista del Líder.
- El Líder la cubre con un suplente (RF-D35, CU-D09). Si nadie la cubre, se registra como "DAI ausente con aviso".
- Así se cumple RN-D02 (la base lo impide) sin frenar la asignación (RN-D03).

### 4.4 Seguimiento e informes (D5)

| Tabla | Campos principales | Notas |
| --- | --- | --- |
| `plan_acompanamiento` + `version_plan_acompanamiento` | asignacion_id; versión: contenido_cifrado (objetivos con estado y fecha de revisión), autor, número | RF-D40. Igual que el plan terapéutico (solo agregado) |
| `informe_dai` | paciente_id, asignacion_id, tipo (SEGUIMIENTO, INSTITUCION), autor_id, periodo_desde, periodo_hasta, estado (BORRADOR, EN_REVISION, DEVUELTO, APROBADO, ARCHIVADO), version_aprobada_id, aprobado_por/en, rectifica_a, vence_el | RN-D12. Un informe aprobado no cambia; para corregirlo se hace un informe nuevo que rectifica al anterior |
| `version_informe_dai` | informe_id, número, contenido_cifrado (secciones de la plantilla), autor, creada_en | RF-D44. Cada guardado es una versión |
| `revision_informe_dai` | informe_id, version_id, decision (APROBADO, DEVUELTO), comentario_cifrado, revisor, fecha | RF-D43 |
| `envio_informe_dai` | informe_id, version_id (siempre la aprobada), destinatario_tipo (INSTITUCION, FAMILIA), contacto_institucion_id o vinculo_paciente_id, canal (ENTREGA_EN_MANO, CORREO_PROPIO, OTRO), enviado_por, enviado_en | RF-D45, RN-D13. La restricción de la base exige un informe aprobado |

Las plantillas son fijas por tipo y viven en `@ciep/shared`; se pueden configurar más adelante.

### 4.5 Comunicación (D6)

| Tabla | Campos principales | Notas |
| --- | --- | --- |
| `registro_comunicacion` | asignacion_id, paciente_id, interlocutor (INSTITUCION, FAMILIA, OTRO), contacto_institucion_id o vinculo_paciente_id, medio (PRESENCIAL, TELEFONO, CORREO, MENSAJERIA, OTRO), fecha, resumen_cifrado (≤ 500), autor, archivado_en | RF-D51. Solo agregado; una corrección es un registro nuevo |

**Lo que no cambia:**

- Mensajes, equipos, organigrama y avisos (RF-D50, RF-D53) se reutilizan tal cual: un equipo de DAI es un equipo más.
- `notificacion` suma tipos nuevos sin cambiar su estructura: DAI_ASIGNACION, DAI_REEMPLAZO, DAI_CRONOGRAMA, DAI_SIN_COBERTURA, DAI_INFORME_REVISION, DAI_INFORME_DEVUELTO, DAI_INFORME_VENCE, DAI_DOCUMENTO_VENCE. Ninguno lleva datos del paciente en el texto.

**Configuración nueva (con valores provisorios):**

| Clave | Valor | Qué controla |
| --- | --- | --- |
| `dai_plazo_registro_horas` | 48 | RN-D09 |
| `dai_horizonte_semanas` | 4 | Cuántas semanas adelante se generan acompañamientos |
| `dai_informe_periodicidad_dias` | 90 | Cada cuánto vence un informe de seguimiento |
| `dai_informe_aviso_dias` | 7 | Aviso antes del vencimiento del informe |
| `dai_documento_aviso_dias` | 30 | Aviso antes del vencimiento de la documentación |
| `dai_bloquear_doc_vencida` | false | RN-D16 |
| `dai_sin_conexion_vencimiento_horas` | 12 | Vencimiento de lo guardado sin señal |
| `dai_consentimiento_envio_institucion` | "INFORMES_INSTITUCION" | Consentimiento exigido para enviar a la institución |

## 5. Permisos

### 5.1 Recursos nuevos del catálogo

| Recurso | Acciones | Clínico |
| --- | --- | --- |
| `dai_directorio` | ver, crear, editar, archivar | |
| `dai_domicilio` | ver | |
| `dai_documentacion` | ver, crear, archivar | |
| `instituciones` | ver, crear, editar, archivar | |
| `dai_solicitudes` | ver, crear, editar, archivar | |
| `dai_asignaciones` | ver, crear, editar, archivar | |
| `dai_cronograma` | ver, crear, editar | |
| `dai_acompanamientos` | ver, crear, editar | |
| `dai_pacientes` | ver | |
| `dai_plan` | ver, crear, editar | sí |
| `dai_informes` | ver, crear, editar | sí |
| `dai_informes_revision` | editar | sí |
| `dai_informes_envio` | ver, crear | sí |
| `dai_comunicaciones` | ver, crear, archivar | sí |
| `dai_reportes` | ver | |

Notas sobre los recursos:

- `dai_domicilio` corresponde a RN-D15.
- En `dai_acompanamientos`, crear es registrar el resultado; editar es asignar un suplente o corregir fuera de plazo.
- `dai_pacientes` son los datos mínimos del paciente (P3).
- `dai_informes_revision` es aprobar o devolver.
- `dai_comunicaciones` es clínico porque el resumen puede tener datos clínicos.

**Por qué recursos propios del DAI.** Los roles son los mismos en los dos portales, así que reutilizar, por ejemplo, `reportes` haría que un permiso del Centro valga en el DAI. Con recursos propios, cada portal se configura aparte. `auditoria`, `equipos` y `mensajes` se reutilizan.

### 5.2 Matriz por defecto en el portal DAI

Siglas: V ver · C crear · E editar · A archivar · "p" alcance propio. Todo se puede editar desde Roles.

> Desde el 2026-12-28 (D-061) Dirección tiene lo mismo que el Administrador; su columna muestra el valor original.

| Recurso | Administrador | Dirección | Profesional Líder | Recepción | Profesional DAI |
| --- | --- | --- | --- | --- | --- |
| dai_directorio | V C E A | V | V C E A | V C E | V · E(p) |
| dai_domicilio | V | V (D-060) | V | V | V(p) |
| dai_mapa (D-060) | V E | V E | — | — | — |
| dai_documentacion | V C A | V | V C A | V C A | V(p) C(p) |
| instituciones | V C E A | V | V C E A | V C E | V(p) |
| dai_solicitudes | V C E A | V | V C E A | V C E | — |
| dai_asignaciones | V C E A | V | V C E A (p) | V | V(p) |
| dai_cronograma | V C E | V | V C E (p) | V | V(p) |
| dai_acompanamientos | V C E | V | V(p) E(p) | V | V C E (p) |
| dai_pacientes | V | V | V(p) | V | V(p) |
| dai_plan | V C E | V | V C E (p) | — | V C E (p) |
| dai_informes | V C E | V | V(p) | — | V C E (p) |
| dai_informes_revision | E | — | E(p) | — | — |
| dai_informes_envio | V C | V | V C (p) | — | — |
| dai_comunicaciones | V C A | V | V C A (p) | V C | V C (p) |
| dai_reportes | V | V | V(p) | — | V(p) |
| auditoria · equipos · mensajes | como en el Centro | | | | |

**En el Centro:** Recepción y el Administrador suman `instituciones` V C, para elegir o crear la institución en la ficha del paciente.

**Qué significa "propio":**

- **DAI:** los tramos donde es titular, vigentes hoy (fecha de Córdoba), y los acompañamientos donde es suplente, desde su día hasta que vence el plazo de registro (RN-D14).
- **Líder:** lo anterior, más lo de los DAI de los equipos que lidera.
- Al terminar un tramo, el DAI sigue viendo sus acompañamientos pasados (fecha, institución, resultado), pero ya no los datos del paciente (RN-D10).
- Un DAI nuevo ve, de la misma asignación, el plan y los informes **aprobados** de los tramos anteriores, para dar continuidad.

**Quién edita los informes:** solo el autor, mientras el informe es borrador o fue devuelto (RN-D12). Nadie aprueba su propio informe.

## 6. API (prefijo `/api/v1`, portal DAI salvo que diga otra cosa)

Cada módulo tiene `routes`, `service`, `repo`, `schema`, `policy` y tests. Los módulos nuevos son:

| Módulo | Para qué |
| --- | --- |
| `ocupacion` | Servicio compartido del tiempo del profesional; lo usan la agenda y el DAI |
| `instituciones` | Instituciones, contactos y requisitos |
| `dai-directorio` | Fichas, disponibilidad, zonas y documentación de los DAI |
| `dai-asignaciones` | Solicitudes, sugerencias, asignaciones, tramos y cronograma |
| `dai-acompanamientos` | Agenda, registro de jornadas y suplencias |
| `dai-seguimiento` | Plan de acompañamiento e informes |
| `dai-comunicaciones` | Registro de comunicaciones con institución y familia |

`reportes` suma los reportes DAI.

### 6.1 D1 · Directorio e instituciones

- `GET /dai/profesionales`: filtros texto, especialidad, zona, edad mín. y máx., día y franja, estado (RF-D05). Paginado y sin domicilio.
- `POST /dai/profesionales`: alta de persona, profesional DAI y perfil en una transacción (CU-D01).
- `GET /dai/profesionales/:id`: el domicilio solo con `dai_domicilio.ver`.
- `PUT /dai/profesionales/:id/perfil`
- `PUT …/:id/zonas`
- `PUT …/:id/disponibilidad`
- `POST …/:id/archivar` y `…/reactivar`
- `GET …/:id/historial`: asignaciones e instituciones (RF-D07, RF-D27).
- `GET …/:id/documentos`
- `POST …/:id/documentos`
- `GET …/documentos/:did/archivo`: auditado.
- `POST …/documentos/:did/archivar`
- `GET|POST /dai/instituciones`
- `GET|PATCH /dai/instituciones/:id`
- `POST …/:id/archivar` y `…/reactivar`
- `…/:id/contactos` y `…/:id/requisitos`: alta, edición y archivo.
- `GET …/:id/vinculados`: pacientes y DAI (RF-D13).
- `GET /instituciones/opciones?texto` (portal Centro, ficha del paciente).
- `POST /instituciones/rapida` (portal Centro): solo el nombre.
- `GET|POST|PATCH /configuracion/zonas`

### 6.2 D2 · Solicitudes y asignaciones

- `GET /dai/solicitudes`
- `GET /dai/solicitudes/sin-cubrir`: incluye las asignaciones sin cobertura (RF-D26, RN-D17).
- `POST /dai/solicitudes`
- `PATCH /dai/solicitudes/:id`
- `POST /dai/solicitudes/:id/cancelar`
- `GET /dai/solicitudes/:id/sugerencias?franjas=`: candidatos con el detalle de "por qué" (RF-D21, RN-D06, AD-D05). El orden es:
  1. cubre todas las franjas;
  2. zona coincide;
  3. especialidad coincide;
  4. documentación vigente;
  5. menor carga semanal;
  6. apellido.
- `POST /dai/asignaciones/validar`: devuelve las advertencias sin guardar (RF-D23):
  - franjas fuera de la disponibilidad (RN-D01);
  - choques con turnos o acompañamientos (RN-D02);
  - licencias;
  - documentación vencida.
- `POST /dai/asignaciones`: solicitud, DAI, fecha de inicio y franjas. Con advertencias exige justificación (RN-D03). Crea asignación, tramo, cronograma y acompañamientos, marca la solicitud como cubierta y avisa al DAI.
- `GET /dai/asignaciones?paciente=&profesional=&institucion=&estado=` (RF-D27)
- `GET /dai/asignaciones/:id`
- `POST /dai/asignaciones/:id/reemplazar` (RF-D24, RN-D10, RN-D11):
  - recibe nuevo DAI o ninguno, fecha y motivo;
  - cierra el tramo y abre el nuevo, o deja la asignación sin cobertura;
  - cancela los acompañamientos futuros con motivo y los regenera;
  - avisa a ambos DAI.
- `POST /dai/asignaciones/:id/cerrar`: fecha y motivo (RF-D25).
- `PUT /dai/asignaciones/:id/cronograma`: franjas, desde y justificación (RF-D30).

### 6.3 D3 · Cronograma y acompañamientos

- `GET /dai/agenda?desde=&hasta=&vista=dia|semana|mes&profesional=&institucion=&paciente=` (RF-D32)
- `GET /dai/acompanamientos/sin-cobertura`
- `POST /dai/acompanamientos/:id/suplente`
- `POST /dai/acompanamientos/:id/quitar-suplente`
- `POST /dai/acompanamientos/:id/llegada`
- `POST /dai/acompanamientos/:id/salida`
- `POST /dai/acompanamientos/:id/resultado`: resultado y motivo (RN-D08, RN-D09). Lo registra solo el titular o el suplente, dentro del plazo.
- `POST /dai/acompanamientos/:id/novedades` (RF-D36)
- `POST /dai/acompanamientos/:id/corregir`: Líder o Administrador, fuera de plazo, con motivo y auditado.
- `GET /dai/pacientes`
- `GET /dai/pacientes/:id`: datos mínimos (P3).

**Cambios en la Fase 1:**

- `agenda` traduce el nuevo choque de ocupación a 409 `CONFLICTO_ACOMPANAMIENTO`.
- Al cargar una licencia, los acompañamientos de esos días quedan sin cobertura y avisan al Líder.

### 6.4 D4 · Celular y sin conexión

- `GET /dai/hoy`: los acompañamientos del día del DAI, con los botones grandes. Cada acción se hace en tres toques o menos (RNF-D01).
- `POST /dai/acompanamientos/sincronizar`: lote de lo registrado sin señal. Cada ítem lleva id, resultado, llegada, salida y hora del dispositivo.
  - El servidor revalida autor y plazo.
  - Marca `sin_conexion` y responde por ítem (aceptado o rechazado con motivo).
  - Es idempotente por id.

**Sin conexión** (ajuste del prompt; resuelve RNF-D02 contra RNF-D03):

- El celular guarda **solo** el id del acompañamiento, el resultado y las horas. No guarda nombres, novedades ni informes.
- Se guarda en IndexedDB, cifrado con AES-GCM y una clave WebCrypto **no exportable** creada al iniciar sesión.
- Se borra al sincronizar, al cerrar sesión y a las 12 horas.
- La agenda del día vive solo en memoria mientras la página está abierta.
- Un service worker guarda solo los archivos de la aplicación, nunca respuestas de la API.
- La CSP suma `worker-src 'self'`.
- La sesión corta (30 minutos), el cierre remoto y el 2FA siguen igual.

### 6.5 D5 · Plan e informes

- `GET|PUT /dai/asignaciones/:id/plan`
- `GET /dai/asignaciones/:id/plan/versiones`
- `GET /dai/informes?estado=&paciente=&vence=`
- `POST /dai/informes`
- `GET /dai/informes/:id`: lectura clínica auditada.
- `PUT /dai/informes/:id`: versión nueva; solo el autor, en borrador o devuelto.
- `POST …/:id/presentar`
- `POST …/:id/aprobar`
- `POST …/:id/devolver`: con comentario.
- `GET …/:id/versiones`
- `POST …/:id/archivar`
- `GET …/:id/envios`
- `POST …/:id/envios`: destinatario y canal. Verifica que el informe esté aprobado y que exista el consentimiento o el responsable legal. Registra el envío y devuelve el PDF de la versión aprobada en la misma transacción. Se audita como `EXPORTACION` con `Cache-Control: no-store` (RN-D13, RNF-D05, AD-D07).

**Además:**

- RF-D46: los informes **aprobados** se ven en la cronología del paciente del Centro, para quien tiene `historial_clinico.ver` sobre él, con lectura auditada.
- RF-D47: la tarea diaria avisa los informes por vencer o vencidos y la documentación por vencer.

### 6.6 D6 · Comunicación, panel y reportes

- `GET /dai/asignaciones/:id/comunicaciones`
- `POST /dai/asignaciones/:id/comunicaciones`
- `POST /dai/comunicaciones/:id/archivar`
- `GET /dai/panel` (RF-D60): pacientes sin DAI, DAI disponibles o parciales, asignaciones activas, jornadas sin cobertura de la semana e informes pendientes. Solo cifras y listas mínimas, según el alcance.
- `GET /reportes/dai/acompanamientos` (RF-D61)
- `GET /reportes/dai/ausencias` (RF-D62)
- `GET /reportes/dai/informes` (RF-D63)

Los tres reportes aceptan `?formato=csv|pdf` y se auditan como `EXPORTACION` (RF-D64), con las mismas reglas que D-051.

## 7. Frontend

- Se activan las rutas `/dai`. El selector muestra el portal DAI a quien tenga rol en él.
- **Menú del DAI según permisos:** Inicio (panel), Hoy, Agenda, Directorio, Instituciones, Solicitudes, Asignaciones, Pacientes, Informes, Reportes, Equipos, Mensajes y Auditoría.
- **Diseño:** la vista **Hoy** se diseña primero para el celular. El resto es responsive con los mismos componentes del Centro.
- **Centro:** la ficha del paciente cambia el campo de texto por un selector de institución con búsqueda y alta rápida. El valor original de texto se muestra como referencia.

## 8. Reglas y pruebas

Cada RN-D tiene al menos un test. Se escriben tests de integración con cada rol y de seguridad:

- un DAI con otro paciente;
- un DAI después del traspaso;
- el domicilio visto por Dirección o por otro DAI;
- un informe no aprobado o de otro autor;
- un PDF sin registro de envío;
- un registro fuera de plazo;
- un turno encima de un acompañamiento.

La suite completa de la Fase 1 se corre en cada etapa (RNF-D07). El seed ficticio suma zonas, 8 DAI, 5 instituciones, solicitudes, asignaciones con reemplazo, acompañamientos con todos los resultados e informes en todos los estados.

## 9. Etapas

| Etapa | Contenido | Cubre | Criterio de aceptación |
| --- | --- | --- | --- |
| D1 | Zonas, perfil DAI, documentación, directorio con filtros y estado calculado, instituciones con contactos y requisitos, migración de la institución del paciente, rol Profesional DAI, portal DAI habilitado | RF-D01 a RF-D08, RF-D10 a RF-D14 · RN-D05, RN-D15, RN-D16, RN-D18 | Disponibilidad, zona y estados correctos; domicilio solo para roles autorizados; textos de institución migrados sin pérdida |
| D2 | Solicitudes, sugerencias, validación con advertencias, asignación con tramo y cronograma, reemplazo, cierre, historial, avisos de asignación y reemplazo | RF-D20 a RF-D27, RF-D30 · RN-D01, RN-D03, RN-D04, RN-D06, RN-D10, RN-D11, RN-D14, RN-D17 | Sugerencias por disponibilidad, zona y especialidad; conflictos advertidos; historial de tramos; acceso cortado al traspaso |
| D3 | Ocupación compartida con la agenda, generación de acompañamientos y horizonte en la tarea diaria, agenda por vistas, registro de resultado, llegada, salida y novedades, suplencias, licencias, corrección fuera de plazo | RF-D31 a RF-D37 · RN-D02, RN-D07 a RN-D09 | Jornadas generadas sin solapamientos, incluso con turnos del Centro; cada jornada termina con un resultado válido |
| D4 | Vista Hoy para celular, registro sin conexión cifrado con vencimiento, sincronización, service worker solo para archivos | RNF-D01 a RNF-D03 | Registro de la jornada en pocos toques; sesión segura; sin datos clínicos guardados (probado con Playwright en modo celular y sin red) |
| D5 | Plan de acompañamiento, informes con plantilla, versiones, revisión, envío registrado con PDF y consentimiento, informes en la cronología del Centro, avisos de vencimiento | RF-D40 a RF-D47 · RN-D12, RN-D13 | Solo se comparte la versión aprobada; cada envío queda registrado |
| D6 | Registro de comunicaciones, avisos restantes, equipos DAI (reutilizados), panel de cobertura, tres reportes con CSV y PDF | RF-D50 a RF-D53, RF-D60 a RF-D64 | Pacientes sin DAI y DAI disponibles visibles; reportes exportables |
| D7 | Recorrido de aceptación CU-D01 a CU-D17 con datos ficticios, revisión de seguridad, suite completa, documentación (`modelo-datos.md`, `CUMPLIMIENTO.md`, guía de uso), resumen de la fase | Toda la fase | Pruebas de aceptación y suite completa de la Fase 1 pasando |

Una etapa por vez; cada una cierra con A.9 y espera "aprobado, seguí con la etapa N". Las migraciones se nombran `2026122…_dai_…sql`.

## 10. Fuera de la Fase 2 y riesgos

**Fuera de la fase:**

- RF-D09 (postulación, P11).
- Importación desde planillas (P10).
- Envío automático por correo o WhatsApp a terceros (Fase 3).
- Distancias entre DAI e instituciones. El mapa se sumó a la fase el 2026-12-28 (D-060).
- Pagos a DAI (Fase 4).
- Acceso de instituciones y familias.

**Riesgos:**

- La propuesta no se validó punto por punto con CIEP. Las reglas son configurables y el piloto (D7) es la red de seguridad.
- **⚖ Cesión de datos de menores a instituciones.** Las medidas son técnicas (aprobación, consentimiento y envío auditado). El asesor legal define los consentimientos y qué se informa.
- **Trigger sobre `turno`.** Es el único cambio de comportamiento de la Fase 1. Se cubre con la suite completa y un test específico.
