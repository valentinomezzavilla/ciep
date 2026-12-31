# PROGRESO

**Fase activa: 2 · Portal DAI (activada el 2026-12-21)** · **Etapa actual: Mapa de DAI e instituciones (D-060) terminado · esperando aprobación**

Última actualización: 2026-12-28 (D4 aprobada por el usuario al elegir hacer el mapa antes de D5; D-059 y D-060; arreglos de la auditoría de interfaz en D-062)

## Fases y etapas

Estados: pendiente · en curso · terminada · aprobada.

### Fase 1 · Núcleo y portal CENTRO CIEP (aprobada el 2026-12-15)

| Etapa | Contenido | Estado |
| --- | --- | --- |
| 0 | Plan, y creación de los archivos de trabajo | aprobada (2026-11-30) |
| 1 | Base del proyecto, Docker Compose, migraciones, `/health`, login, selector de portal, usuarios | aprobada (2026-12-01) |
| 2 | Roles, permisos, auditoría y segundo factor | aprobada (2026-12-02) |
| 3 | Profesionales, pacientes, vínculos y coberturas | aprobada (2026-12-08, el usuario autorizó continuar con la 4) |
| 4 | Admisiones y lista de espera | aprobada (2026-12-11; ajustes "Adjuntar otros" el 2026-12-09 y roles el 2026-12-11) |
| 5 | Agenda y turnos (con el inicio del módulo Configuración y los lugares, D-046) | aprobada (2026-12-14) |
| 6 | Historial clínico | aprobada (2026-12-14) |
| 7 | Asistencia, alertas y notificaciones en la app con outbox | aprobada (2026-12-14) |
| 8 | Equipos, organigrama y comunicación | aprobada (2026-12-14) |
| 9 | Panel, reportes, respaldo y cierre | aprobada (2026-12-15) |

### Fase 2 · Portal DAI (activa desde el 2026-12-21)

Validación D0 con CIEP: **aprobada** por el usuario el 2026-12-21, sin cambios a `docs/fase-2-dai.md`. Las preguntas P1 a P12 se resolvieron con supuestos (D-054, `docs/fase-2-plan.md` §2 y §3).

| Etapa | Contenido | Estado |
| --- | --- | --- |
| D-plan | Plan de la fase: cambios al modelo, endpoints, permisos nuevos (`docs/fase-2-plan.md`) | **aprobada (2026-12-21)**, con las ocho decisiones de su §3 |
| D1 | Directorio DAI e instituciones | **aprobada (2026-12-21)** |
| D2 | Solicitudes y asignaciones | **aprobada (2026-12-24)** |
| D3 | Cronograma y acompañamientos | **aprobada (2026-12-24)** |
| D4 | Uso desde el celular | **aprobada (2026-12-28)** |
| Mapa | DAI e instituciones en un mapa, para Dirección (D-060) | terminada, esperando aprobación |
| D5 | Seguimiento e informes | pendiente |
| D6 | Comunicación, panel y reportes de cobertura | pendiente |
| D7 | Cierre | pendiente |

### Fases siguientes (no se trabajan hasta que el usuario escriba "activá la Fase N")

| Fase | Prerrequisito | Estado de la validación previa |
| --- | --- | --- |
| 2 · Portal DAI (D-plan, D1 a D7) | Fase 1 aprobada + validación D0 con CIEP | D0: **aprobada (2026-12-21)** · fase activa |
| 3 · WhatsApp con n8n y portal de familias (I-plan, I1 a I5) | Fase 1 aprobada + validación I0 | I0: no aprobada |
| 4 · Pagos y facturación (F-plan, F1 a F6) | Fases 1 y 2 aprobadas + validación F0 con CIEP y su contador | F0: no aprobada |
| 5 · Ampliaciones posibles | No se desarrolla | n/a |

## Requisitos cubiertos

| ID | Estado | Detalle |
| --- | --- | --- |
| RF-01 | Cubierto | Login y logout con usuario y contraseña; recuperación por correo con enlace de un solo uso |
| RF-02 | Cubierto | Bloqueo temporal tras 5 intentos fallidos (15 min, configurable); cuentan también los fallos del segundo factor |
| RF-03 | Cubierto | Selector con los portales habilitados del usuario |
| RF-04 | Cubierto | Un portal con `portal.disponible = false` figura como "Próximamente" y el servidor responde `PORTAL_NO_DISPONIBLE`. El DAI está disponible desde la Fase 2 (D1) |
| RF-05 | Cubierto | Crear, editar y desactivar usuarios con acceso y rol por portal; invitación por correo; reenviar invitación; reactivar; reiniciar el segundo factor |
| RF-06 | Cubierto | Roles editables (crear, editar, archivar) con matriz recurso × acción × alcance; la matriz de la sección 11 está sembrada como datos |
| RF-07 | Cubierto | Búsqueda con datos mínimos (auditada), pedido con motivo para un paciente fuera del alcance, lectura de historial, versiones, plan y adjuntos clínicos hasta que vence; sin escribir ni exportar (D-048). Desde la Etapa 7 avisa en la app al Profesional Líder de los equipos del paciente (D-049) |
| RF-08 | Cubierto | Consulta de auditoría por usuario, paciente, acción, categoría, resultado y fecha (días de Córdoba), paginada |
| RF-10 | Cubierto | Ficha del profesional: datos personales, matrícula, especialidades, tipo (Centro, DAI o ambos), estado y contacto; vínculo opcional con un usuario |
| RF-11 | Cubierto | Disponibilidad semanal por franjas; la base impide superposiciones del mismo día |
| RF-12 | Cubierto | Licencias, vacaciones y excepciones (se anulan, no se borran). Desde la Etapa 5 bloquean la agenda (RN-04) |
| RF-13 | Cubierto | Listar y buscar por texto, especialidad, tipo y estado |
| RF-14 | Cubierto | Caseload e historial de asignaciones en la ficha del profesional; alcance propio en servidor |
| RF-15 | Cubierto (reserva) | Sin interfaz; la modalidad de pago se agrega en la Fase 4 como tabla propia (D-035) |
| RF-20 | Cubierto | Ficha del paciente con contacto, cobertura y observaciones administrativas; listados con el mínimo dato |
| RF-21 | Cubierto | Responsable legal o tutor mediante vínculos (A2) con marcas y vigencia |
| RF-22 | Cubierto | Institución educativa elegida del catálogo de instituciones (desde D1, AD-D08); el texto anterior queda de solo lectura como referencia |
| RF-23, RF-24 | Cubiertos | Siete estados, transiciones validadas, historial de solo agregado, fecha, responsable y motivo obligatorio |
| RF-25 | Cubierto | Lista de espera por prioridad (1 a 5) y antigüedad; repriorización sin perder fecha |
| RF-26 | Cubierto | Registro de aceptación, firmante y responsable de carga, vigencia, archivo privado y revocación con motivo. Desde D-043 se carga como categoría "Consentimiento" de **Adjuntar otros** |
| RF-30 | Cubierto | Cronología del paciente: evolutivas, informes, adjuntos clínicos y cambios del plan, de lo más nuevo a lo más viejo |
| RF-31 | Cubierto | Evolutiva por sesión y por paciente, ligada al turno finalizado, escrita por quien atendió; informes con título, fecha y especialidad |
| RF-32 | Cubierto | Adjuntos del paciente (D-043) y, desde la Etapa 6, archivos de una evolutiva o informe (solo el autor); todo lo clínico cifrado en la aplicación (D-048) |
| RF-33 | Cubierto | Plan terapéutico versionado: resumen, objetivos con estado y fecha de revisión (aviso si venció); el plan inicial de la admisión es su versión con la admisión |
| RF-34 | Cubierto | Cada edición es una versión nueva con autor, fecha y motivo; versiones de solo agregado en la base |
| RF-35 | Cubierto | Filtros por fechas, tipo (evolutiva, informe, adjunto, plan), profesional y especialidad; ver archivadas |
| RF-36 | Cubierto | Ver, crear y editar según permiso del rol y alcance (caseload y equipos que lidera); fuera del alcance 404, sin permiso 403 auditado |
| RF-37 | Cubierto | PDF armado en el servidor con lo vigente (respeta los filtros) y el plan, auditado como `EXPORTACION` |
| RF-27 | Cubierto | Asignación individual o equipo mínimo; finalización e historial; activa el caseload |
| RN-10, RN-12, RN-22 | Cubiertas | Historial inmutable; ingreso requiere todos los tipos vigentes configurados; espera ordenada |
| RF-28 | Cubierto | Aviso de posible duplicado por documento, con confirmación |
| RF-29 | Cubierto | Archivo lógico y reactivación; nada se elimina |
| A2 | Cubierto | `vinculo_paciente` con las cuatro marcas y vigencia |
| RF-40 | Cubierto | Turnos individuales y grupales (talleres con cupo y participantes); tipos de turno configurables |
| RF-41 | Cubierto | Series cada 1 a 4 semanas hasta un año; editar o reprogramar "solo este" o "este y los siguientes" |
| RF-42 | Cubierto | Reprogramar (crea un turno nuevo y conserva el original) y cancelar con motivo y origen |
| RF-43 | Cubierto | Sin superposición de profesional, consultorio ni paciente: verificado en el servicio y garantizado por `EXCLUDE` en la base |
| RF-44 | Cubierto | Horario de la sede (configurable; no rige en lugares externos), disponibilidad y licencias del profesional (D-047) |
| RF-45 | Cubierto | Lugares (sede y externos) y consultorios o salas: alta, edición, capacidad, desactivar y reactivar; no se desactiva uno con turnos futuros |
| RF-46 | Cubierto | Modalidad presencial (con consultorio) o virtual (con enlace https, Google Meet) |
| RF-47 | Cubierto | Vistas de día, semana y mes; filtros por profesional, consultorio o lugar y paciente; turnos en la ficha del paciente |
| RF-48 | Cubierto | Check-in del día: llegó (en espera), en atención, finalizado, ausente con o sin aviso. Desde la Etapa 7, un turno de un día pasado que quedó sin cerrar se finaliza después (D-049) |
| RF-50 | Cubierto | Asistencia de cada turno por paciente: presente, ausente con o sin aviso, cancelado por el centro (Etapa 5); desde la Etapa 7 también tardía |
| RF-51 | Cubierto | Por paciente: porcentaje (presentes / presentes + ausencias), racha de faltas, última asistencia y conteos, en la ficha |
| RF-52 | Cubierto | Reglas de alerta (faltas consecutivas, días sin asistir) con umbral, activa y si suman las ausencias avisadas, desde **Alertas → Reglas** |
| RF-53 | Cubierto | Panel de alertas (abiertas y cerradas) por alcance y aviso en la app al profesional y a su Líder; se puede apagar (D-046 #2, D-049) |
| RF-54 | Cubierto | "Riesgo de abandono" = tiene alertas abiertas; se ve en la ficha |
| RF-55 | Cubierto | Gestiones con medio, fecha y resultado (cifrado), de solo agregado; la consulta se audita |
| RF-56 | Cubierto | Cierre automático al retomar la asistencia, sin efecto con motivo o baja por abandono (admisión a BAJA en la misma transacción) |
| RF-66 | Cubierto | Campanita con no leídas, bandeja, marcar leída una o todas: alertas, emergencias (Etapa 7), equipos, reasignaciones, mensajes (una por conversación sin leer) y avisos (Etapa 8, D-050) |
| RF-70 | Cubierto | Panel de inicio por rol: turnos de hoy, alertas abiertas y admisiones en curso de su alcance, cada tarjeta según el permiso, más los avisos (D-051) |
| RF-71 | Cubierto | Reporte de asistencia por período, por profesional o paciente, con filtros; alcance del rol en el servidor |
| RF-72 | Cubierto | Ocupación de la agenda por profesional (sobre su disponibilidad menos licencias) o por consultorio (sobre el horario del centro; solo con alcance "todos") |
| RF-73 | Cubierto | Ingresos, altas, bajas, derivaciones y bajas por abandono por período, sin motivos |
| RF-74 | Cubierto | Exportación a CSV (Excel, fórmulas neutralizadas) y PDF hecho en el servidor; cada exportación auditada como `EXPORTACION` |
| RF-60 | Cubierto | Equipos con tipo, descripción, integrantes con cargo y Líder; nombre único entre los activos; quitar integrantes y archivar sin borrar (D-050) |
| RF-61 | Cubierto | "Reporta a" por integrante dentro del equipo; quien no tiene superior le reporta al Líder |
| RF-62 | Cubierto | Acciones del superior por equipo (ver agenda, reasignar pacientes, licencias, ver y escribir evolutivas) con valores iniciales; rigen para superiores que no son el Líder sobre toda su línea (D-050) |
| RF-63 | Cubierto | Organigrama del centro (Administrador, Dirección, equipos con su jerarquía, otros roles aparte y profesionales sin equipo) y de cada equipo; se edita desde el equipo |
| RF-64 | Cubierto | Conversación por equipo y directas entre usuarios de CENTRO, cifradas y de solo agregado, con no leídos; se actualiza cada 15 s |
| RF-65 | Cubierto | Avisos a todo el centro o a un equipo; se archivan; los últimos en el inicio |
| RN-19 | Cubierta | Un superior por integrante, del mismo equipo y sin ciclos: esquema compartido, API y trigger de la base (con tests en los tres) |
| RN-20 | Cubierta | Cada acción de jerarquía exige también el permiso del rol del superior; Recepción como superior no ve historial ni reasigna (con tests) |
| RN-13 | Cubierta | Se evalúa tras cada registro de asistencia (misma transacción) y una vez por día (`tarea_diaria`); cancelaciones del centro y licencias no suman faltas |
| RN-14 | Cubierta | Índice único parcial: una alerta abierta por paciente y regla; una alerta solo se cierra, una vez |
| A3/A4 | Cubierto (canal APP) | `notificacion` como bandeja de salida en la transacción del hecho, con clave de idempotencia; reintentos y contacto externo listos para la Fase 3 |
| RF-49 | Cubierto | Finalizar el turno habilita la evolutiva: el detalle del turno lleva a cargarla por cada paciente presente y el historial lista las sesiones sin evolutiva |
| RN-07 | Cubierta | Evolutiva solo sobre un turno finalizado, con el paciente presente, escrita por quien atendió; una vigente por turno y paciente (índice único) |
| RN-08 | Cubierta (con D-046 #8) | Solo el autor edita, sin plazo; cada edición conserva la anterior |
| RN-18 | Cubierta | Nada clínico se borra: entradas archivadas con motivo, versiones inmutables, sin DELETE para la aplicación |
| RN-01 a RN-04 | Cubiertas | `EXCLUDE` por profesional, consultorio (un taller ocupa la sala una vez) y paciente; RN-04 con horario, disponibilidad y licencias |
| RN-05, RN-06 | Cubiertas | Motivo obligatorio; el original queda `REPROGRAMADO` o `CANCELADO`; ediciones por ocurrencia o serie |
| RN-09 | Cubierta | Asistencia por paciente: presente, ausente con aviso, ausente sin aviso, cancelado por el centro (no cuenta como falta) |
| A6 | Cubierto | Profesional que atendió y copia completa de la cobertura usada por paciente (D-046 #10) |
| A7 | Cubierto | La evaluación de admisión es un tipo de turno ligado a una admisión abierta; al agendarla la admisión pasa a Evaluación |
| A8 | Cubierto | `turno_participante` con asistencia, llegada y cobertura por paciente |
| D-046 #1 y #3 | Cubierto (inicio) | Módulo **Configuración** (parámetros de agenda, admisiones y emergencia, tipos de turno) y lugares externos para talleres |
| A5 | Cubierto | Catálogo de financiadores (con "Particular") y `cobertura_paciente` con vigencia |
| RN-11 | Cubierta | El ingreso exige fecha de nacimiento y responsable legal vigente para menores; no se acepta firma propia de un menor |
| RN-15 | Cubierta | Asignaciones (propias y, para el Líder, de su equipo) activan el acceso a pacientes, admisiones, agenda e historial; fuera de eso solo con acceso de emergencia justificado y auditado. Entre integrantes de un mismo equipo no hay acceso por compartirlo; sí por jerarquía si el equipo lo permite (D-050) |
| RN-16 | Cubierta | Administrativo/Recepción sin permisos clínicos por defecto (test de la matriz) |
| RN-17 | Cubierta | Dirección lee todo lo clínico y no escribe; cada lectura de historial, versiones y plan se audita antes de responder (con tests) |
| RN-21 | Cubierta | Sin rol en un portal no se ingresa a él (`PORTAL_NO_HABILITADO`), validado en el servidor |
| RNF-01 | Cubierto | argon2id para contraseñas; HTTPS obligatorio con Caddy (Let's Encrypt), redirección y HSTS; cookie `Secure` (D-051) |
| RNF-02 | Cubierto | Sesión en servidor, vence a los 30 min sin actividad (y 12 h absolutas); cierre remoto propio y por Administrador |
| RNF-03 | Cubierto (revisión del 2026-12-14) | CSRF, Origin, cabeceras (helmet y Caddy, CSP estricta), consultas parametrizadas, validación zod, límite de intentos, accesos denegados auditados, CSV sin fórmulas, `npm audit` sin vulnerabilidades. Se repite antes de cada entrega |
| RNF-04 | Cubierto (Fase 1 hasta acá) | El `detalle` de la auditoría y los logs no llevan datos personales ni clínicos (con tests, también en el historial y la búsqueda de emergencia) |
| RNF-05 | Cubierto (lo existente) | Auditoría de solo agregado: trigger y permisos de base. Registra accesos, cambios de usuarios y roles, segundo factor, denegaciones y consultas a la auditoría. Desde la Etapa 6, lecturas clínicas, exportaciones, búsquedas y accesos de emergencia |
| RNF-08 | Cubierto | Respaldo cifrado dos veces por día, copia inmutable fuera del servidor, prueba de restauración automatizada y probada en un servidor vacío (`docs/DESPLIEGUE.md`) |
| RNF-15 | Cubierto | `Dockerfile` y `docker-compose.prod.yml` con variables de entorno; instalación paso a paso en `docs/DESPLIEGUE.md`, probada de punta a punta |
| RNF-11 | Parcial | UTC en la base, `America/Argentina/Cordoba` en pantalla (`@ciep/shared/fechas`) |
| A1 | Cubierto, con cambio | Dirección con lectura clínica; configurable desde la interfaz. Por decisión del usuario (2026-12-01, D-029) el **Administrador tiene todos los permisos, también los clínicos**, en lugar del valor por defecto original |
| A10 | Cubierto, con cambio | TOTP con códigos de respaldo y reinicio por un administrador, exigible por rol. Por decisión del usuario **Administrador** (2026-12-16, D-053) y **Dirección** (2026-12-28, D-059) **ingresan solo con contraseña**; se les puede volver a exigir desde Roles |
| A11 | Cubierto | `/health` (API y base), logs sin datos personales y con tope, Caddy sin log de accesos, monitor externo con aviso y monitor del respaldo documentados (`infra/monitoring/README.md`) |

### Fase 2 · Portal DAI

| ID | Estado | Detalle |
| --- | --- | --- |
| RF-D01 | Cubierto (D1) | Ficha del DAI: datos personales, edad calculada, especialidades, matrícula, perfil (título, formación, experiencia, distancia, observaciones) y estado |
| RF-D02 | Cubierto (D1) | Disponibilidad por franjas, la misma tabla que usa la agenda del Centro (AD-D09); el DAI edita la suya |
| RF-D03 | Cubierto (D1) | Zonas de trabajo (catálogo editable) y distancia que acepta; el domicilio exacto, aparte (RN-D15) |
| RF-D04 | Cubierto (D1, D2) | Estado calculado en la base con los minutos del cronograma vigente en los tramos vigentes del DAI: disponible, parcialmente asignado, asignado o inactivo |
| RF-D05 | Cubierto (D1) | Filtros por texto, especialidad, zona, edad, día y horario de disponibilidad y estado |
| RF-D06 | Cubierto (D1) | Documentación con tipo, vencimiento y archivo cifrado; descarga auditada; aviso en la app antes del vencimiento |
| RF-D07 | Cubierto (D1, D2) | Ficha del DAI con su historial de tramos e instituciones; el paciente figura como "Reservado" para quien no lo puede ver |
| RF-D08 | Cubierto (D1) | Archivar el perfil DAI con motivo y reactivarlo; la base no deja borrar |
| RF-D09 | Fuera de alcance | Sin formulario de postulación (D-054, P11) |
| RF-D10 | Cubierto (D1) | Alta y edición de instituciones: nombre, tipo, domicilio, zona y observaciones |
| RF-D11 | Cubierto (D1) | Contactos por institución (alta, edición y archivo) |
| RF-D12 | Cubierto (D1) | Requisitos de ingreso por institución |
| RF-D13 | Cubierto (D1, D2) | Pacientes vinculados y DAI con tramo vigente o futuro; el DAI ve solo sus propios pacientes en esa institución |
| RF-D14 | Cubierto (D1) | Archivar con motivo y reactivar; una archivada no se ofrece para pacientes nuevos y sigue en las fichas que ya la tenían |
| RN-D05 | Cubierta (D1) | Estado calculado (función compartida y SQL); nunca se carga a mano |
| RN-D15 | Cubierta (D1) | El domicilio exacto solo llega con `dai_domicilio.ver` (Líder, Recepción, Administrador, Dirección desde D-060, y cada DAI el suyo); verlo de otra persona se audita |
| RN-D16 | Cubierta (D1, D2) | Aviso diario a quienes gestionan la documentación y al propio DAI; con `dai_bloquear_doc_vencida` activo, asignar o reemplazar con ese DAI se rechaza y no aparece en las sugerencias |
| RN-D18 | Cubierta (D1) | Sin DELETE ni TRUNCATE para la aplicación en perfiles, documentos, instituciones, contactos y requisitos |
| RF-D20 | Cubierto (D2) | Solicitud con paciente, institución, origen, fecha, necesidad (cifrada), especialidad, franjas pedidas y prioridad 1 a 5; edición y cancelación con motivo |
| RF-D21 | Cubierto (D2) | Sugerencias por disponibilidad, zona de la institución y especialidad, con la razón de cada una y los minutos libres |
| RF-D22 | Cubierto (D2) | Asignar un DAI con fecha de inicio (hoy o futura) y cronograma semanal; la solicitud pasa a cubierta |
| RF-D23 | Cubierto (D2) | Advertencias antes de confirmar: fuera de disponibilidad, choque con otra asignación, choque con turnos del Centro (4 semanas), licencia y documentación vencida |
| RF-D24 | Cubierto (D2) | Reemplazar con fecha de traspaso y motivo: cierra el tramo anterior y abre otro; sin DAI, la asignación queda "sin cobertura" |
| RF-D25 | Cubierto (D2) | Cerrar con fecha y motivo; cierra el tramo y el cronograma vigentes |
| RF-D26 | Cubierto (D2) | Lista "sin cubrir": solicitudes abiertas y asignaciones sin cobertura, por prioridad y antigüedad |
| RF-D27 | Cubierto (D2) | Historial por paciente (ficha de la asignación y filtro), por DAI (su ficha) y por institución (vinculados y filtro) |
| RF-D30 | Cubierto (D2) | Cronograma semanal por días y horarios con vigencia; un cambio cierra lo vigente y crea filas nuevas, y lo futuro se anula sin borrarse |
| RN-D01 | Cubierta (D2) | Una franja fuera de la disponibilidad del DAI se advierte y solo se confirma con justificación (RN-D03) |
| RN-D03 | Cubierta (D2) | Con advertencias, la base exige justificación en el tramo y en el cronograma; queda quién la cargó |
| RN-D04 | Cubierta (D2) | La asignación vincula paciente, institución y DAI (por tramos) durante un período; un paciente puede tener varias |
| RN-D06 | Cubierta (D2) | Las sugerencias ordenan (ideal, sin franjas pedidas, ocupado, sin tiempo; luego minutos libres y nombre); asignar a otro DAI sigue permitido |
| RN-D10 | Cubierta (D2) | Los tramos no se superponen (`EXCLUDE`) ni se reescriben (trigger); el DAI nuevo accede desde el traspaso y el anterior lo pierde ese día |
| RN-D11 | Cubierta (D2) | Reemplazar y cerrar exigen motivo; nada se borra (permisos de la base) |
| RN-D14 | Cubierta (D2) | El DAI ve solo pacientes con un tramo suyo vigente hoy; el Líder, los de los DAI de sus equipos |
| RN-D17 | Cubierta (D2) | Solicitud abierta sin DAI activo en la lista de sin cubrir, por prioridad y antigüedad |
| RF-D31 | Cubierto (D3) | Jornadas generadas desde el cronograma (función de la base) hasta un horizonte configurable, dentro de tramos y vigencias; la tarea diaria lo extiende |
| RF-D32 | Cubierto (D3) | Agenda por día, semana y mes con filtros por DAI, institución y paciente; vista "Sin cobertura" para coordinación |
| RF-D33 | Cubierto (D3) | Resultado con motivo cifrado: el DAI carga realizado, paciente ausente o suspendido; las ausencias del DAI, coordinación o el registro automático |
| RF-D34 | Cubierto (D3) | Llegada y salida con un toque, opcionales |
| RF-D35 | Cubierto (D3) | Suplente por jornada entre los DAI libres del alcance; aviso en la app; quitarlo devuelve la jornada al titular |
| RF-D36 | Cubierto (D3) | Novedades breves cifradas, de solo agregado |
| RF-D37 | Cubierto (D3) | Sin superposiciones del mismo profesional entre acompañamientos ni con turnos del Centro (`ocupacion_profesional`) |
| RNF-D01 | Cubierto (D4) | Vista **Hoy** para el celular: llegada, salida y "realizado" con un toque desde la jornada (dos desde el inicio) |
| RNF-D02 | Cubierto (D4) | Sin señal, llegada, salida y "realizado" se guardan cifrados en el celular y se envían solos al volver la conexión; el servidor revalida uno por uno |
| RNF-D03 | Cubierto (D4) | Nada clínico ni respuestas de la API en el celular (`no-store`, service worker solo con archivos de la app); cola cifrada con clave no exportable que vence a las 12 h y se borra al salir; bloqueo por inactividad |
| RN-D02 | Cubierta (D3) | `EXCLUDE` sobre la ocupación compartida; la agenda del Centro responde `CONFLICTO_ACOMPANAMIENTO` y no ofrece esos horarios |
| RN-D07 | Cubierta (D3) | No se generan jornadas fuera de la asignación, de un tramo ni de la vigencia del cronograma; cerrar o reemplazar cancela las posteriores |
| RN-D08 | Cubierta (D3) | Cinco resultados posibles (check de la base); distinto de "realizado" exige motivo |
| RN-D09 | Cubierta (D3) | Registra quien cubre la jornada dentro de su plazo (48 h, configurable); fuera de plazo, solo la corrección con motivo y su historial |

## Cómo probarlo

```bash
cp .env.example .env     # una vez (si ya tenés .env, copiá las variables nuevas de .env.example)
npm install              # una vez
npm run up               # levanta todo; en otra terminal: npm run db:seed
```

Si una pantalla o ruta nueva no aparece, reiniciá los contenedores de desarrollo: `docker compose restart api web` (D-038).

Recorrido corto (usuarios y datos ficticios; contraseña = `SEED_PASSWORD` del `.env`):

1. Ingresar con `admin@ciep.example` → CENTRO. El menú muestra **Pacientes**, **Profesionales** y **Financiadores**.
2. **Pacientes**: 4 pacientes ficticios; el listado solo muestra nombre y documento. Buscar por apellido o por `90100001` (con o sin puntos). Abrir la ficha de **Lucas Ficticio**: datos, madre como responsable legal y de pago, y cobertura vigente.
3. **Nuevo paciente** con el documento `90.100.001`: avisa del posible duplicado con el botón "Es otra persona, crear igual".
4. En la ficha de Lucas: **Agregar vínculo** (persona nueva o ya cargada, con marcas), **Finalizar** un vínculo, **Agregar cobertura** (no deja superponer dos del mismo financiador) y **Archivar** (motivo opcional; en el listado aparece con "Ver archivados").
5. **Profesionales**: filtrar por especialidad o tipo; abrir la ficha de **Marta Psicopedagoga**: editar disponibilidad semanal, registrar y anular una licencia, archivar y reactivar. El botón **Especialidades** administra el catálogo.
6. **Financiadores**: crear, editar y desactivar; "Particular" es del sistema.
7. Ingresar con `recepcion@ciep.example`: crea pacientes y ve a los profesionales solo con nombre, tipo y especialidades (sin matrícula ni contacto). Con `profesional@ciep.example`: ve solo pacientes asignados y edita solo su contacto en su propia ficha.
8. Con `admin@ciep.example`: **Auditoría** → filtrar por paciente y ver quién abrió la ficha y qué se cambió, sin datos personales en el detalle.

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
| `20261214100000_historial_clinico.sql` | Etapa 6: `entrada_clinica`, `version_entrada`, `plan_terapeutico`, `version_plan` (versiones de solo agregado), adjuntos con `entrada_id` y `cifrado`, plan inicial como legado; sin DELETE para la aplicación (D-048) |
| `20261215100000_asistencia_alertas_notificaciones.sql` | Etapa 7: `notificacion` (outbox), `regla_alerta` (dos reglas iniciales), `alerta` (RN-14 por índice único, trigger de solo cierre), `gestion_alerta` (cifrada, solo agregado), `tarea_diaria` y la clave `alertas_notificar` (D-049) |
| `20261217100000_administrador_sin_segundo_factor_obligatorio.sql` | D-053: `rol.requiere_2fa = false` para el Administrador (Dirección lo sigue exigiendo) |
| `20261228100000_direccion_sin_segundo_factor_obligatorio.sql` | D-059: `rol.requiere_2fa = false` para Dirección |
| `20261228110000_dai_mapa.sql` | D-060: `ubicacion_mapa`, recurso `dai_mapa` (Dirección y Administrador) y `dai_domicilio.ver` para Dirección |
| `20261228120000_direccion_todos_los_permisos.sql` | D-061: Dirección recibe todos los permisos con alcance "todos" |
| `20261216100000_equipos_jerarquia_comunicacion.sql` | Etapa 8: `equipo` con tipo, descripción y estado; `integrante_equipo` con cargo, superior (clave compuesta), `desde` y `hasta`, trigger de RN-19; `accion_equipo`, `conversacion`, `mensaje` (cifrado, sin UPDATE), `lectura_conversacion`, `aviso`; permiso `mensajes → archivar` (D-050) |
| `20261222100000_dai_directorio_instituciones.sql` | Fase 2 · D1: `zona`, `perfil_dai`, `zona_dai`, `documento_dai` (cifrado), `institucion`, `contacto_institucion`, `requisito_institucion`; `paciente.institucion_id` con la migración del texto; portal DAI disponible; rol Profesional DAI; 15 recursos nuevos y su matriz (§5.2 del plan); claves `dai_documento_aviso_dias` y `dai_bloquear_doc_vencida` |
| `20261223100000_dai_solicitudes_asignaciones.sql` | Fase 2 · D2: `solicitud_acompanamiento` (necesidad cifrada), `asignacion_dai`, `tramo_asignacion` (sin superposición, trigger de inmutabilidad) y `cronograma_asignacion` (con vigencia y anulación); sin DELETE ni TRUNCATE |
| `20261222110000_dai_perfil_automatico.sql` | D-055: perfil DAI para los profesionales "DAI" o "Centro y DAI" ya cargados y trigger que lo crea cuando un profesional pasa a trabajar en el DAI |
| `20261212100000_agenda_y_turnos.sql` | Etapa 5: `lugar`, `consultorio`, `tipo_turno`, `serie_turnos`, `turno`, `turno_participante`, `EXCLUDE` de RN-01 a RN-03, triggers, sin DELETE para la aplicación, claves de agenda en `configuracion` y recurso `configuracion` |

Cambios de entorno: `DATABASE_URL` pasa a ser el usuario `ciep_api` de la aplicación; `MIGRATION_DATABASE_URL` es el dueño (migraciones, seed, tipos). Variables nuevas: `APP_DB_USER`, `APP_DB_PASSWORD`, `TOTP_ENCRYPTION_KEY`, `TOTP_ISSUER`. Comando nuevo: `npm run db:rol-app`. Detalle del modelo: `docs/modelo-datos.md`.

## Decisiones tomadas

`docs/DECISIONES.md`: D-001 a D-012 (Etapa 0), D-013 a D-020 (Etapa 1) y D-021 a D-029 (Etapa 2; D-021 reemplaza a D-019; D-029 es del 2026-12-01 y modifica D-025 y A1) y D-030 a D-038 (Etapa 3), D-039 a D-042 (Etapa 4) D-043 (ajuste "Adjuntar otros"), D-044 (mantenimiento), D-045 (Profesional Líder y Recepción), D-046 (respuestas para las Etapas 5 a 9), D-047 (criterios de la agenda, Etapa 5), D-048 (historial clínico, Etapa 6), D-049 (asistencia, alertas y notificaciones, Etapa 7), D-050 (equipos, jerarquía y comunicación, Etapa 8) D-051 (panel, reportes, despliegue y respaldo, Etapa 9), D-052 (Coolify), D-053 (Administrador sin segundo factor obligatorio), D-054 (Fase 2: lectura de la D0 y plan), D-055 (criterios de la etapa D1), D-056 (criterios de la etapa D2) y D-057 (criterios de la etapa D3), D-058 (criterios de la etapa D4), D-059 (Dirección sin segundo factor obligatorio), D-060 (mapa de DAI e instituciones), D-061 (Dirección puede hacer todo).

## Pendientes y deuda técnica

- **Fase 2 · D1 (D-055):** Las zonas son un catálogo plano (sin mapa ni distancias reales). La institución creada desde la ficha del paciente queda "sin clasificar" hasta que alguien del DAI la complete. Las notificaciones son de cada usuario, así que la campanita del portal DAI muestra también las del Centro. Los parámetros del DAI se editan en Configuración del Centro.
- **Fase 2 · D2 (D-056):** los choques con turnos del Centro se miran en las próximas 4 semanas (desde D3 la base además impide superponerlos). No hay asignaciones retroactivas. Si un cambio de cronograma cruza varios tramos, las advertencias no dicen de qué DAI son. El aviso al DAI saliente no lleva enlace (ya no puede abrir la asignación).
- **Fase 2 · D3 (D-057):** Las jornadas se generan 4 semanas hacia adelante; cambiar la asignación cancela las programadas y sus suplencias. La agenda del Centro no muestra los acompañamientos, solo los bloquea. El DAI que deja una asignación no registra sus jornadas pendientes (las corrige el Líder). La cobertura se copia solo si hay una vigente. El plan de acompañamiento de la ficha del paciente llega en D5. Sin tests automáticos de las pantallas nuevas (typecheck, build y recorrido).
- **Fase 2 · D4 (D-058):** sin señal solo se registran llegada, salida y "realizado" (lo demás puede tener datos de salud). La agenda no se ve sin señal. Sin manifiesto para instalar como app hasta tener íconos cuadrados. El bloqueo por inactividad del navegador obliga a volver a entrar (con señal) después de 30 minutos sin uso. El service worker solo corre en producción (con HTTPS); en desarrollo no se registra. Sin tests automáticos de las pantallas (recorrido con Playwright en modo celular y sin red).

- **Antes de usar datos reales:** aprobar la Fase 1 e instalar con `docs/DESPLIEGUE.md` (claves propias, guardadas fuera del servidor; bucket de respaldo; monitor externo) y revisar con el asesor legal los puntos ⚖ de `CUMPLIMIENTO.md` (transferencia internacional de los respaldos, inscripción de la base, P6). La revisión de seguridad de la Etapa 9 está hecha.
- Adjuntos (D-043): cifrados en la aplicación desde la Etapa 6; tamaño de base y respaldos con archivos de hasta 20 MB (Etapa 9).
- Alertas (D-049): umbrales provisorios (P2) e iguales para todas las especialidades; los días sin asistir no descuentan licencias; la baja por abandono no cancela turnos futuros; sin aviso al cerrarse una alerta sola. Notificaciones solo en la app (correo y WhatsApp en la Fase 3).
- Equipos y comunicación (D-050): organigrama real y acciones por nivel a confirmar con CIEP (P5); el Líder no suma integrantes; sin conexión en vivo para los mensajes (se actualizan cada 15 s); sin adjuntos ni búsqueda en mensajes (están cifrados); los avisos no se editan (se archivan y se publica otro); reasignar no mueve los turnos futuros del paciente.
- Historial (D-048): sin rotación de la clave clínica (el formato la prevé); el tallerista sin asignación no escribe evolutivas; el PDF no incluye adjuntos (solo sus nombres) ni versiones anteriores; sin búsqueda por texto dentro del contenido (está cifrado).
- Agenda (D-047): cerrar una admisión no cancela los turnos futuros; llegada e inicio solo el día del turno (un turno de un día pasado se finaliza después, D-049); el Profesional no cancela (matriz, ver faltantes). La integración con un calendario externo (D-046 #6) no se hizo. Listados de agenda hasta 62 días por consulta.
- Sin edición de un vínculo o cobertura más allá de marcas, contacto y finalizar desde la pantalla (la API acepta más cambios).
- Especialidades y financiadores del seed son ficticios y provisorios hasta que CIEP responda.
- Cadena de hashes de la auditoría: no implementada (D-022). Se revisa si CIEP o un auditor la piden.
- El enrolamiento del segundo factor se hace con la sesión de contraseña (D-024); el alta por invitación lo mitiga.
- Sin pantalla de "mi cuenta" para que cada persona vea sus sesiones o active el segundo factor por su cuenta (la API existe; el frontend solo lo ofrece cuando es obligatorio).
- TypeScript fijado en 6.0 hasta que `typescript-eslint` soporte la 7 (D-014).
- Sin tests automáticos del frontend (solo typecheck, build y recorrido manual); se evalúa sumar tests de componentes cuando haya más pantallas.
- Producción (D-051, D-052): instalación en curso con Coolify en `ciep.vezzadev.com` (decidido por el usuario el 2026-12-15); faltan SMTP y bucket. Metas de disponibilidad y rendimiento (P9) sin medir con datos reales. Los adjuntos viven en la base y entran en cada respaldo. Reportes: sin gráficos ni XLSX; ver un reporte en pantalla no se audita (solo exportarlo).
- Respuestas de CIEP a P1 a P8 de la Fase 1: el usuario pidió que horario, duración de sesión, consultorios, umbrales, especialidades y plazos se administren desde un módulo "Configuración" (D-046, desde la Etapa 5); las virtuales van por Google Meet. Los valores del seed siguen siendo ficticios (D-011).
- P1 (¿el Administrador ve lo clínico?): el usuario decidió que sí (D-029); falta confirmarlo con CIEP. Es editable.
- P6 (retención de historias clínicas, consentimientos, acceso del paciente a sus datos): requiere asesor legal. Marcado en `CUMPLIMIENTO.md`.
- Servidor SMTP para recuperación de contraseña en producción (en desarrollo: Mailpit).
- Destino de la copia de respaldo fuera del servidor: mecanismo listo (S3 compatible, cifrado con age, bloqueo de objetos, D-051); proveedor por elegir y transferencia internacional a confirmar con el asesor legal; dominio del VPS sin comprar.

## Próxima tarea concreta

Etapa D4 terminada (2026-12-24), esperando aprobación. Con "aprobado, seguí con la etapa D5" se empieza el seguimiento e informes del DAI (plan de acompañamiento en la ficha, informes periódicos con plantilla y revisión, RF-D40 en adelante según `docs/fase-2-plan.md`).

## Cierre de la etapa D4 · Uso desde el celular y sin conexión (2026-12-24)

- **Qué se hizo:** vista **Hoy** (`GET /dai/hoy`) con las jornadas del día y las que faltan registrar, botones grandes de llegada, salida y "realizado"; registro sin señal en una cola cifrada del celular (IndexedDB, AES-GCM con clave no exportable atada al usuario, vence a las 12 h) que se envía sola al volver la conexión por `POST /dai/acompanamientos/sincronizar` (revalida cada registro, responde uno por uno, idempotente, marca `sin_conexion` y `hora_dispositivo`); aviso de pendientes en todo el portal y confirmación al salir; `Cache-Control: no-store` y sin ETag en toda la API; service worker que guarda solo los archivos de la app; bloqueo por inactividad en el navegador y pantalla "Sin conexión" al abrir sin señal; CSP con `worker-src`.
- **Cubre:** RNF-D01, RNF-D02, RNF-D03 (y RF-D34 desde el celular).
- **Criterios:** D-058.
- **Tests:** `apps/api/test/dai-sin-conexion.test.ts` (5 casos: vista Hoy y pendientes, `no-store`, sincronización con auditoría e idempotencia, rechazos por autor, plazo, resultado distinto, horas inválidas, reloj adelantado y vencimiento, validación y permisos). Suite completa: API 364/364 y shared 26/26; lint, formato, tipos y build sin errores. Recorrido con Playwright en modo celular (Pixel 7) sobre el build de producción, cortando la red: 11 chequeos (registro sin señal, IndexedDB sin nada legible y clave no exportable, la app abre sin señal con el logo, caché sin respuestas de la API, envío al volver la señal con `sin_conexion`, cola vacía, borrado al salir).
- **Migraciones:** `20261226100000` (aditiva; clave `dai_sin_conexion_vencimiento_horas`; probada hacia atrás y adelante).

### Cómo probar la etapa D4

1. `npm run db:migrate`. Para ver el service worker hace falta el build: `npm run build -w @ciep/web` y `cd apps/web && npx vite preview --port 5173` con la API levantada (en desarrollo, `npm run up`, todo funciona salvo abrir la app sin señal).
2. `profesional.dai@ciep.example` (Delfina), con el navegador en modo celular → Inicio → **Abrir Hoy**. Si hoy no tiene jornada, la de ayer aparece en "Te faltan registrar".
3. En las herramientas del navegador, cortá la red (Network → Offline). Tocá **Realizado**: aparece "Guardado sin señal" y arriba el aviso de la jornada pendiente. En Application → IndexedDB → `ciep-sin-conexion` se ve solo texto cifrado.
4. Recargá sin red: abre la app (pantalla "Sin conexión" si no puede confirmar la sesión). Volvé a conectar: el registro se envía solo y la jornada queda "Registrada". Como admin, la ficha de la jornada muestra el registro hecho sin conexión.
5. Con algo pendiente y sin red, tocá **Salir**: avisa que se borra.

## Cierre de la etapa D3 · Cronograma y acompañamientos (2026-12-24)

- **Qué se hizo:** ocupación compartida entre turnos y acompañamientos (`ocupacion_profesional` con `EXCLUDE` y triggers); módulo `dai-acompanamientos` con generación de jornadas desde el cronograma (función de la base, horizonte configurable que la tarea diaria extiende), jornadas sin cobertura por licencia o choque con aviso al Líder, agenda por día, semana y mes, registro de llegada, salida y resultado con motivo cifrado dentro del plazo, novedades cifradas, suplentes, correcciones con historial, registro automático de las jornadas sin cubrir y los pacientes del DAI con lo mínimo (P3). Asignar, reemplazar, cerrar y cambiar el cronograma ya generan o cancelan jornadas; la agenda del Centro rechaza un turno encima de un acompañamiento. En la web: **Agenda** (día, semana, mes y "Sin cobertura"), ficha de la jornada con botones grandes, **Pacientes** y accesos desde Inicio y la asignación. Cubre RF-D31 a RF-D37; RN-D02, RN-D07, RN-D08 y RN-D09; CU-D07 a CU-D09.
- **Criterios:** D-057.
- **Tests:** `apps/api/test/dai-acompanamientos.test.ts` (10 casos: generación y horizonte, cierre y cambio de cronograma, RN-D02 en la base y en la agenda del Centro, licencia, suplente y candidatos, registro automático, registro del DAI con cifrado y auditoría, fuera de plazo y correcciones, "todavía no", traspaso, ficha del paciente) y `packages/shared/src/dai-acompanamientos.test.ts`. Suite completa: API 359/359 (incluidas la Fase 1, D1 y D2), shared 26/26; lint, typecheck, formato y build sin errores. Recorrido en el navegador (celular y escritorio) sin errores de consola.
- **Migraciones:** `20261224100000` (aditiva; probada hacia atrás y adelante; copia los turnos existentes a la ocupación).

### Cómo probar la etapa D3

1. `npm run db:migrate` y `npm run db:seed` (genera las jornadas de las asignaciones ficticias de D2, con registros pasados, una novedad, una corrección, una licencia de Diego que deja jornadas sin cobertura y una suplencia de Agustina).
2. `profesional.dai@ciep.example` (Delfina), mejor desde el celular → **Agenda** → Día de ayer → **Registrar**: "Llegué", "Me voy" y "Paciente ausente" con motivo; agregá una novedad. Probá abrir una jornada de la semana próxima: todavía no se puede registrar.
3. `lider@ciep.example` → Agenda → **Sin cobertura**: la jornada de Sofía con licencia. Abrila y **Asignar suplente**: solo ofrece DAI de su equipo libres a esa hora. Mirá la vista Mes y una jornada corregida (historial de correcciones).
4. `admin@ciep.example` → Asignaciones → una asignación → **Ver jornadas**. Cerrá una asignación: las jornadas posteriores quedan canceladas. El choque con la agenda del Centro (RN-D02) se da con un profesional que trabaja en los dos portales; en el seed todos los DAI son solo DAI, así que lo cubren los tests.
5. **Pacientes** (como Delfina): ve a Lucas con edad, institución, cronograma y los contactos que reciben avisos.

## Cierre de la etapa D2 · Solicitudes y asignaciones (2026-12-21)

- **Qué se hizo:** módulo `dai-asignaciones` con solicitudes (alta, edición, cancelación con motivo, necesidad cifrada y lectura auditada), lista "sin cubrir", sugerencias de DAI con razón y minutos libres, validación previa con advertencias y justificación, asignación con tramo y cronograma, reemplazo con traspaso (o sin cobertura), cierre, cambio de cronograma con vigencia, historial por paciente, DAI e institución y avisos en la app al DAI sin datos del paciente. En la web: Solicitudes (pestañas y ficha con sugerencias), Asignaciones (listado y ficha con reemplazo, cronograma y cierre), historial en la ficha del DAI y DAI vinculados en la institución. El estado del directorio ya cuenta las asignaciones. Cubre RF-D20 a RF-D27 y RF-D30; RN-D01, RN-D03, RN-D04, RN-D06, RN-D10, RN-D11, RN-D14 y RN-D17; completa RF-D04, RF-D07, RF-D13 y RN-D16.
- **Criterios:** D-056.
- **Tests:** `apps/api/test/dai-asignaciones.test.ts` (19 casos) y `packages/shared/src/dai-asignaciones.test.ts`. Suite completa: API 349/349 (incluidas la Fase 1 y D1), shared 23/23; lint, typecheck, formato y build sin errores. Recorrido en el navegador sin errores de consola.
- **Migraciones:** `20261223100000` (aditiva; probada hacia atrás y adelante).

### Cómo probar la etapa D2

1. `npm run db:migrate` y `npm run db:seed` (suma solicitudes y asignaciones ficticias: Lucas con Delfina, Sofía que pasó de Agustina a Diego, Tomás sin cobertura, Valentina y Bruno esperando, el pedido de Carla cancelado; y el "Equipo DAI Norte (ficticio)" que lidera Lucía).
2. `lider@ciep.example` → **Portal DAI** → Solicitudes → **Sin cubrir**: Valentina (prioridad 1) primero. Abrila, mirá las sugerencias y asigná a Agustina; probá una franja fuera de su disponibilidad: pide justificación.
3. `admin@ciep.example` → Asignaciones → Sofía: dos tramos con el motivo del traspaso. Tomás: "sin cobertura", asignale un DAI con **Reemplazar**. Cambiá un cronograma y cerrá una asignación con motivo.
4. `profesional.dai@ciep.example` (Delfina) → Inicio: ve a Lucas. Si el admin reemplaza a Delfina con fecha de hoy, Delfina deja de ver a Lucas y en su ficha el historial dice "Reservado".
5. Directorio: el estado de los DAI con asignaciones pasa a "parcialmente asignado".

## Cierre de la etapa D1 · Directorio DAI e instituciones (2026-12-21)

- **Qué se hizo:** portal DAI habilitado con su marco y menú por permisos; rol **Profesional DAI**; directorio con filtros y estado calculado; ficha DAI con perfil, zonas, disponibilidad (la misma del Centro) y documentación cifrada con aviso de vencimiento; instituciones con contactos, requisitos, pacientes vinculados y archivo; catálogo de zonas; en el Centro, la ficha del paciente elige la institución del catálogo o la crea por nombre. Cubre RF-D01 a RF-D06, RF-D08, RF-D10 a RF-D12 y RF-D14, y en parte RF-D07 y RF-D13; RN-D05, RN-D15, RN-D16 (aviso) y RN-D18.
- **Criterios:** D-055.
- **Tests:** `apps/api/test/dai-directorio.test.ts` (19 casos) y `packages/shared/src/dai.test.ts`; la matriz de permisos se compara con una copia independiente del plan §5.2. Suite completa: API 330/330 (incluida la Fase 1), shared 18/18; lint, typecheck y formato sin errores.
- **Migraciones:** `20261222100000` y `20261222110000` (aditivas). El texto de institución de los pacientes se migró a instituciones "sin clasificar" marcadas como creadas por la migración, sin perder el texto original.

### Cómo probar la etapa D1

1. `npm run db:migrate` y `npm run db:seed` (suma 4 zonas, 8 DAI, 7 instituciones y documentación ficticia; contraseña `SEED_PASSWORD`).
2. `lider@ciep.example` → **Portal DAI** → Directorio: Delfina con "documentación vencida", Emilia con "faltan zonas o franjas"; filtrá por Psicopedagogía o por lunes de 13 a 17. En la ficha de Delfina descargá el título (queda en Auditoría).
3. Instituciones → "Escuela de Prueba N° 2": contactos y requisitos. "Colegio de Prueba" vino del texto de un paciente y está "sin clasificar".
4. `profesional.dai@ciep.example` → Inicio → **Ver mi ficha**: edita su contacto y su disponibilidad y carga documentación; en la ficha de otro DAI no ve domicilio ni documentos.
5. `recepcion@ciep.example` → Centro → Pacientes → Nuevo: buscá "Escuela" en Institución educativa o creá una nueva por nombre.

## Ajustes de ingreso (2026-12-16, D-053)

Pedidos del usuario con la Fase 1 aprobada (correcciones, sin funcionalidad de otra fase):

- **Ver la contraseña:** botón con un ojo en cada campo de contraseña (ingreso, definir y restablecer), accesible por teclado y lector de pantalla.
- **Administrador sin segundo factor obligatorio** (cambia A10): migración `20261217100000`, Dirección lo sigue exigiendo y Roles ya no bloquea la casilla del Administrador. Quien ya lo había activado lo sigue usando hasta que otro Administrador se lo reinicie desde **Usuarios**.
- **Pruebas:** API **310/310** (1 nueva: el Administrador entra solo con la contraseña; los tests de A10 corren con el rol exigiéndolo, como se puede configurar desde Roles), shared **14/14**; migración probada subida, bajada y subida; lint, tipos y formato sin errores. Navegador: ingreso de `admin@` sin QR y el botón del ojo.

## Dirección puede hacer todo (2026-12-28, D-061)

Pedido del usuario: Dirección tiene todos los permisos en los dos portales, como el Administrador. Migración `20261228120000`; solo cambian datos de la matriz, sin código. Los tests que afirmaban "Dirección solo lee" se actualizaron y, donde probaban un rechazo, ahora lo prueban con Recepción o Profesional. **Pruebas:** API **378/378**, shared **27/27**.

## Mapa de DAI e instituciones (2026-12-28, D-060)

Pedido del usuario, con el "Mapa de Contenedores" de Suelosur como referencia.

- **Qué hace:** `/dai/mapa` muestra a los DAI activos (color según su estado) y a las instituciones, busca solas las direcciones nuevas o cambiadas, lista las que no se encontraron y deja marcarlas o corregirlas a mano.
- **Cómo probarlo:** `npm run db:migrate`, reiniciar API y web, entrar con `direccion@ciep.example` → Portal DAI → **Mapa**. Las direcciones del seed son inventadas y no se encuentran: para ver puntos, cargar una calle real en una institución.
- **Pruebas:** API **378/378** (13 nuevas), shared **27/27**; tipos, lint y formato sin errores. Navegador, con datos ficticios: búsqueda, globos y marcado a mano.
- **Pendiente:** no se probó con la CSP de producción (Caddy) ni desde un celular.

## Dirección sin segundo factor (2026-12-28, D-059)

Pedido del usuario (corrección, sin funcionalidad de otra fase): Dirección ingresa con correo y contraseña. Migración `20261228100000`, probada subida, bajada y subida; la casilla de Roles ya no queda fija. **Pruebas:** API **365/365** (1 nueva), shared **26/26**; tipos, lint y formato sin errores en lo modificado.

## Despliegue con Coolify (2026-12-15, D-052)

Pedido del usuario después de aprobar la Fase 1 (no es una etapa nueva ni funcionalidad de otra fase). `docker-compose.coolify.yml` y la guía `docs/COOLIFY.md`; el `Caddyfile` toma la dirección de `SITIO` (dominio en el VPS solo, `:80` con Coolify); `crear-administrador` compilado en la imagen de la API. Probado con un proxy con HTTPS adelante y comandos por `docker exec` (como la terminal de Coolify): despliegue, primer Administrador, contraseña, segundo factor, panel y PDF; cookie `Secure`; IP real en la auditoría y `X-Forwarded-For` inventado ignorado; respaldo y prueba de restauración; recuperación con `dropdb --force`, restaurar y volver a desplegar. `docker-compose.prod.yml` se volvió a probar (HTTPS propio y redirección). No se probó contra un Coolify real (no hay uno disponible desde acá): los nombres de los menús son los de Coolify 4.

## Cierre de la Etapa 9 (2026-12-14)

- **Qué se hizo:** panel de inicio por rol (RF-70); reportes de asistencia, ocupación y movimientos (RF-71 a RF-73) con exportación a CSV y PDF auditada (RF-74); despliegue de producción con Docker Compose y Caddy (RNF-01, RNF-15); respaldo cifrado con copia fuera del servidor y prueba de restauración (RNF-08); monitoreo y aviso de caídas (A11); revisión de seguridad (RNF-03). Criterios en D-051.
- **API:** `/reportes` (`GET /alcance`, `GET /asistencia`, `GET /ocupacion`, `GET /movimientos`, con `formato=json|csv|pdf`). El panel usa los endpoints existentes.
- **Web:** inicio con tarjetas por rol (turnos de hoy, alertas, admisiones en curso, avisos); menú **Reportes** con pestañas, períodos rápidos, agrupación y descargas; el menú pasa a dos líneas cuando hay muchas opciones. Zod en modo `jitless` para respetar la CSP de producción.
- **Producción:** `Dockerfile` (herramientas, API y web), `docker-compose.prod.yml`, `infra/caddy/Caddyfile`, `.env.produccion.example`, `infra/backup/` (respaldo, restauración y prueba), `infra/monitoring/README.md`, `npm run db:crear-admin` y la guía `docs/DESPLIEGUE.md`.
- **Seed:** dos turnos virtuales de hoy (Pablo con Tomás y Carla) para el panel. Ficticio.
- **Migraciones:** ninguna. Sin cambios al modelo ni dependencias nuevas (`pdfkit` ya se usaba en el historial). Variables nuevas solo de producción (`.env.produccion.example`).
- **Pruebas (PostgreSQL 16 local, 2026-12-14):** API **309/309** (8 nuevas en `reportes.test.ts`: asistencia por profesional y paciente con cada estado; alcance propio y Recepción sin acceso; validación del período; ocupación por profesional con licencia y sin disponibilidad; ocupación por consultorio y 403 con alcance propio; movimientos con baja por abandono desde una alerta y alcance propio; exportación CSV y PDF auditada sin nombres; neutralización de fórmulas). Las 301 anteriores (Etapas 1 a 8) siguen pasando. Shared **14/14**. `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build` y `npm audit`: sin errores ni vulnerabilidades.
- **Navegador (Chromium con Playwright):** panel de `admin@`, `profesional@`, `recepcion@` (sin Reportes) y `lider@` en celular; los tres reportes con cada agrupación; descarga de CSV (abierto y revisado) y PDF (renderizado y revisado). Sin errores en la consola más allá de los 401 esperables antes de iniciar sesión.
- **Producción, probada de punta a punta en Docker (dominio `localhost`):** las cuatro imágenes se construyen; `migrate` termina bien y la API queda sana; HTTPS con redirección desde HTTP, cabeceras de seguridad y CSP sin violaciones; `db:crear-admin` → definir contraseña → segundo factor → panel → PDF; cookie `Secure`, `HttpOnly`, `SameSite=Lax`. Respaldo cifrado con copia remota (rclone), prueba de restauración OK (52 tablas, permisos y triggers iguales), clave ilegible → error claro, y **recuperación en un servidor vacío**: restaurar, `migrate` (recrea `ciep_api`) y API sana contra la base restaurada.
- **Revisión de seguridad (RNF-03, OWASP Top 10):** control de acceso en el servidor con alcance en cada reporte (los filtros se cruzan con el alcance); sin SQL armado con texto (solo constantes en `sql.lit`); sin HTML inyectado ni `eval`; CSRF y sesión como en etapas anteriores; exportaciones auditadas y sin caché; CSV sin fórmulas; cabeceras y CSP en Caddy; base sin puertos publicados; `npm audit` sin vulnerabilidades. Sin hallazgos abiertos.

### Cómo probar la Etapa 9

1. `npm run db:seed`; reiniciar API y web.
2. `profesional@ciep.example` (Pablo): el **Inicio** muestra los turnos de hoy, alertas y admisiones de su alcance. **Reportes → Asistencia** "Últimos 30 días"; **Descargar CSV** y **PDF**.
3. `admin@ciep.example`: **Reportes → Ocupación** por consultorio; **Altas, bajas y abandonos** del mes. **Auditoría**: las exportaciones, sin nombres en el detalle.
4. `recepcion@ciep.example`: el panel muestra turnos y admisiones; no aparece **Reportes**.
5. Producción en una máquina con Docker: seguir `docs/DESPLIEGUE.md` con un dominio de prueba (o `DOMINIO=localhost`).

## Resumen de la Fase 1 (A.10, 2026-12-14; aprobada el 2026-12-15)

- **Qué quedó:** sistema CENTRO CIEP completo sobre un monolito modular: acceso por usuario, portal y rol con permisos editables y segundo factor; auditoría de solo agregado; profesionales, pacientes, vínculos y coberturas; admisiones y lista de espera; agenda y turnos con reglas de superposición en la base; historial clínico versionado y cifrado; asistencia, alertas y notificaciones con outbox; equipos, jerarquía, mensajes y avisos; panel y reportes; despliegue, respaldo y monitoreo. RF-01 a RF-74 de la Fase 1 cubiertos (RF-15 como reserva), con todas las RN con tests (309 de API y 14 de shared).
- **Pendientes para usarlo con datos reales:** aprobación de esta etapa; dominio, VPS, SMTP, bucket y monitor; claves propias en custodia; revisión legal de los puntos ⚖ (`CUMPLIMIENTO.md`); valores reales de Configuración (P2 a P5, P8, P9) y carga inicial de datos (P7). Decisiones abiertas: `faltantes.md`.
- **Lo que prepara para la Fase 2 (DAI):** `portal` con DAI reservado ("Próximamente") y roles por portal (RN-21); profesionales con tipo Centro, DAI o ambos; paciente con institución educativa como texto; `sede_id` reservado; permisos como datos para sumar los recursos de DAI; outbox de notificaciones lista para correo y WhatsApp (Fase 3); migraciones aditivas y la suite completa como red de seguridad. La Fase 2 empieza por su etapa de plan y necesita la validación D0 con CIEP.

## Cierre de la Etapa 8 (2026-12-14)

- **Qué se hizo:** equipos completos (RF-60), jerarquía dentro de cada equipo sin ciclos (RF-61, RN-19), acciones del superior configurables por equipo y acotadas por el rol (RF-62, RN-20), organigrama del centro y de cada equipo (RF-63), mensajes por equipo y directos (RF-64), avisos al centro o a un equipo (RF-65) y sus notificaciones (RF-66). Criterios en D-050; faltantes 13 resuelto.
- **API:** `/equipos` (`GET` con `?archivados=1`, `GET /organigrama`, `GET /supervision`, `GET /:id`, `GET /:id/pacientes`, `POST`, `PUT /:id`, `POST /:id/archivar`, `POST /:id/reasignar`); `/mensajes` (`GET /conversaciones`, `GET /no-leidos`, `GET /contactos`, `POST /conversaciones`, `GET /conversaciones/:id`, `POST /conversaciones/:id/mensajes`); `/avisos` (`GET`, `POST`, `POST /:id/archivar`). La jerarquía se suma al filtro de la agenda (ver agenda), al acceso al historial (modo `jerarquia`, auditado), a las licencias del profesional y a la reasignación. Integrantes quitados y equipos archivados dejan de dar alcance en pacientes, admisiones, agenda e historial. Crear equipos desde Admisiones usa el mismo servicio.
- **Web:** menú **Equipos** (lista, **Organigrama del centro**, **A mi cargo**, **Archivados**), detalle del equipo con organigrama, integrantes, acciones, editar (completo o solo jerarquía para el Líder), reasignar un paciente y archivar; menú **Mensajes** con la cantidad sin leer, conversación del equipo y directas, y la pestaña **Avisos** (publicar y archivar); últimos avisos en el inicio; la ficha del profesional deja registrar licencias a su superior.
- **Seed:** en el equipo infanto-juvenil Lucía (Líder) coordina, Pablo es referente y Facundo le reporta a Pablo (con Lucas asignado a Facundo); un segundo equipo de adultos; mensajes del equipo y directos, y dos avisos. Todo ficticio.
- **Migración:** `20261216100000_equipos_jerarquia_comunicacion.sql`, probada subida, bajada y subida en PostgreSQL 16; tipos regenerados. Sin variables ni dependencias nuevas.
- **Pruebas (PostgreSQL 16 local, 2026-12-14):** API **301/301** (20 nuevas: 13 en `equipos.test.ts` —alta, lista, aviso y auditoría; RN-19 en el esquema, la API, el trigger y la clave compuesta; límites del Líder al editar; ver agenda; ver evolutivas en modo jerarquía sin escribir; RN-20 con Recepción de superior; licencias; reasignar y la lista de pacientes del equipo; quitar integrantes y archivar; organigrama— y 7 en `comunicacion.test.ts` —mensajes cifrados sin texto en la auditoría ni en la notificación y una sola notificación por conversación; no integrantes y Administrador ajeno sin acceso; directas; avisos al centro y al equipo, quién publica y quién archiva—). Las 281 anteriores siguen pasando (se ajustó la matriz por el permiso nuevo `mensajes → archivar`). Shared **14/14**. `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`: sin errores.
- **Navegador (Chromium con Playwright, sin Docker):** recorrido completo con `lider@`, `profesional@` y `admin@`: avisos en el inicio, lista de mensajes, chat directo y del equipo, Equipos, **A mi cargo**, organigrama del centro, detalle del equipo, editar la jerarquía, reasignar, equipo nuevo, publicar aviso y chat en pantalla de celular. Sin errores en la consola más allá de los 401 esperables antes de iniciar sesión. Se corrigió en el camino el título duplicado ("Equipo Equipo…") y las especialidades de los integrantes.

### Cómo probar la Etapa 8

1. `npm run db:migrate`, `npm run db:rol-app`, `npm run db:seed`; reiniciar API y web.
2. `lider@ciep.example` → **Equipos** → "Equipo infanto-juvenil (ficticio)": organigrama (Lucía → Pablo → Facundo); **Editar** solo deja cambiar cargos, "reporta a" y acciones; probar que no se puede armar un ciclo. **Reasignar un paciente**: Lucas de Facundo a otro integrante.
3. `profesional@ciep.example` (Pablo): **Equipos → A mi cargo** muestra a Lucas; en **Agenda** ve los turnos de Facundo; abre el historial de Lucas (solo lectura). En **Mensajes**, el chat del equipo y el directo con Lucía; la cantidad sin leer baja al abrirlos.
4. `admin@ciep.example`: **Equipos → Organigrama del centro**; **Nuevo equipo**; **Archivar** uno. **Mensajes → Avisos**: publicar uno a todo el centro y archivar uno ajeno. **Auditoría**: altas y cambios de equipos, reasignaciones, mensajes enviados (sin texto) y avisos.

## Cierre de la Etapa 7 (2026-12-14)

- **Qué se hizo:** asistencia y alertas configurables (RF-50 a RF-56, RN-13, RN-14), notificaciones en la app con la bandeja de salida (A3/A4, RF-66 para alertas y emergencias), el aviso del acceso de emergencia al Profesional Líder (RF-07 completo) y la asistencia tardía de turnos de días pasados (faltantes 9). Criterios en D-049.
- **API:** `/alertas` (lista por estado y alcance), `GET /alertas/:id` (con gestiones descifradas, auditado), `POST /alertas/:id/gestiones`, `POST /alertas/:id/cerrar` (sin efecto o baja por abandono); `/reglas-alerta` (`GET`, `POST`, `PUT /:id`); `GET /pacientes/:id/asistencia`; `/notificaciones` (`GET`, `GET /no-leidas`, `POST /:id/leida`, `POST /leidas`). `POST /turnos/:id/finalizar` acepta un turno de un día pasado que quedó sin cerrar. La evaluación corre en la transacción de finalizar, ausencia y cancelación del paciente, y una vez por día (`src/jobs/tareas.ts`).
- **Web:** campanita con la cantidad sin leer y página **Notificaciones**; menú **Alertas** (abiertas, cerradas y **Reglas**), detalle con gestiones, cerrar sin efecto y baja por abandono; sección **Asistencia** en la ficha del paciente (indicadores, riesgo de abandono, alertas, últimas sesiones); **Registrar que asistió** en el detalle de un turno pasado; interruptor `alertas_notificar` en **Configuración → Alertas**.
- **Seed:** Tomás suma tres faltas seguidas después de su última sesión; la regla "Tres faltas seguidas" abre la alerta y avisa a Pablo y a Lucía (Líder), con una gestión de ejemplo. Todo ficticio.
- **Migración:** `20261215100000_asistencia_alertas_notificaciones.sql`, probada subida, bajada y subida en PostgreSQL 16; tipos regenerados. Sin variables ni dependencias nuevas.
- **Pruebas (PostgreSQL 16 local, 2026-12-14):** API **281/281** (12 nuevas en `alertas.test.ts`: cálculo de la racha con cancelaciones, avisadas y licencias; la regla abre la alerta y avisa al profesional y al Líder y a nadie más; RN-14 sin duplicar alerta ni aviso; cancelación del centro y licencia no suman; aviso apagado desde Configuración; crear y editar reglas con permisos y validación; gestión cifrada y consulta auditada; cierre al retomar con un turno pasado finalizado tarde; baja por abandono con la admisión; cierre sin efecto y alerta inmodificable; evaluación diaria una vez por día y cierre de quien ya no está en tratamiento; bandeja propia; aviso de emergencia al Líder). Las 269 anteriores siguen pasando (se ajustó el aviso de emergencia para que no falle con un paciente inexistente, caso que usaban las pruebas de la Etapa 2). Shared **14/14**. `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`: sin errores.
- **Navegador (Chromium con Playwright, sin Docker):** `profesional@` ve la campanita con 1, abre la notificación y llega a la alerta de Tomás (puede registrar gestiones, no cerrar) y la sección Asistencia de la ficha (50 %, 3 faltas, riesgo de abandono). `lider@` ve el panel, registra una gestión, abre el diálogo de baja por abandono y la pestaña **Reglas** con el diálogo de una regla nueva. También en pantalla de celular. Sin errores en la consola. No se recorrieron a mano el cierre efectivo (lo cubren los tests) ni la asistencia tardía desde la agenda.

### Cómo probar la Etapa 7

1. `npm run db:migrate`, `npm run db:rol-app`, `npm run db:seed`; reiniciar API y web.
2. `profesional@ciep.example`: la **campanita** muestra 1 → abrir la notificación → alerta de Tomás con la gestión de ejemplo; registrar otra. En **Pacientes → Tomás**, la sección **Asistencia**.
3. `lider@ciep.example`: **Alertas** → la de Tomás → **Cerrar sin efecto** o **Baja por abandono** (la admisión pasa a BAJA). Pestaña **Reglas**: crear "Dos semanas sin venir" (días sin asistir, 14) y ver cuántas alertas abrió.
4. En **Agenda**, un turno de un día pasado sin cerrar → **Registrar que asistió**: si el paciente tenía una alerta abierta, se cierra sola ("Retomó la asistencia").
5. `admin@ciep.example` → **Configuración → Alertas**: apagar la notificación de alertas. **Auditoría**: alertas abiertas, gestiones, consultas y cierres, sin contenido en el detalle.

## Cierre de la Etapa 6 (2026-12-14)

- **Qué se hizo:** historial clínico del Centro (RF-30 a RF-37), acceso de emergencia completo salvo el aviso (RF-07), RF-49, RN-07, RN-08 con D-046 #8, RN-15 a RN-18, y cifrado de lo clínico en la aplicación. Criterios en D-048.
- **API:** `/pacientes/:id/historial` (cronología con filtros), `POST /entradas`, `PUT /entradas/:id`, `POST /entradas/:id/archivar`, `GET /entradas/:id/versiones`, `GET /pdf`, `GET|PUT /plan`, `GET /plan/versiones/:n`, `POST /emergencia`; `/historial/emergencia/pacientes?q=` y `/historial/emergencia/vigentes`. Los adjuntos clínicos aceptan `entradaId` y todos los adjuntos se guardan cifrados. El plan inicial de la admisión se guarda como versión del plan (misma API).
- **Web:** pantalla **Historial clínico** del paciente (botón en la ficha): sesiones sin evolutiva, plan terapéutico con versiones, cronología con filtros, nueva evolutiva o informe, editar (versión nueva), ver versiones, adjuntar archivo, archivar, exportar PDF y aviso de emergencia. Pantalla **Acceso de emergencia** (desde el inicio, para alcance propio). El detalle de un turno finalizado lleva a cargar la evolutiva de cada paciente presente.
- **Seed:** Tomás De Prueba con tres sesiones pasadas (dos con evolutiva y una pendiente), un informe y un plan con dos objetivos; todo ficticio y cifrado.
- **Migración:** `20261214100000_historial_clinico.sql`, probada subida, bajada y subida en PostgreSQL 16; tipos regenerados. **Variable nueva:** `CLINICAL_ENCRYPTION_KEY` (32 bytes en base64, distinta de la de TOTP). **Comando nuevo:** `npm run db:cifrar-legado` (Docker Compose lo corre después de migrar). **Dependencia nueva:** `pdfkit`.
- **Corrección de repositorio:** la regla `adjuntos/` del `.gitignore` (pensada para archivos locales) ignoraba `apps/api/src/modules/adjuntos`, que no estaba subido desde la Etapa 4. Se ancló a la raíz (`/adjuntos/`) y el módulo quedó versionado.
- **Pruebas (PostgreSQL 16 local, 2026-12-14):** API **269/269** (18 nuevas en `historial.test.ts`: RN-07 con quien atendió y paciente presente, sin ficha, informes, RN-08 sin plazo y solo el autor, versiones inmutables también para el dueño de la base, RN-18 sin DELETE, RN-15 fuera del caseload, RN-16 Recepción, RN-17 Dirección, emergencia completa y vencida, filtros, PDF auditado, plan versionado, plan inicial y su legado, adjuntos cifrados y descarga, comando de legado idempotente). Las 251 anteriores siguen pasando. Shared **14/14**. `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`: sin errores.
- **Navegador (Chromium con Playwright, sin Docker):** `profesional@ciep.example` abre el historial de Tomás, carga la evolutiva pendiente, edita el informe (versión 2 con motivo) y ve sus versiones, actualiza el plan con un objetivo nuevo, filtra por tipo y exporta el PDF (se revisó su texto: fechas correctas). Después pide acceso de emergencia a Carla (fuera de su caseload) y ve el aviso de solo lectura. También en pantalla de celular. El recorrido encontró y se corrigió un error: el PDF mostraba las fechas un día antes. No se recorrieron a mano archivar, adjuntar un archivo a una entrada ni la vista de Dirección (los cubren los tests de la API).

### Cómo probar la Etapa 6

1. Agregar `CLINICAL_ENCRYPTION_KEY` al `.env` (copiarla de `.env.example`), `npm run db:migrate`, `npm run db:rol-app`, `npm run db:cifrar-legado`, `npm run db:seed`; reiniciar API y web.
2. `profesional@ciep.example` → **Pacientes** → Tomás → **Historial clínico**: **Cargar evolutiva** en la sesión pendiente; **Editar** una entrada y abrir "ver las N versiones"; **Actualizar plan** (agregar un objetivo) y "Versiones anteriores"; filtrar por tipo o fechas; **Exportar PDF**.
3. **Inicio** → **Acceso de emergencia al historial** → buscar "Carla" → **Pedir acceso** con un motivo: lectura sin botones de escribir ni exportar.
4. `direccion@ciep.example`: abre el historial de Tomás en lectura. `recepcion@ciep.example`: la ficha no muestra "Historial clínico".
5. `admin@ciep.example` → **Auditoría**: lecturas clínicas, exportación, entradas creadas y editadas, búsqueda y acceso de emergencia, sin contenido en el detalle.

## Cierre de la Etapa 5 (2026-12-11)

- **Qué se hizo:** agenda y turnos del Centro (RF-40 a RF-48, RF-49 parcial), con RN-01 a RN-06 y RN-09, A6, A7 y A8; el inicio del módulo **Configuración** (D-046 #1) y los lugares externos para talleres (D-046 #3). Criterios en D-047.
- **API:** `/configuracion/parametros` (ver y editar, validado por clave), `/configuracion/tipos-turno`; `/agenda/lugares`, `/agenda/consultorios` (alta, edición, desactivar, reactivar), `/agenda/parametros`, `/agenda/horarios-libres`; `/turnos` (listar hasta 62 días con alcance, detalle, crear con serie y `omitirConflictos`, editar, reprogramar, cancelar, participantes, llegada, iniciar, finalizar, ausente). Conflictos: 409 `AGENDA_CONFLICTO` con la lista y el horario libre más cercano. Auditoría de cada alta y cambio sin datos personales en el detalle.
- **Web:** Agenda (día con check-in, semana, mes; filtros por URL), diálogo de turno nuevo con horarios y consultorios libres, detalle del turno con todas las acciones, Consultorios y lugares, Configuración, sección Turnos en la ficha del paciente y "Agendar evaluación" en la admisión. Menú: Agenda, Consultorios y Configuración según permisos.
- **Seed:** sede y lugar externo ficticios, tres consultorios y dos salas, Tomás y Carla ingresados y asignados (Pablo y Lucía), y desde el próximo lunes una serie semanal de 8 sesiones, un turno virtual, un taller en el lugar externo y la evaluación de Lucas (su admisión pasa a Evaluación). Pasa por el servicio de turnos e idempotente (si la agenda ya tiene turnos, no agrega).
- **Migración:** `20261212100000_agenda_y_turnos.sql`, probada en los dos sentidos (subida, bajada, subida) en PostgreSQL 16; tipos de Kysely regenerados. Sin variables de entorno nuevas.
- **Pruebas (PostgreSQL 16 local, 2026-12-11):** API **251/251** (31 nuevas en `agenda.test.ts`: configuración, lugares, RN-01 a RN-04, lugar externo, A7, RF-46, A6, series y RN-06, RN-05, RN-09, sin DELETE para la aplicación, talleres, check-in, alcance propio, vistas y horarios libres; la matriz suma `configuracion`). Las 220 de las etapas anteriores siguen pasando. Shared **14/14** (3 nuevas de fechas de Córdoba). `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`: sin errores.
- **Navegador (Chromium con Playwright, sin Docker):** Recepción ve la semana y el mes con los turnos del seed, abre el detalle del taller (participantes con cobertura) y agenda desde la ficha de Carla con un horario libre; el segundo intento en el mismo horario muestra el conflicto y el horario libre sugerido. En la admisión de Sofía (espera) aparece "Agendar evaluación" con el tipo Evaluación de admisión. Administradora: Configuración (horario por día, intervalo, consentimientos, emergencia, tipos de turno) y Consultorios. No se recorrieron a mano reprogramar una serie, cancelar, quitar participantes ni el check-in de un turno del día (los cubren los tests de la API).

### Cómo probar la Etapa 5

1. `npm run db:migrate`, `npm run db:rol-app`, `npm run db:seed`; reiniciar API y web si estaban levantadas.
2. `recepcion@ciep.example` → **Agenda** → **Semana** → avanzar al próximo lunes: sesión de Tomás (10:00, serie semanal), virtual de Carla, taller en el Club Barrial y evaluación de Lucas. Abrir el taller: participantes, quitar o agregar.
3. **Nuevo turno**: paciente Carla, profesional Pablo, un día hábil; elegir un horario libre y un consultorio. Repetir el mismo horario: aparece el conflicto con "Usar ese horario". Probar "Repetir el turno" cada semana.
4. Desde el detalle: **Reprogramar** (solo este o este y los siguientes), **Cancelar** (por el centro o por el paciente) y ver que el original queda tachado con "Mostrar cancelados y reprogramados".
5. Check-in: con un turno de hoy, en la vista **Día**: **Llegó** → **Iniciar** → **Finalizar** (asistencia por paciente).
6. `admin@ciep.example` → **Configuración**: cambiar el horario del sábado o el intervalo y ver los horarios libres en "Nuevo turno"; crear un tipo de turno. **Consultorios**: crear un lugar externo y una sala; desactivar un consultorio sin turnos futuros.
7. Ficha de un paciente → **Turnos**; admisión abierta → **Agendar evaluación**.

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
