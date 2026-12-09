import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      port: 3003,
      host: '0.0.0.0',
      strictPort: true,
      allowedHosts: ['.trycloudflare.com'],
      proxy: {
        '/api': 'http://127.0.0.1:3004',
      },
      // HMR is controlled via DISABLE_HMR for local development convenience.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
