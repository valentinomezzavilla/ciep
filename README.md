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

Los roles Administrador y Dirección exigen **verificación en dos pasos**: la primera vez que ingresan la app les pide activarla (QR + código de 6 dígitos + códigos de respaldo). Si cambiás de máquina o actualizás desde la Etapa 1, recreá los volúmenes de `node_modules` de Compose: `npm run down` y `docker volume rm ciep_node_modules_root ciep_node_modules_api ciep_node_modules_web ciep_node_modules_shared`.

Si una pantalla o ruta nueva no aparece, reiniciá los contenedores de desarrollo: `docker compose restart api web` (los observadores de archivos de Docker en macOS a veces no ven los cambios).

Usuarios de ejemplo (todos con la contraseña `SEED_PASSWORD` de tu `.env`): `admin@`, `direccion@`, `lider@` (Profesional Líder del equipo ficticio), `recepcion@`, `profesional@` y `profesional.dai@ciep.example`; además `baja@` (inactivo) y `pendiente@` (sin contraseña).

## Comandos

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

Recorrido y resultados de validación: [PROGRESO](docs/PROGRESO.md#cierre-de-la-etapa-4-2026-12-08). El sistema sigue reservado a datos ficticios hasta la revisión de la Etapa 9.

### Referencia

| Comando                                                       | Qué hace                                                                                                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run up` / `npm run down`                                 | Levanta / baja todo el entorno                                                                                                                       |
| `npm run dev:infra`                                           | Solo base, base de pruebas y Mailpit (para correr API y web en tu máquina)                                                                           |
| `npm run dev:api` / `npm run dev:web`                         | API y web en tu máquina                                                                                                                              |
| `npm run db:migrate`                                          | Aplica las migraciones pendientes de `db/migrations` (con el usuario dueño de la base)                                                               |
| `npm run db:rol-app`                                          | Crea o actualiza el usuario de base de la API (`ciep_api`), sin permiso para modificar la auditoría. Se corre después de migrar (Compose ya lo hace) |
| `npm run db:tipos`                                            | Regenera los tipos de Kysely desde la base                                                                                                           |
| `npm run db:seed`                                             | Carga los datos ficticios de la Fase 1                                                                                                               |
| `npm test`                                                    | Tests (necesita `db_test` levantada: `npm run dev:infra`)                                                                                            |
| `npm run lint` · `npm run format:check` · `npm run typecheck` | Calidad                                                                                                                                              |
| `npm run build`                                               | Compila API y web                                                                                                                                    |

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
