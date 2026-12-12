import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import { resolve } from 'node:path';

// Pure modules are shared with apps/mobile by relative import. Their folder's tsconfig extends Expo's, which isn't
// installed here, so every file is transformed with this app's tsconfig instead.
const tsconfig = resolve(__dirname, 'tsconfig.json');

export default defineConfig({
  main: {
    tsconfig,
    plugins: [externalizeDepsPlugin()],
    // Only an https:// URL is baked in; anything else is ignored rather than shipping a plaintext or typo'd server.
    define: { __CLASSMATE_BACKEND__: JSON.stringify(/^https:\/\/[^\s/]+/.test(process.env.CLASSMATE_BACKEND_URL ?? '') ? process.env.CLASSMATE_BACKEND_URL!.replace(/\/+$/, '') : '') },
    build: { rollupOptions: { input: resolve(__dirname, 'src/main/index.ts') } },
  },
  preload: {
    tsconfig,
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/preload/index.ts'),
        // Sandboxed preloads must be CommonJS.
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    tsconfig,
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react(), tailwindcss()],
    build: { rollupOptions: { input: { index: resolve(__dirname, 'src/renderer/index.html'), ears: resolve(__dirname, 'src/renderer/ears.html') } } },
    server: { fs: { allow: [resolve(__dirname, '..', '..')] } },
  },
});
