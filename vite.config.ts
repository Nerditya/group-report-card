import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { PRODUCT_NAME, SITE_DOMAIN } from './src/config';

/** Fills %SITE_DOMAIN% and %PRODUCT_NAME% in index.html from src/config.ts. */
const htmlConfig: Plugin = {
  name: 'html-config',
  transformIndexHtml: (html) => html.replaceAll('%SITE_DOMAIN%', SITE_DOMAIN).replaceAll('%PRODUCT_NAME%', PRODUCT_NAME),
};

/**
 * Dev only: serves the export named by DEV_CHAT (in .env.local) at /__dev/chat,
 * so http://localhost:5173/?dev loads it without a file picker. Never part of a build.
 */
function devChat(path: string | undefined): Plugin {
  return {
    name: 'dev-chat',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/chat', (_req, res) => {
        if (!path) {
          res.statusCode = 404;
          res.end('Set DEV_CHAT in .env.local');
          return;
        }
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(readFileSync(path));
      });
      // /?og saves the link-preview image and icon here.
      server.middlewares.use('/__dev/save', (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
        // /?music saves song previews (music-<id>.wav) outside public/, so they never ship.
        const music = /^music-[a-z]+\.wav$/.test(name);
        if (req.method !== 'POST' || !(music || ['og.png', 'apple-touch-icon.png'].includes(name))) {
          res.statusCode = 400;
          return res.end();
        }
        const parts: Buffer[] = [];
        req.on('data', (c: Buffer) => parts.push(c));
        req.on('end', () => {
          if (music) mkdirSync('.music-previews', { recursive: true });
          writeFileSync(music ? `.music-previews/${name}` : `public/${name}`, Buffer.concat(parts));
          res.end('ok');
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), htmlConfig, devChat(env.DEV_CHAT)],
    server: { host: '127.0.0.1', port: 5173 },
    worker: { format: 'es' },
  };
});
