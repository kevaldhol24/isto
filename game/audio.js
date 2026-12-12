// Sound, synthesised with Web Audio: no audio files to download.
let ctx = null, master = null, enabled = true;

export function setSound(on) { enabled = on; if (master) master.gain.value = on ? 0.9 : 0; }
export const soundOn = () => enabled;

/** Must be called from a user gesture once (browsers block audio until then). */
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  } catch { ctx = null; }
}

function noiseBuffer() {
  if (noiseBuffer.b) return noiseBuffer.b;
  const len = ctx.sampleRate * 0.4, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return (noiseBuffer.b = b);
}

function env(g, t, a, peak, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
}

function tone(freq, t, { type = 'sine', peak = 0.3, attack = 0.004, decay = 0.25, detune = 0 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq; o.detune.value = detune;
  env(g, t, attack, peak, decay);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + attack + decay + 0.05);
}

function click(t, { freq = 3200, q = 6, peak = 0.35, decay = 0.04 } = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuffer(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  env(g, t, 0.001, peak, decay);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.3); s.stop(t + decay + 0.05);
}

const ok = () => enabled && ctx && ctx.state === 'running';

export const sfx = {
  /** Shells rattling in the hand, then scattering on cloth. */
  throw(duration = 0.7) {
    if (!ok()) return;
    const t0 = ctx.currentTime;
    for (let i = 0; i < 10; i++) click(t0 + i * 0.028 + Math.random() * 0.01, { freq: 2600 + Math.random() * 2400, peak: 0.12 + Math.random() * 0.1, decay: 0.03 });
    for (let i = 0; i < 9; i++) click(t0 + duration * (0.45 + Math.random() * 0.55), { freq: 1800 + Math.random() * 2600, q: 4, peak: 0.1 + Math.random() * 0.2, decay: 0.05 });
  },
  /** One shell settling. */
  land() { if (ok()) click(ctx.currentTime, { freq: 2200 + Math.random() * 900, peak: 0.25, decay: 0.06 }); },
  /** Wooden piece tapping a square. */
  hop(i = 0) {
    if (!ok()) return;
    const t = ctx.currentTime;
    tone(520 + (i % 4) * 30, t, { type: 'triangle', peak: 0.22, decay: 0.07 });
    click(t, { freq: 1400, q: 2, peak: 0.12, decay: 0.03 });
  },
  /** Capture: a knock and a falling whoosh. */
  capture() {
    if (!ok()) return;
    const t = ctx.currentTime;
    tone(150, t, { type: 'sine', peak: 0.6, decay: 0.35 });
    tone(95, t + 0.02, { type: 'triangle', peak: 0.35, decay: 0.4 });
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuffer(); f.type = 'bandpass'; f.Q.value = 1.5;
    f.frequency.setValueAtTime(2400, t + 0.05); f.frequency.exponentialRampToValueAtTime(300, t + 0.5);
    env(g, t + 0.05, 0.03, 0.25, 0.45);
    s.connect(f).connect(g).connect(master); s.start(t + 0.05); s.stop(t + 0.6);
  },
  /** A small temple bell for a pawn reaching home. */
  home() {
    if (!ok()) return;
    const t = ctx.currentTime;
    for (const [f, p] of [[880, 0.22], [1320, 0.12], [2210, 0.07], [2960, 0.04]]) tone(f, t, { peak: p, decay: 1.6, attack: 0.002 });
  },
  /** Extra throw: two quick rising plucks. */
  again() {
    if (!ok()) return;
    const t = ctx.currentTime;
    tone(660, t, { type: 'triangle', peak: 0.18, decay: 0.12 });
    tone(990, t + 0.09, { type: 'triangle', peak: 0.18, decay: 0.18 });
  },
  /** Your turn. */
  turn() { if (ok()) tone(740, ctx.currentTime, { type: 'sine', peak: 0.12, decay: 0.2 }); },
  /** UI tap. */
  tap() { if (ok()) click(ctx.currentTime, { freq: 2800, q: 3, peak: 0.12, decay: 0.025 }); },
  /** No move possible. */
  nope() { if (ok()) { const t = ctx.currentTime; tone(330, t, { type: 'triangle', peak: 0.14, decay: 0.12 }); tone(247, t + 0.1, { type: 'triangle', peak: 0.14, decay: 0.2 }); } },
  /** Win: a bright raga-like run (Bilawal scale) ending on a bell. */
  win() {
    if (!ok()) return;
    const t = ctx.currentTime, notes = [523, 587, 659, 784, 880, 1047];
    notes.forEach((f, i) => tone(f, t + i * 0.11, { type: 'triangle', peak: 0.2, decay: 0.35 }));
    for (const [f, p] of [[1047, 0.2], [1568, 0.1], [2093, 0.06]]) tone(f, t + 0.7, { peak: p, decay: 2.2 });
  },
  lose() {
    if (!ok()) return;
    const t = ctx.currentTime;
    [523, 494, 440, 392].forEach((f, i) => tone(f, t + i * 0.16, { type: 'triangle', peak: 0.16, decay: 0.4 }));
  },
};

export function buzz(ms) { try { if (enabled && navigator.vibrate) navigator.vibrate(ms); } catch { /* not supported */ } }
