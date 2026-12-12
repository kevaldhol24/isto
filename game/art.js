// All artwork is drawn in code (SVG) so the game ships with no image files.
// Look: a Kutch-embroidered cloth board with mirror work, laid on a dark teak floor;
// Sankheda-style lacquered pieces with gold bands; real cowrie shells.
import { PATHS, SAFE } from '../src/engine.js';

/** Board geometry, in SVG units. Pieces use the same numbers to find squares. */
export const B = { size: 560, pad: 30, cell: 100 };
export const cellCenter = (cell) => {
  const r = (cell / 5) | 0, c = cell % 5;
  return { x: B.pad + c * B.cell + B.cell / 2, y: B.pad + r * B.cell + B.cell / 2 };
};

/** Player colours: lacquer base, light, dark, and a readable ink for text on them. */
export const COLORS = [
  { id: 'peacock', name: 'Peacock', base: '#14a3a0', light: '#7ee0d6', dark: '#05514f', ink: '#ffffff' },
  { id: 'turmeric', name: 'Turmeric', base: '#f0ac1c', light: '#ffe48a', dark: '#8a5300', ink: '#3a2000' },
  { id: 'ivory', name: 'Ivory', base: '#efe3c8', light: '#ffffff', dark: '#8f7c5a', ink: '#3a2a10' },
  { id: 'indigo', name: 'Indigo', base: '#4058e0', light: '#a9b6ff', dark: '#18227a', ink: '#ffffff' },
];

/** Shared gradients and patterns, inserted once into the page. */
export function defsSVG() {
  const piece = COLORS.map((c, i) => `
    <linearGradient id="pg${i}" x1="0" x2="1">
      <stop offset="0" stop-color="${c.dark}"/><stop offset=".28" stop-color="${c.base}"/>
      <stop offset=".42" stop-color="${c.light}"/><stop offset=".62" stop-color="${c.base}"/>
      <stop offset="1" stop-color="${c.dark}"/></linearGradient>
    <radialGradient id="ph${i}" cx=".38" cy=".32" r=".75">
      <stop offset="0" stop-color="${c.light}"/><stop offset=".5" stop-color="${c.base}"/>
      <stop offset="1" stop-color="${c.dark}"/></radialGradient>`).join('');
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
    ${piece}
    <linearGradient id="gold" x1="0" x2="1"><stop offset="0" stop-color="#8a5a12"/><stop offset=".45" stop-color="#ffe9a3"/><stop offset=".7" stop-color="#d9a640"/><stop offset="1" stop-color="#7a4c0c"/></linearGradient>
    <radialGradient id="mirror" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#d6dde6"/><stop offset=".7" stop-color="#8592a3"/><stop offset="1" stop-color="#3e4756"/></radialGradient>
    <radialGradient id="shellBack" cx=".36" cy=".28" r=".85"><stop offset="0" stop-color="#fffaf0"/><stop offset=".35" stop-color="#f1dfb8"/><stop offset=".75" stop-color="#c99a5c"/><stop offset="1" stop-color="#8d6234"/></radialGradient>
    <radialGradient id="shellBelly" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#fffdf6"/><stop offset=".7" stop-color="#efe4cc"/><stop offset="1" stop-color="#c8b48c"/></radialGradient>
    <linearGradient id="slit" x1="0" x2="1"><stop offset="0" stop-color="#2a1608"/><stop offset=".5" stop-color="#5a3216"/><stop offset="1" stop-color="#2a1608"/></linearGradient>
    <pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse">
      <path d="M0 3h6M3 0v6" stroke="#000" stroke-opacity=".09" stroke-width="1"/>
      <path d="M0 0l6 6" stroke="#fff" stroke-opacity=".035" stroke-width="1"/></pattern>
    <radialGradient id="clothShade" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></radialGradient>
  </defs></svg>`;
}

const mirror = (x, y, r, thread = '#f6c445') =>
  `<circle cx="${x}" cy="${y}" r="${r + 2.2}" fill="none" stroke="${thread}" stroke-width="2.2" stroke-dasharray="2.4 1.6"/>` +
  `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#mirror)"/>` +
  `<circle cx="${x - r * 0.35}" cy="${y - r * 0.38}" r="${r * 0.28}" fill="#fff" opacity=".85"/>`;

const stitch = (d, color, w = 2.4, dash = '5 3.2') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linecap="round"/>`;

/** The embroidered border band (one side), repeated by rotation. */
function borderSide() {
  let s = '';
  const y = B.pad / 2;
  // small triangles (saffron/magenta) alternating with mirrors along the band
  for (let x = B.pad + 20; x < B.size - B.pad - 10; x += 40) {
    s += mirror(x, y, 4.2, '#f6c445');
    s += `<path d="M${x + 12} ${y + 7}L${x + 20} ${y - 7}L${x + 28} ${y + 7}Z" fill="#d9246b" stroke="#ff8fb5" stroke-width="1" stroke-dasharray="2 1.5"/>`;
    s += `<path d="M${x + 15.5} ${y + 4.5}L${x + 20} ${y - 3}L${x + 24.5} ${y + 4.5}Z" fill="#f3a21b"/>`;
  }
  s += stitch(`M${B.pad} 4H${B.size - B.pad}`, '#f6c445', 1.6, '3 2.4');
  s += stitch(`M${B.pad} ${B.pad - 4}H${B.size - B.pad}`, '#f6c445', 1.6, '3 2.4');
  return s;
}

function corner(x, y) {
  let s = `<circle cx="${x}" cy="${y}" r="12.5" fill="#1a0c10"/>`;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    s += `<ellipse cx="${x + Math.cos(a) * 8.5}" cy="${y + Math.sin(a) * 8.5}" rx="3.6" ry="1.9" transform="rotate(${(a * 180) / Math.PI} ${x + Math.cos(a) * 8.5} ${y + Math.sin(a) * 8.5})" fill="${i % 2 ? '#f3a21b' : '#d9246b'}"/>`;
  }
  return s + mirror(x, y, 4.6, '#fff1c2');
}

/** Home medallion in the centre square. */
function homeMedallion() {
  const { x, y } = cellCenter(12);
  let s = `<circle cx="${x}" cy="${y}" r="40" fill="#5a0d1d"/>`;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const px = x + Math.cos(a) * 27, py = y + Math.sin(a) * 27;
    s += `<ellipse cx="${px}" cy="${py}" rx="10" ry="4.6" transform="rotate(${(a * 180) / Math.PI} ${px} ${py})" fill="${i % 2 ? '#f3a21b' : '#e8336f'}" stroke="#ffd36b" stroke-width=".8" stroke-dasharray="1.6 1.2"/>`;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    s += mirror(x + Math.cos(a) * 41, y + Math.sin(a) * 41, 3.2, '#ffd36b');
  }
  s += `<circle cx="${x}" cy="${y}" r="15" fill="#2b0710" stroke="#f6c445" stroke-width="2" stroke-dasharray="3 2"/>`;
  s += mirror(x, y, 8.5, '#fff1c2');
  return s;
}

function crossMark(cell) {
  const { x, y } = cellCenter(cell);
  const d = 34;
  return '<g opacity=".72">' + stitch(`M${x - d} ${y - d}L${x + d} ${y + d}M${x + d} ${y - d}L${x - d} ${y + d}`, '#fff3d6', 3.4, '6 3.4') +
    stitch(`M${x - d + 5} ${y - d}L${x + d} ${y + d - 5}M${x + d - 5} ${y - d}L${x - d} ${y + d - 5}`, '#f3a21b', 1.4, '3 3') +
    mirror(x, y, 6, '#fff3d6') + '</g>';
}

/** Small stitched chevrons that show which way pawns travel (outer anticlockwise, inner clockwise). */
function routeHints() {
  let s = '';
  const p0 = PATHS[0];
  const arrowAt = (i, color) => {
    const a = cellCenter(p0[i]), b = cellCenter(p0[i + 1]);
    // sit inside square i, near the edge it leaves by, so the chevron never lies on a grid line
    const mx = a.x + (b.x - a.x) * 0.3, my = a.y + (b.y - a.y) * 0.3, ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    return `<path d="M-6 -7L3 0L-6 7" transform="translate(${mx} ${my}) rotate(${ang})" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>`;
  };
  // every outer edge and the inner ring (path is rotation-symmetric for all seats)
  for (const i of [1, 5, 9, 13]) s += arrowAt(i, '#ffd36b');
  for (const i of [17, 19, 21]) s += arrowAt(i, '#ff9cc0');
  return s;
}

/** Full board SVG. Start squares get a subtle tint of their seat's colour. */
export function boardSVG(seatColors = {}) {
  const S = B.size;
  let cells = '';
  for (let cell = 0; cell < 25; cell++) {
    const r = (cell / 5) | 0, c = cell % 5;
    const x = B.pad + c * B.cell, y = B.pad + r * B.cell;
    const inner = r >= 1 && r <= 3 && c >= 1 && c <= 3 && cell !== 12;
    cells += `<rect x="${x}" y="${y}" width="${B.cell}" height="${B.cell}" fill="${inner ? '#7a1424' : '#931b2d'}"/>`;
  }
  let tints = '';
  for (const [seat, col] of Object.entries(seatColors)) {
    const { x, y } = cellCenter(PATHS[seat][0]);
    tints += `<rect x="${x - 46}" y="${y - 46}" width="92" height="92" rx="10" fill="${col}" opacity=".16"/>` +
      `<rect x="${x - 44}" y="${y - 44}" width="88" height="88" rx="9" fill="none" stroke="${col}" stroke-width="2.2" stroke-dasharray="5 3" opacity=".75"/>`;
  }
  let grid = '';
  for (let i = 0; i <= 5; i++) {
    const p = B.pad + i * B.cell;
    grid += stitch(`M${B.pad} ${p}H${S - B.pad}`, '#f6c445', 2.6) + stitch(`M${p} ${B.pad}V${S - B.pad}`, '#f6c445', 2.6);
  }
  // inner ring outline in magenta thread, to read the second lap
  const a = B.pad + B.cell + 6, w = 3 * B.cell - 12;
  grid += `<rect x="${a}" y="${a}" width="${w}" height="${w}" fill="none" stroke="#ff7aa8" stroke-width="2" stroke-dasharray="2 4" opacity=".7"/>`;
  let crosses = '';
  for (let cell = 0; cell < 25; cell++) if (SAFE[cell] && cell !== 12) crosses += crossMark(cell);
  let border = `<rect x="0" y="0" width="${S}" height="${S}" rx="14" fill="#1a0c10"/>`;
  for (let k = 0; k < 4; k++) border += `<g transform="rotate(${k * 90} ${S / 2} ${S / 2})">${borderSide()}</g>`;
  border += corner(B.pad / 2, B.pad / 2) + corner(S - B.pad / 2, B.pad / 2) + corner(B.pad / 2, S - B.pad / 2) + corner(S - B.pad / 2, S - B.pad / 2);
  return `<svg viewBox="0 0 ${S} ${S}" class="board-svg" aria-hidden="true">
    ${border}${cells}
    <rect x="${B.pad}" y="${B.pad}" width="${S - 2 * B.pad}" height="${S - 2 * B.pad}" fill="url(#weave)"/>
    ${tints}${routeHints()}${grid}${crosses}${homeMedallion()}
    <rect x="0" y="0" width="${S}" height="${S}" rx="14" fill="url(#clothShade)" pointer-events="none"/>
  </svg>`;
}

/** A lacquered Sankheda-style piece, 3/4 view. colorIndex picks the gradient. */
export function pieceSVG(ci) {
  return `<svg viewBox="0 0 60 80" class="piece-svg" aria-hidden="true">
    <ellipse cx="30" cy="70" rx="19" ry="6.5" fill="#000" opacity=".0"/>
    <path d="M11 66 Q11 59 19 57.5 Q23 54 22 50 L38 50 Q37 54 41 57.5 Q49 59 49 66 Q49 72 30 72 Q11 72 11 66Z" fill="url(#pg${ci})"/>
    <ellipse cx="30" cy="66" rx="19" ry="5.6" fill="none" stroke="url(#gold)" stroke-width="1.6"/>
    <ellipse cx="30" cy="44" rx="13.5" ry="13" fill="url(#pg${ci})"/>
    <path d="M18.5 41 Q30 47 41.5 41" fill="none" stroke="url(#gold)" stroke-width="1.5"/>
    <path d="M19.5 46 Q30 52 40.5 46" fill="none" stroke="url(#gold)" stroke-width=".9" stroke-dasharray="1.4 1.4"/>
    <ellipse cx="30" cy="30.5" rx="10.5" ry="3.6" fill="url(#gold)"/>
    <circle cx="30" cy="20" r="9.5" fill="url(#ph${ci})"/>
    <ellipse cx="26.5" cy="16.2" rx="3.2" ry="2.2" fill="#fff" opacity=".75"/>
    <path d="M24 36 Q22 44 25 52" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}

/** Cowrie, top view. up = mouth (toothed slit) facing up. */
export function shellSVG(up) {
  if (up) {
    let teeth = '';
    for (let i = 0; i < 9; i++) {
      const y = 18 + i * 6;
      teeth += `<path d="M27 ${y}h-5.5M33 ${y}h5.5" stroke="#b39566" stroke-width="2.2" stroke-linecap="round"/>`;
    }
    return `<svg viewBox="0 0 60 84" class="shell-svg" aria-hidden="true">
      <ellipse cx="30" cy="42" rx="25" ry="37" fill="url(#shellBelly)" stroke="#a88a5c" stroke-width="1.5"/>
      <ellipse cx="30" cy="42" rx="17" ry="30" fill="none" stroke="#d8c7a2" stroke-width="2"/>
      ${teeth}
      <path d="M30 8C24 26 24 58 30 76C36 58 36 26 30 8Z" fill="url(#slit)"/>
      <path d="M30 14C27.5 30 27.5 54 30 70" stroke="#000" stroke-opacity=".5" stroke-width="1.2" fill="none"/>
      <ellipse cx="21" cy="26" rx="4" ry="9" fill="#fff" opacity=".6"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 60 84" class="shell-svg" aria-hidden="true">
    <ellipse cx="30" cy="42" rx="25" ry="37" fill="url(#shellBack)" stroke="#8d6234" stroke-width="1.5"/>
    <path d="M10 32Q30 26 50 32M8 48Q30 42 52 48" stroke="#a0703c" stroke-opacity=".35" stroke-width="5" fill="none"/>
    ${[[22, 22, 2.6], [37, 19, 2], [41, 35, 2.8], [18, 41, 2.3], [33, 54, 3], [24, 63, 2], [42, 58, 1.8], [30, 36, 1.6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#9a6a38" opacity=".45"/>`).join('')}
    <path d="M30 6C38 30 38 56 30 78" stroke="#fff" stroke-opacity=".55" stroke-width="1.6" fill="none"/>
    <ellipse cx="21" cy="24" rx="6" ry="11" fill="#fff" opacity=".55"/>
  </svg>`;
}

/** Characters: one per bot personality. Original, drawn as embroidered medallions. */
export const CHARACTERS = {
  balanced: { name: 'Masi', role: 'Steady and sharp', thread: '#f3a21b', bg: ['#3c1a5a', '#1e0b30'], motif: 'lotus',
    lines: { capture: ['Fair and square.', 'That one was mine.'], captured: ['Well played.', 'Hm. Noted.'], eight: ['Ashta!'], home: ['One more home.'], win: ['Good game, beta.'] } },
  camper: { name: 'Dadi', role: 'Waits on the crosses', thread: '#ff8fb5', bg: ['#5a1a2a', '#2a0812'], motif: 'diya',
    lines: { capture: ['Patience pays.', 'I was waiting for you.'], captured: ['Hmph.', 'In my day…'], eight: ['Ashta! See?'], home: ['Slowly, slowly.'], win: ['Patience wins, always.'] } },
  runner: { name: 'Chintu', role: 'Always racing home', thread: '#7ee0d6', bg: ['#0c4a4a', '#04211f'], motif: 'kite',
    lines: { capture: ['Oops, sorry!', 'Out of my way!'], captured: ['Noooo!', 'Not fair!'], eight: ['Ashta! Zoom!'], home: ['Home! Next!'], win: ['Fastest wins!'] } },
  hunter: { name: 'Kaka', role: 'Hunts every pawn in reach', thread: '#ffd36b', bg: ['#4a2a08', '#211002'], motif: 'moustache',
    lines: { capture: ['Got you!', 'Back you go!', 'Ha! Cut!'], captured: ['Lucky throw.', 'I will remember that.'], eight: ['Ashta!'], home: ['Home, then hunting.'], win: ['Nobody escapes Kaka.'] } },
};

const motifs = {
  lotus: (c) => `<path d="M32 42c-6-4-9-10-8-17 4 2 7 5 8 9 1-4 4-7 8-9 1 7-2 13-8 17Z" fill="${c}"/><path d="M32 42c-9 0-15-4-17-10 5-1 10 0 13 3M32 42c9 0 15-4 17-10-5-1-10 0-13 3" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`,
  diya: (c) => `<path d="M18 36h28c-2 7-8 10-14 10s-12-3-14-10Z" fill="${c}"/><path d="M32 33c-4-4-3-9 0-13 3 4 4 9 0 13Z" fill="#ffd36b"/><path d="M32 31c-1.6-1.8-1.4-4 0-6 1.4 2 1.6 4.2 0 6Z" fill="#fff6d6"/>`,
  kite: (c) => `<path d="M32 16l11 13-11 15-11-15Z" fill="${c}"/><path d="M32 16v28M21 29h22" stroke="#04211f" stroke-width="1.6"/><path d="M32 44c-2 4 2 6 0 9" fill="none" stroke="${c}" stroke-width="1.6"/>`,
  moustache: (c) => `<path d="M32 33c-4-5-11-5-15 0 3 1 6 4 9 3 3 0 5-2 6-3Zm0 0c4-5 11-5 15 0-3 1-6 4-9 3-3 0-5-2-6-3Z" fill="${c}"/><circle cx="24" cy="24" r="2.4" fill="${c}"/><circle cx="40" cy="24" r="2.4" fill="${c}"/>`,
};

export function avatarSVG(key, colorIndex) {
  const ch = CHARACTERS[key];
  const ring = COLORS[colorIndex]?.base ?? ch.thread;
  return `<svg viewBox="0 0 64 64" class="avatar-svg" aria-hidden="true">
    <defs><radialGradient id="av-${key}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="${ch.bg[0]}"/><stop offset="1" stop-color="${ch.bg[1]}"/></radialGradient></defs>
    <circle cx="32" cy="32" r="31" fill="${ring}"/>
    <circle cx="32" cy="32" r="27.5" fill="url(#av-${key})"/>
    <circle cx="32" cy="32" r="24" fill="none" stroke="${ch.thread}" stroke-width="1.6" stroke-dasharray="3 2.2"/>
    ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = i * Math.PI / 4; return `<circle cx="${32 + Math.cos(a) * 24}" cy="${32 + Math.sin(a) * 24}" r="2" fill="url(#mirror)"/>`; }).join('')}
    <g transform="translate(0 2)">${motifs[ch.motif](ch.thread)}</g>
  </svg>`;
}

export const esc = (t) => String(t).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);

/** Avatar for a human player: the piece in a ring. */
export function humanAvatarSVG(colorIndex, label) {
  const c = COLORS[colorIndex];
  return `<svg viewBox="0 0 64 64" class="avatar-svg" aria-hidden="true">
    <circle cx="32" cy="32" r="31" fill="${c.base}"/><circle cx="32" cy="32" r="27.5" fill="#1d0d12"/>
    <circle cx="32" cy="32" r="24" fill="none" stroke="${c.light}" stroke-width="1.6" stroke-dasharray="3 2.2"/>
    <g transform="translate(15 7) scale(.57)">${pieceSVG(colorIndex).replace(/<\/?svg[^>]*>/g, '')}</g>
  </svg>`;
}
