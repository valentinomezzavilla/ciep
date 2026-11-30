import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // El paquete compartido es TypeScript sin compilar: se incluye en el bundle.
  noExternal: ['@ciep/shared'],
});
