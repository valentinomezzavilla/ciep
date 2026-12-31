import {
  rutasAcompanamientosDai,
  rutasAgendaDai,
  rutasHoyDai,
  rutasPacientesDai,
} from './modules/dai-acompanamientos/dai-acompanamientos.routes';
import {
  rutasAsignacionesDai,
  rutasSolicitudesDai,
} from './modules/dai-asignaciones/dai-asignaciones.routes';
import { rutasDirectorioDai } from './modules/dai-directorio/dai-directorio.routes';
import {
  rutasInstitucionesCentro,
  rutasInstitucionesDai,
  rutasZonasDai,
} from './modules/instituciones/instituciones.routes';
import cookieParser from 'cookie-parser';
import express, { Router, type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { rutasMapaDai } from './modules/dai-mapa/dai-mapa.routes';
import { sql } from 'kysely';
import type { Deps } from './core/http/deps';
import { manejarErrores, rutaNoEncontrada } from './core/http/errores';
import { logDePeticiones } from './core/http/logger';
import { guardaOrigen } from './core/http/middleware';
import { rutasAuth } from './modules/acceso/auth.routes';
import {
  rutasAlertas,
  rutasAsistenciaPaciente,
  rutasReglasAlerta,
} from './modules/alertas/alertas.routes';
import { rutasNotificaciones } from './modules/notificaciones/notificaciones.routes';
import { rutasEquipos } from './modules/equipos/equipos.routes';
import { rutasAvisos, rutasMensajes } from './modules/comunicacion/comunicacion.routes';
import { rutasReportes } from './modules/reportes/reportes.routes';
import { rutasAdjuntos } from './modules/adjuntos/adjuntos.routes';
import { rutasAdmisiones } from './modules/admisiones/admisiones.routes';
import { rutasLugares } from './modules/agenda/lugares.routes';
import { rutasAgenda, rutasTurnos } from './modules/agenda/turnos.routes';
import { rutasConfiguracion } from './modules/configuracion/configuracion.routes';
import { rutasCatalogos } from './modules/acceso/catalogos.routes';
import { rutasRoles } from './modules/acceso/roles.routes';
import { rutasUsuarios } from './modules/acceso/usuarios.routes';
import { rutasAuditoria } from './modules/auditoria/auditoria.routes';
import { rutasEmergencia, rutasHistorial } from './modules/historial/historial.routes';
import { rutasFinanciadores } from './modules/financiadores/financiadores.routes';
import { rutasPacientes } from './modules/pacientes/pacientes.routes';
import { rutasProfesionales } from './modules/profesionales/profesionales.routes';

/** A11: responde si la API y la base están vivas. Sin datos del sistema ni de las personas. */
const salud =
  (deps: Deps): RequestHandler =>
  async (_req, res) => {
    try {
      await sql`select 1`.execute(deps.db);
      res.json({ estado: 'ok', base: 'ok' });
    } catch {
      res.status(503).json({ estado: 'degradado', base: 'error' });
    }
  };

/** Monolito modular (AD-01): una sola API para todos los portales. */
export function crearApp(deps: Deps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', deps.config.trustProxy);

  app.use(helmet());
  app.use(logDePeticiones(deps.logger));
  // D-043: solo la carga de adjuntos admite cuerpos grandes (20 MB en base64); el resto, 100 kB.
  const jsonAdjuntos = express.json({ limit: '28mb' });
  app.use((req, res, next) => {
    if (
      req.method === 'POST' &&
      (/^\/api\/v1\/pacientes\/[^/]+\/adjuntos\/?$/.test(req.path) ||
        /^\/api\/v1\/dai\/profesionales\/[^/]+\/documentos\/?$/.test(req.path))
    )
      return jsonAdjuntos(req, res, next);
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(guardaOrigen(deps));

  // RNF-D03: ninguna respuesta de la API se guarda en el navegador (ni en la caché del celular).
  app.set('etag', false);
  const api = Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.get('/health', salud(deps));
  api.use('/auth', rutasAuth(deps));
  api.use('/usuarios', rutasUsuarios(deps));
  api.use('/roles', rutasRoles(deps));
  api.use('/auditoria', rutasAuditoria(deps));
  api.use('/financiadores', rutasFinanciadores(deps));
  api.use('/profesionales', rutasProfesionales(deps));
  api.use('/pacientes/:pacienteId/historial', rutasHistorial(deps));
  api.use('/historial/emergencia', rutasEmergencia(deps));
  api.use('/pacientes/:pacienteId/asistencia', rutasAsistenciaPaciente(deps));
  api.use('/pacientes/:pacienteId', rutasAdjuntos(deps));
  api.use('/pacientes', rutasPacientes(deps));
  api.use('/admisiones', rutasAdmisiones(deps));
  api.use('/agenda', rutasLugares(deps));
  api.use('/agenda', rutasAgenda(deps));
  api.use('/turnos', rutasTurnos(deps));
  api.use('/configuracion', rutasConfiguracion(deps));
  api.use('/alertas', rutasAlertas(deps));
  api.use('/reglas-alerta', rutasReglasAlerta(deps));
  api.use('/notificaciones', rutasNotificaciones(deps));
  api.use('/equipos', rutasEquipos(deps));
  api.use('/mensajes', rutasMensajes(deps));
  api.use('/avisos', rutasAvisos(deps));
  api.use('/reportes', rutasReportes(deps));
  // Fase 2 · portal DAI
  api.use('/instituciones', rutasInstitucionesCentro(deps));
  api.use('/dai/instituciones', rutasInstitucionesDai(deps));
  api.use('/dai/zonas', rutasZonasDai(deps));
  api.use('/dai/profesionales', rutasDirectorioDai(deps));
  api.use('/dai/solicitudes', rutasSolicitudesDai(deps));
  api.use('/dai/asignaciones', rutasAsignacionesDai(deps));
  api.use('/dai/agenda', rutasAgendaDai(deps));
  api.use('/dai/hoy', rutasHoyDai(deps));
  api.use('/dai/acompanamientos', rutasAcompanamientosDai(deps));
  api.use('/dai/pacientes', rutasPacientesDai(deps));
  api.use('/dai/mapa', rutasMapaDai(deps));
  api.use('/', rutasCatalogos(deps));

  app.get('/health', salud(deps));
  app.use('/api/v1', api);

  app.use(rutaNoEncontrada);
  app.use(manejarErrores(deps.logger));
  return app;
}
