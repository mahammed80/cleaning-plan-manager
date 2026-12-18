import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // Matches backend PASSWORD_RESET_REDIRECT_URL (http://localhost:8080/reset-password).
    port: 8080,
    host: true,
  },
  preview: {
    port: 8080,
    host: true,
  },
});
