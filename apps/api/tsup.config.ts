import { defineConfig } from 'tsup';

export default defineConfig({
  // El script del primer Administrador va en la imagen de la API para correrlo desde Coolify (D-052).
  entry: {
    server: 'src/server.ts',
    'crear-administrador': '../../db/scripts/crear-administrador.ts',
  },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // El paquete compartido es TypeScript sin compilar: se incluye en el bundle.
  noExternal: ['@ciep/shared'],
});
