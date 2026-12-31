import { crearApp } from './app';
import { cargarConfig } from './config/env';
import { crearDb } from './core/db';
import { crearGeocodificador } from './core/geo/geocodificador';
import { crearLogger } from './core/http/logger';
import { crearMailerSmtp } from './core/mail/mailer';
import { programarTareas } from './jobs/tareas';

const config = cargarConfig();
const logger = crearLogger(config);
const db = crearDb(config.databaseUrl);
const app = crearApp({
  db,
  config,
  logger,
  mailer: crearMailerSmtp(config.smtp),
  geocodificador: crearGeocodificador(),
  reloj: Date.now,
});

const servidor = app.listen(config.puerto, () => {
  logger.info({ puerto: config.puerto }, 'API de CIEP escuchando');
});
const detenerTareas = programarTareas({ db, logger });

async function apagar(senal: string) {
  logger.info({ senal }, 'apagando');
  detenerTareas();
  servidor.close();
  await db.destroy();
  process.exit(0);
}
process.on('SIGTERM', () => void apagar('SIGTERM'));
process.on('SIGINT', () => void apagar('SIGINT'));
