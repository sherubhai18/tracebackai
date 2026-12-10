import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.txt', '.svg']);

function productionPreviewPlugin(): Plugin {
  return {
    name: 'traceback-preview-compression-and-cache',
    configurePreviewServer(server) {
      const distDir = path.resolve(server.config.root, server.config.build.outDir);

      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '/';
        const urlPath = rawUrl.split('?')[0] || '/';

        if (req.method !== 'GET' || urlPath.startsWith('/api/') || urlPath.startsWith('/health')) {
          next();
          return;
        }

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'SAMEORIGIN');
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

        const safeRel = path.posix.normalize(urlPath).replace(/^\/+/, '');
        let targetFile = path.join(distDir, safeRel);
        const hasExt = path.extname(urlPath).length > 0;

        if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
          if (hasExt) {
            next();
            return;
          }
          targetFile = path.join(distDir, 'index.html');
        }

        const ext = path.extname(targetFile).toLowerCase();
        const mime = MIME_MAP[ext] ?? 'application/octet-stream';
        res.setHeader('Content-Type', mime);

        if (
          urlPath.startsWith('/assets/') ||
          urlPath.startsWith('/fonts/') ||
          ext === '.jpg' ||
          ext === '.jpeg' ||
          ext === '.webp' ||
          ext === '.png'
        ) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }

        const rawBuf = fs.readFileSync(targetFile);
        const acceptEncoding = String(req.headers['accept-encoding'] ?? '');

        if (COMPRESSIBLE_EXTS.has(ext) && rawBuf.length > 512) {
          if (acceptEncoding.includes('br')) {
            const compressed = zlib.brotliCompressSync(rawBuf);
            res.setHeader('Content-Encoding', 'br');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('Content-Length', String(compressed.length));
            res.end(compressed);
            return;
          }
          if (acceptEncoding.includes('gzip')) {
            const compressed = zlib.gzipSync(rawBuf);
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('Content-Length', String(compressed.length));
            res.end(compressed);
            return;
          }
        }

        res.setHeader('Content-Length', String(rawBuf.length));
        res.end(rawBuf);
      });
    }
  };
}

function inlineCssPlugin(): Plugin {
  let apiOrigin: string | null = null;

  return {
    name: 'traceback-inline-css',
    apply: 'build',
    enforce: 'post',
    configResolved(resolvedConfig) {
      const rawApiUrl =
        resolvedConfig.env.VITE_API_BASE_URL ||
        resolvedConfig.env.NEXT_PUBLIC_API_BASE_URL ||
        process.env.VITE_API_BASE_URL ||
        '';
      if (rawApiUrl) {
        try {
          apiOrigin = new URL(rawApiUrl).origin;
        } catch {
          apiOrigin = null;
        }
      }
    },
    generateBundle(_options, bundle) {
      const htmlChunk = bundle['index.html'];
      if (!htmlChunk || htmlChunk.type !== 'asset' || typeof htmlChunk.source !== 'string') {
        return;
      }

      if (apiOrigin && !htmlChunk.source.includes(apiOrigin)) {
        htmlChunk.source = htmlChunk.source.replace(
          '</head>',
          `  <link rel="preconnect" href="${apiOrigin}" crossorigin />\n  </head>`
        );
      }

      const cssLinkRegex = /<link\b[^>]*>/gi;
      htmlChunk.source = htmlChunk.source.replace(cssLinkRegex, (tag) => {
        if (!/rel=["']stylesheet["']/i.test(tag)) {
          return tag;
        }
        const hrefMatch = tag.match(/href=["']\/?([^"']+\.css)["']/i);
        if (!hrefMatch?.[1]) {
          return tag;
        }
        const assetKey = hrefMatch[1].replace(/^\/+/, '');
        const cssAsset = bundle[assetKey];
        if (!cssAsset || cssAsset.type !== 'asset') {
          return tag;
        }
        const cssText =
          typeof cssAsset.source === 'string'
            ? cssAsset.source
            : Buffer.from(cssAsset.source).toString('utf8');
        delete bundle[assetKey];
        return `<style>${cssText.replace(/<\/style/gi, '<\\/style')}</style>`;
      });
    }
  };
}

export default defineConfig({
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  plugins: [react(), tailwindcss(), inlineCssPlugin(), productionPreviewPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/')) {
            if (normalized.includes('/@supabase/')) return 'vendor-supabase';
            if (normalized.includes('/lucide-react/')) return 'vendor-icons';
            if (
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/react-router') ||
              normalized.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
          }
        }
      }
    }
  },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true
      },
      '/health': {
        target: 'http://localhost:8080',
        changeOrigin: true
      }
    }
  },
  preview: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true
      },
      '/health': {
        target: 'http://localhost:8080',
        changeOrigin: true
      }
    }
  }
});
