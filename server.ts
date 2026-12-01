import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {createApp} from './server/app.ts';
import {getServerConfig, logStructured} from './server/config.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function bootstrap(): Promise<void> {
  const cfg = getServerConfig();
  const app = createApp();

  if (cfg.nodeEnv !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const distWasmDir = path.join(distDir, 'mediapipe', 'wasm');
    const fallbackWasmDir = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');

    app.use(
      '/mediapipe/wasm',
      express.static(fs.existsSync(distWasmDir) ? distWasmDir : fallbackWasmDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
        },
      }),
    );

    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(cfg.port, '0.0.0.0', () => {
    logStructured('INFO', 'server_listening', {
      port: cfg.port,
      host: '0.0.0.0',
      nodeEnv: cfg.nodeEnv,
      geminiConfigured: cfg.geminiApiKey.length > 0,
      bhuvanConfigured: cfg.bhuvanConfigured,
      googleMapsEnabled: false,
    });
  });
}

bootstrap().catch((err) => {
  logStructured('ERROR', 'server_bootstrap_failed', {
    message: err instanceof Error ? err.message : 'unknown_error',
  });
  process.exit(1);
});
