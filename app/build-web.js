// Copies the game (repo root) into app/www for Capacitor. No bundling: the same files
// GitHub Pages serves, minus docs, simulation, tests and the old prototype.
// Also adds Capacitor's runtime so game/native.js can reach the App plugin.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const www = join(here, 'www');

rmSync(www, { recursive: true, force: true });
mkdirSync(www);

const include = ['index.html', 'manifest.webmanifest', 'tuning.json', 'game', 'src', 'privacy.html', 'terms.html'];
for (const f of include) {
  const from = join(root, f);
  if (existsSync(from)) cpSync(from, join(www, f), { recursive: true });
}

cpSync(join(here, 'node_modules/@capacitor/core/dist/capacitor.js'), join(www, 'capacitor.js'));
const htmlPath = join(www, 'index.html');
let html = readFileSync(htmlPath, 'utf8');
if (!html.includes('src="capacitor.js"')) {
  html = html.replace('</head>', '<script src="capacitor.js"></script>\n</head>');
}
writeFileSync(htmlPath, html);
console.log('app/www ready:', include.filter((f) => existsSync(join(root, f))).join(', '), '+ capacitor.js');
