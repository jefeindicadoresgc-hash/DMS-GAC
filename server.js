// server.js — Lightweight zero-dependency HTTP server for DMS-GAC Mobile PWA on Google Cloud Run
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest', '.svg']);

const LEGACY_ROUTES = new Set([
  '/dashboard.html',
  '/dashboard_citas.html',
  '/dashboard_asesor.html',
  '/dashboard_tecnico.html'
]);

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let pathname = decodeURIComponent(urlObj.pathname);

  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }

  if (LEGACY_ROUTES.has(pathname)) {
    res.writeHead(302, { Location: '/' });
    res.end();
    return;
  }

  if (pathname === '/') pathname = '/index.html';

  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(ROOT, safePath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  // Block hidden dotfiles and server source
  const baseName = path.basename(filePath);
  if (baseName.startsWith('.') || baseName === 'server.js' || baseName === 'package.json' || baseName === 'README.md') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA fallback to index.html for unknown app paths (except missing assets)
      if (!path.extname(pathname)) {
        filePath = path.join(ROOT, 'index.html');
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';
    const isNoCache = ext === '.html' || baseName === 'sw.js' || baseName === 'manifest.json';

    const headers = {
      'Content-Type': contentType,
      'Cache-Control': isNoCache ? 'no-cache, must-revalidate' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    };

    if (baseName === 'sw.js') {
      headers['Service-Worker-Allowed'] = '/';
    }

    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
        return;
      }

      const acceptEnc = String(req.headers['accept-encoding'] || '');
      if (COMPRESSIBLE.has(ext) && acceptEnc.includes('gzip') && data.length > 512) {
        zlib.gzip(data, (zErr, compressed) => {
          if (zErr) {
            res.writeHead(200, headers);
            res.end(data);
            return;
          }
          res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
          res.end(compressed);
        });
      } else {
        res.writeHead(200, headers);
        res.end(data);
      }
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`DMS-GAC Mobile listening at http://localhost:${PORT}`);
});
