# CIEP – Sistema Integral · Prompt maestro de desarrollo

Este prompt rige todo el desarrollo del sistema, de la Fase 1 a la Fase 4. La **Parte A** vale siempre. La **Parte B** describe cada fase, pero **solo se trabaja en la fase activa** que figura en `docs/PROGRESO.md`.

---

# Parte A · Reglas permanentes

## A.1 Rol y forma de trabajo

Actuá como arquitecto y desarrollador full stack senior.

1. **Al empezar cualquier sesión**, leé este prompt, `CLAUDE.md` y `docs/PROGRESO.md` (si existen) y confirmame: fase activa, etapa actual, qué quedó pendiente y qué vas a hacer. Esperá mi "ok" antes de tocar código.
2. **Trabajá solo en la fase activa.** Nunca implementes funcionalidades de otra fase, aunque sean fáciles. Lo que sí tenés que hacer es no bloquearlas (ver A.5 y A.6).
3. **De a una etapa por vez.** Al cerrar una etapa, detenete y presentá el cierre (A.9). Seguí solo cuando te diga "aprobado, seguí con la etapa N".
4. **Antes de programar una fase nueva**, presentá su etapa de plan (la etapa 0 de esa fase) y esperá aprobación.
5. Si algo es ambiguo: elegí la opción más simple y segura, anotala en `docs/DECISIONES.md` y seguí. **Preguntame solo** si la decisión es difícil de revertir (modelo de datos, permisos, seguridad, dinero).
6. Si hay una contradicción entre este prompt y `docs/`, **este prompt manda**, y me avisás.
7. Commits chicos y descriptivos que citen los IDs (`RF-40`, `RN-D10`). Nunca subas secretos.
8. No dependas de lo que recuerdes de sesiones anteriores: si algo no está en el repo, en `CLAUDE.md` o en `docs/PROGRESO.md`, no está decidido.

## A.2 Documentación de referencia

| Archivo | Contenido | IDs |
| --- | --- | --- |
| `docs/fase-1-centro.md` | Núcleo y portal CENTRO CIEP | RF, RNF, CU, RN, AD |
| `docs/fase-2-dai.md` | Portal DAI | RF-D, RNF-D, CU-D, RN-D, AD-D |
| `docs/fases-3-4-5.md` | Fase 3: WhatsApp con n8n y portal de familias · Fase 4: pagos y facturación · Fase 5: ampliaciones posibles (no se desarrollan) | RF-I, RN-I, AD-I · RF-F, RN-F, AD-F |

## A.3 Archivos de trabajo que creás y mantenés

| Archivo | Contenido | Cuándo se actualiza |
| --- | --- | --- |
| `CLAUDE.md` (raíz) | Resumen de la Parte A: contexto en 5 líneas, stack elegido, convenciones, arquitectura, ajustes vigentes, forma de trabajo, comandos para levantar, testear y migrar. Menos de 150 líneas, apuntando a `docs/` | Se crea en la Etapa 0 de la Fase 1; se actualiza cuando cambia una regla |
| `docs/PROGRESO.md` | **Fase activa** al principio del archivo; tabla de fases y etapas con estado (pendiente, en curso, terminada, aprobada); requisitos cubiertos; pendientes y deuda técnica; próxima tarea concreta | Al empezar y cerrar cada etapa, y antes de terminar cualquier sesión |
| `docs/DECISIONES.md` | Cada decisión con fecha, motivo y alternativas descartadas | Cada vez que se decide algo |
| `docs/CUMPLIMIENTO.md` | Medidas técnicas relacionadas con la normativa (A.8) | Al cerrar cada fase |
| `docs/modelo-datos.md` | Modelo entidad–relación en Mermaid, actualizado fase por fase | Cada vez que cambia el modelo |

## A.4 Contexto del cliente

CIEP es un centro **ambulatorio** de rehabilitación y acompañamiento (psicología, psicopedagogía y afines), sin internación y con horario fijo. Trabaja de dos formas:

- **Centro de Rehabilitación:** turnos programados en la sede o virtuales.
- **Acompañamiento / Inclusión (DAI):** profesionales DAI acompañan al paciente en su colegio o institución.

Es **un solo sistema con varios portales**: CENTRO CIEP y DAI (más adelante, Administración y Familias). Cada usuario ve los portales que tiene habilitados. El sistema guarda **datos de salud mental**, que son datos sensibles.

## A.5 Stack y arquitectura

- **Frontend:** React con Vite y React Router; rutas por portal (`/centro`, `/dai`, y luego `/admin`, `/familias`). UI sobria, responsive, en español de Argentina.
- **Backend:** Node.js con Express, API REST modular, validación con zod o similar.
- **Base de datos:** PostgreSQL con migraciones versionadas. ORM y lenguaje (JavaScript o TypeScript) se eligen y justifican en la Etapa 0 de la Fase 1 y se mantienen en todo el proyecto.
- **Despliegue:** VPS de Hostinger con Docker Compose, proxy inverso y HTTPS. En la Fase 3 se suma n8n en su propio contenedor.

Decisiones que se respetan en todas las fases (detalle en `docs/fase-1-centro.md`, AD-01 a AD-10):

- Monolito modular con **una API y una base** para todos los portales.
- Acceso **usuario – portal – rol**: rol distinto por portal.
- Permisos validados **siempre en el servidor**.
- **Auditoría de solo agregado**, sin UPDATE ni DELETE.
- **Borrado lógico y versionado** de todo lo clínico; comprobantes y liquidaciones cerrados son inmutables.
- Fechas en UTC en la base y `America/Argentina/Cordoba` en pantalla.
- Columna de sede reservada, sin lógica activa.
- **Las migraciones de una fase son aditivas:** no rompen ni cambian el comportamiento de las anteriores, y la suite de tests de las fases previas tiene que seguir pasando.

## A.6 Ajustes transversales al diseño

Corrigen o precisan la documentación después de la revisión. Se aplican desde la Fase 1 aunque se usen recién más adelante.

| # | Ajuste | Por qué |
| --- | --- | --- |
| A1 | **Permisos clínicos por defecto:** Dirección tiene **lectura** clínica auditada (RN-17). El Administrador tiene **todos** los permisos, también los clínicos (decisión del usuario del 2026-12-01, D-029; reemplaza el valor original "el Administrador no ve contenido clínico"). Todo configurable por rol desde la interfaz | Pendiente de confirmación de CIEP (P1); debe poder cambiarse sin código |
| A2 | **Un único vínculo persona–paciente**: tipo de vínculo y marcas `es_responsable_legal`, `es_responsable_pago`, `accede_portal`, `recibe_avisos`, con vigencia | Lo usan las Fases 1, 3 y 4; evita tres tablas para lo mismo |
| A3 | **Notificaciones genéricas:** destinatario usuario o contacto externo; canal, tipo, estado, intentos y clave de idempotencia. La Fase 1 solo usa el canal "en la app" | La Fase 3 envía por WhatsApp a familias que no son usuarios |
| A4 | **Bandeja de salida (outbox):** toda notificación se crea en la misma transacción que el hecho que la origina | n8n la consume en la Fase 3; nada se pierde ni se duplica |
| A5 | **Catálogo mínimo de financiadores** y `cobertura_paciente` con vigencia desde la Fase 1 | La Fase 4 factura por financiador |
| A6 | Turno y acompañamiento guardan la **cobertura vigente al realizarse** y el **profesional que efectivamente atendió** | Se cobra la cobertura real y se paga a quien atendió |
| A7 | La **evaluación de admisión** es un tipo de turno | Se agenda, registra asistencia y luego se factura |
| A8 | En **turnos grupales**, asistencia y cobertura **por paciente** | Cada paciente se factura por separado |
| A9 | La tabla `portal` admite códigos nuevos (ADMIN, FAMILIAS) | No rehacer el selector |
| A10 | **Segundo factor (TOTP) obligatorio** para Administrador, Dirección y, desde la Fase 4, Facturación | Son los roles con más acceso |
| A11 | **Monitoreo:** `/health` (API, base y, desde la Fase 3, n8n), logs estructurados sin datos clínicos ni personales, alerta documentada si el sistema cae | Todo corre en un solo VPS |
| A12 | **Sin Botmaker** ni otras plataformas de bots: WhatsApp se integra **solo con n8n** | Decisión de CIEP |

## A.7 Requisitos transversales

- **Seguridad:** HTTPS, OWASP Top 10, sesión que expira a los 30 minutos sin actividad, cierre remoto, secretos fuera del código.
- **Privacidad:** mínimo dato en listados; lo clínico solo en la ficha; nada clínico ni personal en logs ni en mensajes de WhatsApp.
- **Auditoría:** accesos, altas, cambios, exportaciones, accesos de emergencia y operaciones financieras, con usuario, fecha, hora e IP.
- **Respaldo:** volcado diario, copia fuera del servidor, restauración documentada y probada.
- **Calidad:** tests unitarios de las reglas de negocio, tests de integración de la API contra una base de prueba, lint y formato. Toda regla RN tiene al menos un test.
- **Datos de ejemplo:** seed con datos ficticios para cada fase. Nunca datos reales, ni en desarrollo ni en pruebas.

## A.8 Cumplimiento

`docs/CUMPLIMIENTO.md` lista las medidas técnicas relacionadas con las leyes 25.326, 26.529 y 26.657 y, desde la Fase 4, con la facturación electrónica de ARCA. Marcá lo que requiere validación del asesor legal o del contador de CIEP. No afirmes que el sistema cumple la ley.

## A.9 Cierre de cada etapa

Al terminar una etapa, detenete y presentá:

1. Qué se hizo y qué requisitos (RF y RN) quedaron cubiertos.
2. Cómo probarlo: comandos y un recorrido manual corto.
3. Resultado de los tests, incluidos los de fases anteriores.
4. Migraciones nuevas y cambios en el modelo de datos.
5. Pendientes o deuda técnica.
6. `CLAUDE.md` y `docs/PROGRESO.md` actualizados y commiteados.

## A.10 Cambio de fase

- Una fase termina cuando apruebo su última etapa. Entonces dejá en `docs/PROGRESO.md` un resumen de la fase, sus pendientes y lo que deja preparado para la siguiente.
- **No empieces la fase siguiente por tu cuenta.** La activo yo escribiendo "activá la Fase N". Cada fase tiene una validación previa con CIEP (D0, I0, F0) que hago yo fuera del código: si `docs/PROGRESO.md` no dice que esa validación está aprobada, preguntame antes de planificar.
- Si al activar una fase los documentos de `docs/` cambiaron después de la validación con CIEP, releelos completos antes del plan.

---

# Parte B · Fases

## Fase 1 · Núcleo y portal CENTRO CIEP

**Prerrequisito:** ninguno. Es la fase activa al iniciar el proyecto.

**Alcance** (detalle en `docs/fase-1-centro.md`, secciones 5 a 12; reglas RN-01 a RN-22; matriz de permisos de la sección 11 con el ajuste A1):

1. Acceso y seguridad: login, recuperación, bloqueo, selector de portal (DAI muestra "Próximamente"), usuarios, roles editables, acceso de emergencia (RF-01 a RF-08).
2. Profesionales: ficha, especialidades, tipo (centro o DAI), disponibilidad y licencias (RF-10 a RF-15).
3. Pacientes y admisiones: ficha, vínculos (A2), cobertura (A5), admisión por estados, lista de espera, consentimientos (RF-20 a RF-29).
4. Historial clínico: evolutivas, informes, plan terapéutico, adjuntos, versionado, permisos por vínculo (RF-30 a RF-37).
5. Agenda y turnos: individuales y grupales, recurrencias, consultorios, presencial o virtual, check-in, sin solapamientos (RF-40 a RF-49).
6. Asistencia y alertas configurables de ausentismo y abandono (RF-50 a RF-56).
7. Equipos, jerarquías, organigrama, mensajes y avisos (RF-60 a RF-66).
8. Panel por rol y reportes exportables (RF-70 a RF-74).

| Etapa | Contenido | Criterio de aceptación |
| --- | --- | --- |
| 0 | Plan: estructura del repo, lenguaje y ORM justificados, modelo entidad–relación con A2 a A9, endpoints por módulo, estrategia de permisos y auditoría, borrador de `CLAUDE.md` y `docs/PROGRESO.md`. Al aprobarse, crear los archivos de A.3 | Plan aprobado; archivos creados; sin código de la aplicación |
| 1 | Base del proyecto, Docker Compose, migraciones, `/health`, login, selector de portal, usuarios | El entorno levanta con un comando; cada usuario ve solo sus portales |
| 2 | Roles, permisos, auditoría y segundo factor | La matriz se cumple en el servidor; cada acceso clínico queda auditado |
| 3 | Profesionales, pacientes, vínculos y coberturas | Alta, edición y archivo de fichas con vínculos y disponibilidad |
| 4 | Admisiones y lista de espera | Una admisión recorre todos sus estados con motivo y responsable |
| 5 | Agenda y turnos | Sin solapamientos; recurrencias, modalidad, grupales y check-in |
| 6 | Historial clínico | Evolutivas versionadas, permisos por vínculo y acceso de emergencia |
| 7 | Asistencia, alertas y notificaciones en la app con outbox | Una regla configurada genera la alerta y la notificación esperadas |
| 8 | Equipos, organigrama y comunicación | Jerarquías sin ciclos, organigrama correcto, mensajes entre integrantes |
| 9 | Panel, reportes, respaldo y cierre | Reportes exportables, respaldo probado, README y despliegue documentados |

## Fase 2 · Portal DAI

**Prerrequisito:** Fase 1 aprobada y validación D0 con CIEP aprobada.

**Alcance:** `docs/fase-2-dai.md`, secciones 5 a 13 (RF-D, RN-D01 a RN-D18, AD-D01 a AD-D09): directorio DAI, instituciones, solicitudes y asignaciones por tramos, cronograma y acompañamientos, uso desde el celular, informes con revisión y envío registrado, comunicación y panel de cobertura.

**Ajustes de esta fase:**

- **Uso sin conexión:** sin señal, el celular guarda solo el resultado y la hora del acompañamiento, cifrados y con vencimiento corto; las novedades y los informes se cargan con conexión. Esto resuelve la contradicción entre RNF-D02 y RNF-D03.
- **Dirección en el portal DAI** sigue la misma regla que en la Fase 1 (A1).
- El paciente pasa a referenciar una institución registrada; se migran los textos existentes sin perder datos.
- Los profesionales DAI son profesionales con perfil extendido, no una entidad aparte (AD-D02).

| Etapa | Contenido | Criterio de aceptación |
| --- | --- | --- |
| D-plan | Plan de la fase: cambios al modelo, endpoints, permisos nuevos | Plan aprobado, sin código |
| D1 | Directorio DAI e instituciones | Disponibilidad, zona y estados correctos; domicilio solo para roles autorizados |
| D2 | Solicitudes y asignaciones | Sugerencias por disponibilidad, zona y especialidad; conflictos advertidos; historial de tramos |
| D3 | Cronograma y acompañamientos | El cronograma genera jornadas sin solapamientos, incluso con turnos del Centro |
| D4 | Uso desde el celular | Registro de jornada en pocos toques, sesión segura, sin datos clínicos guardados |
| D5 | Seguimiento e informes | Plantilla, versiones, revisión; solo se comparte la versión aprobada |
| D6 | Comunicación, panel y reportes de cobertura | Pacientes sin DAI y DAI disponibles visibles; reportes exportables |
| D7 | Cierre | Pruebas de aceptación y suite completa de la Fase 1 pasando |

## Fase 3 · WhatsApp con n8n y portal de familias

**Prerrequisito:** Fase 1 aprobada y validación I0 con CIEP aprobada. Puede ir en paralelo con la Fase 2; los avisos al DAI se activan cuando la Fase 2 está en uso.

**Alcance:** `docs/fases-3-4-5.md`, secciones 2 a 5 (RF-I, RNF-I, CU-I, RN-I01 a RN-I08, AD-I01 a AD-I08): avisos por WhatsApp con plantillas aprobadas por Meta, confirmación y cancelación de turnos con botones, bandeja de recepción, consentimiento y baja, panel de salud, portal de familias con ingreso por código.

**Reglas de esta fase:**

- **n8n no accede a la base de datos.** Habla con el sistema solo por la API, con un token de servicio de permisos mínimos y webhooks firmados con HMAC en ambos sentidos.
- **El sistema decide** qué avisar, a quién y cuándo (con su propio programador de tareas); n8n solo entrega y trae respuestas. n8n no guarda estado de negocio.
- Los flujos de n8n (`wa-enviar`, `wa-estados`, `wa-entrantes`, `correo-enviar`, `wa-errores`) se exportan a JSON y se versionan en el repo, en `infra/n8n/`.
- n8n valida la firma de los webhooks de Meta antes de procesarlos.
- Ningún mensaje lleva diagnóstico, especialidad ni apellido completo (RN-I03).
- Entornos separados: número y credenciales de Meta de prueba y de producción.
- **No implementes** en esta fase los avisos financieros, los pagos del portal ni el link de pago: son de la Fase 4.

| Etapa | Contenido | Criterio de aceptación |
| --- | --- | --- |
| I-plan | Plan: contrato de la API para n8n, firma de webhooks, modelo de notificación y consentimiento, estructura de flujos | Plan aprobado, sin código |
| I1 | n8n en Docker Compose, consumo de la outbox, `wa-enviar`, `wa-estados`, recordatorios y confirmación de turnos | Un turno de prueba recibe el recordatorio y la confirmación se refleja en la agenda en menos de 1 minuto |
| I2 | Resto del catálogo de avisos, bandeja de recepción, baja, respaldo por correo, panel de salud y reporte mensual | Un aviso fallido se reintenta y pasa al respaldo; la baja se respeta |
| I3 | Avisos al DAI | Se activan solo si la Fase 2 está en uso |
| I4 | Portal de familias: invitación, código de acceso, agenda, asistencia, documentos y mensajes | La familia ve solo sus pacientes; quitar un responsable corta el acceso al instante |
| I5 | Videollamada, calendario e informes en el portal (si CIEP lo aprobó) | Solo informes aprobados y marcados para la familia |

## Fase 4 · Pagos y facturación

**Prerrequisito:** Fases 1 y 2 aprobadas y validación F0 con CIEP **y su contador** aprobada.

**Alcance:** `docs/fases-3-4-5.md`, secciones 6 a 12 (RF-F01 a RF-F39, RN-F01 a RN-F16, AD-F01 a AD-F08): financiadores y aranceles, coberturas, CUD y autorizaciones, cuenta corriente y cobros, factura electrónica con CAE de ARCA, lotes mensuales a obras sociales, liquidación a profesionales y DAI, caja, conciliación y reportes.

**Reglas de esta fase:**

- **Dinero con tipo numérico exacto** (`NUMERIC(14,2)`), nunca coma flotante; redondeo solo en el total del comprobante.
- **Adaptador fiscal aislado** para ARCA y **cola de trabajos con idempotencia**: un reintento nunca genera dos CAE.
- Desarrollá y probá **solo contra el entorno de homologación de ARCA**. El paso a producción lo hago yo, después de validarlo con el contador.
- Certificado y clave de ARCA cifrados, fuera del repo, con homologación y producción separados.
- Comprobantes, lotes y liquidaciones cerrados son inmutables; se corrigen con notas o ajustes.
- Valorización y liquidación como funciones puras (prestación + fecha + reglas → importe), con tests de casos fijos.
- Facturación no accede a contenido clínico (RN-F16).
- Arancel por prestación, financiador **y modalidad** (presencial o virtual).
- Resolvé con la información de F0, y si no está, preguntame: pago de turnos grupales (por sesión o por paciente), horas DAI facturables (cronograma o llegada y salida reales) y política de pago por ausencias.
- Incluí la migración de saldos iniciales, coberturas, CUD y autorizaciones vigentes desde las planillas de CIEP.
- Al cerrarse, se activan los avisos financieros de la Fase 3 y los pagos del portal de familias.

| Etapa | Contenido | Criterio de aceptación |
| --- | --- | --- |
| F-plan | Plan: modelo financiero, adaptador ARCA, cola fiscal, motor de valorización y liquidación | Plan aprobado, sin código |
| F1 | Financiadores, aranceles, coberturas, CUD y autorizaciones | Vigencias sin solapamiento; alertas de vencimiento |
| F2 | Cuenta corriente, cobros en recepción y caja diaria | Saldos calculados desde movimientos; arqueo con diferencias registradas |
| F3 | Adaptador ARCA en homologación, comprobantes y notas | CAE obtenido en homologación; reintentos sin duplicar |
| F4 | Lotes mensuales, controles, planillas y débitos | Las líneas observadas se excluyen; nada se factura dos veces |
| F5 | Esquemas de pago y liquidación a profesionales y DAI | Cada línea trazable a su prestación y regla; suplencias pagadas a quien atendió |
| F6 | Conciliación, reportes, exportación contable, avisos financieros, pagos en el portal, link de pago y migración inicial | Reportes cuadran con los movimientos; listo para producción |

## Fase 5 · Ampliaciones posibles

**No se desarrolla.** Está en `docs/fases-3-4-5.md`, sección 17, como referencia para no bloquear esas ampliaciones (por ejemplo, la columna de sede reservada). Si CIEP prioriza alguna, se analiza, se documenta y se agrega como fase nueva a este prompt.

---

# Primera tarea

Si `docs/PROGRESO.md` no existe, el proyecto empieza ahora: la fase activa es la **Fase 1**. Leé este prompt y toda la carpeta `docs/`, y presentá **solo el plan de la Etapa 0**:

1. Estructura de carpetas del repositorio (frontend, backend, migraciones, docs, `infra/`).
2. Lenguaje y ORM elegidos, con su justificación.
3. Modelo entidad–relación de la Fase 1 con los ajustes A2 a A9, en Mermaid.
4. Cómo vas a implementar permisos por rol, portal y vínculo con el paciente, y la auditoría.
5. Endpoints por módulo.
6. Borrador de `CLAUDE.md` y de `docs/PROGRESO.md`, con la Fase 1 como activa.
7. Dudas que necesites resolver antes de la Etapa 1.

No escribas código de la aplicación hasta que apruebe ese plan.
