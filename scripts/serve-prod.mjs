#!/usr/bin/env node
// Serves the production build (`dist/`) on http://localhost:4400 the way Caddy does on the VPS:
// the files exactly as built (the service worker checks their hashes, so `ng serve` cannot be
// used), index.html for deep links, and /api/v1 forwarded to the backend as in
// `proxy.conf.json`. Used by `npm run start:prod`, which builds first.
//
// Own port on purpose: a service worker stays registered for its origin, and on :4200 it would
// keep serving this build to `npm start`. The backend must allow the origin (FRONTEND_URL).
//
// The pages get the Content Security Policy of the Caddyfile, read from it (same header name: Report-Only or
// enforced), so a violation shows up here and in the e2e suite (which fails on one) before production.
//
// With TLS_CERT and TLS_KEY (paths of PEM files) it serves HTTPS instead, as Caddy does: the e2e stack
// uses it, because WebKit keeps no `Secure` cookie (the refresh cookie in production) over HTTP.

import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { extname, join, normalize } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = join(ROOT, 'dist/crociata_nera/browser');
const PORT = Number(process.env.PORT ?? 4400);
// API_TARGET (e.g. http://127.0.0.1:3110) replaces the targets of proxy.conf.json: the e2e stack
// (e2e/stack) runs its own backend, never the development one on :3001.
const PROXY = Object.entries(JSON.parse(readFileSync(join(ROOT, 'proxy.conf.json'), 'utf8'))).map(
  ([prefix, { target }]) => ({ prefix, target: new URL(process.env.API_TARGET ?? target) }),
);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.otf': 'font/otf',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
};
// The app's policy in deploy/Caddyfile (`header @not_docs Content-Security-Policy… "…"`), reported to the
// backend through the proxy like in production.
const CSP = readFileSync(join(ROOT, 'deploy/Caddyfile'), 'utf8').match(
  /^\s*header @not_docs (Content-Security-Policy(?:-Report-Only)?) "([^"]+)"/m,
);
if (!CSP) throw new Error('No Content Security Policy found in deploy/Caddyfile');
const [, CSP_HEADER] = CSP;
// The service worker fetches what the pages it controls load (Swagger UI's too) under connect-src of the app's
// policy: every external host of either policy must be there, or it breaks once the policy is enforced.
{
  const caddyfile = readFileSync(join(ROOT, 'deploy/Caddyfile'), 'utf8');
  const connect = CSP[2].match(/(?:^|; )connect-src ([^;]*)/)?.[1].split(' ') ?? [];
  const policies = [...caddyfile.matchAll(/^\s*header \S+ Content-Security-Policy(?:-Report-Only)? "([^"]+)"/gm)].map((m) => m[1]);
  const missing = [...new Set(policies.join(' ').match(/https:\/\/[^\s;']+/g) ?? [])].filter((h) => !connect.includes(h));
  if (missing.length) {
    throw new Error(`deploy/Caddyfile: connect-src of the app's policy lacks ${missing.join(', ')} (fetched by the service worker)`);
  }
}
// CSP_EXTRA_IMG_SRC (an origin) is one more source of pictures: the e2e stack's fake game API, which
// serves the clan badges of api-assets.clashofclans.com.
const CSP_POLICY = process.env.CSP_EXTRA_IMG_SRC
  ? CSP[2].replace(/(^|; )img-src /, `$1img-src ${process.env.CSP_EXTRA_IMG_SRC} `)
  : CSP[2];

// Same rule as deploy/Caddyfile: hashed bundles are immutable, everything else is revalidated.
const HASHED = /-[0-9a-zA-Z_-]{8}\.(js|css)$/;

function forward(req, res, target) {
  const upstream = request(
    {
      host: target.hostname,
      port: target.port,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, host: target.host },
    },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    },
  );
  upstream.on('error', () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}

function serveFile(res, path) {
  res.writeHead(200, {
    'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream',
    'Cache-Control': HASHED.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache',
    [CSP_HEADER]: CSP_POLICY,
  });
  createReadStream(path).pipe(res);
}

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

const TLS =
  process.env.TLS_CERT && process.env.TLS_KEY
    ? { cert: readFileSync(process.env.TLS_CERT), key: readFileSync(process.env.TLS_KEY) }
    : null;

function handle(req, res) {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  const proxy = PROXY.find(({ prefix }) => path === prefix || path.startsWith(`${prefix}/`));
  if (proxy) return forward(req, res, proxy.target);

  const file = join(DIST, normalize(path));
  if (file.startsWith(DIST) && isFile(file)) return serveFile(res, file);
  // As in the Caddyfile: a missing ngsw.json is a 404 (the service worker then removes itself).
  if (path === '/ngsw.json') {
    res.writeHead(404, { 'Cache-Control': 'no-cache' });
    return res.end();
  }
  serveFile(res, join(DIST, 'index.html'));
}

(TLS ? createTlsServer(TLS, handle) : createServer(handle)).listen(PORT, () => {
  console.log(
    `Production build on ${TLS ? 'https' : 'http'}://localhost:${PORT} (APIs: ${PROXY.map((p) => `${p.prefix} → ${p.target.host}`).join(', ')})`,
  );
});
