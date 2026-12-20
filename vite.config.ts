import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Renderer build. Electron loads dist/index.html from disk, so assets use relative paths.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  server: { port: 5173, strictPort: true },
});
