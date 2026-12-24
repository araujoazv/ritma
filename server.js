import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.resolve(__dirname, 'src');
const publicDir = path.resolve(__dirname, 'public');
const indexFile = path.resolve(__dirname, 'index.html');
const firebaseConfigFile = path.resolve(__dirname, 'firebase-applet-config.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const PUBLIC_ALLOWLIST = new Set([
  '/manifest.webmanifest',
  '/sw.js',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png'
]);

function sendFile(res, filePath, cacheControl = 'public, max-age=3600') {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const pathname = decodeURIComponent(urlObj.pathname);

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  if (pathname === '/healthz') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === '/firebase-applet-config.json') {
    if (fs.existsSync(firebaseConfigFile)) {
      sendFile(res, firebaseConfigFile, 'no-cache');
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'missing-config' }));
    }
    return;
  }

  if (PUBLIC_ALLOWLIST.has(pathname)) {
    const target = path.resolve(publicDir, pathname.slice(1));
    if (target.startsWith(publicDir + path.sep)) {
      sendFile(res, target, pathname === '/sw.js' ? 'no-cache' : 'public, max-age=86400');
      return;
    }
  }

  if (pathname.startsWith('/src/')) {
    const rel = pathname.slice('/src/'.length);
    const target = path.resolve(srcDir, rel);
    const ext = path.extname(target).toLowerCase();
    if (target.startsWith(srcDir + path.sep) && (ext === '.js' || ext === '.css')) {
      sendFile(res, target, 'no-cache');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  // SPA fallback only for "/" or extensionless paths
  if (pathname === '/' || !path.extname(pathname)) {
    sendFile(res, indexFile, 'no-cache');
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

server.listen(port, host, () => {
  console.log(`Ritma listening at http://localhost:${port}`);
});
