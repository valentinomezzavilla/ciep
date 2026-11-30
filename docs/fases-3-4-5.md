# CIEP – Sistema Integral: Fases 3 y 4

Nov 29, 2026 · @Valentino

## 1. Introducción

Las Fases 3 y 4 cierran el sistema. La Fase 3 automatiza la comunicación por WhatsApp, íntegramente con n8n, y abre un portal para familias. La Fase 4 convierte las sesiones y acompañamientos ya registrados en cobros, facturas y liquidaciones a profesionales.

Este documento es solo de análisis y diseño: no incluye desarrollo. Se apoya en las decisiones de las Fases 1 y 2, en especial en que el turno y el acompañamiento ya guardan tipo, modalidad y cobertura (AD-07).

**Convención de identificadores**

| Fase | Requisitos | No funcionales | Casos de uso | Reglas | Decisiones |
| --- | --- | --- | --- | --- | --- |
| 3 – Integraciones y familias | RF-I | RNF-I | CU-I | RN-I | AD-I |
| 4 – Pagos y facturación | RF-F | RNF-F | CU-F | RN-F | AD-F |

**Origen de los requisitos.** CIEP pidió facturación y pagos para más adelante, y que WhatsApp se resuelva solo con n8n. El resto es una propuesta basada en cómo opera un prestador de rehabilitación en Argentina y debe validarse con CIEP y con su contador (sección 16).

## 2. Fase 3: alcance y supuestos

La Fase 3 saca el sistema hacia afuera: WhatsApp resuelto solo con n8n, un portal para familias y algunas integraciones menores. No agrega lógica de negocio nueva; usa la de las fases anteriores.

| Módulo | Qué resuelve |
| --- | --- |
| M8 Mensajería WhatsApp con n8n | Recordatorios, confirmaciones, avisos a familias, profesionales y DAI, y envío de comprobantes |
| M9 Portal de familias | Turnos, asistencia, informes habilitados, saldo y documentos del paciente, desde el celular |
| M10 Integraciones menores | Correo transaccional, enlace de videollamada para sesiones virtuales, calendario de profesionales, link de pago |

**Supuestos**

- CIEP tiene o tramita un número de WhatsApp Business propio, verificado en Meta, y acepta el costo por mensaje de plantilla que cobra Meta.
- n8n corre autoalojado en el mismo VPS de Hostinger, en su propio contenedor, administrado por VM Software Solutions.
- Las familias usan el portal desde el celular; no hay app nativa (igual que AD-D06 de la Fase 2).
- Qué información clínica puede ver una familia lo define CIEP con su asesor legal (P7 de la Fase 2).

**Fuera de alcance**

- Botmaker y cualquier otra plataforma de bots: toda la mensajería pasa por n8n.
- Un asistente con IA que responda consultas clínicas; las respuestas libres se derivan a recepción.
- Portal propio para instituciones educativas: se evalúa después de usar el de familias.
- App móvil nativa.

## 3. Fase 3: WhatsApp con n8n

El sistema decide qué avisar y a quién; n8n solo entrega y trae respuestas. n8n nunca toca la base de datos: habla con el sistema por una API con token propio, y con WhatsApp por la API oficial de Meta (WhatsApp Business Cloud API).

&#91;embedded content: arquitectura de mensajería con n8n · 5 componentes\]

La base de datos solo la toca el sistema; n8n entra y sale por la API y los webhooks.

### 3.1 Cómo viaja un mensaje

1. Un hecho del sistema (turno creado, turno a 24 horas, ausencia, liquidación lista) crea una notificación en la tabla de salida, dentro de la misma transacción.
2. El servicio de notificaciones de la Fase 1 la envía a un webhook de n8n, firmado, con reintentos.
3. Un flujo de n8n por tipo de aviso arma la plantilla aprobada por Meta y la envía.
4. Meta informa entregado, leído o fallido a un webhook de n8n, que lo reporta al sistema.
5. Si la persona responde con un botón (confirmo, cancelo), n8n llama a la API del sistema, que valida y aplica el cambio con las reglas de siempre.

### 3.2 Decisiones

| ID | Decisión | Motivo |
| --- | --- | --- |
| AD-I01 | Toda la mensajería por n8n autoalojado; sin Botmaker | Pedido de CIEP; un solo motor, sin costo por plataforma de bots |
| AD-I02 | El sistema es la fuente de verdad; n8n no guarda estado de negocio | Si n8n se cae o se reemplaza, no se pierde nada |
| AD-I03 | Patrón de bandeja de salida (outbox) con reintentos e idempotencia | Ningún aviso se pierde ni se envía dos veces |
| AD-I04 | Webhooks firmados con HMAC en ambos sentidos y token de servicio con permisos mínimos | n8n solo puede hacer lo que su rol permite |
| AD-I05 | Plantillas versionadas en el sistema y mapeadas a las aprobadas en Meta | Cambiar un texto no exige tocar flujos |
| AD-I06 | Los mensajes no llevan datos clínicos: solo día, hora, lugar o enlace | WhatsApp es un canal de terceros (sección 13) |
| AD-I07 | Respuestas libres se derivan a una bandeja de recepción en el sistema | Nada queda sin respuesta y nada se interpreta automáticamente |
| AD-I08 | Flujos de n8n exportados y versionados en el repositorio | Se pueden revisar, restaurar y desplegar como el resto del código |

### 3.3 Catálogo inicial de avisos

| Aviso | Destinatario | Respuesta esperada |
| --- | --- | --- |
| Recordatorio de turno 24 horas antes | Paciente o familia | Confirmo o cancelo |
| Turno reprogramado o cancelado por CIEP | Paciente o familia | Ninguna |
| Ausencia registrada sin aviso | Familia | Contactar a recepción |
| Enlace de sesión virtual | Paciente o familia | Ninguna |
| Cambio de cronograma o suplencia | DAI | Recibí |
| Acompañamiento sin registrar a las 24 horas | DAI | Ninguna |
| CUD o autorización próximos a vencer (se activa con la Fase 4) | Familia | Subir documento en el portal |
| Recibo o factura emitidos (se activa con la Fase 4) | Responsable de pago | Ninguna |
| Liquidación lista para revisar (se activa con la Fase 4) | Profesional | Ninguna |

### 3.4 Plantillas, ventana de 24 horas y costo

Todo aviso que inicia CIEP sale como plantilla aprobada por Meta; un texto libre solo se puede mandar dentro de las 24 horas siguientes al último mensaje de la persona. Meta cobra por mensaje entregado y, desde el 1 de octubre de 2026, también cobra las respuestas libres y las plantillas de utilidad enviadas dentro de esa ventana ([precios de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)).

Por eso el diseño cuida la cantidad de mensajes:

- Todas las plantillas son de categoría utilidad o autenticación; ninguna de marketing.
- El segundo recordatorio solo sale si no hubo respuesta (RF-I18), y el profesional recibe un resumen diario en lugar de un aviso por turno (RF-I20).
- La respuesta a un botón confirma con una sola línea; no se encadenan mensajes.
- El reporte mensual estima el costo con la tarifa vigente de Meta para Argentina (RF-I17).

| Plantilla | Categoría | Variables | Botones |
| --- | --- | --- | --- |
| recordatorio\_turno | Utilidad | nombre de pila, día, hora, profesional, sede o virtual | Confirmo · Cancelo |
| turno\_modificado | Utilidad | día y hora nuevos | Ninguno |
| ausencia\_registrada | Utilidad | día y hora del turno | Hablar con recepción |
| enlace\_sesion\_virtual | Utilidad | día, hora y enlace | Ninguno |
| cambio\_cronograma\_dai | Utilidad | iniciales del paciente, institución, días | Recibí |
| resumen\_diario | Utilidad | cantidad de turnos o acompañamientos y primer horario | Ver agenda |
| codigo\_acceso | Autenticación | código de un solo uso | Copiar código |

Los mensajes usan solo el nombre de pila y nunca el apellido completo, el diagnóstico o la especialidad (RN-I03).

### 3.5 Flujos de n8n

Son cinco flujos, todos sin estado propio. Lo que hay que recordar (cuándo avisar, a quién, si ya se avisó) lo calcula y guarda el sistema con su propio programador de tareas.

| Flujo | Disparador | Qué hace |
| --- | --- | --- |
| wa-enviar | Webhook del sistema | Valida la firma, arma la plantilla con sus variables, la envía a Meta y devuelve el id del mensaje |
| wa-estados | Webhook de Meta (estados) | Valida la firma de Meta y reporta entregado, leído o fallido a la API del sistema |
| wa-entrantes | Webhook de Meta (mensajes) | Un botón va a la API del sistema (confirmo, cancelo, recibí); la palabra BAJA da de baja; cualquier otro texto va a la bandeja de recepción |
| correo-enviar | Webhook del sistema | Envía el respaldo por correo cuando WhatsApp falla o no hay consentimiento (RF-I07) |
| wa-errores | Error Trigger de n8n | Registra el fallo y lo informa al sistema, que decide reintentar o pasar al respaldo |

El sistema chequea cada pocos minutos que n8n responda y muestra el resultado en el panel de salud (RF-I08).

### 3.6 Confirmación de un turno

Es el aviso de más valor: reduce ausencias y libera horarios a tiempo para la lista de espera.

&#91;embedded content: confirmación de un turno por WhatsApp · 3 resultados\]

Ningún turno queda en el aire: lo que no se confirma por WhatsApp pasa a la lista de recepción.

- Confirmar o cancelar por WhatsApp sigue las mismas reglas de plazo y motivo que en el sistema (RN-I04); fuera de plazo, el botón deriva a recepción.
- El turno suma un dato de confirmación (pendiente, confirmado, cancelado por el paciente) sin cambiar sus estados de la Fase 1.
- Un turno sin respuesta queda marcado "sin confirmar" en la agenda de recepción para llamar.

### 3.7 Estados de un aviso

Cada aviso tiene un estado visible en el sistema, así recepción sabe si la familia lo recibió antes de llamar.

&#91;embedded content: estados de un aviso · 7 estados\]

Entregado es el estado que importa para el control: indica que el aviso llegó al celular.

- Un aviso fuera del horario permitido no se descarta: se reprograma para la primera hora habilitada (RN-I02).
- Un fallo se reintenta hasta tres veces con espera creciente; después pasa al respaldo por correo o a la bandeja de recepción.

## 4. Fase 3: portal de familias

El portal de familias es una tercera entrada al mismo sistema, pensada para el celular, con acceso solo a los pacientes de los que la persona es responsable. Muestra lo administrativo por defecto; lo clínico solo si CIEP lo habilita para ese paciente.

| Función | Qué ve o hace la familia | Disponibilidad |
| --- | --- | --- |
| Agenda | Próximos turnos y acompañamientos; confirmar o cancelar dentro del plazo | Fase 3 |
| Asistencia | Sesiones realizadas y ausencias del mes | Fase 3 |
| Documentos | Subir CUD, autorizaciones y prescripciones | Fase 3; el control de vencimientos llega con la Fase 4 |
| Mensajes | Mensajes administrativos con recepción, no clínicos | Fase 3 |
| Datos de contacto | Actualizar teléfono, correo y consentimiento de WhatsApp | Fase 3 |
| Informes | Descargar informes aprobados y marcados para la familia (RN-D13 de la Fase 2) | Deshabilitado hasta decisión de CIEP |
| Pagos | Saldo, comprobantes y link de pago | Fase 4 |

**Acceso**

- Alta por invitación de recepción, con validación del teléfono o correo del responsable ya registrado en la ficha.
- Ingreso con código de un solo uso por WhatsApp o correo (enviado por n8n), sin contraseñas que olvidar.
- Un responsable puede tener varios pacientes; un paciente, varios responsables con permisos distintos.
- Un paciente adulto con capacidad plena decide quién accede; para menores, los responsables legales registrados.

## 5. Fase 3: requisitos, reglas y modelo de datos

**Requisitos funcionales**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-I01 | Envío de avisos por WhatsApp desde n8n con plantillas aprobadas, según el catálogo de la sección 3.3 | A |
| RF-I02 | Seguimiento del estado de cada mensaje: en cola, enviado, entregado, leído, fallido | A |
| RF-I03 | Confirmación y cancelación de turnos con botones de respuesta, aplicadas por la API del sistema | A |
| RF-I04 | Bandeja de recepción para respuestas libres, con asignación y cierre | A |
| RF-I05 | Registro del consentimiento de cada contacto para recibir WhatsApp, y baja con una palabra clave | A |
| RF-I06 | Configuración por tipo de aviso: activo, anticipación, horario permitido, canal alternativo | A |
| RF-I07 | Respaldo por correo cuando WhatsApp falla o el contacto no lo aceptó | B |
| RF-I08 | Panel de salud de la integración: mensajes fallidos, cola pendiente, último contacto con n8n | A |
| RF-I09 | Portal de familias con las funciones de la sección 4 | A |
| RF-I10 | Ingreso al portal con código de un solo uso | A |
| RF-I11 | Gestión de responsables y permisos por paciente | A |
| RF-I12 | Carga de documentos desde el portal, que entran a revisión de Recepción | A |
| RF-I13 | Enlace de videollamada generado para cada sesión virtual | B |
| RF-I14 | Calendario personal del profesional exportable (iCal), sin datos del paciente | B |
| RF-I16 | Plantillas editables con vista previa y envío de prueba a un número interno antes de activarlas | A |
| RF-I17 | Reporte mensual de avisos: enviados, entregados, leídos, confirmados, cancelados y costo estimado | A |
| RF-I18 | Recordatorio en dos tiempos configurables (por ejemplo, 48 y 3 horas antes); el segundo solo sale si no hubo respuesta | B |
| RF-I19 | Al cancelarse un turno, ofrecer el horario libre a pacientes de la lista de espera, con confirmación de Coordinación | B |
| RF-I20 | Resumen diario de agenda al profesional y al DAI en un solo mensaje, en lugar de un aviso por turno | B |
| RF-I21 | Aviso interno a Coordinación por alertas de abandono y acompañamientos sin cubrir | B |
| RF-I22 | Cada destinatario elige qué tipos de aviso recibe, salvo los cambios de último momento | B |

El link de pago, antes RF-I15, pasa a la Fase 4 como RF-F39 porque depende de la cuenta corriente.

**Reglas de negocio**

| ID | Regla |
| --- | --- |
| RN-I01 | No se envía WhatsApp a un contacto sin consentimiento registrado; la baja se respeta de inmediato |
| RN-I02 | Los avisos no se envían fuera del horario configurado (por defecto, 8 a 21 horas), salvo cambios del mismo día |
| RN-I03 | Ningún mensaje incluye diagnóstico, evolución ni contenido de informes |
| RN-I04 | Una confirmación o cancelación por WhatsApp sigue las mismas reglas que en el sistema: plazo, motivo y auditoría |
| RN-I05 | Un mismo hecho genera un solo aviso por destinatario, aunque se reintente |
| RN-I06 | La familia solo ve pacientes de los que es responsable vigente; quitar un responsable corta el acceso al instante |
| RN-I07 | Un documento subido por la familia no reemplaza al vigente hasta que Recepción lo valida |
| RN-I08 | Los informes solo llegan al portal si están aprobados y marcados para la familia |

**Entidades nuevas**

| Entidad | Campos principales | Relación |
| --- | --- | --- |
| contacto\_mensajeria | persona, teléfono, consentimiento, fecha, baja | uno por persona y teléfono |
| plantilla\_mensaje | tipo de aviso, versión, nombre en Meta, idioma, variables, estado | AD-I05 |
| notificacion\_salida | tipo, destinatario, datos, estado, intentos, clave de idempotencia | outbox de AD-I03; amplía la notificación de la Fase 1 |
| mensaje\_whatsapp | notificación, id de Meta, estado, fechas de entrega y lectura, error | trazabilidad por mensaje |
| mensaje\_entrante | teléfono, contenido, botón, notificación de origen, estado de bandeja | RF-I04 |
| responsable\_paciente | persona, paciente, vínculo, permisos, desde, hasta | RN-I06 |
| usuario\_familia y codigo\_acceso | persona, último ingreso; código cifrado, vencimiento, intentos | RF-I10 |
| documento\_familia | paciente, tipo, archivo, estado de revisión | RN-I07 |

**Cambios sobre la Fase 1:** el turno suma el dato de confirmación; la notificación admite destinatarios que no son usuarios del sistema (familias); el portal suma el código FAMILIAS.

**Requisitos no funcionales**

| ID | Requisito |
| --- | --- |
| RNF-I01 | Un aviso de recordatorio sale dentro de los 5 minutos de su hora programada |
| RNF-I02 | Una respuesta con botón se refleja en la agenda en menos de 1 minuto |
| RNF-I03 | Si n8n o Meta no están disponibles, los avisos esperan en la bandeja de salida y salen al recuperarse, sin duplicarse |
| RNF-I04 | Los flujos de n8n se despliegan desde el repositorio, con entornos de prueba y producción y números distintos |
| RNF-I05 | n8n se actualiza al menos una vez por mes y sus credenciales se rotan cada 6 meses |
| RNF-I06 | El portal de familias carga en menos de 3 segundos en un celular con 4G |

**Casos de uso**

| ID | Caso de uso | Actor principal |
| --- | --- | --- |
| CU-I01 | Configurar un tipo de aviso y su plantilla | Administrador |
| CU-I02 | Registrar el consentimiento de un contacto | Recepción |
| CU-I03 | Confirmar o cancelar un turno por WhatsApp | Familia o paciente |
| CU-I04 | Atender la bandeja de respuestas libres | Recepción |
| CU-I05 | Revisar avisos fallidos y reenviar | Recepción |
| CU-I06 | Ofrecer un horario liberado a la lista de espera | Coordinación |
| CU-I07 | Invitar a una familia al portal | Recepción |
| CU-I08 | Ingresar al portal con código | Familia |
| CU-I09 | Subir un documento desde el portal | Familia |

**CU-I03 Confirmar o cancelar un turno por WhatsApp**

- **Actor:** familia o paciente; participa Recepción.
- **Precondición:** el contacto tiene consentimiento y el turno está programado.
- **Flujo principal:**
  1. El sistema genera el recordatorio a la hora configurada y lo deja en la bandeja de salida.
  2. n8n envía la plantilla recordatorio\_turno con los botones Confirmo y Cancelo.
  3. La persona toca un botón; n8n llama a la API del sistema con el turno y la respuesta.
  4. El sistema valida plazo y vigencia, actualiza la confirmación y registra la acción en la auditoría.
  5. n8n responde con una línea de cierre: turno confirmado o cancelado.
- **Alternativas:** fuera de plazo, el sistema rechaza la cancelación y n8n deriva a recepción; sin respuesta, sale el segundo recordatorio y luego queda sin confirmar; si cancela, el horario se ofrece a la lista de espera (CU-I06).
- **Postcondición:** recepción ve en la agenda qué turnos están confirmados, cancelados o sin respuesta.

## 6. Fase 4: alcance y supuestos

La Fase 4 cubre lo que se le cobra a cada financiador y lo que CIEP le paga a cada profesional, partiendo de lo realizado en Centro y DAI. Siete módulos, todos dentro del mismo sistema y visibles para Administración.

| Módulo | Qué resuelve |
| --- | --- |
| M1 Financiadores y aranceles | Obras sociales, prepagas y particular; valor de cada prestación por financiador y por vigencia |
| M2 Coberturas y autorizaciones | Qué cubre cada paciente, con qué autorización, cuántas sesiones y hasta cuándo |
| M3 Cuenta corriente y cobros | Lo que debe y paga cada paciente o familia: aranceles, copagos, recibos |
| M4 Facturación | Facturas electrónicas con CAE de ARCA, lotes mensuales a obras sociales, notas de crédito y débitos |
| M5 Liquidación a profesionales y DAI | Cuánto se le paga a cada uno por período, con detalle de sesiones y acompañamientos |
| M6 Caja y conciliación | Ingresos y egresos registrados, cobros de obras sociales contra lo facturado |
| M7 Reportes financieros | Facturado, cobrado, adeudado, liquidado y rentabilidad por prestación |

**Supuestos**

- Una parte importante de los pacientes se atiende por obra social o prepaga, con prestaciones de discapacidad que exigen [Certificado Único de Discapacidad vigente](https://www.argentina.gob.ar/node/159491) y documentación mensual de asistencia.
- CIEP emite factura electrónica propia. El tipo de comprobante (A, B o C) depende de su condición frente a IVA, a confirmar con su contador.
- Los profesionales independientes le facturan a CIEP; los empleados cobran por recibo de sueldo fuera del sistema.
- La sesión o el acompañamiento realizado es la única fuente de lo que se cobra y se paga: no se factura ni liquida nada que no esté registrado como realizado.

**Fuera de alcance**

- Contabilidad general, balances y liquidación de sueldos: el sistema exporta la información para el estudio contable.
- Conexión directa con los portales de cada obra social: se generan los archivos y planillas que cada una pide.
- Cobro online con tarjeta o link de pago: se incorpora en esta fase como link de pago (RF-F39).

## 7. Fase 4: actores y roles

La Fase 4 suma dos roles y amplía tres. Los datos financieros se separan de los clínicos: quien factura ve prestaciones, fechas y coberturas, nunca evoluciones ni informes.

| Rol | Nuevo o ampliado | Qué puede hacer en la Fase 4 |
| --- | --- | --- |
| Facturación | Nuevo | Carga aranceles, coberturas y autorizaciones; arma lotes; emite facturas y notas; registra cobros y débitos |
| Contador externo | Nuevo, solo lectura | Consulta y exporta facturación, cobros y liquidaciones del período |
| Administrador | Ampliado | Configura financiadores, esquemas de pago y parámetros fiscales; aprueba liquidaciones |
| Recepción | Ampliado | Cobra a particulares en el mostrador y emite el recibo o la factura del día |
| Profesional y Profesional DAI | Ampliado | Ve solo su propia liquidación, la observa y adjunta su factura |
| Dirección | Ampliado | Ve reportes financieros agregados |

La matriz de permisos completa sigue el modelo usuario–portal–rol de la Fase 1 (AD-03), con los recursos nuevos de esta fase.

## 8. Fase 4: requisitos funcionales

38 requisitos en siete módulos. Prioridad: A = imprescindible para salir a producción, B = deseable en la misma fase.

**M1 Financiadores y aranceles**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-F01 | ABM de financiadores: obra social, prepaga, programa estatal o particular, con CUIT, condición frente a IVA y contacto de facturación | A |
| RF-F02 | Catálogo de prestaciones facturables (sesión individual, grupal, evaluación, módulo DAI por hora, etc.) con código propio y código del nomenclador de cada financiador | A |
| RF-F03 | Arancel por prestación y financiador con fecha de vigencia; un cambio crea una vigencia nueva y no altera lo ya facturado | A |
| RF-F04 | Requisitos documentales por financiador: qué debe acompañar la factura (planilla de asistencia firmada, CUD, prescripción, informe) | A |
| RF-F05 | Actualización masiva de aranceles por porcentaje y desde una fecha | B |

**M2 Coberturas y autorizaciones**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-F06 | Cobertura del paciente: financiador, plan, número de afiliado, vigencia y copago | A |
| RF-F07 | Registro del CUD con fecha de vencimiento y archivo adjunto | A |
| RF-F08 | Autorización por prestación: número, sesiones o horas autorizadas por período, vigencia y documento | A |
| RF-F09 | Consumo de la autorización en línea con lo realizado, con saldo visible para Coordinación y Facturación | A |
| RF-F10 | Alertas por CUD, autorización o prescripción próximos a vencer, y por autorización agotada | A |
| RF-F11 | Presupuesto prestacional anual por paciente para presentar a la obra social | B |

**M3 Cuenta corriente y cobros**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-F12 | Cuenta corriente por paciente o responsable de pago, con cargos automáticos desde lo realizado | A |
| RF-F13 | Registro de cobros con medio de pago (efectivo, transferencia, tarjeta, Mercado Pago) e imputación a cargos | A |
| RF-F14 | Emisión de recibo o factura al cobrar, imprimible y enviable por correo o por WhatsApp con la mensajería de la Fase 3 | A |
| RF-F15 | Pagos a cuenta, saldos a favor y planes de pago | B |
| RF-F16 | Bonificaciones y becas con motivo y autorización de Administración | B |
| RF-F39 | Link de pago por saldo, enviable por WhatsApp, con acreditación automática en la cuenta corriente | B |

**M4 Facturación**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-F17 | Emisión de factura electrónica con CAE de ARCA por web service, con QR | A |
| RF-F18 | Armado del lote mensual por financiador: prestaciones realizadas y autorizadas del período, agrupadas por paciente | A |
| RF-F19 | Control previo del lote: faltantes de autorización, CUD vencido, firma de planilla o tope superado, antes de facturar | A |
| RF-F20 | Generación de la planilla de asistencia mensual por paciente desde lo registrado, para firma del responsable | A |
| RF-F21 | Exportación del lote en el formato que pida cada financiador (planilla, PDF o archivo) | A |
| RF-F22 | Notas de crédito y débito electrónicas asociadas a la factura original | A |
| RF-F23 | Registro de débitos y rechazos de la obra social con motivo, y refacturación de lo corregido | A |
| RF-F24 | Contingencia: cola de comprobantes si ARCA no responde, con reintento y aviso | A |

**M5 Liquidación a profesionales y DAI**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-F25 | Esquema de pago por profesional y vigencia: por sesión, por hora, porcentaje de lo cobrado o facturado, monto fijo, o combinación | A |
| RF-F26 | Política de pago por resultado: qué se paga si el paciente falta con o sin aviso, o si la institución suspende | A |
| RF-F27 | Liquidación por período, generada desde lo realizado, con detalle línea por línea | A |
| RF-F28 | Ajustes manuales con motivo (adicionales, descuentos, reintegros de viáticos) | A |
| RF-F29 | Circuito de aprobación, observación por el profesional y cierre | A |
| RF-F30 | Carga de la factura del profesional independiente y control de que el importe coincida | A |
| RF-F31 | Registro del pago con fecha, medio y comprobante | A |
| RF-F32 | Suplencias DAI: el pago va al DAI que efectivamente acompañó, no al titular | A |

**M6 Caja y conciliación**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-F33 | Caja diaria de recepción con apertura, cierre y arqueo | A |
| RF-F34 | Conciliación de cobros de obras sociales contra facturas, con saldo pendiente y antigüedad | A |
| RF-F35 | Registro simple de egresos operativos por categoría | B |

**M7 Reportes financieros**

| ID | Requisito | Prioridad |
| --- | --- | --- |
| RF-F36 | Facturado, cobrado y pendiente por período y financiador | A |
| RF-F37 | Prestaciones realizadas no facturadas y autorizaciones sin usar | A |
| RF-F38 | Margen por prestación y por área (cobrado menos liquidado) y exportación para el contador | B |

## 9. Fase 4: requisitos no funcionales y casos de uso

**Requisitos no funcionales**

| ID | Requisito |
| --- | --- |
| RNF-F01 | Importes en pesos con dos decimales, guardados como numérico exacto (nunca coma flotante) |
| RNF-F02 | Un comprobante emitido no se edita ni se borra; se corrige con nota de crédito o débito |
| RNF-F03 | Una liquidación o un lote cerrado queda inmutable; reabrirlo exige motivo y queda auditado |
| RNF-F04 | Certificado y clave de ARCA guardados cifrados, fuera del repositorio, con homologación y producción separadas |
| RNF-F05 | La emisión de comprobantes es idempotente: un reintento nunca genera dos CAE para la misma operación |
| RNF-F06 | El cierre de lote de un mes con 300 pacientes se genera en menos de un minuto |
| RNF-F07 | Los reportes financieros se calculan desde los movimientos, no desde totales cargados a mano |
| RNF-F08 | Toda operación financiera queda en la auditoría de la Fase 1 con usuario, fecha, antes y después |

**Casos de uso**

| ID | Caso de uso | Actor principal |
| --- | --- | --- |
| CU-F01 | Configurar un financiador con aranceles y requisitos | Administrador |
| CU-F02 | Registrar cobertura, CUD y autorización de un paciente | Facturación |
| CU-F03 | Cobrar una sesión particular en recepción | Recepción |
| CU-F04 | Armar y controlar el lote mensual de una obra social | Facturación |
| CU-F05 | Emitir la factura electrónica del lote | Facturación |
| CU-F06 | Registrar un débito de la obra social y refacturar | Facturación |
| CU-F07 | Conciliar un pago recibido de una obra social | Facturación |
| CU-F08 | Generar y aprobar la liquidación mensual de profesionales | Administrador |
| CU-F09 | Revisar y observar la propia liquidación | Profesional |
| CU-F10 | Cerrar la caja diaria | Recepción |

### 9.1 CU-F04 Armar y controlar el lote mensual

- **Actor:** Facturación.
- **Precondición:** el período terminó y las sesiones y acompañamientos están registrados.
- **Flujo principal:**
  1. Facturación elige financiador y período.
  2. El sistema reúne lo realizado de pacientes con esa cobertura, valorizado con el arancel vigente en la fecha de cada prestación.
  3. El sistema corre los controles de RN-F05 y marca cada línea como apta u observada.
  4. Facturación resuelve o excluye las observadas; las excluidas quedan pendientes para el próximo lote.
  5. Facturación cierra el lote y genera las planillas de asistencia para firma.
- **Alternativas:** si falta una planilla firmada al momento de facturar, esa línea pasa al estado observada.
- **Postcondición:** lote cerrado, inmutable y listo para facturar (CU-F05).

### 9.2 CU-F08 Generar y aprobar la liquidación

- **Actor:** Administrador; participan Profesional y Facturación.
- **Precondición:** cada profesional tiene un esquema de pago vigente.
- **Flujo principal:**
  1. El Administrador genera la liquidación del período.
  2. El sistema calcula cada línea según esquema y política por resultado (RN-F09, RN-F10).
  3. Cada profesional recibe aviso, revisa su detalle y la acepta u observa.
  4. El Administrador resuelve observaciones con ajustes y aprueba.
  5. El profesional independiente adjunta su factura; Administración registra el pago.
- **Alternativas:** si la factura del profesional no coincide con lo aprobado, el pago queda retenido hasta que se corrija.
- **Postcondición:** liquidación pagada y cerrada, con su detalle disponible para el contador.

## 10. Fase 4: reglas de negocio

| ID | Regla |
| --- | --- |
| RN-F01 | Solo se factura y se liquida lo que está registrado como realizado; facturar prestaciones no brindadas es [facturación apócrifa y excluye al prestador](https://www.argentina.gob.ar/node/436483) |
| RN-F02 | Cada prestación se valoriza con el arancel vigente en su fecha, no en la fecha de facturación |
| RN-F03 | Una prestación se factura una sola vez; una vez incluida en un lote cerrado no puede entrar en otro, salvo refacturación de un débito |
| RN-F04 | Si el paciente tiene cobertura, el copago se carga a su cuenta corriente y el resto al lote del financiador |
| RN-F05 | Una línea es apta para el lote si tiene cobertura y autorización vigentes en su fecha, CUD vigente cuando el financiador lo exige, saldo de autorización y planilla firmada |
| RN-F06 | Superar las sesiones autorizadas no bloquea la atención clínica: avisa a Coordinación y la prestación queda como particular o pendiente de ampliación |
| RN-F07 | Un comprobante con CAE solo se anula con una nota de crédito por el mismo importe o parcial |
| RN-F08 | Un débito de obra social registra motivo, importe y líneas afectadas; las líneas corregibles vuelven a quedar disponibles para un lote |
| RN-F09 | El esquema de pago aplicable es el vigente en la fecha de la prestación |
| RN-F10 | La política por resultado define el pago por ausencia con aviso, sin aviso y suspensión; por defecto, solo se paga lo realizado |
| RN-F11 | En un acompañamiento cubierto por suplente, la línea se liquida al suplente registrado en el acompañamiento (RN-D09 de la Fase 2) |
| RN-F12 | Si el esquema es un porcentaje de lo cobrado, la línea se liquida cuando el financiador paga, no cuando se factura |
| RN-F13 | Una liquidación aprobada no cambia; una corrección posterior entra como ajuste en la siguiente |
| RN-F14 | Bonificaciones, becas y ajustes manuales exigen motivo y quedan auditados con el usuario que los autorizó |
| RN-F15 | La caja de recepción se cierra cada día; una diferencia en el arqueo se registra con motivo, no se corrige el movimiento |
| RN-F16 | Facturación no accede a evoluciones, informes ni historial clínico; ve solo prestación, fecha, profesional y cobertura |

## 11. Fase 4: arquitectura y modelo de datos

Lo financiero es un módulo más del monolito, transversal a los dos portales: cobra y liquida tanto lo del Centro como lo del DAI. Para quienes tienen roles financieros aparece una tercera entrada, Administración, junto a CENTRO CIEP y DAI.

### 11.1 Decisiones de arquitectura

| ID | Decisión | Motivo |
| --- | --- | --- |
| AD-F01 | Módulo de finanzas dentro del núcleo, con su propia entrada Administración | Un solo lugar para cobrar y liquidar lo de ambos portales, sin mezclar datos clínicos |
| AD-F02 | Adaptador fiscal aislado para ARCA, detrás de una interfaz propia | Si cambia el web service o se usa un proveedor intermedio, se reemplaza solo el adaptador |
| AD-F03 | Cola de trabajos en PostgreSQL para emisión de comprobantes, con reintentos e idempotencia | ARCA puede no responder; un reintento nunca duplica un CAE (RNF-F05) |
| AD-F04 | Cuenta corriente como libro de movimientos de solo agregado; el saldo se calcula | Trazabilidad completa; nadie edita un saldo |
| AD-F05 | Valorización y liquidación como funciones puras: prestación + fecha + reglas → importe | Se pueden probar con casos fijos y recalcular sin efectos colaterales |
| AD-F06 | Al cerrar un lote o una liquidación se guarda una copia de los valores usados | Un cambio posterior de arancel o esquema no altera lo cerrado |
| AD-F07 | Importes en NUMERIC(14,2) y redondeo solo al total de cada comprobante | Evita diferencias de centavos entre sistema y ARCA |
| AD-F08 | PDFs de factura, recibo, planilla y liquidación generados en el servidor desde plantillas | Formato uniforme y reproducible |

Para consumir ARCA se evalúa en la etapa F0 un cliente propio del web service wsfev1 frente a una librería o proveedor intermedio. ARCA mantiene [la documentación de sus web services de factura electrónica](https://arca.gob.ar/ws/documentacion/ws-factura-electronica.asp), y el régimen tuvo cambios en 2026, por lo que el detalle se valida con el contador antes de construir.

### 11.2 Entidades nuevas

| Área | Entidad | Campos principales | Relaciones |
| --- | --- | --- | --- |
| Financiadores | financiador | tipo, razón social, CUIT, condición IVA, contacto, estado | tiene planes, aranceles y requisitos |
| Financiadores | plan\_financiador | financiador, nombre, copago por defecto | pertenece a un financiador |
| Financiadores | prestacion\_facturable | código, nombre, unidad (sesión u hora), portal | se vincula a tipos de turno y acompañamiento |
| Financiadores | arancel | prestación, financiador, código de nomenclador, importe, desde, hasta | vigencias sin solapamiento |
| Financiadores | requisito\_documental | financiador, tipo de documento, obligatorio | se controla en el lote |
| Coberturas | cobertura\_paciente | paciente, financiador, plan, afiliado, desde, hasta, copago | una vigente por financiador |
| Coberturas | cud | paciente, número, vencimiento, archivo | pertenece al paciente |
| Coberturas | autorizacion | cobertura, prestación, número, cantidad, período, desde, hasta, archivo | se consume con consumo\_autorizacion |
| Coberturas | consumo\_autorizacion | autorización, turno o acompañamiento, cantidad | evita doble consumo |
| Cobros | cuenta\_corriente y movimiento\_cc | titular, tipo, importe, origen, fecha | el saldo es la suma de movimientos |
| Cobros | cobro y imputacion | importe, medio, fecha, caja, comprobante | un cobro se imputa a uno o varios cargos |
| Cobros | caja y arqueo | usuario, apertura, cierre, esperado, contado, diferencia | agrupa cobros del día |
| Facturación | lote\_facturacion y linea\_lote | financiador, período, estado; prestación, paciente, importe, estado de control | una línea por prestación (RN-F03) |
| Facturación | comprobante | tipo, punto de venta, número, CAE, vencimiento CAE, receptor, total, estado | referencia lote o cobro; notas apuntan a su original |
| Facturación | trabajo\_fiscal | comprobante, intento, estado, respuesta, clave de idempotencia | cola de AD-F03 |
| Facturación | debito\_financiador | comprobante, líneas, motivo, importe, estado | puede liberar líneas para refacturar |
| Liquidación | esquema\_pago | profesional, modalidad, valores, política por resultado, desde, hasta | vigencias sin solapamiento |
| Liquidación | liquidacion y linea\_liquidacion | profesional, período, estado; prestación, importe, regla aplicada | detalle trazable |
| Liquidación | ajuste\_liquidacion | liquidación, tipo, importe, motivo, autorizó | RN-F14 |
| Liquidación | factura\_profesional y pago\_profesional | liquidación, comprobante, importe; fecha, medio, constancia | cierre del circuito |

**Cambios sobre las Fases 1 y 2:** el turno y el acompañamiento suman una referencia a la prestación facturable y a la cobertura aplicada; el paciente suma su responsable de pago.

## 12. Fase 4: flujos y estados

Todo parte de una sesión o acompañamiento realizado. Desde ahí se abren dos caminos independientes: lo que se cobra al financiador o a la familia, y lo que se paga al profesional.

### 12.1 De lo realizado al cobro y al pago

&#91;embedded content: de la prestación al cobro y al pago · 3 caminos\]

Los tres caminos usan la misma prestación realizada como origen, así lo facturado y lo liquidado nunca se contradicen.

- La cobertura del paciente decide el camino del cobro: particular va a la cuenta corriente; obra social o prepaga va al lote del mes, y el copago a la cuenta corriente (RN-F04).
- La liquidación no espera al cobro, salvo en esquemas por porcentaje de lo cobrado (RN-F12).

### 12.2 Lote y comprobante

&#91;embedded content: estados del lote y del comprobante · 6 estados\]

Solo un comprobante con CAE tiene validez fiscal; todo lo posterior se corrige con notas.

- Un lote abierto se puede rearmar las veces que haga falta; cerrado queda inmutable (RNF-F03).
- Un comprobante rechazado por ARCA no tiene validez fiscal: se corrige y se reenvía, sin consumir numeración.
- Un débito de la obra social genera una nota de crédito y libera las líneas corregibles para el próximo lote (RN-F08).

### 12.3 Liquidación

&#91;embedded content: estados de la liquidación · 5 estados\]

El pago solo se registra con la liquidación aprobada y, si el profesional es independiente, con su factura.

- Borrador, en revisión por los profesionales, aprobada, facturada por el profesional y pagada.
- Una observación del profesional vuelve la liquidación a borrador para ajustar; una corrección después de aprobada va como ajuste en la siguiente (RN-F13).

## 13. Seguridad, privacidad y cumplimiento

Las Fases 3 y 4 agregan dos superficies de riesgo: datos fiscales y un canal externo (WhatsApp y portal). Las medidas de abajo se suman a las de la Fase 1; el encuadre legal lo valida el asesor de CIEP.

| Tema | Medida |
| --- | --- |
| Separación clínico–financiero | Roles financieros sin acceso a contenido clínico (RN-F16); los reportes financieros no muestran diagnósticos |
| Credenciales fiscales | Certificado de ARCA cifrado, con acceso solo del adaptador fiscal y rotación antes de su vencimiento |
| Integridad fiscal | Comprobantes inmutables, numeración controlada por ARCA y conciliación periódica de lo emitido |
| Prevención de fraude | Doble control para bonificaciones, ajustes de liquidación y reapertura de lotes |
| Canal WhatsApp | Sin datos clínicos (RN-I03), consentimiento explícito y baja inmediata (RN-I01) |
| n8n | Contenedor sin acceso a la base, red interna, token de servicio con permisos mínimos, credenciales de Meta en el gestor de n8n, actualizaciones mensuales |
| Portal de familias | Códigos de un solo uso con vencimiento corto y límite de intentos; sesión corta; cada acceso queda auditado |
| Datos de salud | Tratamiento como datos sensibles según Ley 25.326 y Ley 26.529; consentimiento informado para compartir con familias |
| Retención | Comprobantes y respaldos fiscales conservados por el plazo que indique el contador; datos de mensajería, por un plazo a definir |

## 14. Plan por etapas

La Fase 3 arranca apenas la Fase 1 esté en producción, porque solo depende de turnos y del servicio de notificaciones, y puede avanzar en paralelo con la Fase 2. Los avisos al DAI se activan con la Fase 2 en uso, y los financieros con la Fase 4.

| Etapa | Contenido | Depende de |
| --- | --- | --- |
| I0 | Validación con CIEP: número de WhatsApp, avisos prioritarios, quién responde y consentimientos (preguntas P9 a P11) | Fase 1 en uso |
| I1 | n8n en el VPS, número de WhatsApp Business verificado, plantillas aprobadas, recordatorios y confirmaciones | I0 |
| I2 | Resto del catálogo de avisos, bandeja de recepción, reportes y panel de salud | I1 |
| I3 | Avisos al DAI | I2 y Fase 2 en uso |
| I4 | Portal de familias: acceso, agenda, asistencia, documentos y mensajes | I2 |
| I5 | Informes en el portal (si CIEP lo aprueba), videollamada y calendario | I4 |
| F0 | Validación con CIEP y su contador: financiadores, aranceles, esquemas de pago, régimen fiscal (preguntas P1 a P8) | Fases 1 y 2 en uso |
| F1 | Financiadores, aranceles, coberturas, CUD y autorizaciones | F0 |
| F2 | Cuenta corriente, cobros en recepción y caja diaria | F1 |
| F3 | Adaptador ARCA en homologación, comprobantes y notas | F1 |
| F4 | Lotes mensuales, controles, planillas y débitos | F3 |
| F5 | Esquemas de pago y liquidación a profesionales y DAI | F1 |
| F6 | Conciliación, reportes y exportación contable; avisos financieros por WhatsApp, pagos en el portal y link de pago; paso de ARCA a producción | F2 a F5 e I4 |

## 15. Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Cada obra social pide formatos y documentos distintos | Alto: lotes rechazados y cobro demorado | Requisitos por financiador (RF-F04) y exportación configurable; empezar por las 3 obras sociales con más pacientes |
| Cambios normativos de ARCA durante el desarrollo | Medio | Adaptador aislado (AD-F02) y validación con el contador en F0 y antes de producción |
| Esquemas de pago informales o distintos por profesional | Alto: liquidaciones discutidas | Relevar cada esquema en F0 y correr un mes en paralelo con el método actual |
| Asistencia mal registrada en las Fases 1 y 2 | Alto: se factura o paga de menos o de más | Reportes de prestaciones sin registrar y cierre de asistencia antes del lote |
| Rechazo o suspensión del número de WhatsApp por Meta | Alto: sin recordatorios | Solo plantillas aprobadas, consentimiento, baja simple y respaldo por correo (RF-I07) |
| Costo por mensaje de Meta mayor al previsto | Medio | Configurar qué avisos se envían y medir el costo mensual en el panel |
| n8n caído o desactualizado | Medio | Outbox con reintentos (AD-I03), panel de salud y flujos versionados (AD-I08) |
| Familias que esperan ver todo lo clínico | Medio | Definir con CIEP qué se muestra y comunicarlo al dar el acceso |

## 16. Preguntas abiertas para CIEP

| ID | Pregunta | Para quién | Afecta a |
| --- | --- | --- | --- |
| P1 | ¿Qué condición tiene CIEP frente a IVA y qué tipo de comprobante emite hoy? ¿Con qué sistema factura? | Contador | M4 |
| P2 | ¿Con qué obras sociales y prepagas trabaja, cuántos pacientes tiene cada una y qué nomenclador usan? | Administración | M1, M4 |
| P3 | ¿Qué documentos pide cada obra social para facturar (planilla firmada, CUD, prescripción, informe)? | Facturación | RF-F04 |
| P4 | ¿Qué porcentaje de pacientes es particular y cómo cobran hoy (mostrador, transferencia, mensual)? | Administración | M3 |
| P5 | ¿Cómo se paga a cada profesional y a cada DAI: por sesión, hora, porcentaje o fijo? ¿Son empleados o independientes? | Dirección | M5 |
| P6 | ¿Qué se paga cuando el paciente falta con o sin aviso, o cuando la institución suspende? | Dirección | RN-F10 |
| P7 | ¿La liquidación se paga sobre lo facturado o sobre lo cobrado a la obra social? | Dirección | RN-F12 |
| P8 | ¿Quién controla autorizaciones y CUD hoy, y qué pasa cuando se agota una autorización? | Coordinación | RN-F06 |
| P9 | ¿Tiene CIEP un número de WhatsApp Business? ¿Quién responde los mensajes hoy? | Recepción | M8 |
| P10 | ¿Qué avisos quiere enviar primero y con cuánta anticipación? | Recepción | 3.3 |
| P11 | ¿Qué debe ver una familia en el portal? ¿Incluye informes? | Dirección y asesor legal | M9 |
| P12 | ¿Quiere cobrar con link de pago? ¿Con qué proveedor? | Administración | RF-F39 |

## 17. Fase 5 (posible): ampliaciones futuras

La Fase 5 no está comprometida: reúne lo que quedó fuera de alcance en las Fases 1 a 4 y que CIEP podría pedir más adelante. Cada ítem se analiza y diseña solo si CIEP lo prioriza, y el diseño actual ya deja preparado lo necesario para no rehacer nada.

| Ampliación | Qué resolvería | Qué ya está preparado | Cuándo conviene evaluarla |
| --- | --- | --- | --- |
| Portal de instituciones educativas | Que el colegio vea cronograma, asistencia del DAI e informes habilitados, y se comunique con Coordinación | Instituciones y contactos (Fase 2), envío de informes registrado (RN-D13), acceso por código del portal de familias (Fase 3) | Cuando el portal de familias lleve unos meses en uso y las instituciones pidan acceso |
| Operación con varias sedes | Agendas, consultorios, reportes y permisos por sede | Columna de sede reservada en las tablas principales (AD-10 de la Fase 1) | Si CIEP abre una segunda sede |
| Receta electrónica | Prescripción desde el historial para las especialidades que medican | Historial clínico y profesionales con matrícula (Fase 1) | Si CIEP suma atención psiquiátrica con prescripción |
| App móvil nativa | Notificaciones push, uso sin conexión más robusto para los DAI y acceso más rápido para familias | API única y portales adaptados al celular (AD-D06, Fase 3) | Si la web en el celular no alcanza en el uso real de DAI o familias |
| Firma digital de informes y evolutivas | Validez reforzada de los documentos clínicos que salen de CIEP | Versionado e inmutabilidad de entradas e informes (Fases 1 y 2) | Si el asesor legal o las obras sociales la exigen |
| Asistente con IA para recepción | Responder por WhatsApp consultas administrativas (horarios, turnos, documentos), nunca clínicas | Bandeja de recepción y flujos de n8n (Fase 3) | Cuando la bandeja de respuestas libres tenga volumen alto |
| Tablero de indicadores para Dirección | Ocupación, ausentismo, cobertura DAI y resultado económico en un solo tablero | Reportes de las Fases 1, 2 y 4 calculados desde los movimientos | Después de unos meses con la Fase 4 en uso |

Antes de construir cualquiera de estas ampliaciones se repite el mismo método de las fases anteriores: relevamiento con CIEP, análisis y diseño, y validación antes del desarrollo.
