import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(__dirname, 'src/client'),
  base: './',
  build: {
    outDir: resolve(__dirname, 'dist/client'),
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'src/client/index.html'),
        game: resolve(__dirname, 'src/client/game.html'),
      },
    },
  },
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://localhost:4174',
    },
  },
});
