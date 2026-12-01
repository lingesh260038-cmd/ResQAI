import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

/**
 * Serves MediaPipe WASM files from node_modules during dev and copies them into
 * dist/mediapipe/wasm during build so WASM binaries are self-hosted without
 * committing large binary files into git.
 */
function mediapipeWasmPlugin(): Plugin {
  const wasmSrc = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
  return {
    name: 'mediapipe-wasm-self-host',
    configureServer(server) {
      server.middlewares.use('/mediapipe/wasm', (req, res, next) => {
        const cleanName = path.basename((req.url ?? '').split('?')[0]);
        if (!cleanName) {
          next();
          return;
        }
        const filePath = path.join(wasmSrc, cleanName);
        if (!filePath.startsWith(wasmSrc + path.sep) || !fs.existsSync(filePath)) {
          next();
          return;
        }
        if (cleanName.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
        } else if (cleanName.endsWith('.js')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        }
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle(error?: Error): void {
      if (error) return;
      const distWasm = path.resolve(__dirname, 'dist/mediapipe/wasm');
      if (fs.existsSync(wasmSrc)) {
        fs.mkdirSync(distWasm, {recursive: true});
        fs.cpSync(wasmSrc, distWasm, {recursive: true, force: true});
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      mediapipeWasmPlugin(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
