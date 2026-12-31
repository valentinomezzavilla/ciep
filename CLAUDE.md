# CIEP – Sistema Integral

Centro ambulatorio de rehabilitación y acompañamiento (psicología, psicopedagogía y afines), sin internación.
Dos formas de trabajo: **Centro** (turnos en sede o virtuales) y **DAI** (acompañamiento en la institución del paciente).
Un solo sistema con varios portales (CENTRO CIEP, DAI; luego Administración y Familias). Cada usuario ve los portales que tiene habilitados.
Guarda **datos de salud mental**: son datos sensibles.
Cliente: CIEP. Desarrollo: VM Software Solutions.

Prompt maestro: `docs/PROMPT_CIEP_MAESTRO.md`. **Si este archivo o `docs/` contradicen al prompt, manda el prompt** y se avisa.

## Fase y estado

**Fase 2 · Portal DAI activa desde el 2026-12-21** (D0 aprobada por el usuario). Plan `docs/fase-2-plan.md` (D-054) aprobado el 2026-12-21. Etapa actual: **Mapa (D-060) terminado, esperando aprobación**; seguir con D5 solo con "aprobado, seguí con la etapa D5". D1 aprobada el 2026-12-21, D2 y D3 el 2026-12-24, D4 el 2026-12-28. Mapa: módulo `dai-mapa` (`GET /dai/mapa`, `POST /dai/mapa/ubicar`, `PUT /dai/mapa/:tipo/:id`), solo Dirección y Administrador (`dai_mapa`); direcciones buscadas en OpenStreetMap desde el servidor (`core/geo/geocodificador.ts`) y guardadas en `ubicacion_mapa` con el texto buscado (si cambia el domicilio, el punto no vale); Dirección ve el domicilio de los DAI (cambia RN-D15). D4 (D-058): vista **Hoy** (`GET /dai/hoy`) y registro sin señal de llegada, salida y "realizado" en una cola cifrada del celular (IndexedDB, AES-GCM con clave no exportable, vence a las 12 h, se borra al salir) que se envía por `POST /dai/acompanamientos/sincronizar` (revalida y responde uno por uno, marca `sin_conexion`); toda la API con `no-store`; service worker (`apps/web/public/sw.js`, solo producción) que guarda solo los archivos de la app; bloqueo por inactividad en el navegador. D3 (D-057): módulo `dai-acompanamientos` con `ocupacion_profesional` compartida con los turnos (`EXCLUDE`, triggers, RN-D02), `acompanamiento` generado por la función `generar_acompanamientos` hasta un horizonte que extiende `tareaDiariaDai`, jornadas sin cobertura (licencia o choque), registro de llegada, salida y resultado (motivo cifrado) por quien cubre dentro del plazo (RN-D09), correcciones del Líder con historial, suplentes, novedades cifradas y pacientes del DAI (P3); pantallas Agenda, ficha de la jornada y Pacientes. D2 (D-056): módulo `dai-asignaciones` con `solicitud_acompanamiento` (necesidad cifrada), `asignacion_dai`, `tramo_asignacion` (sin superposición, inmutable) y `cronograma_asignacion` (vigencia); sugerencias, advertencias con justificación (RN-D03), reemplazo por traspaso y cierre; el DAI ve solo pacientes con un tramo suyo vigente hoy (RN-D14). D1 (D-055): portal DAI habilitado, rol `PROFESIONAL_DAI`, módulos `dai-directorio` (directorio con estado calculado, perfil, zonas, disponibilidad compartida con la agenda, documentación cifrada con aviso diario en `tareaDiariaDai`) e `instituciones` (contactos, requisitos, archivo; `paciente.institucion_id`); frontend en `apps/web/src/portals/dai`; seed en `db/seeds/fase2`. Los recursos `dai_*` se validan con el rol del portal DAI (`exigirPermiso(deps, PORTALES.DAI, …)`). En el DAI, "Coordinación" es el **Profesional Líder** (sus equipos) o el Administrador (D-045, D-054). **Fase 1 aprobada el 2026-12-15** (resumen A.10 en `docs/PROGRESO.md`). En paralelo: instalación en producción (`docs/DESPLIEGUE.md`, o con Coolify: `docs/COOLIFY.md` y `docker-compose.coolify.yml`, D-052) y correcciones de la Fase 1. Etapa 9: panel por rol (RF-70) con los endpoints existentes; reportes de asistencia, ocupación y movimientos (RF-71 a RF-74, módulo `reportes`) con CSV y PDF auditados como `EXPORTACION`; producción con `Dockerfile`, `docker-compose.prod.yml` y Caddy (HTTPS, CSP estricta, zod en `jitless`, sin log de accesos); respaldo `pg_dump` cifrado con la clave pública de age y copia inmutable (`infra/backup/`); `npm run db:crear-admin`; guías `docs/DESPLIEGUE.md` e `infra/monitoring/README.md`; criterios en D-051. Etapas 7 y 8 aprobadas el 2026-12-14. Etapa 8: equipos completos (RF-60 a RF-66, RN-19, RN-20) con jerarquía sin ciclos (`integrante_equipo.superior_id`, trigger), acciones del superior por equipo (`accion_equipo`, acotadas por el rol), organigrama, mensajes cifrados por equipo y directos (`conversacion`, `mensaje`) y avisos (`aviso`); criterios en D-050. Etapa 7: asistencia y alertas (RF-50 a RF-56, RN-13, RN-14) con `regla_alerta`, `alerta` (una abierta por paciente y regla, índice único) y `gestion_alerta` (cifrada); evaluación tras cada registro de asistencia y una vez por día (`src/jobs/tareas.ts`, `tarea_diaria`); notificaciones en la app con `notificacion` como outbox (A3/A4), sin datos del paciente en el texto; aviso del acceso de emergencia al Líder (RF-07). Criterios en D-049. Etapa 6 (aprobada el 2026-12-14): historial clínico (RF-30 a RF-37) con versiones de solo agregado y lo clínico cifrado en la aplicación con AES-256-GCM y `CLINICAL_ENCRYPTION_KEY` (`core/crypto/clinico.ts`; `npm run db:cifrar-legado` convierte lo anterior); criterios en D-048; detalle en `docs/PROGRESO.md`. Etapa 5 (aprobada el 2026-12-14): agenda y turnos (RF-40 a RF-49, D-047), módulo **Configuración** y **lugares**. Etapa 4: admisiones, "Adjuntar otros" (D-043), asignaciones y caseload. Roles (D-045): no hay Coordinación; el **Profesional Líder** coordina su equipo (alcance `propio` = sus pacientes y los de los integrantes de los equipos que lidera, `integrante_equipo.es_lider`) y "Administrativo" se muestra como **Recepción**. Respuestas del usuario para las Etapas 7 a 9 en D-046.

La fase activa y la etapa actual están **siempre** en `docs/PROGRESO.md` (primera línea). No dependas de la memoria de sesiones anteriores: si algo no está en el repo, en este archivo o en `PROGRESO.md`, no está decidido.

## Forma de trabajo

1. Al empezar una sesión: leer el prompt maestro, este archivo y `docs/PROGRESO.md`; confirmar fase activa, etapa actual, pendientes y qué se va a hacer; **esperar el "ok"** antes de tocar código.
2. Trabajar **solo en la fase activa**. Nunca implementar funcionalidades de otra fase; sí no bloquearlas (A.5 y A.6 del prompt).
3. **Una etapa por vez.** Al cerrarla, detenerse y presentar el cierre (A.9). Seguir solo con "aprobado, seguí con la etapa N".
4. Una fase nueva empieza por su etapa de plan y espera aprobación. No se activa sola: la activa el usuario con "activá la Fase N" y su validación previa (D0, I0, F0) debe figurar aprobada en `PROGRESO.md`.
5. Ambigüedad: elegir la opción más simple y segura, anotarla en `docs/DECISIONES.md` y seguir. Preguntar **solo** si es difícil de revertir (modelo de datos, permisos, seguridad, dinero).
6. Commits chicos y descriptivos que citen IDs (`RF-40`, `RN-D10`). Nunca subir secretos ni datos reales.

## Documentación (`docs/`)

| Archivo                  | Contenido                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| `PROMPT_CIEP_MAESTRO.md` | Reglas permanentes y fases                                                                      |
| `fase-1-centro.md`       | Fase 1: RF, RNF, CU, RN, AD                                                                     |
| `fase-2-dai.md`          | Fase 2: RF-D, RNF-D, CU-D, RN-D, AD-D                                                           |
| `fase-2-plan.md`         | Plan de la Fase 2 (D-plan): supuestos P1–P12, modelo, permisos, endpoints y etapas D1 a D7      |
| `fases-3-4-5.md`         | Fase 3 (RF-I…), Fase 4 (RF-F…), Fase 5 (no se desarrolla)                                       |
| `faltantes.md`           | Decisiones que conviene revisar. Si el usuario pregunta "qué falta", responder con su contenido |
| `PROGRESO.md`            | Fase activa, estado por etapa, requisitos cubiertos, pendientes, próxima tarea                  |
| `DECISIONES.md`          | Cada decisión con fecha, motivo y alternativas descartadas                                      |
| `CUMPLIMIENTO.md`        | Medidas técnicas vinculadas a la normativa; lo que requiere validación legal o contable         |
| `modelo-datos.md`        | Modelo entidad–relación en Mermaid, actualizado fase por fase                                   |

## Stack (se mantiene en todas las fases)

- **Lenguaje:** TypeScript en API, web y `packages/shared`.
- **Backend:** Node 22 LTS, Express 5, validación con zod, pino para logs, argon2id, otplib (TOTP).
- **Base:** PostgreSQL 16. **Kysely** + migraciones SQL escritas a mano con **node-pg-migrate** + kysely-codegen. Sin ORM pesado (ver `DECISIONES.md`).
- **Frontend:** React + Vite + React Router. Rutas por portal (`/centro`, `/dai`, luego `/admin`, `/familias`). UI sobria, responsive, español de Argentina.
- **Pruebas:** Vitest + Supertest contra una base de prueba real. ESLint + Prettier.
- **Despliegue:** VPS de Hostinger con Docker Compose y Caddy (HTTPS). En la Fase 3 se suma n8n en su propio contenedor.

## Estructura del repo

```
apps/api/        API (src/core transversal, src/modules por área, src/jobs)
apps/web/        Frontend (portals/selector, portals/centro, portals/dai)
packages/shared/ Esquemas zod, tipos y catálogo recurso/acción
db/migrations/   SQL versionado, aditivo entre fases
db/seeds/        Datos ficticios por fase
infra/           caddy, backup, monitoring, n8n (vacío hasta la Fase 3)
                 Producción: Dockerfile, docker-compose.prod.yml, .env.produccion.example (docs/DESPLIEGUE.md)
                 Coolify: docker-compose.coolify.yml (docs/COOLIFY.md, D-052)
docs/            Documentación y archivos de trabajo
```

Cada módulo de la API tiene `routes`, `service`, `repo`, `schema`, `policy` y sus tests. Los módulos se hablan por servicios exportados, no importando repos ajenos.

## Arquitectura (AD-01 a AD-10 y ajustes A1 a A12)

- Monolito modular: **una API y una base** para todos los portales.
- Acceso **usuario – portal – rol** (rol distinto por portal). Un usuario sin rol en un portal no entra (RN-21).
- Permisos validados **siempre en el servidor**; el frontend solo oculta opciones.
- **Auditoría de solo agregado**: sin UPDATE ni DELETE (trigger + permisos de la base). `auditar(db|trx, …)` en la misma transacción del hecho; el `detalle` solo lleva ids y nombres de campos. Las lecturas clínicas usan `auditarLecturaClinica` (audita antes de responder y falla si no puede).
- **Permisos como dato**: matriz `rol_permiso` (recurso × acción × alcance `todos|propio`) editable desde la interfaz; catálogo en `@ciep/shared`. Quien tiene permiso para editar roles edita cualquiera, incluido el suyo; el Administrador conserva siempre la gestión de usuarios y roles (D-029).
- **Segundo factor (TOTP)** obligatorio para roles con `requiere_2fa`: la sesión nace a medias y `autenticar` solo deja pasar `/auth/2fa/*`, `/auth/me` y `/auth/logout` (D-024).
- **Borrado lógico y versionado** de todo lo clínico. Nada clínico se elimina físicamente.
- Fechas en **UTC** en la base y `America/Argentina/Cordoba` en pantalla.
- `sede_id` reservado en paciente, profesional, turno y consultorio, sin lógica activa.
- **Migraciones aditivas por fase**; la suite de las fases previas tiene que seguir pasando.
- Sesiones en servidor (cookie httpOnly + CSRF), expiran a los 30 min sin actividad, con cierre remoto.
- **Sin Botmaker**: WhatsApp solo con n8n (Fase 3), y n8n nunca accede a la base.

## Ajustes vigentes (resumen de A.6)

- **A1** El prompt maestro da a Dirección solo lectura clínica y nada clínico al Administrador, pero el usuario decidió que **el Administrador (D-029, 2026-12-01) y Dirección (D-061, 2026-12-28) pueden hacer todo** en los dos portales (rige esto). Toda lectura clínica se audita. Configurable por rol desde la interfaz, sin tocar código.
- **A2** Un único vínculo persona–paciente (`vinculo_paciente`) con marcas `es_responsable_legal`, `es_responsable_pago`, `accede_portal`, `recibe_avisos` y vigencia.
- **A3/A4** `notificacion` genérica (usuario o contacto externo; canal, tipo, estado, intentos, clave de idempotencia) que además es la **outbox**: se crea en la misma transacción que el hecho. Fase 1 usa solo el canal "en la app".
- **A5** Catálogo mínimo de `financiador` y `cobertura_paciente` con vigencia.
- **A6** El turno guarda la cobertura vigente al realizarse y el profesional que efectivamente atendió.
- **A7** La evaluación de admisión es un tipo de turno.
- **A8** En turnos grupales, asistencia y cobertura **por paciente** (`turno_participante`).
- **A9** `portal` admite códigos nuevos (ADMIN, FAMILIAS).
- **A10** TOTP obligatorio desde la Fase 4 para Facturación. **Administrador y Dirección ingresan solo con contraseña** por decisión del usuario (D-053 del 2026-12-16 y D-059 del 2026-12-28, cambian A10); se puede volver a exigir desde Roles.
- **A11** `/health` (API y base; n8n desde la Fase 3), logs estructurados sin datos clínicos ni personales, alerta documentada si el sistema cae.
- **A12** Sin Botmaker ni otras plataformas de bots.

## Requisitos transversales

- Seguridad: HTTPS, OWASP Top 10, secretos fuera del código.
- Privacidad: mínimo dato en listados; lo clínico solo en la ficha; **nada clínico ni personal en logs**.
- Auditoría: accesos, altas, cambios, exportaciones, accesos de emergencia y operaciones financieras, con usuario, fecha, hora e IP.
- Respaldo: volcado diario, copia fuera del servidor, restauración documentada y probada.
- Calidad: toda regla RN tiene al menos un test. Tests unitarios de reglas, de integración de la API, lint y formato.
- Datos de ejemplo: seed ficticio por fase. **Nunca datos reales**, ni en desarrollo ni en pruebas.
- Cumplimiento: `CUMPLIMIENTO.md` lista medidas técnicas; **no se afirma que el sistema cumple la ley**. Lo que requiere asesor legal o contador se marca.

## Convenciones

- Nombres de dominio y UI en español (AR); código y mensajes de commit en español.
- Identificadores de requisito (RF, RN, CU, AD) en commits, tests y comentarios cuando aplican.
- Dinero (Fase 4): `NUMERIC(14,2)`, nunca coma flotante.
- Tiempo: toda conversión pasa por `apps/api/src/core/time` y `apps/web/src/shared/fechas`.

## Comandos

Detalle completo en `README.md`.

- Levantar todo: `cp .env.example .env` (una vez) y `npm run up`. Web `:5173`, API `:3000`, Mailpit `:8025`.
- Solo infraestructura: `npm run dev:infra`. Tests: `npm test` (necesita `db_test`).
- Migrar: `npm run db:migrate` · Usuario de base de la API: `npm run db:rol-app` · Cifrar legado clínico: `npm run db:cifrar-legado` · Tipos de Kysely: `npm run db:tipos` · Seed ficticio: `npm run db:seed`.
- `DATABASE_URL` es el usuario `ciep_api` (la API, sin permiso sobre la auditoría); `MIGRATION_DATABASE_URL` es el dueño (migraciones, seed, tipos).
- Calidad: `npm run lint`, `npm run format:check`, `npm run typecheck`.
- Migraciones: SQL a mano en `db/migrations` con marcas `-- Up Migration` / `-- Down Migration`; nombre `AAAAMMDDHHMMSS_descripcion.sql`.

## Cierre de etapa (A.9)

Qué se hizo y qué RF/RN cubre · cómo probarlo (comandos + recorrido corto) · resultado de los tests, incluidos los de fases anteriores · migraciones y cambios al modelo · pendientes y deuda técnica · `CLAUDE.md` y `docs/PROGRESO.md` actualizados y commiteados.
