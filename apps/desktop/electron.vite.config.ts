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
    define: {
      __CLASSMATE_BACKEND__: JSON.stringify(/^https:\/\/[^\s/]+/.test(process.env.CLASSMATE_BACKEND_URL ?? '') ? process.env.CLASSMATE_BACKEND_URL!.replace(/\/+$/, '') : ''),
      // Google Calendar: an OAuth client of type "Desktop app" (Google Cloud Console). Its secret isn't confidential
      // for installed apps (Google's own docs), but it still lives in an env var so forks don't reuse ours.
      // The Classmate account API (Supabase Edge Function "api", see supabase/README.md). Not a secret: it's a public
      // URL, and every route needs a session token. https only, like the backend above.
      __CLASSMATE_API__: JSON.stringify(/^https:\/\/[^\s/]+/.test(process.env.CLASSMATE_API_URL ?? '') ? process.env.CLASSMATE_API_URL!.replace(/\/+$/, '') : 'https://fswtipaajefyxgqdbfop.supabase.co/functions/v1/api'),
      __GOOGLE_CLIENT_ID__: JSON.stringify(process.env.CLASSMATE_GOOGLE_CLIENT_ID ?? ''),
      __GOOGLE_CLIENT_SECRET__: JSON.stringify(process.env.CLASSMATE_GOOGLE_CLIENT_SECRET ?? ''),
    },
    // asrWorker: Whisper on the native ONNX runtime, run as a utility process (src/main/asr). transformers.js is
    // bundled into it; onnxruntime-node (a real dependency, native) stays external; sharp is stubbed out.
    resolve: { alias: { sharp: resolve(__dirname, 'src/main/asr/sharpStub.ts') } },
    build: { rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts'), asrWorker: resolve(__dirname, 'src/main/asr/worker.ts') } } },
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
