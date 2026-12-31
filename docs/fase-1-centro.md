# CIEP – Sistema Integral: documentación de análisis y diseño (Fase 1)

Nov 29, 2026 · @Valentino

## 1. Introducción

Este documento define el alcance, los requisitos, los casos de uso y la arquitectura de la Fase 1 del Sistema Integral de CIEP: un núcleo compartido más el portal CENTRO CIEP. Es un borrador para validar con el cliente antes de empezar a construir.

CIEP es un centro ambulatorio de rehabilitación y acompañamiento (psicología, psicopedagogía y especialidades afines). El sistema final será único, con dos portales, **CENTRO CIEP** y **DAI**. Esta fase construye el primero y deja preparado el segundo.

**Objetivos de la Fase 1**

- Centralizar fichas de pacientes, profesionales e historial clínico con acceso controlado por roles.
- Ordenar la agenda de turnos por profesional, consultorio y modalidad (presencial o virtual).
- Detectar a tiempo el ausentismo y el riesgo de abandono del tratamiento.
- Dar a los equipos comunicación interna y un organigrama con jerarquías.
- Dejar el núcleo listo para sumar el portal DAI y, más adelante, facturación y pagos.

**Cómo leer este documento**

| Secciones | Para quién | Contenido |
| --- | --- | --- |
| 2 a 4 | Cliente y equipo | Contexto, alcance y actores |
| 5 a 8, 11, 12 | Cliente y analistas | Requisitos, casos de uso, reglas, permisos y flujos |
| 9, 10, 13, 14 | Equipo técnico | Arquitectura, datos, seguridad y plan |
| 15 y 16 | Todos | Riesgos y preguntas abiertas a validar con CIEP |

**Convención de identificadores:** RF = requisito funcional, RNF = requisito no funcional, CU = caso de uso, RN = regla de negocio. Cada requisito se puede citar por su ID en comentarios y en el desarrollo.

## 2. Contexto del negocio y glosario

CIEP atiende de dos maneras con el mismo funcionamiento de cualquier centro del rubro, pero con recursos y seguimiento distintos. No tiene internación y atiende en un horario específico.

|  | Centro de Rehabilitación | Acompañamiento / Inclusión (DAI) |
| --- | --- | --- |
| Dónde se atiende | En la sede del centro (o virtual) | En el colegio o institución del paciente |
| Cómo se organiza | Turnos programados y agendados de antemano | El profesional DAI acompaña al paciente en la institución |
| Recurso a agendar | Profesional y consultorio o sala | Profesional DAI, paciente e institución |
| Portal en el sistema | CENTRO CIEP (Fase 1) | DAI (fase posterior) |

**Procesos que el sistema debe soportar en la Fase 1**

1. El paciente consulta, es evaluado y es admitido, o queda en lista de espera.
2. Se le asigna un equipo, un plan terapéutico y turnos recurrentes.
3. El profesional atiende, registra la asistencia y carga la evolutiva.
4. El centro monitorea la asistencia y actúa ante faltas repetidas o abandono.
5. El equipo se comunica y coordina internamente.

**Glosario**

| Término | Significado |
| --- | --- |
| CIEP | Centro de rehabilitación y acompañamiento, cliente del sistema |
| Portal | Entrada del sistema con su propio conjunto de módulos: CENTRO CIEP o DAI |
| DAI | Acompañantes terapéuticos, psicólogos y terapeutas que acompañan al paciente en su institución |
| Profesional | Persona que atiende pacientes; un DAI es un profesional de modalidad acompañamiento |
| Paciente | Persona en tratamiento; puede ser menor, con responsable legal |
| Admisión | Proceso desde la consulta inicial hasta el ingreso, la derivación o la baja |
| Evolutiva | Registro clínico de una sesión o intervención |
| Plan terapéutico | Objetivos y estrategia de tratamiento del paciente |
| Caseload | Conjunto de pacientes asignados a un profesional |
| Riesgo de abandono | Estado que se activa cuando el paciente deja de asistir según las reglas de alerta |
| Rol | Conjunto de permisos del sistema asignado a un usuario |
| Jerarquía de equipo | Relación de dependencia entre integrantes de un equipo, distinta del rol del sistema |

## 3. Alcance y fases

La Fase 1 entrega el núcleo compartido y el portal CENTRO CIEP completo; facturación, pagos y el portal DAI quedan para fases posteriores, y el diseño los deja previstos.

**Dentro de la Fase 1**

- Autenticación, selector de portal, roles y permisos configurables, auditoría.
- Profesionales: fichas, especialidades, disponibilidad y licencias.
- Pacientes: fichas, responsables legales, admisiones, lista de espera y consentimientos.
- Historial clínico: evolutivas, informes, plan terapéutico y adjuntos, con versionado.
- Agenda: turnos individuales y grupales, recurrencias, consultorios, modalidad presencial o virtual y check-in en recepción.
- Asistencia y alertas configurables de ausentismo y abandono.
- Equipos, jerarquías, organigrama gráfico y comunicación interna.
- Panel de inicio por rol y reportes básicos exportables.

**Fuera de la Fase 1**

- Facturación, liquidaciones, cobranzas y pagos a profesionales (el diseño conserva los datos necesarios para sumarlos).
- Portal DAI: directorio, asignación DAI, paciente e institución, e informes de acompañamiento.
- Portal o app para familias y pacientes.
- Integraciones externas: WhatsApp, videollamada automática, obras sociales, receta electrónica.
- Internación, guardias, medicación y stock de farmacia.
- Operación multisede (el modelo lo admite a futuro).

**Hoja de ruta por fases**

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Núcleo compartido y portal CENTRO CIEP | Esta documentación |
| 2 | Portal DAI: directorio, instituciones, asignaciones, informes de acompañamiento | Documentada |
| 3 | Integraciones (WhatsApp con n8n, videollamadas) y portal de familias | Documentada |
| 4 | Facturación, cobros y pagos a profesionales | Documentada |
| 5 | Ampliaciones posibles: portal de instituciones, varias sedes, receta electrónica, app nativa, firma digital, asistente con IA y tablero de indicadores | Posible, sin compromiso |

Las integraciones (Fase 3) van antes que la facturación (Fase 4) porque CIEP prioriza los avisos por WhatsApp.

## 4. Actores y roles

El sistema tiene cinco roles iniciales, todos editables por el administrador (nombres y alcance según D-045), más los sistemas externos que se integrarán en fases posteriores. Los roles son una propuesta de partida y deben confirmarse con CIEP (pregunta P1).

| Actor | Descripción | Acceso por portal |
| --- | --- | --- |
| Administrador | Configura el sistema, usuarios, roles y reglas; ve ambos portales | CENTRO y DAI |
| Dirección | Supervisa la operación completa y los reportes; lectura clínica auditada (dos personas) | CENTRO y DAI |
| Profesional Líder | Atiende a sus pacientes y coordina su equipo: admisiones, asignaciones, agenda, alertas e historial de los pacientes del equipo; ubica al equipo en el organigrama (reemplaza a "Coordinación", D-045) | CENTRO (y DAI en Fase 2) |
| Recepción | Carga pacientes, agenda turnos, hace check-in y registra asistencia; sin acceso clínico | CENTRO |
| Profesional | Atiende a sus pacientes, registra evolutivas y consulta su agenda | CENTRO (y DAI si trabaja en ambos) |
| Paciente / Familia | No accede al sistema en la Fase 1 | Fuera de alcance |

**Principios de acceso**

- Un usuario puede tener acceso a uno o a ambos portales, con un rol distinto en cada uno.
- El rol define qué recursos se ven o editan; la jerarquía de equipo define relaciones de trabajo (ver sección 8 y 11).
- Un profesional que trabaja en Centro y en DAI es una sola persona en el sistema, con una sola ficha.

**Sistemas externos (previstos, no integrados en Fase 1)**

| Sistema | Uso futuro |
| --- | --- |
| WhatsApp (n8n) | Recordatorios y confirmación de turnos |
| Videollamada (Meet o Zoom) | Generación automática del enlace de sesión virtual |
| Obras sociales y facturación electrónica | Liquidación de prestaciones (Fase 4) |
| Receta electrónica | Prescripción psiquiátrica, si CIEP la requiere |

## 5. Requisitos funcionales

La Fase 1 reúne 61 requisitos funcionales en ocho módulos. La prioridad indica qué debe estar en la primera versión utilizable (Alta), qué completa la experiencia (Media) y qué es preparación para el futuro (Baja).

### 5.1 Acceso y seguridad

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-01 | Iniciar y cerrar sesión con usuario y contraseña; recuperar la contraseña por correo | Alta |
| RF-02 | Bloquear temporalmente la cuenta tras intentos fallidos consecutivos | Alta |
| RF-03 | Mostrar tras el login un selector con los portales habilitados para el usuario (CENTRO CIEP, DAI) | Alta |
| RF-04 | El portal DAI muestra una pantalla "Próximamente" en la Fase 1 | Media |
| RF-05 | Crear, editar y desactivar usuarios, asignando acceso y rol por portal | Alta |
| RF-06 | Gestionar roles editables con permisos por recurso y acción (ver, crear, editar, archivar) | Alta |
| RF-07 | Acceso de emergencia a un paciente fuera del caseload, con justificación obligatoria y registro | Alta |
| RF-08 | Consultar la auditoría de accesos y cambios, filtrable por usuario, paciente, acción y fecha | Alta |

### 5.2 Profesionales

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-10 | Ficha del profesional: datos personales, matrícula, especialidades, tipo (centro o DAI), estado y contacto | Alta |
| RF-11 | Definir la disponibilidad semanal por franjas horarias | Alta |
| RF-12 | Registrar licencias, vacaciones y excepciones que bloquean la agenda | Media |
| RF-13 | Listar y buscar profesionales por especialidad, estado y tipo | Alta |
| RF-14 | Ver los pacientes asignados a cada profesional (caseload) y su historial de asignaciones | Alta |
| RF-15 | Reservar la relación para modalidad de pago a futuro, sin interfaz en la Fase 1 | Baja |

### 5.3 Pacientes y admisiones

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-20 | Ficha del paciente: datos personales, contacto, cobertura (informativa) y observaciones administrativas | Alta |
| RF-21 | Registrar responsable legal o tutor para pacientes menores, con sus datos de contacto | Alta |
| RF-22 | Campo de institución educativa, preparado para el portal DAI | Media |
| RF-23 | Flujo de admisión con estados: consulta inicial, evaluación, ingreso con plan asignado, alta, baja o derivación | Alta |
| RF-24 | Registrar en cada cambio de estado la fecha, el responsable y el motivo | Alta |
| RF-25 | Lista de espera ordenada, con prioridad y fecha de ingreso a la lista | Media |
| RF-26 | Consentimientos digitales: registro de aceptación con fecha, responsable y adjunto | Alta |
| RF-27 | Asignar profesional o equipo al paciente | Alta |
| RF-28 | Advertir posibles duplicados al crear un paciente (por documento) | Media |
| RF-29 | Archivar pacientes sin borrar su información (baja lógica) | Alta |

### 5.4 Historial clínico

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-30 | Cronología clínica por paciente con todas sus entradas ordenadas por fecha | Alta |
| RF-31 | Registrar una evolutiva por sesión, vinculada al turno realizado | Alta |
| RF-32 | Cargar informes y adjuntos (PDF e imágenes) en el historial | Media |
| RF-33 | Plan terapéutico con objetivos, estado y fecha de revisión | Alta |
| RF-34 | Conservar las versiones anteriores de cada entrada editada, con autor y fecha | Alta |
| RF-35 | Buscar y filtrar el historial por fecha, profesional, especialidad y tipo de entrada | Media |
| RF-36 | Controlar ver, crear y editar según el rol y la relación del usuario con el paciente | Alta |
| RF-37 | Exportar el historial a PDF, dejando registro en la auditoría | Media |

### 5.5 Agenda y turnos

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-40 | Crear turnos individuales y grupales (talleres) | Alta |
| RF-41 | Crear turnos recurrentes (por ejemplo, semanales) y editar una ocurrencia o toda la serie | Alta |
| RF-42 | Reprogramar y cancelar turnos indicando el motivo | Alta |
| RF-43 | Impedir solapamientos de profesional, consultorio y paciente | Alta |
| RF-44 | Respetar el horario de atención del centro y la disponibilidad del profesional | Alta |
| RF-45 | Gestionar consultorios y salas (alta, edición, estado) | Alta |
| RF-46 | Definir modalidad presencial o virtual por turno, con campo de enlace de videollamada | Alta |
| RF-47 | Vistas de día, semana y mes, por profesional, consultorio y paciente | Alta |
| RF-48 | Check-in en recepción con estados: llegó, en espera, en atención, finalizado, ausente | Alta |
| RF-49 | Habilitar la carga de evolutiva al marcar un turno como realizado | Alta |

### 5.6 Asistencia y alertas

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-50 | Registrar la asistencia de cada turno: presente, ausente con aviso, ausente sin aviso, cancelado por el centro | Alta |
| RF-51 | Calcular por paciente el porcentaje de asistencia y la racha de faltas | Alta |
| RF-52 | Configurar reglas de alerta (faltas consecutivas, días sin asistir) desde la interfaz | Alta |
| RF-53 | Mostrar las alertas en un panel y notificar al profesional y a coordinación | Alta |
| RF-54 | Marcar al paciente en estado "riesgo de abandono" cuando se cumple una regla | Alta |
| RF-55 | Registrar la gestión realizada ante una alerta (llamado, mensaje, resultado) | Media |
| RF-56 | Cerrar la alerta al retomar la asistencia, o derivar a baja por abandono | Media |

### 5.7 Equipos y comunicación interna

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-60 | Crear equipos (por especialidad, caso o área) con sus integrantes | Alta |
| RF-61 | Definir la jerarquía dentro de cada equipo (quién reporta a quién) | Alta |
| RF-62 | Configurar las acciones que un integrante puede ejecutar sobre otro (ver agenda, reasignar pacientes, aprobar reemplazos) | Media |
| RF-63 | Mostrar un organigrama gráfico por equipo y del centro | Media |
| RF-64 | Enviar mensajes por equipo y mensajes directos | Media |
| RF-65 | Publicar avisos generales a todo el centro o a un equipo | Media |
| RF-66 | Notificaciones dentro de la aplicación | Media |

### 5.8 Panel y reportes

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-70 | Panel de inicio por rol: turnos del día, alertas pendientes y admisiones en curso | Media |
| RF-71 | Reporte de asistencia por período, profesional y paciente | Media |
| RF-72 | Reporte de ocupación de agenda por profesional y consultorio | Media |
| RF-73 | Reporte de altas, bajas y abandonos por período | Media |
| RF-74 | Exportar los reportes a CSV y PDF | Media |

## 6. Requisitos no funcionales

Los requisitos que más condicionan el diseño son los de seguridad y privacidad, porque el sistema guarda datos de salud mental. Las metas numéricas son propuestas iniciales para validar con CIEP (pregunta P9).

| ID | Categoría | Requisito | Meta propuesta |
| --- | --- | --- | --- |
| RNF-01 | Seguridad | Toda comunicación cifrada con HTTPS; contraseñas con hash seguro (argon2 o bcrypt) | Sin excepciones |
| RNF-02 | Seguridad | Sesiones con expiración por inactividad y cierre remoto de sesión | 30 minutos de inactividad |
| RNF-03 | Seguridad | Protección contra las vulnerabilidades del OWASP Top 10 (inyección, XSS, CSRF, control de acceso roto) | Revisión antes de cada entrega |
| RNF-04 | Privacidad | Mínimo dato necesario en listados; contenido clínico solo en la ficha; sin contenido clínico en logs | Sin excepciones |
| RNF-05 | Auditoría | Registro inmutable de accesos, altas, cambios, exportaciones y accesos de emergencia, con usuario, fecha, hora e IP | 100% de las acciones sobre datos clínicos |
| RNF-06 | Integridad | Borrado lógico: nada clínico se elimina físicamente; las ediciones conservan versiones | Sin pérdida de historial |
| RNF-07 | Disponibilidad | Disponible durante el horario de atención del centro y su ventana administrativa | 99% mensual en horario de atención |
| RNF-08 | Respaldo | Copias de seguridad automáticas y prueba periódica de restauración | Copia diaria; restauración probada cada trimestre |
| RNF-09 | Rendimiento | Respuesta fluida en las pantallas habituales (agenda, ficha, historial) | Menos de 2 segundos en el 95% de las consultas |
| RNF-10 | Usabilidad | Interfaz en español, responsive, utilizable en notebook, tablet y celular; accesibilidad básica | Operación de recepción sin capacitación extensa |
| RNF-11 | Localización | Zona horaria America/Argentina/Cordoba; formato de fecha y números de Argentina | Aplicado en todo el sistema |
| RNF-12 | Escalabilidad | Soportar crecimiento de usuarios, pacientes y turnos sin rediseño; tablas preparadas para multisede | Volumen a confirmar (P8) |
| RNF-13 | Mantenibilidad | Código modular, migraciones versionadas, pruebas automatizadas en reglas críticas, documentación de decisiones | Cobertura en agenda, permisos y alertas |
| RNF-14 | Extensibilidad | Servicio de notificaciones desacoplado para sumar WhatsApp y correo; núcleo apto para el portal DAI | Sin refactor mayor al sumar integraciones |
| RNF-15 | Despliegue | Contenedores con Docker Compose en VPS, configuración por variables de entorno | Instalación reproducible desde el README |

## 7. Casos de uso

La Fase 1 tiene 20 casos de uso; los cinco que concentran más reglas de negocio se especifican en detalle más abajo.

### 7.1 Catálogo

| ID | Caso de uso | Actor principal | Requisitos |
| --- | --- | --- | --- |
| CU-01 | Iniciar sesión y elegir portal | Todos | RF-01 a RF-04 |
| CU-02 | Gestionar usuarios y roles | Administrador | RF-05, RF-06 |
| CU-03 | Registrar y mantener un profesional | Administrador, Coordinación | RF-10 a RF-15 |
| CU-04 | Registrar un paciente | Administrativo | RF-20 a RF-22, RF-28, RF-29 |
| CU-05 | Admitir a un paciente | Coordinación, Administrativo | RF-23 a RF-27 |
| CU-06 | Gestionar la lista de espera | Coordinación | RF-25 |
| CU-07 | Agendar un turno (único o recurrente) | Administrativo, Coordinación | RF-40 a RF-47 |
| CU-08 | Reprogramar o cancelar un turno | Administrativo, Profesional | RF-42, RF-43 |
| CU-09 | Registrar la llegada del paciente (check-in) | Recepción | RF-48 |
| CU-10 | Atender una sesión y registrar asistencia | Profesional | RF-49, RF-50 |
| CU-11 | Cargar una evolutiva | Profesional | RF-31, RF-32, RF-34 |
| CU-12 | Consultar el historial clínico | Profesional, Coordinación, Dirección | RF-30, RF-35 a RF-37 |
| CU-13 | Acceder en emergencia a un paciente fuera del caseload | Profesional | RF-07, RF-08 |
| CU-14 | Definir y revisar el plan terapéutico | Profesional | RF-33 |
| CU-15 | Configurar reglas de alerta | Administrador, Coordinación | RF-52 |
| CU-16 | Gestionar una alerta de abandono | Coordinación, Profesional | RF-51, RF-53 a RF-56 |
| CU-17 | Crear un equipo y definir su jerarquía | Coordinación | RF-60 a RF-63 |
| CU-18 | Comunicarse con el equipo | Todos los usuarios | RF-64 a RF-66 |
| CU-19 | Consultar reportes y panel | Dirección, Coordinación | RF-70 a RF-74 |
| CU-20 | Consultar la auditoría | Administrador, Dirección | RF-08 |

### 7.2 CU-05 Admitir a un paciente

- **Actor:** Coordinación; Administrativo en la carga inicial.
- **Precondición:** el paciente existe en el sistema (CU-04) o se crea durante la consulta inicial.
- **Flujo principal:**
  1. El administrativo registra la consulta inicial y el sistema crea la admisión en estado "consulta inicial".
  2. Coordinación agenda y registra la evaluación; el estado pasa a "evaluación".
  3. Coordinación decide el ingreso, asigna profesional o equipo y define el plan inicial.
  4. Se registran los consentimientos del paciente o su responsable.
  5. El sistema cambia el estado a "ingreso" y habilita la agenda de turnos del paciente.
- **Alternativas:** sin cupo disponible, el paciente pasa a la lista de espera (CU-06); la evaluación puede concluir en derivación o baja, con motivo obligatorio.
- **Postcondición:** cada cambio de estado queda registrado con fecha, responsable y motivo (RN-10).

### 7.3 CU-07 Agendar un turno

- **Actor:** Administrativo o Coordinación; el profesional puede agendar sus propios turnos.
- **Precondición:** el paciente está admitido y el profesional tiene disponibilidad cargada.
- **Flujo principal:**
  1. El usuario elige paciente, profesional, especialidad y modalidad (presencial o virtual).
  2. El sistema muestra los horarios libres que respetan el horario del centro y la disponibilidad del profesional.
  3. El usuario elige fecha y hora; si es presencial, el sistema ofrece los consultorios libres.
  4. Si el turno es recurrente, el usuario define la frecuencia y la fecha de fin.
  5. El sistema valida que no haya solapamientos y confirma el turno.
- **Alternativas:** ante un solapamiento el sistema rechaza el turno y propone el horario libre más cercano; en modalidad virtual se carga el enlace de la sesión.
- **Postcondición:** el turno queda en estado "programado" y visible en las agendas del profesional, el consultorio y el paciente.

### 7.4 CU-10 Atender una sesión y registrar asistencia

- **Actor:** Profesional; Recepción en el check-in previo.
- **Precondición:** existe un turno programado para el profesional en el día.
- **Flujo principal:**
  1. Recepción registra la llegada del paciente (CU-09) y el turno pasa a "en espera".
  2. El profesional abre el turno desde su agenda; el estado pasa a "en atención".
  3. Al terminar, marca el turno como "finalizado" y el sistema registra la asistencia como presente.
  4. El sistema habilita la carga de la evolutiva (CU-11) y actualiza el porcentaje de asistencia del paciente.
- **Alternativas:** si el paciente no llega, el turno se marca "ausente" con aviso o sin aviso (RN-09); el profesional puede cambiar la modalidad a virtual antes de iniciar.
- **Postcondición:** la asistencia queda registrada y se evalúan las reglas de alerta (RN-13).

### 7.5 CU-13 Acceder en emergencia a un paciente fuera del caseload

- **Actor:** Profesional.
- **Precondición:** el profesional no tiene al paciente asignado ni comparte equipo con él.
- **Flujo principal:**
  1. El profesional busca al paciente y el sistema muestra solo los datos mínimos de identificación.
  2. El profesional elige "acceso de emergencia" e indica el motivo.
  3. El sistema habilita la lectura del historial durante un tiempo acotado y registra el acceso en la auditoría.
  4. El sistema notifica a Coordinación del acceso realizado.
- **Alternativas:** sin motivo, no se concede el acceso; la edición del historial no se habilita por esta vía.
- **Postcondición:** queda un registro inmodificable con usuario, paciente, motivo, fecha, hora e IP (RN-15).

### 7.6 CU-16 Gestionar una alerta de abandono

- **Actor:** Coordinación; el profesional recibe la notificación.
- **Precondición:** una regla de alerta se cumplió para un paciente (CU-15).
- **Flujo principal:**
  1. El sistema crea la alerta, marca al paciente en "riesgo de abandono" y notifica al profesional y a Coordinación.
  2. Coordinación abre la alerta desde el panel y revisa la asistencia reciente del paciente.
  3. Coordinación o el profesional contacta al paciente o a su responsable y registra la gestión: medio, fecha y resultado.
  4. Si el paciente retoma la asistencia, el sistema cierra la alerta; si no, Coordinación inicia la baja por abandono con motivo.
- **Alternativas:** si la alerta ya está abierta para esa regla y ese paciente, el sistema no la duplica (RN-14).
- **Postcondición:** el historial de gestiones de la alerta queda guardado junto al paciente.

## 8. Reglas de negocio

El sistema aplica 22 reglas que protegen la agenda, el historial y la asistencia. Los valores entre paréntesis son parámetros configurables o a confirmar con CIEP.

| ID | Área | Regla |
| --- | --- | --- |
| RN-01 | Agenda | Un profesional no puede tener dos turnos superpuestos |
| RN-02 | Agenda | Un consultorio no puede alojar dos turnos superpuestos, salvo los participantes de un mismo turno grupal |
| RN-03 | Agenda | Un paciente no puede tener dos turnos superpuestos |
| RN-04 | Agenda | Los turnos solo pueden agendarse dentro del horario de atención del centro y de la disponibilidad del profesional |
| RN-05 | Agenda | Reprogramar o cancelar un turno exige un motivo; el turno original se conserva en el historial de la agenda |
| RN-06 | Agenda | En una serie recurrente, editar una ocurrencia no modifica el resto salvo que se elija editar toda la serie |
| RN-07 | Historial | Una evolutiva solo puede crearse sobre un turno marcado como realizado |
| RN-08 | Historial | Solo el autor edita su evolutiva, dentro de un plazo configurable (por defecto 48 horas); toda edición conserva la versión anterior |
| RN-09 | Asistencia | Cada turno termina en uno de estos estados: presente, ausente con aviso, ausente sin aviso, cancelado por el centro; una cancelación del centro no cuenta como falta |
| RN-10 | Admisión | Cada cambio de estado de admisión registra fecha, responsable y motivo; la derivación y la baja exigen motivo |
| RN-11 | Admisión | Un paciente menor requiere responsable legal cargado para completar el ingreso |
| RN-12 | Admisión | El ingreso requiere los consentimientos vigentes registrados |
| RN-13 | Alertas | Las reglas de alerta se evalúan tras cada registro de asistencia y una vez por día; las cancelaciones del centro y las licencias del profesional no suman faltas |
| RN-14 | Alertas | No se abre una segunda alerta para el mismo paciente y la misma regla mientras la primera siga abierta |
| RN-15 | Acceso | El profesional accede al historial de sus pacientes y de los de su equipo según permiso; fuera de eso solo con acceso de emergencia justificado y auditado |
| RN-16 | Acceso | Recepción y Administrativo no ven contenido clínico (evolutivas, informes, plan terapéutico) |
| RN-17 | Acceso | Dirección tiene lectura de toda la información clínica; cada lectura queda auditada |
| RN-18 | Integridad | Ningún dato clínico se elimina físicamente; los pacientes y entradas se archivan |
| RN-19 | Equipos | Un integrante tiene como máximo un superior directo por equipo y la jerarquía no admite ciclos |
| RN-20 | Equipos | Las acciones de un superior sobre un integrante se limitan a las configuradas y nunca superan los permisos del rol del superior |
| RN-21 | Acceso | Un usuario sin rol asignado en un portal no puede ingresar a ese portal |
| RN-22 | Admisión | La lista de espera se ordena por prioridad y, a igual prioridad, por fecha de ingreso a la lista |

## 9. Arquitectura

El sistema es una aplicación web única con un núcleo compartido y dos portales: el backend expone una sola API sobre una sola base de datos, y el frontend separa las rutas de cada portal. Esto garantiza que un paciente o un profesional exista una sola vez aunque lo usen ambos portales.

### 9.1 Vista general

El diagrama muestra cómo el núcleo sostiene al portal CENTRO CIEP (Fase 1) y al portal DAI (Fase 2).

&#91;embedded content: arquitectura · núcleo compartido y dos portales\]

Los dos portales usan la misma API y la misma base de datos; el portal DAI se suma en la Fase 2 sin cambiar el núcleo.

### 9.2 Stack tecnológico

| Capa | Tecnología | Motivo |
| --- | --- | --- |
| Frontend | React con Vite y React Router | Rutas separadas por portal (/centro, /dai), componentes reutilizables |
| Backend | Node.js con Express, validación de entradas | API REST modular, un módulo por área del dominio |
| Base de datos | PostgreSQL con migraciones versionadas | Integridad relacional, transacciones y restricciones para auditoría |
| Autenticación | Sesiones seguras o JWT con renovación; hash argon2 o bcrypt | Control de expiración y cierre remoto |
| Archivos | Almacenamiento de adjuntos fuera de la base, cifrado en reposo | Evita inflar la base y permite control de acceso por archivo |
| Notificaciones | Servicio desacoplado detrás de una interfaz | Hoy notifica dentro de la app; luego WhatsApp y correo sin tocar el dominio |
| Despliegue | Docker Compose en VPS con proxy inverso y HTTPS | Instalación reproducible y simple de operar |
| Respaldo | Volcado programado de la base y copia fuera del servidor | Recuperación ante falla del servidor |

### 9.3 Decisiones arquitectónicas

| ID | Decisión | Motivo | Consecuencia |
| --- | --- | --- | --- |
| AD-01 | Monolito modular en lugar de microservicios | Equipo pequeño y un solo cliente; menor costo operativo | Módulos con límites claros que podrían separarse después |
| AD-02 | Una API y una base para ambos portales | Paciente y profesional únicos | El acceso se controla por portal y rol, no por separación física |
| AD-03 | Acceso modelado como usuario, portal y rol | Un usuario puede tener rol distinto en cada portal | Permite sumar el portal DAI sin cambiar el modelo |
| AD-04 | Permisos validados siempre en el servidor | El frontend puede ser manipulado | La interfaz solo oculta opciones; el servidor decide |
| AD-05 | Auditoría de solo agregado | Evidencia confiable de accesos y cambios | La tabla de auditoría no admite modificar ni borrar registros |
| AD-06 | Borrado lógico y versionado clínico | Conservación del historial | Las consultas filtran lo archivado; se guardan versiones de evolutivas |
| AD-07 | La sesión realizada guarda profesional, paciente, fecha, tipo, modalidad y cobertura | Preparar liquidaciones sin migraciones destructivas | La facturación futura se apoya en datos ya registrados |
| AD-08 | Notificaciones detrás de una interfaz | Sumar WhatsApp o correo después | Cambia el canal, no el dominio |
| AD-09 | Fechas en UTC en la base y zona America/Argentina/Cordoba en pantalla | Evitar errores de horario | Conversión centralizada |
| AD-10 | Tablas principales preparadas para una futura sede | Posible crecimiento a varias sedes | Columna reservada sin lógica activa en la Fase 1 |

## 10. Modelo de datos

El modelo gira alrededor de tres entidades: la persona (paciente o profesional), el turno y la entrada clínica. Los campos son los principales de cada entidad; el detalle fino (tipos, índices, restricciones) se define en la etapa 0.

| Área | Entidad | Campos principales | Relaciones |
| --- | --- | --- | --- |
| Acceso | usuario | correo, hash de contraseña, estado, intentos fallidos | tiene accesos por portal; puede vincularse a un profesional |
| Acceso | portal | código (CENTRO, DAI), nombre | referenciado por los accesos |
| Acceso | rol | nombre, permisos (recurso y acción) | asignado por usuario y portal |
| Acceso | acceso\_usuario | usuario, portal, rol | une usuario, portal y rol (AD-03) |
| Personas | persona | nombres, apellido, documento, nacimiento, contacto | base de paciente y profesional |
| Personas | paciente | persona, estado, cobertura, institución educativa | tiene responsables legales, admisiones, turnos y entradas clínicas |
| Personas | responsable\_legal | persona, paciente, vínculo, contacto | pertenece a un paciente |
| Personas | profesional | persona, matrícula, tipo (centro o DAI), estado | tiene especialidades, disponibilidad y asignaciones |
| Personas | especialidad | nombre | muchos a muchos con profesional |
| Agenda | disponibilidad y licencia | profesional, día y franja, o período | pertenece a un profesional |
| Agenda | consultorio | nombre, estado | usado por turnos |
| Agenda | turno | paciente, profesional, consultorio, inicio, fin, modalidad, enlace, tipo, cobertura, estado, serie | genera una asistencia; puede tener entradas clínicas |
| Agenda | serie\_turnos | regla de recurrencia, fecha de fin | agrupa turnos |
| Asistencia | asistencia | turno, resultado, registrado por, fecha | alimenta indicadores y alertas |
| Asistencia | regla\_alerta | tipo, umbral, alcance, activa | genera alertas |
| Asistencia | alerta y gestión | paciente, regla, estado, fecha; gestión: medio, resultado | una alerta tiene varias gestiones |
| Admisión | admision | paciente, estado, prioridad | tiene historial de estados |
| Admisión | cambio\_estado\_admision | admisión, estado, fecha, responsable, motivo | cumple RN-10 |
| Admisión | consentimiento | paciente, tipo, fecha, responsable, adjunto | requerido para el ingreso |
| Admisión | asignacion\_paciente | paciente, profesional o equipo, desde, hasta | define el caseload |
| Clínico | entrada\_clinica | paciente, turno, tipo, autor, fecha | tiene versiones y adjuntos |
| Clínico | version\_entrada | entrada, contenido, autor, fecha | conserva ediciones (RN-08) |
| Clínico | plan\_terapeutico y objetivo | paciente, objetivos, estado, revisión | pertenece a un paciente |
| Clínico | adjunto | archivo, tipo, paciente o entrada | referenciado por entradas y consentimientos |
| Equipos | equipo | nombre, tipo, estado | tiene integrantes |
| Equipos | integrante\_equipo | equipo, profesional o usuario, cargo, superior directo | forma la jerarquía (RN-19) |
| Equipos | acción\_permitida | equipo, acción, superior sobre subordinado | configura RF-62 |
| Comunicación | conversación y mensaje | tipo (equipo, directa, aviso), participantes, texto | pertenece a un equipo o a dos usuarios |
| Comunicación | notificacion | usuario, tipo, estado de lectura | generada por alertas, avisos y accesos |
| Transversal | evento\_auditoria | usuario, acción, recurso, paciente, IP, fecha | solo agregado (AD-05) |

**Decisiones de diseño**

- Un profesional DAI es un profesional con tipo DAI; no hay una entidad aparte, por lo que el portal DAI reutiliza la ficha.
- El turno guarda tipo y cobertura desde la Fase 1 para que la facturación futura se apoye en datos ya registrados (AD-07).
- Las entidades principales (paciente, profesional, turno, consultorio) reservan una columna de sede sin lógica activa (AD-10).
- Ninguna entidad clínica admite borrado físico; llevan estado de archivo y fecha de baja (RN-18).

## 11. Matriz de permisos

La matriz propone los permisos por defecto de cada rol; el administrador puede modificarlos desde la interfaz (RF-06). La propuesta original dejaba al Administrador sin acceso clínico (pregunta P1); por decisión del usuario del 2026-12-01 (D-029) **el Administrador tiene todos los permisos, también los clínicos**. Falta que CIEP lo confirme y conviene limitar cuántas personas tienen ese rol.

**Referencias:** V = ver, C = crear, E = editar (en adjuntos, archivar), A = archivar o cancelar, — = sin acceso. "Propio" = solo sus pacientes, su equipo o sus turnos; para el Profesional Líder incluye los pacientes y las fichas de los integrantes de los equipos que lidera (D-045).

| Recurso | Administrador | Dirección | Profesional Líder | Recepción | Profesional |
| --- | --- | --- | --- | --- | --- |
| Usuarios y roles | V C E A | V | — | — | — |
| Auditoría | V | V | — | — | — |
| Reglas de alerta (configuración) | V C E | V | V C E | — | — |
| Profesionales (fichas) | V C E A | V | V E (propio: su equipo; de su ficha, solo contacto) | V (datos básicos) | V (datos básicos); V E su ficha, solo contacto |
| Pacientes (datos administrativos) | V C E A | V A | C; V E A (propio) | V C E A | V A (propio) |
| Admisiones y lista de espera | V C E A | V | V C E A (propio) | V C E | V (propio) |
| Adjuntos del paciente: administrativos y consentimientos (D-043) | V C E | V C E | V C (propio) | V C E | V C (propio) |
| Historial clínico (evolutivas, informes, adjuntos clínicos) | V C E | V | V C E (propio) | — | V C E (propio) |
| Plan terapéutico | V C E | V | V C E (propio) | — | V C E (propio) |
| Agenda y turnos | V C E A | V | V C E A (propio) | V C E A | V C E (propio) |
| Check-in y asistencia | V C E | V | V C E (propio) | V C E | V C E (propio) |
| Alertas de asistencia (gestión) | V C E | V | V C E (propio) | — | V C (propio) |
| Consultorios y salas | V C E A | V | V | V | V |
| Configuración (parámetros y tipos de turno, D-046) | V E | V | — | — | — |
| Equipos y organigrama | V C E A | V | V; E (propio) | V | V |
| Mensajes y avisos | V C A | V C | V C | V C | V C |
| Financiadores y coberturas (catálogo) | V C E A | V | V | V | — |
| Reportes | V | V | V (propio) | — | V (propios) |

La fila de financiadores se agregó en la Etapa 3 (no estaba en la propuesta original); la de adjuntos reemplaza a "Consentimientos" (D-043); la de Configuración se agregó en la Etapa 5 (D-046; los tipos de turno activos los leen también quienes ven la agenda). En Mensajes y avisos, "A" es archivar avisos de otros (Etapa 8, D-050); cada autor archiva los suyos. Columnas y permisos de Profesional Líder, Recepción y Profesional según D-045 (2026-12-11); coinciden con la migración y con el test `matriz-permisos`.

**Acceso de emergencia (RF-07).** Permite la lectura temporal del historial de un paciente fuera del caseload del profesional. Exige un motivo, queda auditado con usuario, fecha, hora e IP, notifica al Profesional Líder del equipo (D-045) y no habilita edición.

**Acciones por jerarquía (RF-62).** Son independientes de los roles y se configuran por equipo. Valores iniciales propuestos:

| Acción del superior sobre un integrante | Por defecto |
| --- | --- |
| Ver su agenda | Permitida |
| Reasignar sus pacientes a otro integrante | Permitida |
| Aprobar su licencia o reemplazo | Permitida |
| Ver sus evolutivas | Solo si el rol del superior tiene permiso clínico |
| Editar sus evolutivas | No permitida |

## 12. Flujos y estados

Tres ciclos de vida concentran las reglas del sistema: la admisión del paciente, el turno y la alerta de asistencia.

### 12.1 Admisión del paciente

Todo cambio de estado exige fecha, responsable y motivo (RN-10).

&#91;embedded content: admisión · 7 estados\]

Si no hay cupo, el paciente pasa a la lista de espera y entra cuando se libera uno; la derivación y la baja exigen motivo.

### 12.2 Ciclo de vida del turno

Solo un turno finalizado habilita la carga de la evolutiva (RN-07).

&#91;embedded content: turno · 7 estados\]

El check-in de recepción lleva el turno a en espera; reprogramar o cancelar exige motivo y conserva el turno original (RN-05).

### 12.3 Alerta de asistencia

Las reglas se evalúan tras cada registro de asistencia y una vez por día (RN-13).

&#91;embedded content: alerta de asistencia · 6 pasos\]

Coordinación y el profesional gestionan la alerta; si el paciente retoma, se cierra, y si no, se inicia la baja por abandono con motivo.

## 13. Seguridad, privacidad y cumplimiento

El sistema trata datos de salud mental, que son datos sensibles, y por eso la seguridad se diseña desde el inicio y no como una capa posterior. Este documento define medidas técnicas; no certifica cumplimiento legal, que debe validar el asesor legal de CIEP.

**Clasificación de datos**

| Nivel | Ejemplos | Tratamiento |
| --- | --- | --- |
| Clínico sensible | Evolutivas, informes, plan terapéutico, adjuntos clínicos | Acceso solo por rol clínico y vínculo con el paciente; auditoría de cada lectura; cifrado en reposo; fuera de logs |
| Personal identificatorio | Documento, domicilio, contacto, datos del responsable legal | Acceso por rol; mínimo necesario en listados |
| Administrativo | Turnos, asistencia, estados de admisión | Acceso por rol; auditoría de cambios |
| Operativo | Configuración, mensajes internos, avisos | Acceso por rol |

**Medidas técnicas**

| Medida | Descripción |
| --- | --- |
| Autenticación | Contraseñas con hash, bloqueo por intentos fallidos, expiración de sesión; segundo factor opcional para Administrador y Dirección |
| Autorización | Permisos por rol, portal, recurso y vínculo con el paciente, validados siempre en el servidor |
| Auditoría | Registro inmutable de accesos, cambios, exportaciones y accesos de emergencia |
| Cifrado | HTTPS en tránsito; cifrado de disco y de copias de seguridad en reposo; cifrado adicional de adjuntos clínicos a evaluar |
| Minimización | Los listados muestran solo identificación mínima; el contenido clínico se abre solo en la ficha del paciente |
| Integridad | Borrado lógico y versionado de evolutivas; sin eliminación física de datos clínicos |
| Respaldo | Copias automáticas diarias, fuera del servidor principal, con restauración probada |
| Entorno | Secretos fuera del código, dependencias actualizadas, entornos de prueba solo con datos ficticios |
| Registros técnicos | Sin contenido clínico ni datos personales en logs de la aplicación |

**Marco legal de referencia (Argentina), a validar con asesoría legal**

| Norma | Tema | Implicancia para el sistema |
| --- | --- | --- |
| Ley 25.326 | Protección de datos personales | Tratar la salud como dato sensible; consentimiento; derechos de acceso y rectificación; revisar el registro de la base de datos ante la autoridad de aplicación |
| Ley 26.529 | Derechos del paciente e historia clínica | Contenido, integridad, confidencialidad y plazo mínimo de conservación de la historia clínica; acceso del paciente a su historia |
| Ley 26.657 | Salud mental | Confidencialidad reforzada y consentimiento informado en los tratamientos |

La conservación del historial, el formato de consentimiento y las condiciones de acceso del paciente o su responsable a sus datos son decisiones de CIEP con su asesor legal (pregunta P6); el sistema las soporta con borrado lógico, versionado y exportación con auditoría.

## 14. Plan de implementación

La Fase 1 se construye en nueve etapas incrementales; cada una termina con algo utilizable y probado antes de pasar a la siguiente. No se estiman plazos hasta confirmar el volumen y los usuarios con CIEP (pregunta P8).

| Etapa | Contenido | Criterio de aceptación |
| --- | --- | --- |
| 0 | Arquitectura, modelo de datos aprobado, entorno y despliegue base | Plan revisado y aprobado; entorno levanta con un comando |
| 1 | Login, selector de portal, usuarios | Un usuario ve solo los portales habilitados; bloqueo por intentos fallidos funciona |
| 2 | Roles, permisos y auditoría | La matriz de permisos se cumple en servidor; cada acceso clínico queda auditado |
| 3 | Profesionales y pacientes | Alta, edición y archivo de fichas con responsable legal y disponibilidad |
| 4 | Admisiones y lista de espera | Una admisión recorre todos sus estados con motivo y responsable |
| 5 | Agenda y turnos | Sin solapamientos; recurrencias, modalidad y check-in funcionando |
| 6 | Historial clínico | Evolutivas versionadas; permisos por rol y vínculo; acceso de emergencia |
| 7 | Asistencia y alertas | Una regla configurada genera la alerta esperada y notifica |
| 8 | Equipos, organigrama y comunicación | Jerarquías sin ciclos; organigrama correcto; mensajes entre integrantes |
| 9 | Panel, reportes y cierre | Reportes exportables; instalación documentada; capacitación al personal |

**Estrategia de pruebas**

| Tipo | Alcance |
| --- | --- |
| Unitarias | Reglas de negocio de agenda, alertas, permisos y jerarquías |
| Integración | API contra base de datos real de pruebas, con roles distintos |
| De seguridad | Intentos de acceso fuera de permiso en cada recurso clínico; revisión OWASP |
| Aceptación | Recorrido de los casos de uso CU-01 a CU-20 con personal de CIEP y datos ficticios |

**Datos de prueba y migración.** El sistema se entrega con datos ficticios de ejemplo (usuarios por rol, profesionales, pacientes, turnos). La carga inicial de pacientes reales desde las planillas o sistemas actuales de CIEP se define aparte (pregunta P7).

## 15. Supuestos, riesgos y dependencias

Los mayores riesgos son que los requisitos cambien al conocer el día a día del centro y que el manejo de datos de salud mental no se resuelva solo con medidas técnicas.

**Supuestos**

- CIEP opera una sola sede, en horario fijo y sin internación.
- Los DAI no usan consultorios del centro y se gestionan en el portal DAI (Fase 2).
- Pagos, facturación y liquidaciones se definen después, sin condicionar la Fase 1.
- Los pacientes y sus familias no acceden al sistema en la Fase 1.
- El personal de CIEP participa en las validaciones y en las pruebas de aceptación.

**Riesgos**

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Requisitos incompletos o que cambian al validar con el personal | Retrabajo en agenda y permisos | Validar este documento con CIEP antes de construir; entregas por etapas con revisión |
| Permisos mal definidos exponen información clínica | Incidente de privacidad | Matriz de permisos aprobada por Dirección; pruebas de seguridad por rol; auditoría activa |
| Incumplimiento legal en el manejo de historias clínicas y datos sensibles | Sanciones y pérdida de confianza | Revisión del asesor legal sobre consentimientos, conservación y acceso (P6) |
| Baja adopción por parte de profesionales o recepción | El sistema no se usa | Interfaz simple, capacitación y piloto con un equipo antes del despliegue general |
| Carga inicial de datos desde planillas o papel | Demora y errores de datos | Definir formato y responsable de la carga (P7); importación con validación |
| El modelo de datos no contempla el portal DAI o los pagos | Refactor costoso en fases posteriores | Núcleo compartido, sesiones con datos de prestación y reserva de relaciones desde el diseño |
| Pérdida de datos o caída del servidor | Interrupción de la atención | Copias diarias, restauración probada y despliegue reproducible |

**Dependencias**

- Decisiones de CIEP sobre roles, reglas de alerta y horarios (preguntas P1 a P5).
- Asesoría legal sobre conservación y consentimientos.
- Servidor (VPS), dominio y correo para notificaciones.
- Datos y personal disponible de CIEP para las pruebas de aceptación.

## 16. Preguntas abiertas para validar con CIEP

Seis de las doce preguntas tienen impacto alto y deben resolverse antes de empezar a construir: P1, P2, P3, P6, P7 y P8. El resto puede cerrarse durante la implementación.

| ID | Pregunta | Por qué importa | Impacto |
| --- | --- | --- | --- |
| P1 | ¿Qué tipos de usuario existen realmente en CIEP y qué puede ver cada uno? ¿El administrador técnico debe ver contenido clínico? | Define la matriz de permisos y el modelo de roles | Alto |
| P2 | ¿Cuántas faltas consecutivas o días sin asistir se consideran riesgo de abandono? ¿Varía por especialidad? | Define las reglas de alerta (RF-52, RN-13) | Alto |
| P3 | ¿Cuál es el horario de atención, la duración estándar de una sesión y cuántos consultorios hay? | Define la grilla de agenda y los solapamientos | Alto |
| P4 | ¿Qué especialidades hay y qué tipos de turno (individual, grupal, taller, evaluación)? | Define catálogos y turnos grupales | Medio |
| P5 | ¿Cómo es el organigrama real y qué acciones tiene cada nivel sobre su equipo? | Define jerarquías y acciones (RF-61, RF-62) | Medio |
| P6 | ¿Cuánto tiempo se conservan las historias clínicas, qué consentimientos usan y cómo accede el paciente o su responsable a sus datos? | Define retención, consentimientos y exportación; requiere asesor legal | Alto |
| P7 | ¿Dónde está hoy la información (papel, planillas, otro sistema) y quién la carga al inicio? | Define importación y plan de puesta en marcha | Alto |
| P8 | ¿Cuántos profesionales, pacientes activos y turnos por día se manejan? ¿Es una sola sede? | Dimensiona infraestructura y estima plazos | Alto |
| P9 | ¿Qué disponibilidad, tiempos de respuesta y frecuencia de respaldo son aceptables? | Define las metas de los RNF-07 a RNF-09 | Medio |
| P10 | ¿Qué plataforma usan para sesiones virtuales y deben registrarse en el sistema? | Define el campo de enlace y la integración futura | Bajo |
| P11 | ¿Los profesionales son empleados o independientes y cómo se les paga? | Prepara el modelo para pagos (Fase 4) | Bajo |
| P12 | ¿Las familias o los pacientes necesitarán acceso propio más adelante? | Prepara el modelo de usuarios externos | Bajo |
