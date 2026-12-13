// Copies the game (repo root) into web/public for the Cloudflare Worker's static assets (D-020).
// No bundling: the same files the Android app bundles (app/build-web.js), minus docs, simulation and tests.
import { cpSync, rmSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const out = join(here, 'public');

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
const include = ['index.html', 'manifest.webmanifest', 'tuning.json', 'game', 'src', 'privacy.html', 'terms.html'];
for (const f of include) {
  const from = join(root, f);
  if (existsSync(from)) cpSync(from, join(out, f), { recursive: true });
}
// Cache rules (Workers static assets read _headers). The game has no build hashes, so code and tuning are
// revalidated on every visit (cheap 304s); fonts and icons never change in place.
writeFileSync(join(out, '_headers'), `/*
  Cache-Control: no-cache
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/game/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/game/icons/*
  Cache-Control: public, max-age=604800
`);
console.log('web/public ready:', include.filter((f) => existsSync(join(root, f))).join(', '));
