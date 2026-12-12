// Renders store/feature-graphic.png and store/screenshots/phone-*.png.
// 1. Serve the repo root:  python3 -m http.server 8765
// 2. Raw phone shots (390x780 @3x) live in store/raw/ (capture-shots.cjs makes them).
// 3. node app/brand/make-store-art.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const repo = path.join(__dirname, '..', '..');
const base = 'http://localhost:8765/app/brand/store-art.html';

const SHOTS = [
  ['throw.png', 'Throw the cowries', 'Real shell odds. All four down is Ashta: move eight, throw again.'],
  ['capture.png', 'Capture rivals', 'Send them back to start. Crossed squares keep you safe.'],
  ['setup.png', 'Four characters', 'Patient Dadi, hunting Kaka, racing Chintu, steady Masi.'],
  ['result.png', 'Every game rated', 'Adaptive play keeps games close. Watch your rating climb.'],
  ['howto.png', 'Learn in a minute', 'Simple rules, real tactics. Pass and play with family.'],
  ['home.png', 'Gujarat on a cloth', 'Chowka Bara, Ashta Chamma. Offline, no ads, no account.'],
];

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 500 } });
  await p.goto(base + '?feature'); await p.waitForSelector('body[data-ready]'); await p.waitForTimeout(400);
  await p.screenshot({ path: path.join(repo, 'store', 'feature-graphic.png') });
  await p.setViewportSize({ width: 1080, height: 1920 });
  fs.mkdirSync(path.join(repo, 'store', 'screenshots'), { recursive: true });
  let i = 1;
  for (const [file, h, s] of SHOTS) {
    if (!fs.existsSync(path.join(repo, 'store', 'raw', file))) { console.log('skip (no raw shot):', file); continue; }
    await p.goto(`${base}?shot=${encodeURIComponent(file)}&h=${encodeURIComponent(h)}&s=${encodeURIComponent(s)}`);
    await p.waitForSelector('body[data-ready]'); await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(repo, 'store', 'screenshots', `phone-${i++}-${file}`) });
  }
  await b.close();
  console.log('store art written');
})();
