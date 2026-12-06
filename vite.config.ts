import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const brand = JSON.parse(readFileSync(new URL('./brand.json', import.meta.url), 'utf8')) as { name: string };

/** Vite doesn't template index.html from JSON, so swap %APP_NAME% for brand.json's name. */
const brandHtml = (): Plugin => ({
  name: 'brand-html',
  transformIndexHtml: (html) => html.split('%APP_NAME%').join(brand.name),
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // A production build without a real Firebase project would ship an app that can't save anything.
  if (mode === 'production' && !env.VITE_FIREBASE_PROJECT_ID && env.VITE_ALLOW_DEMO !== '1') {
    throw new Error(
      '\n\nNo Firebase project configured. Copy .env.example to .env.production and fill it in (see README.md).\n' +
        '(For a throwaway test build against the local emulator, set VITE_ALLOW_DEMO=1.)\n',
    );
  }
  return {
    plugins: [react(), brandHtml()],
    server: { host: true, port: 5173 },
    build: { target: 'es2020', chunkSizeWarningLimit: 900 },
  };
});
