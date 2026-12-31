# CIEP – Sistema Integral

Sistema para CIEP, centro ambulatorio de rehabilitación y acompañamiento. Un solo sistema con varios portales (CENTRO CIEP, DAI y más adelante Administración y Familias).

> Guardá datos de salud mental: **nunca** uses datos reales en desarrollo ni en pruebas.

Documentación: `docs/` (empezá por `docs/PROGRESO.md` y `docs/PROMPT_CIEP_MAESTRO.md`). Reglas de trabajo: `CLAUDE.md`.

## Requisitos

- Node.js 22 LTS y npm
- Docker con Docker Compose (Docker Desktop, Colima u OrbStack)

## Levantar el entorno de desarrollo (un comando)

```bash
cp .env.example .env      # solo la primera vez; no se versiona
npm install               # solo la primera vez (para los tests y las herramientas locales)
npm run up                # = docker compose up --build
```

Levanta PostgreSQL, una base descartable para tests, Mailpit, las migraciones, la API y la web.

| Qué                             | Dónde                             |
| ------------------------------- | --------------------------------- |
| Web                             | http://localhost:5173             |
| API                             | http://localhost:3000 (`/health`) |
| Correos de desarrollo (Mailpit) | http://localhost:8025             |

Cargá los usuarios ficticios (una vez, con el entorno levantado):

```bash
npm run db:seed
```

Todos los roles ingresan con correo y contraseña (D-053, D-059). La **verificación en dos pasos** se puede exigir por rol desde **Roles**: en el siguiente ingreso la app pide activarla (QR + código de 6 dígitos + códigos de respaldo). Si cambiás de máquina o actualizás desde la Etapa 1, recreá los volúmenes de `node_modules` de Compose: `npm run down` y `docker volume rm ciep_node_modules_root ciep_node_modules_api ciep_node_modules_web ciep_node_modules_shared`.

Si una pantalla o ruta nueva no aparece, reiniciá los contenedores de desarrollo: `docker compose restart api web` (los observadores de archivos de Docker en macOS a veces no ven los cambios).

Usuarios de ejemplo (todos con la contraseña `SEED_PASSWORD` de tu `.env`): `admin@`, `direccion@`, `lider@` (Profesional Líder del equipo ficticio), `recepcion@`, `profesional@` y `profesional.dai@ciep.example`; además `baja@` (inactivo) y `pendiente@` (sin contraseña).

## Producción

Instalación en el VPS con Docker Compose y Caddy (HTTPS automático), primer Administrador, respaldos cifrados, restauración y actualización: **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)**. Variables: `.env.produccion.example`. Con Coolify: **[docs/COOLIFY.md](docs/COOLIFY.md)** (`docker-compose.coolify.yml`). Aviso de caídas: [infra/monitoring/README.md](infra/monitoring/README.md).

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

## Comandos

### Etapa 9: panel, reportes y despliegue

Después de actualizar: `npm run db:seed` (suma dos turnos virtuales de hoy para que el panel tenga datos); reiniciá API/web si ya estaban levantadas. En CENTRO:

- **Inicio**: panel según tu rol con los turnos de hoy (en total, por atender y finalizados, y los próximos), las alertas abiertas y las admisiones en curso de tu alcance, además de los últimos avisos.
- **Reportes** (Administrador, Dirección, Líder y Profesional; cada uno ve su alcance): **Asistencia** por profesional o paciente, **Ocupación** de la agenda por profesional o consultorio y **Altas, bajas y abandonos**, por período (con atajos: este mes, mes pasado, últimos 30 días). Cada uno se descarga en **CSV** (abre en Excel) o **PDF**; las descargas quedan en la auditoría.

Recorrido y resultados: [PROGRESO](docs/PROGRESO.md#cierre-de-la-etapa-9-2026-12-14).

### Etapa 8: equipos, jerarquía, mensajes y avisos

Después de actualizar: `npm run db:migrate`, `npm run db:rol-app` y `npm run db:seed`; reiniciá API/web si ya estaban levantadas. En CENTRO:

- **Equipos**: lista, organigrama del centro y, si tenés gente a cargo, **A mi cargo** (sus pacientes). En cada equipo: organigrama, integrantes con cargo y "reporta a", y las acciones que puede hacer quien tiene gente a cargo (ver agenda, reasignar pacientes, registrar licencias, ver o escribir evolutivas). El Administrador crea, edita y archiva equipos; el Líder ordena la jerarquía, los cargos y las acciones de su equipo y reasigna sus pacientes.
- **Mensajes**: la conversación de cada equipo que integrás y mensajes directos con cualquier usuario de CENTRO, con la cantidad sin leer en el menú. Los mensajes se guardan cifrados.
- **Avisos** (pestaña al lado de Mensajes): a todo el centro o a un equipo; los últimos se ven en el inicio.

El seed arma la jerarquía del equipo infanto-juvenil (Lucía coordina, Pablo es referente de Facundo), un segundo equipo, mensajes y dos avisos. Entrá con `lider@` y mirá Equipos y Mensajes. Recorrido y resultados: [PROGRESO](docs/PROGRESO.md#cierre-de-la-etapa-8-2026-12-14).

### Etapa 7: asistencia, alertas y notificaciones

Después de actualizar: `npm run db:migrate`, `npm run db:rol-app` y `npm run db:seed`; reiniciá API/web si ya estaban levantadas. En CENTRO:

- **Campanita** (arriba, junto a tu nombre): notificaciones en la app, con la cantidad sin leer. Avisan las alertas nuevas de tus pacientes y, a los Líderes, los accesos de emergencia a pacientes de su equipo.
- **Alertas**: las abiertas y cerradas de tu alcance; en cada una, registrar gestiones (medio, fecha y resultado, que se guarda cifrado), cerrarla sin efecto o dar de baja por abandono. La pestaña **Reglas** (Administrador y Líder) configura cuántas faltas seguidas o días sin asistir abren una alerta.
- En la ficha del paciente, **Asistencia**: porcentaje, faltas seguidas, última vez que vino, alertas y riesgo de abandono.
- En el detalle de un turno de un día pasado que quedó sin cerrar, **Registrar que asistió**.
- **Configuración → Alertas**: apagar o prender la notificación de alertas nuevas.

Las reglas se evalúan tras cada registro de asistencia y una vez por día (la API lo hace sola). El seed suma a Tomás tres faltas seguidas: entrá con `profesional@` o `lider@` y mirá la campanita. Recorrido y resultados: [PROGRESO](docs/PROGRESO.md#cierre-de-la-etapa-7-2026-12-14).

### Etapa 6: historial clínico

Después de actualizar: agregá a tu `.env` la variable nueva `CLINICAL_ENCRYPTION_KEY` (copiala de `.env.example`; en producción generá una propia con `openssl rand -base64 32` y guardala aparte del servidor y de los respaldos: sin ella lo clínico no se puede leer). Luego `npm run db:migrate`, `npm run db:rol-app`, `npm run db:cifrar-legado` (cifra lo que quedó en claro de etapas anteriores; Compose ya lo corre) y `npm run db:seed`; reiniciá API/web si ya estaban levantadas. En CENTRO:

- En la ficha del paciente, **Historial clínico**: sesiones sin evolutiva, plan terapéutico con versiones, cronología con filtros (fechas, tipo, profesional, especialidad), nueva evolutiva o informe, editar (cada cambio es una versión nueva), ver versiones, adjuntar archivos a una entrada, archivar con motivo y exportar PDF. Cada lectura y cada exportación quedan en la auditoría.
- **Acceso de emergencia al historial** (en el inicio, para quien ve solo su caseload): buscar un paciente de fuera, indicar el motivo y leer su historial hasta que vence, sin escribir ni exportar.
- En el detalle de un turno finalizado, **Cargar evolutiva** para cada paciente presente.

El seed suma a Tomás tres sesiones pasadas (una sin evolutiva), un informe y un plan. Recorrido y resultados: [PROGRESO](docs/PROGRESO.md#cierre-de-la-etapa-6-2026-12-14).

### Etapa 5: agenda y turnos

Después de actualizar: `npm run db:migrate`, `npm run db:rol-app`, `npm run db:seed`; reiniciá API/web si ya estaban levantadas. En CENTRO:

- **Agenda**: vistas de día (con el check-in: llegó, iniciar, finalizar), semana y mes, con filtros por profesional, lugar y paciente. **Nuevo turno** muestra los horarios y consultorios libres, permite repetirlo cada 1 a 4 semanas y, si choca, explica el conflicto y sugiere el horario libre más cercano. Desde el detalle se edita, reprograma, cancela, se agregan o quitan participantes de un taller y se registran ausencias.
- **Consultorios**: la sede con sus consultorios y salas, y lugares externos para talleres (ahí no rige el horario de la sede).
- **Configuración** (Administrador; Dirección solo ve): horario de la sede por día, intervalo de los horarios libres, consentimientos requeridos, duración del acceso de emergencia y tipos de turno.
- En la ficha del paciente, la sección **Turnos** (últimos 30 días y próximos); en una admisión abierta, **Agendar evaluación** (la admisión pasa a Evaluación).

El seed suma la sede y un lugar externo ficticios, consultorios y salas, ingresa a Tomás y Carla, y agenda desde el próximo lunes una serie semanal, un turno virtual, un taller y la evaluación de Lucas. Recorrido y resultados: [PROGRESO](docs/PROGRESO.md#cierre-de-la-etapa-5-2026-12-11).

### Etapa 4: admisiones

Después de actualizar: `npm run db:migrate`, `npm run db:rol-app`, `npm run db:seed`; reiniciá API/web si ya estaban levantadas. En CENTRO → **Admisiones** podés registrar consultas, gestionar estados y espera, asignar profesionales o equipos. En la ficha del paciente y en la admisión, **Adjuntar otros** guarda notas, documentos, imágenes y audios (hasta 20 MB) como administrativos, clínicos o consentimientos (D-043). El seed agrega dos admisiones ficticias, sin simular firmas o consentimientos.

Para ingresar se requieren fecha de nacimiento, responsable legal vigente si es menor, consentimientos vigentes requeridos, profesional activo y plan inicial. El plan lo carga el profesional asignado o Administrador, con permiso clínico; no se muestra a Recepción. Los pacientes asignados y su historial se consultan desde la ficha del profesional.

Recorrido y resultados de validación: [PROGRESO](docs/PROGRESO.md#cierre-de-la-etapa-4-2026-12-08).

### Referencia

| Comando                                                        | Qué hace                                                                                                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run up` / `npm run down`                                  | Levanta / baja todo el entorno                                                                                                                       |
| `npm run dev:infra`                                            | Solo base, base de pruebas y Mailpit (para correr API y web en tu máquina)                                                                           |
| `npm run dev:api` / `npm run dev:web`                          | API y web en tu máquina                                                                                                                              |
| `npm run db:migrate`                                           | Aplica las migraciones pendientes de `db/migrations` (con el usuario dueño de la base)                                                               |
| `npm run db:rol-app`                                           | Crea o actualiza el usuario de base de la API (`ciep_api`), sin permiso para modificar la auditoría. Se corre después de migrar (Compose ya lo hace) |
| `npm run db:cifrar-legado`                                     | Cifra los adjuntos y planes iniciales que quedaron en claro de etapas anteriores (idempotente; Compose lo corre después de migrar)                   |
| `npm run db:tipos`                                             | Regenera los tipos de Kysely desde la base                                                                                                           |
| `npm run db:seed`                                              | Carga los datos ficticios de la Fase 1                                                                                                               |
| `npm test`                                                     | Tests (necesita `db_test` levantada: `npm run dev:infra`)                                                                                            |
| `npm run lint` · `npm run format:check` · `npm run typecheck`  | Calidad                                                                                                                                              |
| `npm run build`                                                | Compila API y web                                                                                                                                    |
| `npm run db:crear-admin -- --correo … --nombre … --apellido …` | Crea el primer Administrador de una instalación nueva e imprime su enlace de invitación (en producción, ver `docs/DESPLIEGUE.md`)                    |

## Estructura

```
apps/api/        API (Node + Express + Kysely)
apps/web/        Frontend (React + Vite)
packages/shared/ Esquemas zod, tipos y utilidades compartidas
db/migrations/   Migraciones SQL versionadas (aditivas entre fases)
db/seeds/        Datos ficticios por fase
infra/           Caddy, respaldo, monitoreo y n8n (se completan en etapas posteriores)
docs/            Documentación y archivos de trabajo
```

El despliegue en el VPS (Docker Compose de producción, Caddy y HTTPS) se documenta en la Etapa 9.
