import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// El navegador solo habla con este origen: /api se reenvía a la API (misma origin, sin CORS ni cookies cruzadas).
const destinoApi = process.env.VITE_API_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: destinoApi, changeOrigin: false } },
  },
});
