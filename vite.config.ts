import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api/rnc': {
        target: 'https://api.directoriornc.com/api/DGII',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/rnc/, ''),
      },
    },
  },
});
