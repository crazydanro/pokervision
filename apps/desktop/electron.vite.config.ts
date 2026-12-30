import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const here = (path: string) => resolve(import.meta.dirname, path);

export default defineConfig({
  main: {
    plugins: [
      {
        name: 'copy-migrations',
        closeBundle: () => cpSync(here('../../packages/database/migrations'), here('out/migrations'), { recursive: true }),
      },
    ],
    build: {
      // Everything is bundled except the native SQLite module, which ships in node_modules.
      externalizeDeps: { exclude: [] },
      rollupOptions: { input: { index: here('electron/main.ts') }, external: ['better-sqlite3'] },
    },
  },
  preload: {
    build: {
      rollupOptions: { input: { index: here('electron/preload.ts') }, output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    root: here('.'),
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': here('src') } },
    build: { rollupOptions: { input: here('index.html') } },
  },
});
