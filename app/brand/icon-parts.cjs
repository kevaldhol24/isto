// Ishto app icon, drawn on Android's 108-unit adaptive-icon grid.
// The safe zone (always visible, any mask shape) is the circle r=33 round (54,54).
// Render to PNGs with: node app/brand/make-icons.cjs (uses the pre-installed Playwright)

const teeth = Array.from({ length: 9 }, (_, i) => {
  const y = 18 + i * 6;
  return `<path d="M27 ${y}h-5.5M33 ${y}h5.5" stroke="#b39566" stroke-width="2.2" stroke-linecap="round"/>`;
}).join('');

const shellDefs = `
  <radialGradient id="belly" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fffaf0"/><stop offset=".55" stop-color="#f1e5c8"/><stop offset="1" stop-color="#cdb58a"/></radialGradient>
  <linearGradient id="slit" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a1408"/><stop offset=".5" stop-color="#5a3216"/><stop offset="1" stop-color="#2a1408"/></linearGradient>
  <filter id="drop" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.2" stdDeviation="2" flood-color="#2a0208" flood-opacity=".6"/></filter>`;

const shell = `
  <g filter="url(#drop)">
    <ellipse cx="30" cy="42" rx="25" ry="37" fill="url(#belly)" stroke="#a88a5c" stroke-width="1.5"/>
    <ellipse cx="30" cy="42" rx="17" ry="30" fill="none" stroke="#d8c7a2" stroke-width="2"/>
    ${teeth}
    <path d="M30 8C24 26 24 58 30 76C36 58 36 26 30 8Z" fill="url(#slit)"/>
    <path d="M30 14C27.5 30 27.5 54 30 70" stroke="#000" stroke-opacity=".5" stroke-width="1.2" fill="none"/>
    <ellipse cx="21" cy="26" rx="4" ry="9" fill="#fff" opacity=".6"/>
  </g>`;

// Cowrie, mouth up, tilted, centred in the safe zone (about 52 units tall).
const fgShell = `<g transform="translate(54 55) rotate(-24) scale(.7) translate(-30 -42)">${shell}</g>`;

// Gold chain-stitch ring and four small "mirror" dots, like the Kutch board.
const ring = (r) => `
  <circle cx="54" cy="54" r="${r}" fill="none" stroke="#f6c445" stroke-width="2.2" stroke-dasharray="3.2 2.4" stroke-linecap="round" opacity=".95"/>
  ${[0, 90, 180, 270].map((a) => `<circle cx="${54 + r * Math.cos((a + 45) * Math.PI / 180)}" cy="${54 + r * Math.sin((a + 45) * Math.PI / 180)}" r="2.6" fill="#fff3cf" stroke="#f6c445" stroke-width="1"/>`).join('')}`;

const bgDefs = `<radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#c12a3f"/><stop offset=".6" stop-color="#931b2d"/><stop offset="1" stop-color="#5a0d1a"/></radialGradient>`;
const bgArt = `<rect width="108" height="108" fill="url(#bg)"/>
  <g opacity=".14" stroke="#f6c445" stroke-width=".8" fill="none">${Array.from({ length: 13 }, (_, i) => `<path d="M${i * 9 - 54} 0L${i * 9 + 54} 108M${i * 9 + 54} 0L${i * 9 - 54} 108"/>`).join('')}</g>`;

const svg = (inner, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><defs>${defs}</defs>${inner}</svg>`;

module.exports = {
  // Adaptive icon layers.
  background: svg(bgArt, bgDefs),
  foreground: svg(ring(32.5) + fgShell, shellDefs),
  // Android 13 themed icon: one-colour silhouette (system tints it).
  monochrome: svg(`<g transform="translate(54 55) rotate(-24) scale(.7) translate(-30 -42)"><ellipse cx="30" cy="42" rx="25" ry="37" fill="#000"/><path d="M30 8C24 26 24 58 30 76C36 58 36 26 30 8Z" fill="#fff"/></g>
    <circle cx="54" cy="54" r="32.5" fill="none" stroke="#000" stroke-width="2.2" stroke-dasharray="3.2 2.4"/>`, ''),
  // Full-bleed square (Play Store 512 icon, legacy launchers, web). Same art, cropped to the middle 72 units.
  full: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72"><defs>${bgDefs}${shellDefs}</defs>${bgArt}${ring(31)}${fgShell}</svg>`,
};
