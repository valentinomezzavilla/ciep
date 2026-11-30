# CIEP – Sistema Integral: Fase 2, portal DAI

Nov 29, 2026 · @Valentino

## 1. Introducción

La Fase 2 agrega el portal DAI al sistema de CIEP: la herramienta para gestionar el servicio de Acompañamiento / Inclusión, en el que profesionales DAI acompañan al paciente en su colegio o institución. El portal se monta sobre el núcleo de la Fase 1, que ya aporta usuarios, roles, pacientes, profesionales, historial, equipos, auditoría y notificaciones.

Este documento complementa la [documentación de la Fase 1](https://claude.ai/artifact/CqbjJSwjUzGKdHrmxG5CMd) y usa la misma convención de identificadores, con el sufijo D en los de esta fase: RF-D, RNF-D, CU-D y RN-D.

**Objetivos de la Fase 2**

- Contar con un directorio de profesionales DAI con disponibilidad, zona, especialidad y demás datos para asignarlos con criterio.
- Registrar las instituciones donde se acompaña (colegios y otras) y sus contactos.
- Asignar un DAI a cada paciente en su institución, con historial de asignaciones y reemplazos.
- Planificar y registrar los acompañamientos y su asistencia.
- Hacer el seguimiento de cada paciente con informes y comunicación con la institución y la familia.
- Tener visibilidad de la cobertura: qué pacientes están sin DAI y qué DAI están disponibles.

**Origen de los requisitos.** CIEP definió con precisión solo el directorio DAI (franja horaria disponible, edad, locación, especialidad y más datos del profesional). El resto de este documento es una propuesta basada en cómo suele operar este tipo de servicio y debe validarse con CIEP; lo que más necesita su confirmación está en la sección 16.

**Cómo leer este documento**

| Secciones | Para quién | Contenido |
| --- | --- | --- |
| 2 a 4 | Cliente y equipo | Contexto, alcance y actores |
| 5 a 8, 11, 12 | Cliente y analistas | Requisitos, casos de uso, reglas, permisos y flujos |
| 9, 10, 13, 14 | Equipo técnico | Arquitectura, datos, seguridad y plan |
| 15 y 16 | Todos | Riesgos y preguntas abiertas a validar con CIEP |

## 2. Contexto del Acompañamiento / Inclusión

El servicio DAI lleva el tratamiento al entorno del paciente: el profesional concurre a la institución donde el paciente requiere acompañamiento o inclusión y lo acompaña en el proceso. Eso cambia qué se agenda, dónde ocurre la atención y con quién hay que comunicarse.

**Elementos del servicio**

| Elemento | Cómo opera | Qué debe resolver el sistema |
| --- | --- | --- |
| Profesional DAI | Acompañantes terapéuticos, psicólogos, terapeutas y otros perfiles que acompañan al paciente | Directorio con franja horaria disponible, edad, zona, especialidad y más datos |
| Institución | Colegio u otra institución donde el paciente requiere el acompañamiento | Registro de instituciones, domicilios y contactos |
| Paciente | Persona acompañada; ya existe en el núcleo y puede tener también tratamiento en el Centro | Ficha única compartida con el portal CENTRO |
| Acompañamiento | El DAI concurre a la institución con el paciente según un cronograma | Planificación, asistencia y registro de cada jornada |
| Asignación | Vínculo entre DAI, paciente e institución durante un período | Alta, seguimiento, reemplazo y cierre (a confirmar con CIEP) |

**Diferencias con el portal CENTRO**

| Aspecto | Centro de Rehabilitación | Acompañamiento / Inclusión |
| --- | --- | --- |
| Lugar de atención | Sede del centro o virtual | Institución del paciente |
| Recurso a coordinar | Profesional y consultorio | Profesional DAI e institución |
| Organización del tiempo | Turnos individuales o grupales | Cronograma de acompañamiento por período |
| Seguimiento | Evolutivas por sesión | Informes de seguimiento e informes a la institución |
| Interlocutores | Paciente y familia | Paciente, familia e institución |

**Proceso propuesto en el sistema**

1. CIEP recibe una solicitud de acompañamiento, de la familia o de la institución.
2. Se registra la institución y se confirma que el paciente tiene su ficha en el núcleo.
3. Coordinación busca DAI compatibles en el directorio y asigna uno.
4. El DAI acompaña según el cronograma y registra asistencia y novedades.
5. El DAI produce informes de seguimiento y el equipo se comunica con la familia y la institución.
6. La asignación se cierra, o el DAI se reemplaza, con motivo registrado.

**Glosario de la fase**

| Término | Significado |
| --- | --- |
| Asignación | Vínculo entre un DAI, un paciente y una institución, con fecha de inicio y de fin |
| Acompañamiento | Jornada en la que el DAI acompaña al paciente en la institución |
| Cronograma | Días y horarios en los que se realiza el acompañamiento de una asignación |
| Institución | Colegio u organización donde se realiza el acompañamiento |
| Franja horaria disponible | Rango de días y horas en que un DAI puede tomar acompañamientos |
| Zona | Localidad o área geográfica donde un DAI puede desplazarse |
| Cobertura | Estado de un paciente respecto de tener o no un DAI asignado y activo |
| Informe de seguimiento | Documento del DAI sobre la evolución del paciente en la institución |

## 3. Alcance de la Fase 2

La Fase 2 entrega el portal DAI completo para gestionar el acompañamiento, desde el directorio de profesionales hasta los informes de seguimiento. Pagos, facturación y accesos externos quedan para fases posteriores.

**Dentro de la Fase 2**

- Directorio DAI: fichas con disponibilidad, edad, zona, especialidad y estado de asignación, con búsqueda y filtros.
- Instituciones: registro de colegios y otras instituciones, con domicilio y contactos.
- Solicitudes de acompañamiento y asignación de un DAI a un paciente en una institución, con ayuda para elegir DAI compatibles.
- Cronograma de acompañamiento, registro de cada jornada y asistencia, y gestión de reemplazos y suplencias.
- Seguimiento: informes de seguimiento e informes a la institución, con versionado y revisión de Coordinación.
- Comunicación: mensajes internos con el equipo y registro de las comunicaciones con institución y familia.
- Panel y reportes de cobertura: pacientes sin DAI, DAI disponibles y acompañamientos del período.

**A confirmar con CIEP antes de incluir**

- Formulario de postulación de nuevos DAI con carga de documentación.
- Uso desde el celular por el DAI para registrar su llegada y salida de la institución.
- Alertas por cobertura incompleta o acompañamientos no realizados.

**Fuera de la Fase 2**

- Facturación, liquidaciones y pagos a DAI (Fase 4 del plan general).
- Acceso propio de instituciones y familias, y recordatorios por WhatsApp (Fase 3).
- Geolocalización en tiempo real del DAI.
- Firma digital de informes.

**Lo que debe estar listo de la Fase 1**

| Entregable de la Fase 1 | Para qué lo usa la Fase 2 |
| --- | --- |
| Usuarios con acceso por portal y rol | Habilitar el portal DAI y sus roles sin cambiar el modelo |
| Persona y profesional con tipo (centro o DAI) | Reutilizar la ficha del DAI y agregar sus datos propios |
| Paciente con campo de institución educativa | Vincular al paciente con la institución del acompañamiento |
| Equipos, jerarquías y comunicación interna | Organizar a los DAI en equipos y comunicarse |
| Auditoría y permisos por vínculo | Controlar el acceso a informes y datos del paciente |
| Servicio de notificaciones desacoplado | Avisar altas, reemplazos y alertas |
| Sesión realizada con datos de prestación | Base para pagos y facturación futuros |

## 4. Actores y roles

El portal DAI reutiliza los roles de la Fase 1 y los extiende para el acompañamiento; el rol clave nuevo es el Profesional DAI, que trabaja en las instituciones y necesita ver solo lo que corresponde a sus asignaciones.

| Actor | Descripción | Acceso al portal DAI |
| --- | --- | --- |
| Administrador | Configura usuarios, roles y reglas; ve ambos portales | Sí, sin contenido clínico por defecto |
| Dirección | Supervisa el servicio y sus reportes | Sí, lectura general |
| Coordinación | Gestiona el directorio, las asignaciones, los reemplazos y revisa los informes | Sí, gestión completa del servicio |
| Administrativo | Carga instituciones, solicitudes y contactos | Sí, sin contenido clínico |
| Profesional DAI | Acompaña al paciente en la institución, registra jornadas e informes | Sí, solo sus asignaciones; uso frecuente desde el celular |
| Profesional del Centro | Atiende en la sede; puede tener también rol DAI | Solo si se le habilita el portal |
| Institución y familia | Reciben información del acompañamiento | No acceden al sistema en la Fase 2 |

**Principios de acceso**

- Un profesional que trabaja en el Centro y como DAI es una sola persona, con un solo usuario y un rol por portal.
- Un DAI ve únicamente los pacientes que tiene asignados, y de ellos solo lo necesario para acompañar (pregunta P3).
- Los informes se comparten con la institución y la familia por un canal controlado, con registro de quién los envió y a quién (pregunta P7).
- Los permisos se configuran desde la interfaz, igual que en la Fase 1.

**Sistemas externos (previstos, no integrados en la Fase 2)**

| Sistema | Uso futuro |
| --- | --- |
| WhatsApp (n8n) | Avisos a DAI, instituciones y familias |
| Mapas | Calcular distancias y zonas entre domicilio del DAI e institución |
| Facturación y pagos | Liquidación a DAI según acompañamientos registrados (Fase 4) |

## 5. Requisitos funcionales

La Fase 2 reúne 47 requisitos funcionales en siete módulos. La prioridad indica qué debe estar en la primera versión utilizable (Alta), qué completa la experiencia (Media) y qué depende de confirmar con CIEP (Baja). Solo el directorio responde a requisitos expresados por el cliente; el resto es propuesta a validar.

### 5.1 Directorio DAI

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-D01 | Ficha del DAI ampliada: datos personales, edad, perfil y especialidad, formación, matrícula o título, experiencia y estado | Alta |
| RF-D02 | Disponibilidad por franjas horarias (días y horas) | Alta |
| RF-D03 | Zona de trabajo: domicilio, localidades y radio de desplazamiento | Alta |
| RF-D04 | Estado calculado desde las asignaciones: disponible, parcialmente asignado, asignado, inactivo | Alta |
| RF-D05 | Búsqueda y filtros por especialidad, edad, zona, disponibilidad y estado | Alta |
| RF-D06 | Documentación del DAI (títulos, certificados, seguros) con fecha de vencimiento y aviso | Media |
| RF-D07 | Vista del DAI con su historial de asignaciones e instituciones | Alta |
| RF-D08 | Dar de baja o archivar a un DAI sin borrar su historial | Alta |
| RF-D09 | Formulario de postulación de nuevos DAI con carga de documentación | Baja |

### 5.2 Instituciones

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-D10 | Alta y edición de institución: nombre, tipo, domicilio, zona y observaciones | Alta |
| RF-D11 | Contactos por institución: referente, cargo, teléfono y correo | Alta |
| RF-D12 | Registrar requisitos de la institución (documentación del DAI, horarios de ingreso, normas) | Media |
| RF-D13 | Ver los pacientes y los DAI vinculados a cada institución | Alta |
| RF-D14 | Archivar una institución sin perder su historial | Media |

### 5.3 Solicitudes y asignaciones

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-D20 | Registrar una solicitud de acompañamiento: paciente, institución, origen, fecha y necesidad | Alta |
| RF-D21 | Sugerir DAI compatibles según disponibilidad, zona y especialidad | Alta |
| RF-D22 | Asignar un DAI a un paciente en una institución, con fecha de inicio y cronograma | Alta |
| RF-D23 | Advertir cuando el DAI no tiene disponibilidad compatible o tiene conflicto de horario | Alta |
| RF-D24 | Reemplazar al DAI de una asignación con motivo, conservando el historial | Alta |
| RF-D25 | Cerrar una asignación con fecha y motivo | Alta |
| RF-D26 | Lista de solicitudes sin cubrir, ordenada por prioridad y antigüedad | Alta |
| RF-D27 | Historial de asignaciones por paciente, por DAI y por institución | Alta |

### 5.4 Cronograma y acompañamientos

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-D30 | Definir el cronograma semanal de una asignación (días y horarios) | Alta |
| RF-D31 | Generar los acompañamientos programados de un período a partir del cronograma | Alta |
| RF-D32 | Agenda del DAI por día, semana y mes, y vistas por institución y por paciente | Alta |
| RF-D33 | Registrar cada acompañamiento: realizado, paciente ausente, suspendido por la institución, DAI ausente con o sin aviso | Alta |
| RF-D34 | Registrar la llegada y la salida del DAI en la institución | Media |
| RF-D35 | Cubrir un acompañamiento puntual con un DAI suplente | Media |
| RF-D36 | Registrar novedades breves de la jornada | Alta |
| RF-D37 | Impedir solapamientos del mismo DAI, incluso con turnos del Centro si trabaja en ambos portales | Alta |

### 5.5 Seguimiento e informes

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-D40 | Plan de acompañamiento con objetivos por asignación | Alta |
| RF-D41 | Informe de seguimiento periódico del DAI, con plantilla | Alta |
| RF-D42 | Informe dirigido a la institución | Media |
| RF-D43 | Revisión y aprobación del informe por Coordinación antes de compartirlo | Media |
| RF-D44 | Versionado de informes y adjuntos | Alta |
| RF-D45 | Registrar cada envío de informe: a quién, cuándo y quién lo envió | Media |
| RF-D46 | Vincular los informes al historial único del paciente, con permisos por rol y vínculo | Alta |
| RF-D47 | Alertar informes vencidos o próximos a vencer | Media |

### 5.6 Comunicación

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-D50 | Mensajes entre DAI y Coordinación, reutilizando la mensajería de equipos | Media |
| RF-D51 | Registrar las comunicaciones con la institución y la familia: fecha, medio y resumen | Alta |
| RF-D52 | Notificar nueva asignación, reemplazo, cambio de cronograma e informe pendiente | Media |
| RF-D53 | Equipos DAI con jerarquía y organigrama, reutilizando la Fase 1 | Media |

### 5.7 Panel y reportes

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-D60 | Panel de cobertura: pacientes sin DAI, DAI disponibles y asignaciones activas | Alta |
| RF-D61 | Reporte de acompañamientos realizados por período, DAI e institución | Media |
| RF-D62 | Reporte de ausencias y suspensiones | Media |
| RF-D63 | Reporte de informes pendientes y entregados | Media |
| RF-D64 | Exportar los reportes a CSV y PDF | Media |

## 6. Requisitos no funcionales

El portal DAI hereda todos los requisitos no funcionales de la Fase 1 y suma los que surgen de trabajar fuera de la sede: uso desde el celular, conectividad irregular y datos que viajan a terceros. Las metas son propuestas a validar con CIEP.

| ID | Categoría | Requisito | Meta propuesta |
| --- | --- | --- | --- |
| RNF-D01 | Usabilidad móvil | El DAI registra jornadas, novedades e informes desde el celular, con interfaz adaptada a pantalla chica | Acciones frecuentes en 3 toques o menos |
| RNF-D02 | Conectividad | Tolerar señal irregular en las instituciones: guardar el registro de la jornada y enviarlo al recuperar conexión | A evaluar según P9 |
| RNF-D03 | Seguridad en dispositivos personales | Sesión corta, bloqueo por inactividad, cierre remoto y sin guardar datos clínicos en el dispositivo | Sin datos clínicos persistentes en el celular |
| RNF-D04 | Privacidad de ubicación | El domicilio exacto del DAI solo lo ven Coordinación y Administrativo; el resto ve la zona | Sin domicilios en listados generales |
| RNF-D05 | Terceros | Los informes que salen hacia instituciones o familias se envían por un canal controlado y quedan registrados | 100% de los envíos auditados |
| RNF-D06 | Rendimiento | La búsqueda de DAI compatibles responde rápido aun con cientos de profesionales | Menos de 2 segundos |
| RNF-D07 | Compatibilidad | La Fase 2 no modifica el comportamiento de la Fase 1; las migraciones son aditivas | Sin regresiones en pruebas de la Fase 1 |
| RNF-D08 | Auditoría ampliada | Registrar accesos a informes, envíos, cambios y reemplazos de asignación | Todas las acciones sobre datos clínicos y asignaciones |
| RNF-D09 | Trazabilidad | Las asignaciones, reemplazos y cronogramas conservan su historial completo | Sin pérdida de historial |
| RNF-D10 | Extensibilidad | El modelo de asignaciones y acompañamientos registra lo necesario para liquidar pagos en la Fase 4 | Sin migración destructiva al sumar pagos |

## 7. Casos de uso

La Fase 2 tiene 18 casos de uso; los cuatro que concentran más reglas de negocio se especifican en detalle más abajo.

### 7.1 Catálogo

| ID | Caso de uso | Actor principal | Requisitos |
| --- | --- | --- | --- |
| CU-D01 | Registrar un DAI | Coordinación, Administrativo | RF-D01 a RF-D03, RF-D06, RF-D08 |
| CU-D02 | Buscar DAI en el directorio | Coordinación | RF-D04, RF-D05, RF-D07 |
| CU-D03 | Registrar una institución y sus contactos | Administrativo | RF-D10 a RF-D14 |
| CU-D04 | Registrar una solicitud de acompañamiento | Administrativo, Coordinación | RF-D20, RF-D26 |
| CU-D05 | Asignar un DAI a un paciente | Coordinación | RF-D21 a RF-D23 |
| CU-D06 | Definir el cronograma de una asignación | Coordinación | RF-D30, RF-D31 |
| CU-D07 | Consultar la agenda de acompañamientos | Profesional DAI | RF-D32 |
| CU-D08 | Registrar un acompañamiento | Profesional DAI | RF-D33, RF-D34, RF-D36, RF-D37 |
| CU-D09 | Cubrir un acompañamiento con un suplente | Coordinación | RF-D35 |
| CU-D10 | Reemplazar al DAI de una asignación | Coordinación | RF-D24, RF-D27 |
| CU-D11 | Cerrar una asignación | Coordinación | RF-D25, RF-D27 |
| CU-D12 | Definir el plan de acompañamiento | Profesional DAI, Coordinación | RF-D40 |
| CU-D13 | Redactar un informe de seguimiento | Profesional DAI | RF-D41, RF-D44, RF-D46, RF-D47 |
| CU-D14 | Revisar y compartir un informe | Coordinación | RF-D42, RF-D43, RF-D45 |
| CU-D15 | Registrar una comunicación con institución o familia | Profesional DAI, Coordinación | RF-D51 |
| CU-D16 | Comunicarse con Coordinación y el equipo | Profesional DAI | RF-D50, RF-D52, RF-D53 |
| CU-D17 | Consultar el panel y los reportes de cobertura | Dirección, Coordinación | RF-D60 a RF-D64 |
| CU-D18 | Postular como DAI (a confirmar) | Aspirante a DAI | RF-D09 |

### 7.2 CU-D05 Asignar un DAI a un paciente

- **Actor:** Coordinación.
- **Precondición:** existe una solicitud abierta (CU-D04) con paciente e institución registrados.
- **Flujo principal:**
  1. Coordinación abre la solicitud y el sistema sugiere DAI compatibles según disponibilidad, zona y especialidad (RN-D06).
  2. Coordinación revisa las fichas de los candidatos y elige uno.
  3. Define la fecha de inicio y el cronograma de acompañamiento (CU-D06).
  4. El sistema valida la disponibilidad y los conflictos de horario del DAI.
  5. Coordinación confirma; la asignación queda activa y el sistema notifica al DAI.
- **Alternativas:** si no hay DAI compatible, la solicitud queda en la lista de sin cubrir (RN-D17); ante un conflicto o falta de disponibilidad, el sistema advierte y la asignación solo se confirma con justificación (RN-D03).
- **Postcondición:** el estado del DAI se recalcula (RN-D05) y la acción queda en la auditoría.

### 7.3 CU-D08 Registrar un acompañamiento

- **Actor:** Profesional DAI.
- **Precondición:** el DAI tiene una asignación activa y un acompañamiento programado para el día.
- **Flujo principal:**
  1. El DAI abre su agenda del día desde el celular.
  2. Registra su llegada a la institución (si CIEP lo confirma, pregunta P9).
  3. Al terminar, marca el acompañamiento como realizado y escribe las novedades.
  4. Registra su salida y el sistema guarda el registro con fecha, hora y autor.
- **Alternativas:** si el paciente falta o la institución suspende, el DAI registra el resultado correspondiente y el motivo; si el DAI no puede asistir, avisa a Coordinación, que lo cubre con un suplente (CU-D09); sin conexión, el registro queda guardado y se envía al recuperar señal (RNF-D02).
- **Postcondición:** el acompañamiento tiene un resultado de los definidos en RN-D08 y alimenta los reportes de cobertura.

### 7.4 CU-D10 Reemplazar al DAI de una asignación

- **Actor:** Coordinación.
- **Precondición:** la asignación está activa. El reemplazo puede deberse a baja o licencia prolongada del DAI, pedido de la institución o la familia, o incompatibilidad.
- **Flujo principal:**
  1. Coordinación abre la asignación, elige "reemplazar" e indica el motivo.
  2. El sistema sugiere DAI compatibles con el cronograma vigente.
  3. Coordinación elige al nuevo DAI y fija la fecha de traspaso.
  4. El sistema traslada el cronograma y el plan de acompañamiento al nuevo DAI.
  5. Al confirmar, se cierra el tramo anterior, se abre el nuevo y se notifica a ambos DAI.
- **Alternativas:** si no hay candidato, la asignación queda sin cobertura desde la fecha de traspaso y aparece en la lista de sin cubrir.
- **Postcondición:** la asignación conserva ambos tramos en su historial y el nuevo DAI accede al paciente solo desde la fecha de traspaso (RN-D10, RN-D11).

### 7.5 CU-D14 Revisar y compartir un informe

- **Actor:** Coordinación.
- **Precondición:** un DAI presentó un informe de seguimiento (CU-D13).
- **Flujo principal:**
  1. Coordinación abre el informe pendiente de revisión.
  2. Lo revisa y lo aprueba o lo devuelve con comentarios.
  3. Al aprobar, elige los destinatarios (institución, familia) y el canal de envío.
  4. El sistema genera el documento, lo envía o lo pone a disposición y registra el envío.
- **Alternativas:** si lo devuelve, el DAI corrige y presenta una nueva versión; si CIEP decide que no hay revisión previa, el informe se comparte directamente (pregunta P6).
- **Postcondición:** cada envío queda registrado con destinatario, fecha y usuario (RN-D13, RNF-D05).

## 8. Reglas de negocio

El portal DAI aplica 18 reglas que ordenan la asignación, el registro de acompañamientos y la salida de informes. Las reglas son una propuesta a validar con CIEP; los valores entre paréntesis son configurables.

| ID | Área | Regla |
| --- | --- | --- |
| RN-D01 | Asignación | Un DAI solo puede asignarse en franjas dentro de su disponibilidad |
| RN-D02 | Asignación | Un DAI no puede tener dos acompañamientos superpuestos, ni superpuestos con turnos del Centro si trabaja en ambos portales |
| RN-D03 | Asignación | Una asignación con conflicto o sin disponibilidad compatible solo se confirma con justificación de Coordinación, que queda registrada |
| RN-D04 | Asignación | Una asignación vincula un paciente, una institución y un DAI durante un período; un paciente puede tener varias asignaciones (pregunta P4) |
| RN-D05 | Directorio | El estado del DAI se calcula: disponible (sin asignaciones activas), parcialmente asignado (con franjas libres), asignado (sin franjas libres) o inactivo |
| RN-D06 | Asignación | Las sugerencias de DAI consideran disponibilidad, zona y especialidad; ordenan los candidatos pero la decisión es de Coordinación |
| RN-D07 | Cronograma | El cronograma no genera acompañamientos antes de la fecha de inicio ni después de la de cierre de la asignación |
| RN-D08 | Acompañamiento | Cada acompañamiento termina en un resultado: realizado, paciente ausente, suspendido por la institución, DAI ausente con aviso o DAI ausente sin aviso |
| RN-D09 | Acompañamiento | Solo el DAI asignado o el suplente designado registra el acompañamiento, dentro de un plazo configurable (por defecto 48 horas) |
| RN-D10 | Reemplazo | Cada tramo de una asignación conserva su historial; el nuevo DAI accede al paciente solo desde la fecha de traspaso |
| RN-D11 | Integridad | Cerrar o reemplazar una asignación exige motivo y no elimina el registro anterior |
| RN-D12 | Informes | Un informe nace como borrador; solo su autor lo edita mientras lo es; al presentarse pasa a revisión y toda edición conserva la versión anterior |
| RN-D13 | Informes | Un informe sale hacia la institución o la familia solo cuando Coordinación lo aprobó (si P6 confirma la revisión), y cada envío queda registrado |
| RN-D14 | Acceso | Un DAI accede únicamente a los pacientes con asignación vigente o con suplencia puntual |
| RN-D15 | Acceso | El domicilio exacto del DAI solo lo ven Coordinación y Administrativo |
| RN-D16 | Directorio | La documentación vencida de un DAI genera un aviso y, si CIEP lo decide, bloquea nuevas asignaciones |
| RN-D17 | Solicitudes | Una solicitud abierta sin DAI activo figura en la lista de sin cubrir, ordenada por prioridad y antigüedad |
| RN-D18 | Integridad | Nada se elimina físicamente: DAI, instituciones, asignaciones e informes se archivan |

## 9. Arquitectura

El portal DAI no agrega una aplicación nueva: suma módulos a la misma API, la misma base de datos y el mismo frontend, activa las rutas /dai y reutiliza el núcleo de la Fase 1. Así el paciente, el profesional y el historial siguen siendo únicos en todo el sistema.

### 9.1 Vista general

El diagrama muestra qué módulos son nuevos y qué parte del núcleo se reutiliza.

&#91;embedded content: arquitectura · portal DAI sobre el núcleo\]

Los módulos DAI usan la misma base y el mismo núcleo; la agenda compartida evita que un profesional trabaje en dos lugares a la vez.

### 9.2 Qué se reutiliza y qué cambia

| Componente | En la Fase 1 | Cambio en la Fase 2 |
| --- | --- | --- |
| Frontend | Rutas /centro y selector de portal | Se activan las rutas /dai y las vistas para celular |
| API | Módulos del Centro | Se agregan los módulos DAI con sus propios límites |
| Usuarios y roles | Acceso por usuario, portal y rol | Se habilita el portal DAI y el rol Profesional DAI |
| Profesional | Tipo centro o DAI | Se extiende con perfil DAI: disponibilidad, zona y documentación |
| Paciente | Campo de institución educativa | Pasa a referenciar una institución registrada |
| Agenda | Solo turnos del Centro | Verificación cruzada de solapamientos con los acompañamientos |
| Historial clínico | Entradas del Centro | Los informes de seguimiento se vinculan al historial único |
| Notificaciones y auditoría | Eventos del Centro | Nuevos tipos de aviso y de evento auditado |
| Despliegue | Docker Compose en VPS | Sin cambio; migraciones aditivas |

### 9.3 Decisiones arquitectónicas

| ID | Decisión | Motivo | Consecuencia |
| --- | --- | --- | --- |
| AD-D01 | Los módulos DAI forman parte del mismo monolito modular | Coherencia con AD-01 y menor costo operativo | Un solo despliegue; límites claros entre módulos |
| AD-D02 | El DAI es un profesional con perfil extendido, no una entidad aparte | Ficha única de persona y profesional | Un profesional puede trabajar en ambos portales |
| AD-D03 | La asignación se modela por tramos con fecha de inicio y fin | Los reemplazos deben conservar el historial | Cada tramo tiene su DAI y su acceso acotado en el tiempo |
| AD-D04 | El cronograma genera acompañamientos que se registran por separado | Distinguir lo planificado de lo realizado | Los reportes comparan programado contra realizado |
| AD-D05 | Las sugerencias de DAI usan reglas deterministas en el servidor | Resultados explicables para Coordinación | Sin modelos opacos; las reglas se ajustan con CIEP |
| AD-D06 | Interfaz web adaptada al celular, sin aplicación nativa | Menor costo y mantenimiento | Se evalúa soporte de conexión intermitente (RNF-D02) |
| AD-D07 | Los informes son documentos versionados con PDF generado en el servidor | Control de qué sale hacia terceros | Cada envío referencia una versión aprobada |
| AD-D08 | Las instituciones son una entidad propia | Reutilizar datos y contactos | Se migra el campo de texto de la Fase 1 |
| AD-D09 | La disponibilidad del DAI se calcula en un servicio compartido con la agenda | Evitar solapamientos entre portales | Una sola fuente de verdad del tiempo del profesional |

## 10. Modelo de datos

La Fase 2 agrega 17 entidades alrededor de la asignación y modifica solo cinco de la Fase 1, todas de forma aditiva. Los campos son los principales; el detalle fino se define en la etapa D0.

**Entidades nuevas**

| Área | Entidad | Campos principales | Relaciones |
| --- | --- | --- | --- |
| Directorio | perfil\_dai | profesional, perfil, formación, experiencia, domicilio, radio de desplazamiento, estado | extiende al profesional de tipo DAI |
| Directorio | zona\_dai | perfil, zona o localidad | muchos a muchos con perfil\_dai |
| Directorio | documentacion\_dai | profesional, tipo, archivo, vencimiento | pertenece a un DAI |
| Instituciones | institucion | nombre, tipo, domicilio, zona, observaciones, estado | vinculada a pacientes y asignaciones |
| Instituciones | contacto\_institucion | institución, nombre, cargo, teléfono, correo | pertenece a una institución |
| Instituciones | requisito\_institucion | institución, descripción | pertenece a una institución |
| Asignación | solicitud\_acompanamiento | paciente, institución, origen, fecha, necesidad, prioridad, estado | puede originar una asignación |
| Asignación | asignacion\_dai | paciente, institución, solicitud, estado, desde, hasta | tiene tramos, cronograma, plan e informes |
| Asignación | tramo\_asignacion | asignación, DAI, desde, hasta, motivo del cambio | conserva el historial de reemplazos (RN-D10) |
| Cronograma | cronograma\_asignacion | tramo, día de la semana, hora de inicio, hora de fin, vigencia | genera acompañamientos |
| Cronograma | acompanamiento | tramo, DAI titular, suplente, fecha, inicio, fin, resultado, llegada, salida, novedades, tipo, cobertura | pertenece a una asignación; es la base de los pagos futuros |
| Seguimiento | plan\_acompanamiento y objetivo | asignación, objetivos, estado, fecha de revisión | pertenece a una asignación |
| Seguimiento | informe | paciente, asignación, tipo, autor, período, estado (borrador, en revisión, aprobado, devuelto) | tiene versiones y envíos |
| Seguimiento | version\_informe | informe, contenido, autor, fecha | conserva ediciones (RN-D12) |
| Seguimiento | envio\_informe | informe, versión, destinatario, canal, fecha, usuario | cumple RN-D13 |
| Comunicación | registro\_comunicacion | asignación o paciente, interlocutor, medio, fecha, resumen, autor | pertenece a una asignación |

**Cambios sobre la Fase 1**

| Entidad existente | Cambio |
| --- | --- |
| paciente | El campo de institución educativa pasa a referenciar una institución registrada; se migran los valores de texto existentes |
| profesional | Los de tipo DAI suman un perfil\_dai; los demás no cambian |
| disponibilidad y turnos | El servicio de disponibilidad considera también los acompañamientos para evitar solapamientos (RN-D02) |
| rol y permisos | Nuevo rol Profesional DAI y permisos sobre los recursos del portal DAI |
| auditoría y notificación | Nuevos tipos de evento y de aviso; la estructura no cambia |

**Decisiones de diseño**

- El estado del DAI se calcula desde las asignaciones y la disponibilidad; no se guarda a mano (RN-D05).
- Lo planificado (cronograma) y lo realizado (acompañamiento) son entidades distintas, lo que permite medir cumplimiento.
- El acompañamiento guarda tipo y cobertura desde esta fase, igual que el turno en la Fase 1, para liquidar pagos después sin migraciones destructivas (AD-07).
- Ninguna entidad nueva admite borrado físico; llevan estado de archivo (RN-D18).

## 11. Matriz de permisos

La matriz propone los permisos por defecto del portal DAI; el administrador puede cambiarlos desde la interfaz, igual que en la Fase 1. La decisión de mayor impacto es cuánto del paciente ve el DAI (pregunta P3): la propuesta es lo mínimo necesario para acompañar.

**Referencias:** V = ver, C = crear, E = editar, A = archivar, — = sin acceso. "Propio" = solo sus asignaciones, sus acompañamientos o sus informes.

| Recurso | Administrador | Dirección | Coordinación | Administrativo | Profesional DAI |
| --- | --- | --- | --- | --- | --- |
| Directorio DAI (fichas) | V C E A | V | V C E A | V C E | V; E su disponibilidad y contacto |
| Domicilio exacto del DAI | — | — | V | V | V (propio) |
| Documentación del DAI | V | V | V C E | V C E | V C (propia) |
| Instituciones y contactos | V C E A | V | V C E A | V C E | V (de sus asignaciones) |
| Solicitudes de acompañamiento | V | V | V C E A | V C E | — |
| Asignaciones | V | V | V C E A | V | V (propias) |
| Cronograma y agenda | V | V | V C E A | V | V (propios) |
| Registro de acompañamientos | V | V | V E | V | V C E (propios) |
| Plan de acompañamiento | — | V | V C E | — | V C E (propio) |
| Informes de seguimiento | — | V | V E (revisión) | — | V C E (propios, mientras sean borrador) |
| Envío de informes a terceros | — | V | V C | — | — |
| Datos del paciente (mínimos para acompañar) | V | V | V | V | V (de sus asignaciones) |
| Historial clínico del Centro | — | V | V (propio) | — | — por defecto |
| Comunicaciones con institución y familia | V | V | V C E | V C | V C (propias) |
| Reportes de cobertura | V | V | V | — | V (propios) |
| Auditoría | V | V | — | — | — |

**Notas**

- Los equipos, mensajes y avisos funcionan como en la Fase 1 y no se repiten aquí.
- Un profesional del Centro habilitado para el portal DAI se rige por el rol que se le asigne en este portal.
- El acceso de emergencia de la Fase 1 sigue disponible para consultar a un paciente que el DAI no tiene asignado, con justificación obligatoria y auditoría.

## 12. Flujos y estados

Tres ciclos de vida organizan el portal DAI: la asignación del DAI a un paciente, cada acompañamiento y cada informe. En los tres, un cambio de estado queda auditado con usuario y fecha, y nada se borra: se archiva.

### 12.1 Asignación

La asignación nace de una solicitud. El sistema sugiere DAI según zona, disponibilidad y carga (AD-D05), pero quien confirma es el coordinador.

&#91;embedded content: estados de la asignación · 5 estados\]

De Asignada solo se sale por un reemplazo, que vuelve a Asignada con un tramo nuevo, o por el cierre.

- Un reemplazo no edita la asignación: cierra el tramo vigente y abre uno nuevo, de modo que el historial de DAI del paciente queda completo (RN-D10).
- Una solicitud puede cancelarse antes de asignarse; una asignación solo se cierra, no se elimina.
- Reglas de quién solicita y cuánto tarda la asignación quedan para validar con CIEP (P2, P5).

### 12.2 Acompañamiento

Cada acompañamiento se genera desde el cronograma en estado programado y termina en uno de los resultados de abajo. Lo planificado y lo realizado se guardan por separado, así se mide el cumplimiento.

&#91;embedded content: resultados posibles de un acompañamiento · 5 resultados\]

El resultado registrado alimenta el control de cumplimiento y, más adelante, la liquidación de pagos.

- Si el DAI avisa su ausencia, se puede cubrir con un suplente y el acompañamiento queda con tipo de cobertura.
- Si no avisa, la ausencia queda registrada como incidencia para el seguimiento de la coordinación.
- Ausencia del paciente y suspensión de la institución son resultados distintos, porque después importan de forma diferente en pagos e informes.

### 12.3 Informe de seguimiento

El informe pasa por revisión antes de salir de CIEP. Cada edición genera una versión y cada envío queda registrado con destinatario, canal y versión enviada (RN-D12, RN-D13).

&#91;embedded content: estados del informe · 5 estados\]

Solo un informe aprobado puede enviarse a la institución o a la familia.

- Un informe devuelto vuelve a borrador con el comentario del revisor.
- Quién revisa y qué puede recibir la institución o la familia se define con CIEP y su asesor legal (P6, P7).

## 13. Seguridad y privacidad

El acompañamiento saca información sensible del centro: pacientes que suelen ser menores, DAI que trabajan desde sus celulares y informes que llegan a instituciones y familias. Rigen todas las medidas de la [Fase 1](https://claude.ai/artifact/CqbjJSwjUzGKdHrmxG5CMd); esta sección agrega las propias de esta fase.

**Riesgos propios y medidas**

| Situación | Riesgo | Medida |
| --- | --- | --- |
| Datos de menores compartidos con una institución | Cesión de datos sensibles a un tercero sin consentimiento | Compartir solo lo mínimo necesario, con consentimiento de la familia registrado y envío auditado (RN-D13, RNF-D05) |
| Informes enviados a instituciones o familias | Salida de información clínica fuera del sistema | Aprobación de Coordinación, documento generado por el sistema, registro de destinatario, fecha y usuario |
| DAI que usan su celular personal | Pérdida o robo del dispositivo con datos de pacientes | Sesión corta, bloqueo por inactividad, cierre remoto de sesión y sin datos clínicos persistentes (RNF-D03) |
| Domicilio y datos personales del DAI | Exposición de datos de profesionales | Domicilio exacto visible solo para Coordinación y Administrativo; el resto ve la zona (RN-D15) |
| Comunicaciones con la institución y la familia | Contenido clínico copiado a registros abiertos | El registro guarda fecha, medio y un resumen breve, sin transcribir contenido clínico |
| Reemplazo de un DAI | El DAI anterior conserva acceso al paciente | El acceso se corta en la fecha de traspaso (RN-D10, RN-D14) |
| Informes con varias versiones | Se comparte una versión no aprobada | Solo se envía la versión aprobada y se conserva el historial de versiones (RN-D12) |

**Datos nuevos y su clasificación**

| Nivel | Datos de esta fase |
| --- | --- |
| Clínico sensible | Plan de acompañamiento, informes de seguimiento, novedades con contenido clínico |
| Personal identificatorio | Domicilio y documentación del DAI, contactos de la institución, datos de la familia |
| Administrativo | Solicitudes, asignaciones, cronogramas, resultados de acompañamientos |
| Operativo | Mensajes, avisos y registros de comunicación |

**Marco legal.** Además de las normas indicadas en la Fase 1, el acompañamiento en instituciones suma la cesión de datos a terceros, regulada por la Ley 25.326, y la normativa sobre niñez y educación inclusiva. Corresponde que el asesor legal de CIEP defina los consentimientos, qué se puede informar a la institución y cómo (pregunta P7); este documento solo define medidas técnicas y no certifica cumplimiento.

## 14. Plan de implementación

La Fase 2 se construye en ocho etapas incrementales sobre el núcleo ya estable de la Fase 1; cada una termina con algo utilizable. No se estiman plazos hasta cerrar las preguntas de alto impacto de la sección 16.

| Etapa | Contenido | Criterio de aceptación |
| --- | --- | --- |
| D0 | Validación de requisitos con CIEP, ajuste del modelo de datos y de la arquitectura | Documento aprobado; preguntas de impacto alto resueltas |
| D1 | Directorio DAI e instituciones | Fichas con disponibilidad y zona; filtros y estados correctos; domicilio visible solo a los roles autorizados |
| D2 | Solicitudes y asignaciones | Las sugerencias respetan disponibilidad, zona y especialidad; los conflictos se advierten; el historial se conserva |
| D3 | Cronograma y acompañamientos | El cronograma genera las jornadas; no hay solapamientos; cada jornada termina con un resultado válido |
| D4 | Uso desde el celular | El DAI registra su jornada en pocos toques desde un celular, con sesión segura |
| D5 | Seguimiento e informes | Plantilla, versiones, revisión y envío registrado; solo se comparte la versión aprobada |
| D6 | Comunicación, panel y reportes de cobertura | El panel muestra pacientes sin DAI y DAI disponibles; los reportes se exportan |
| D7 | Cierre y puesta en marcha | Pruebas de aceptación aprobadas, capacitación y piloto con un grupo de DAI |

**Estrategia de pruebas**

| Tipo | Alcance |
| --- | --- |
| Unitarias | Reglas de asignación, estados del DAI, generación de cronogramas, solapamientos y versionado de informes |
| Integración | API con roles distintos; acceso por vínculo con el paciente y corte de acceso al reemplazar un DAI |
| De seguridad | Intentos de acceso a pacientes no asignados, a domicilios y a informes no aprobados |
| Aceptación | Recorrido de CU-D01 a CU-D18 con Coordinación y DAI de CIEP, con datos ficticios |
| Regresión | La suite de la Fase 1 se ejecuta completa para confirmar que nada cambió (RNF-D07) |

**Carga inicial y piloto.** Antes del despliegue general se recomienda un piloto con un grupo reducido de DAI e instituciones. La carga inicial de DAI, instituciones y asignaciones vigentes desde las planillas actuales de CIEP se define aparte (pregunta P10).

## 15. Supuestos, riesgos y dependencias

El mayor riesgo de esta fase es que se construya sobre una propuesta y no sobre el funcionamiento real del servicio DAI, del que CIEP solo definió el directorio. Por eso la etapa D0 valida los requisitos antes de construir.

**Supuestos**

- La Fase 1 está terminada y estable, con el núcleo compartido en producción.
- Cada asignación vincula un DAI, un paciente y una institución; los acompañamientos siguen un cronograma semanal.
- Los DAI registran sus jornadas desde el celular; las instituciones y las familias no acceden al sistema.
- Los informes los redacta el DAI y salen hacia terceros con la aprobación de Coordinación.
- Pagos y facturación a DAI quedan para la Fase 4.

**Riesgos**

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| El servicio real difiere de lo propuesto (cronogramas, reemplazos, informes) | Retrabajo en asignaciones y agenda | Etapa D0 de validación con Coordinación y DAI; piloto antes del despliegue general |
| Información clínica de menores llega a terceros sin control | Incidente de privacidad y legal | Aprobación de informes, consentimientos registrados, envíos auditados y revisión del asesor legal (P7) |
| Mala conectividad en las instituciones | Jornadas sin registrar | Registro tolerante a conexión intermitente y plazo de carga configurable (RNF-D02, RN-D09) |
| Baja adopción de los DAI por interfaz poco práctica en el celular | El registro no se completa | Diseño móvil con pocos toques, capacitación y piloto con DAI reales |
| Datos actuales dispersos (planillas, mensajes) | Carga inicial lenta y con errores | Definir formato y responsable de la carga (P10); importación con validación |
| Sugerencias de DAI poco útiles por datos incompletos de zona o disponibilidad | Asignaciones manuales de todos modos | Exigir disponibilidad y zona en la ficha; ajustar criterios con Coordinación |
| Cambios de la Fase 2 afectan lo ya construido | Regresiones en el Centro | Migraciones aditivas y la suite de la Fase 1 en cada entrega (RNF-D07) |

**Dependencias**

- Fase 1 en producción y estable.
- Respuestas de CIEP a las preguntas de alto impacto de la sección 16.
- Asesoría legal sobre consentimientos y envío de informes a terceros.
- Participación de Coordinación y de DAI en la validación y las pruebas de aceptación.

## 16. Preguntas abiertas para validar con CIEP

Seis de las doce preguntas tienen impacto alto y deben resolverse en la etapa D0: P1, P2, P3, P4, P6 y P7. Como CIEP solo definió el directorio, las demás secciones de este documento dependen de estas respuestas.

| ID | Pregunta | Por qué importa | Impacto |
| --- | --- | --- | --- |
| P1 | ¿Qué datos exactos debe tener la ficha de un DAI (edad, perfil, formación, matrícula, disponibilidad, zona, documentación) y cuáles son obligatorios? | Define el directorio, que es el único requisito expresado por CIEP | Alto |
| P2 | ¿Cómo llega hoy una solicitud de acompañamiento, quién decide qué DAI se asigna y con qué criterios? | Define las solicitudes y las sugerencias de DAI (RF-D20, RF-D21) | Alto |
| P3 | ¿Qué información del paciente debe ver el DAI y qué no? ¿Puede ver el historial del Centro? | Define el modelo de permisos y la privacidad | Alto |
| P4 | ¿Cómo es el cronograma típico (días, horas, período)? ¿Un paciente puede tener varios DAI o estar en varias instituciones? | Define asignaciones, cronogramas y solapamientos | Alto |
| P5 | ¿Cómo se cubre hoy la ausencia de un DAI y cuánto dura un reemplazo? | Define suplencias y reemplazos (RF-D24, RF-D35) | Medio |
| P6 | ¿Qué informes se hacen, con qué periodicidad y plantilla? ¿Los revisa alguien antes de enviarlos? | Define el módulo de informes y la aprobación | Alto |
| P7 | ¿Qué se informa a la institución y a la familia, por qué canal y con qué consentimiento? | Define el envío de informes; requiere asesor legal | Alto |
| P8 | ¿Qué datos y requisitos tiene cada institución (convenios, documentación del DAI, horarios)? | Define el módulo de instituciones (RF-D10 a RF-D12) | Medio |
| P9 | ¿El DAI debe registrar llegada y salida? ¿Tiene conexión a internet en las instituciones? | Define el uso móvil y el registro sin conexión (RNF-D02) | Medio |
| P10 | ¿Dónde están hoy los datos de DAI, instituciones y asignaciones y cuántos son? | Define la carga inicial y dimensiona la infraestructura | Medio |
| P11 | ¿Los DAI se postulan a través de un formulario y con qué documentación? | Define si entra RF-D09 | Bajo |
| P12 | ¿Los DAI son empleados o independientes y cómo se les paga? | Prepara el modelo para la Fase 4 | Bajo |
