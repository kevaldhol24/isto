// Renders the icon parts to every PNG the Android app, the Play listing and the web need.
// Run from anywhere: node app/brand/make-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const parts = require('./icon-parts.cjs');

const repo = path.join(__dirname, '..', '..');
const res = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  async function render(svg, size, out, { round = false, transparent = false } = {}) {
    const clip = round ? 'border-radius:50%;overflow:hidden;' : '';
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;${clip}">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div></body></html>`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, omitBackground: true });
  }
  for (const [d, k] of Object.entries(dens)) {
    const dir = path.join(res, `mipmap-${d}`);
    await render(parts.full, 48 * k, path.join(dir, 'ic_launcher.png'));
    await render(parts.full, 48 * k, path.join(dir, 'ic_launcher_round.png'), { round: true });
    await render(parts.foreground, 108 * k, path.join(dir, 'ic_launcher_foreground.png'));
    await render(parts.background, 108 * k, path.join(dir, 'ic_launcher_background.png'));
    await render(parts.monochrome, 108 * k, path.join(dir, 'ic_launcher_monochrome.png'));
  }
  const store = path.join(repo, 'store');
  await render(parts.full, 512, path.join(store, 'icon-512.png'));
  // Web / PWA icons
  await render(parts.full, 192, path.join(repo, 'game', 'icons', 'icon-192.png'));
  await render(parts.full, 512, path.join(repo, 'game', 'icons', 'icon-512.png'));
  await render(parts.background.replace('</svg>', parts.foreground.replace(/^<svg[^>]*>/, '').replace('</svg>', '') + '</svg>'), 512, path.join(repo, 'game', 'icons', 'icon-maskable-512.png'));
  await render(parts.full, 180, path.join(repo, 'game', 'icons', 'apple-touch-icon.png'));
  fs.writeFileSync(path.join(repo, 'game', 'icon.svg'), parts.full);
  await browser.close();
  console.log('icons written');
})();
