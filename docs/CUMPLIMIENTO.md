# CUMPLIMIENTO

Este documento lista las **medidas técnicas** del sistema relacionadas con la normativa argentina de referencia. **No afirma que el sistema cumpla la ley.** Lo que necesita validación del asesor legal o del contador de CIEP está marcado con ⚖ (legal) o 🧮 (contable).

Se completa al cerrar cada fase. Estado actual: Fase 1 aprobada (2026-12-15). Las medidas marcadas como implementadas son técnicas y no equivalen a un cumplimiento legal.

## Normas de referencia

| Norma | Tema |
| --- | --- |
| Ley 25.326 | Protección de datos personales |
| Ley 26.529 | Derechos del paciente e historia clínica |
| Ley 26.657 | Salud mental |
| ARCA | Facturación electrónica (desde la Fase 4) |

## Medidas técnicas previstas en la Fase 1

| Tema | Medida prevista | Etapa | Estado | Validación |
| --- | --- | --- | --- | --- |
| Datos sensibles | Clasificación de datos en cuatro niveles; lo clínico solo en la ficha | 2 a 6 | Pendiente | ⚖ |
| Acceso | Permisos por rol, portal y vínculo, validados en el servidor | 2 | **Implementado** (rol, portal y vínculo con el paciente: caseload y equipos que lidera, también en el historial clínico). Roles editables y matriz auditada. El Administrador tiene acceso clínico por decisión del usuario (D-029); cada lectura queda auditada | ⚖ acceso del Administrador a datos de salud (P1) |
| Segundo factor | TOTP obligatorio para Administrador y Dirección, con códigos de respaldo y secreto cifrado | 2 | **Implementado, pero hoy ningún rol lo exige.** Por decisión del usuario el Administrador (D-053, 2026-12-16) y Dirección (D-059, 2026-12-28), que ven y editan todo, también lo clínico (D-029, D-061), ingresan solo con contraseña: son las cuentas más sensibles, protegidas por un solo factor. Se puede volver a exigir desde Roles | ⚖ riesgo aceptado por el usuario |
| Auditoría | Registro de solo agregado de accesos, cambios, exportaciones y accesos de emergencia | 2 | **Implementado** para accesos, cambios de usuarios y roles, segundo factor, denegaciones y emergencias (mecanismo). Desde la Etapa 6 también cada lectura de contenido clínico (antes de responder) y la exportación a PDF. Desde la Etapa 7, la apertura, gestión, consulta y cierre de alertas de asistencia y el cambio de reglas. Sin cadena de hashes (D-022): un superusuario de la base podría quitar el trigger | ⚖ plazo de conservación de los registros |
| Acceso de emergencia | Lectura temporal con motivo obligatorio, auditada y solo agregada | 2, 6, 7 | **Implementado** salvo el aviso al Profesional Líder (Etapa 7): búsqueda con datos mínimos, motivo, vencimiento, solo lectura y sin exportación (D-048) | ⚖ condiciones del acceso excepcional |
| Integridad | Borrado lógico y versionado de lo clínico; sin eliminación física | 3 a 6 | **Implementado**: pacientes, profesionales, vínculos, coberturas y licencias se archivan o finalizan; evolutivas, informes y plan se versionan (versiones de solo agregado, también para el dueño de la base) y se archivan con motivo; la aplicación no tiene DELETE sobre lo clínico | |
| Acceso a datos personales | Abrir la ficha de un paciente queda auditado con usuario, paciente e IP; el alcance "propio" limita al profesional a su caseload | 3 | **Implementado** (el caseload llega en la Etapa 4; mientras tanto el Profesional no ve pacientes) | ⚖ definir si cada apertura de ficha debe auditarse |
| Consentimiento | Registro de consentimientos con fecha, responsable y adjunto | 3, 4 | Implementado en Etapa 4: firmante validado, vigencia, revocación, adjunto privado, lectura auditada; tipos requeridos configurables. Desde D-043 el archivo vive en `adjunto` (categoría Consentimiento) | ⚖ formato, contenido y condiciones de aceptación pendientes |
| Conservación de la historia clínica | El sistema no borra; el plazo mínimo de conservación lo define CIEP | 6 | **Abierto (P6)** | ⚖ |
| Acceso del paciente o su responsable a su historia | Exportación a PDF con auditoría; el procedimiento lo define CIEP | 6 | **Exportación implementada** (PDF auditado como EXPORTACION); el procedimiento sigue **abierto (P6)** | ⚖ |
| Registro de la base de datos | Revisar la inscripción ante la autoridad de aplicación (Ley 25.326) | Cierre | **Abierto** | ⚖ |
| Cifrado | HTTPS en tránsito; adjuntos cifrados en la aplicación; cifrado de disco y de copias | 1, 6, 9 | **Implementado** en lo técnico: HTTPS obligatorio con HSTS (Caddy, Let's Encrypt); lo clínico (entradas, plan, adjuntos, gestiones y mensajes) cifrado en la aplicación con AES-256-GCM y una clave propia; respaldos cifrados con la clave pública de age antes de salir del servidor (D-051). El cifrado del disco del VPS depende del proveedor | ⚖ custodia de claves |
| Minimización | Listados con identificación mínima; sin contenido clínico en logs ni mensajes | Todas | **Parcial**: listados de pacientes con solo nombre y documento; auditoría y logs sin datos personales (con tests). El historial clínico no deja contenido en logs ni en la auditoría (solo ids y nombres de campos, con tests); la búsqueda de emergencia no audita el texto buscado | |
| Sesión | Expira a los 30 minutos de inactividad; cierre remoto | 1 | **Implementado** | |
| Respaldo | Volcado diario, copia fuera del servidor, restauración probada | 9 | **Implementado** (D-051): dos veces por día, cifrado, copia inmutable a un bucket con bloqueo de objetos y credenciales sin permiso de borrar; prueba de restauración automatizada (filas, permisos y triggers) y procedimiento en `docs/DESPLIEGUE.md`. El proveedor del bucket está por elegir | ⚖ transferencia internacional |
| Monitoreo | `/health`, logs estructurados sin datos personales, alerta documentada | 1, 9 | **Implementado**: `/health` sin datos, monitor externo con aviso y monitor del respaldo documentados (`infra/monitoring/README.md`); Caddy sin log de accesos; logs con tope de tamaño | |
| Agenda y turnos | Turnos, cancelaciones y asistencia se conservan (sin DELETE para la aplicación); cada alta y cambio queda auditado sin datos personales en el detalle; observaciones del turno solo administrativas | 5 | **Implementado** | |
| Sesiones virtuales (Google Meet) | El turno guarda solo el enlace (https); el sistema no crea reuniones ni envía datos a Google. Una integración futura con un calendario no debe llevar nombres de pacientes (D-046 #6) | 5 | **Implementado** (enlace manual) | ⚖ uso de un servicio de terceros para sesiones de salud mental |
| Separación de privilegios en la base | La API usa un usuario sin permiso para modificar o borrar la auditoría ni cambiar el esquema | 2 | **Implementado** (D-021) | |
| Datos de prueba | Solo datos ficticios en desarrollo y pruebas | Todas | En curso (seed y tests ficticios) | |

## Fases siguientes

Las medidas de las Fases 2 a 4 (cesión de datos a instituciones, WhatsApp como canal de terceros, portal de familias, facturación electrónica y credenciales de ARCA) se agregan al activar cada fase. Los puntos de ARCA y de comprobantes requieren validación 🧮.

## Etapa 7 · Alertas y notificaciones (2026-12-14, D-049)

- Las gestiones de una alerta (con quién se habló y qué se acordó) pueden contener datos sensibles: se guardan **cifradas en la aplicación** con la clave clínica, son de solo agregado y su consulta queda auditada.
- Las notificaciones en la app no llevan el nombre del paciente ni contenido clínico en el texto guardado: el nombre se agrega al mostrarlas, solo a su destinatario. Así, cuando la Fase 3 sume canales externos (WhatsApp por n8n), lo que salga del sistema no tendrá datos del paciente salvo que se decida lo contrario. ⚖ Validar con el asesor legal qué puede ir en un aviso externo.
- Los logs de la evaluación diaria solo llevan cantidades (pacientes evaluados, alertas abiertas y cerradas).

## Etapa 8 · Equipos, mensajes y avisos (2026-12-14, D-050)

- Los **mensajes** internos pueden mencionar pacientes: se guardan **cifrados en la aplicación** con la clave clínica, son de solo agregado (no se editan ni se borran) y solo los leen quienes participan de la conversación (los integrantes vigentes del equipo o las dos personas de una directa), sin excepción para el Administrador. El envío queda en la auditoría sin el texto.
- Los **avisos** van a muchas personas y se guardan sin cifrar: la pantalla advierte que no se incluyan datos de pacientes. Su publicación y archivo quedan auditados.
- Las notificaciones de mensajes y avisos no llevan el texto ni datos del paciente; las de reasignación tampoco.
- La **jerarquía** nunca agrega permisos que el rol no tiene (RN-20); las lecturas de historial por jerarquía quedan auditadas como lecturas clínicas, marcadas como tales. Las altas, cambios y archivos de equipos y las reasignaciones de pacientes se auditan.
- ⚖ Validar con el asesor legal si la mensajería interna con datos de pacientes requiere un aviso o política de uso para el personal.

## Etapa 9 · Reportes, despliegue y respaldo (2026-12-14, D-051)

- Los **reportes** muestran cifras por profesional, paciente o consultorio dentro del alcance del rol; los movimientos no llevan motivos. Cada **exportación** (CSV o PDF) queda auditada con usuario, fecha, IP, tipo, período y cantidad de filas, sin nombres; el PDF lleva la leyenda "uso interno, contiene datos personales" y las descargas no se guardan en caché. El CSV neutraliza fórmulas.
- **HTTPS** obligatorio (redirección y HSTS de un año), CSP estricta sin `unsafe-eval` ni scripts en línea, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; cookie de sesión `Secure`, `HttpOnly`, `SameSite=Lax`.
- La base no publica puertos; la API usa un usuario sin permiso sobre la auditoría también en producción. Caddy **no guarda log de accesos** (tendría IPs y rutas con ids).
- **Respaldos:** cifrados con una clave pública; la clave privada y la `CLINICAL_ENCRYPTION_KEY` se guardan fuera del servidor y de los respaldos. Un respaldo robado (del servidor o del bucket) no se puede leer. Copia inmutable con bloqueo de objetos contra borrado o ransomware. Restauración probada en un servidor vacío.
- El primer Administrador se crea con un enlace de invitación de un solo uso: no hay contraseñas por defecto.
- Con Coolify (D-052): el HTTPS lo da su proxy; la IP real sigue llegando a la auditoría (probado); la clave privada de respaldo se pega en la terminal sin guardarse. El acceso al panel de Coolify equivale a acceso de Administrador (ve la clave clínica): segundo factor y pocas cuentas.
- Revisión de seguridad (RNF-03, OWASP Top 10) al cierre: sin consultas armadas con texto, sin HTML inyectado, control de acceso en el servidor con alcance en cada reporte, `npm audit` sin vulnerabilidades conocidas (2026-12-14).
- ⚖ Validar con el asesor legal: transferencia internacional de los respaldos cifrados si el bucket está fuera de Argentina (Ley 25.326, art. 12); inscripción de la base de datos; plazo de conservación (P6).
- ⚖ Recomendación: cargar datos reales recién cuando la Fase 1 esté aprobada, el sistema instalado con claves propias (`docs/DESPLIEGUE.md`) y el asesor legal haya revisado los puntos marcados con ⚖.

## Fase 2 · D1 · Directorio DAI e instituciones (2026-12-21, D-055)

- El **domicilio exacto** del DAI solo llega a quien tiene `dai_domicilio.ver` (Líder, Recepción, Administrador, Dirección desde D-060 y cada DAI el suyo). Los otros DAI no lo reciben. Cada consulta del domicilio de otra persona queda auditada (RN-D15).
- La **documentación** del DAI (títulos, seguros, antecedentes) se guarda cifrada en la aplicación, se descarga siempre como archivo (no se abre en el navegador) y cada descarga se audita. El aviso de vencimiento no lleva datos del documento.
- El **certificado de antecedentes** es un dato sensible de la persona que trabaja: solo lo ven quienes gestionan la documentación y el propio DAI. ⚖ Validar con el asesor legal si CIEP puede pedirlo y guardarlo, y por cuánto tiempo.
- Las **instituciones** no guardan datos de pacientes; sus observaciones advierten no anotar información de pacientes. Los contactos son datos laborales de terceros.
- Nada se borra: perfiles, documentos e instituciones se archivan con motivo (RN-D18, permisos de la base).

## Fase 2 · Mapa de DAI e instituciones (2026-12-28, D-060)

- El mapa muestra dónde viven los DAI: solo Dirección y el Administrador (`dai_mapa`), y los DAI aparecen solo si el rol además tiene `dai_domicilio.ver`. Cada consulta queda auditada con la cantidad, sin direcciones ni coordenadas.
- ⚖ **Salida de datos a un tercero:** el texto del domicilio de cada DAI y de cada institución se manda a OpenStreetMap (Nominatim, fuera de Argentina) para obtener las coordenadas, sin nombre ni otro dato. Decisión del usuario. El asesor legal tiene que validar si hace falta informar a los DAI o pedirles consentimiento (Ley 25.326, arts. 11 y 12).
- El navegador de quien abre el mapa descarga las imágenes de `tile.openstreetmap.org`: ese servicio ve su IP, el dominio del sistema y la zona mirada. "Cómo llegar" (Google Maps) se ofrece solo para instituciones.

## Fase 2 · D2 · Solicitudes y asignaciones (2026-12-21, D-056)

- **Mínimo dato y acceso acotado en el tiempo (RN-D14, RN-D10):** el DAI ve solo los pacientes de las asignaciones donde tiene un tramo vigente hoy: nombre, institución y cronograma. Pierde el acceso el día del traspaso o al día siguiente del cierre, y no lo tiene antes de que empiece su tramo. Su historial conserva las fechas, sin el paciente.
- La **necesidad** de la solicitud puede tener datos de salud: se cifra en la aplicación y cada lectura queda auditada como lectura clínica. La búsqueda de pacientes para cargar una solicitud devuelve solo nombre, apellido e institución.
- Los **avisos** al DAI (asignación, reemplazo, cronograma, cierre) no llevan datos del paciente; tampoco el `detalle` de la auditoría ni las advertencias.
- Las **justificaciones** de una asignación con advertencias quedan registradas con quién las cargó (RN-D03).
- Nada se borra: las solicitudes se cancelan, las asignaciones se cierran y los tramos y cronogramas cierran su vigencia (RN-D11, permisos de la base).

## Fase 2 · D3 · Cronograma y acompañamientos (2026-12-24, D-057)

- El **motivo** de un resultado y las **novedades** de la jornada pueden tener datos de salud: se cifran en la aplicación. Leer la ficha de un acompañamiento con el paciente visible se audita como lectura clínica; ver la ficha mínima del paciente en el portal DAI, como consulta de ficha.
- **Mínimo dato (RN-D14, P3):** el DAI ve al paciente mientras tiene un tramo vigente o una suplencia en curso, y solo nombre, edad, institución, cronograma y los vínculos que reciben avisos. En la agenda, una jornada cuyo paciente no se puede ver dice "Reservado".
- Los **avisos** de suplencia, licencia y sin cobertura no llevan datos del paciente; tampoco el `detalle` de la auditoría.
- **Integridad del registro:** el resultado no se edita; las correcciones exigen motivo y quedan en un historial de solo agregado. Nada se borra: las jornadas se cancelan con motivo (permisos de la base).

## Fase 2 · D4 · Uso desde el celular (2026-12-24, D-058)

- **Sin datos de pacientes en el celular (RNF-D03):** las respuestas de la API llevan `Cache-Control: no-store` y no tienen ETag; el service worker guarda solo los archivos de la aplicación y nunca respuestas de la API. La agenda del día vive solo en la memoria de la página.
- **Lo que queda sin señal:** solo el id de la jornada, las horas de llegada y salida y el resultado "realizado", cifrados con AES-GCM en IndexedDB. La clave se genera en el navegador, no se puede exportar y queda atada al usuario. Se borra al enviarse, al salir, al entrar con otro usuario y a las 12 horas. Los motivos y las novedades, que pueden tener datos de salud, exigen conexión.
- **Revalidación en el servidor:** cada registro enviado desde el celular se vuelve a validar (autor, plazo, horas) y se audita marcado como hecho sin conexión.
- **Dispositivo personal:** bloqueo por inactividad también en el navegador (30 minutos), además de la sesión del servidor y el cierre remoto.
- **A validar:** el uso de celulares personales para datos de pacientes conviene que figure en la política interna de CIEP (quién puede usarlo, qué hacer si se pierde: cerrar las sesiones desde Usuarios).
