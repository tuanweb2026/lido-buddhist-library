// Music and air generated in code (Web Audio):
// - Pentatonic zither (Karplus-Strong plucked strings)
// - Deep resonant temple bell (in-harmonic partials with long warm decay)
// - Gentle wind bed following the breeze
// Also provides deterministic OfflineAudioContext rendering (`renderOfflineWav(durationSec)`) for video export.

const SCALE = [0, 2, 4, 7, 9];
const BASE = 146.83; // D3

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pluck(ctx, freq, dur, r) {
  const sr = ctx.sampleRate, n = Math.floor(sr * dur), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const N = Math.max(2, Math.round(sr / freq)), line = new Float32Array(N);
  for (let i = 0; i < N; i++) line[i] = (r() * 2 - 1) * (0.6 + 0.4 * Math.sin((i / N) * Math.PI));
  let p = 0, prev = 0;
  const damp = 0.9985 - Math.min(0.006, freq / 200000);
  for (let i = 0; i < n; i++) {
    const cur = line[p], nxt = line[(p + 1) % N];
    const v = damp * (0.5 * (cur + nxt));
    line[p] = v * 0.98 + prev * 0.02;
    prev = v;
    d[i] = cur;
    p = (p + 1) % N;
  }
  const att = Math.floor(sr * 0.004);
  for (let i = 0; i < att; i++) d[i] *= i / att;
  return buf;
}

/** Synthesize a serene temple bronze bell buffer (fundamental + soft harmonic shimmer). */
function bellBuffer(ctx, f0 = 146.83, dur = 7.5) {
  const sr = ctx.sampleRate, n = Math.floor(sr * dur), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const partials = [[1.0, 0.55, 0.5], [2.0, 0.3, 0.7], [2.42, 0.22, 1.0], [3.01, 0.14, 1.3], [4.12, 0.08, 1.8]];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.025);
    let s = 0;
    for (const [m, a, dec] of partials) s += a * Math.exp(-t * dec) * Math.sin(2 * Math.PI * f0 * m * t);
    d[i] = s * env * 0.45;
  }
  return buf;
}

function hall(ctx, secs = 3.8) {
  const sr = ctx.sampleRate, n = Math.floor(sr * secs), b = ctx.createBuffer(2, n, sr), r = rng(7);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / n, 3.2);
  }
  return b;
}

function buildGraph(ctx, seed = 12) {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  const dry = ctx.createGain(); dry.gain.value = 0.75; dry.connect(master);
  const rev = ctx.createConvolver(); rev.buffer = hall(ctx);
  const wet = ctx.createGain(); wet.gain.value = 0.48;
  wet.connect(rev).connect(master);
  const r = rng(seed);
  const notes = [];
  for (let oct = 0; oct < 3; oct++) for (const s of SCALE) {
    const f = BASE * Math.pow(2, oct + s / 12);
    notes.push({ f, buf: pluck(ctx, f, oct === 0 ? 6 : 4.5, r) });
  }
  const bellBuf = bellBuffer(ctx, 146.83, 8.0);
  const wn = ctx.sampleRate * 4, wb = ctx.createBuffer(1, wn, ctx.sampleRate), wd = wb.getChannelData(0);
  let last = 0;
  for (let i = 0; i < wn; i++) { last = (last + 0.02 * (r() * 2 - 1)) / 1.02; wd[i] = last * 3.5; }
  const windSrc = ctx.createBufferSource(); windSrc.buffer = wb; windSrc.loop = true;
  const windBp = ctx.createBiquadFilter(); windBp.type = 'bandpass'; windBp.frequency.value = 400; windBp.Q.value = 0.75;
  const windGain = ctx.createGain(); windGain.gain.value = 0;
  windSrc.connect(windBp).connect(windGain).connect(master);
  windSrc.start(0);
  return { master, dry, wet, notes, bellBuf, windBp, windGain };
}

function scheduleNote(ctx, graph, noteIdx, t, vel, bend, r) {
  const note = graph.notes[Math.max(0, Math.min(graph.notes.length - 1, noteIdx))];
  const s = ctx.createBufferSource(); s.buffer = note.buf;
  const g = ctx.createGain(); g.gain.value = 0.24 * vel;
  s.playbackRate.setValueAtTime(1, t);
  if (bend) {
    s.playbackRate.linearRampToValueAtTime(1 + bend, t + 0.25);
    s.playbackRate.linearRampToValueAtTime(1, t + 0.7);
  }
  s.playbackRate.setTargetAtTime(1 + 0.004 * (r() - 0.5), t + 0.8, 0.3);
  if (ctx.createStereoPanner) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = (note.f / 600 - 0.5) * 0.55;
    s.connect(g).connect(pan);
    pan.connect(graph.dry); pan.connect(graph.wet);
  } else {
    s.connect(g); g.connect(graph.dry); g.connect(graph.wet);
  }
  s.start(t);
}

function scheduleBell(ctx, graph, t, vel = 0.38) {
  const s = ctx.createBufferSource(); s.buffer = graph.bellBuf;
  const g = ctx.createGain(); g.gain.value = vel;
  s.connect(g); g.connect(graph.dry); g.connect(graph.wet);
  s.start(t);
}

export class Music {
  constructor() { this.started = false; this.muted = false; }

  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.started = true;
    this.g = buildGraph(ctx, 12);
    this.g.master.gain.value = 0;
    this.g.master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 2.8);
    this.r = rng(108);
    this.idx = 9; this.left = 0; this.phrases = 0; this.bassStep = 0; this.chord = 0;
    this.chords = [0, 3, 1, 4];
    this.tBass = this.tMel = ctx.currentTime + 0.8;
    this.tBell = ctx.currentTime + 1.2;
    this.timer = setInterval(() => this.schedule(), 200);
  }

  schedule() {
    const ctx = this.ctx, r = this.r, B = 0.42;
    const ahead = ctx.currentTime + 1.5;
    while (this.tBell < ahead) {
      scheduleBell(ctx, this.g, this.tBell, 0.32);
      this.tBell += 13.5;
    }
    while (this.tBass < ahead) {
      const pat = [0, 3, 5, 3], root = this.chords[this.chord];
      (this.times ||= []).push(this.tBass); if (this.times.length > 400) this.times.shift();
      scheduleNote(ctx, this.g, root + pat[this.bassStep % 4], this.tBass, 0.42, 0, r);
      this.bassStep++;
      if (this.bassStep % 8 === 0) this.chord = (this.chord + (r() < 0.6 ? 1 : 2)) % this.chords.length;
      this.tBass += B * 2;
    }
    while (this.tMel < ahead) {
      if (this.left <= 0) {
        this.left = 7 + Math.floor(r() * 6);
        this.tMel += B * (1 + Math.floor(r() * 3));
        if (++this.phrases % 3 === 0) {
          const top = 10 + Math.floor(r() * 4);
          for (let q = 0; q < 7; q++) scheduleNote(ctx, this.g, top - 6 + q, this.tMel + q * 0.05, 0.32 + q * 0.04, 0, r);
          this.tMel += B * 2;
        }
      }
      const step = r() < 0.75 ? (r() < 0.5 ? -1 : 1) : (r() < 0.5 ? -2 : 2);
      this.idx = Math.max(6, Math.min(this.g.notes.length - 1, this.idx + step));
      const bend = r() < 0.18 ? (r() < 0.5 ? 0.06 : 0.1) : 0;
      (this.times ||= []).push(this.tMel); if (this.times.length > 400) this.times.shift();
      scheduleNote(ctx, this.g, this.idx, this.tMel, 0.72 + 0.22 * r(), bend, r);
      if (r() < 0.1) scheduleNote(ctx, this.g, this.idx + 1, this.tMel + B * 0.5, 0.45, 0, r);
      this.tMel += B * [1, 1, 1, 2, 2, 0.5][Math.floor(r() * 6)];
      this.left--;
    }
  }

  update(wind) {
    if (!this.started || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
    this.g.windGain.gain.setTargetAtTime(0.08 * wind * gust, t, 0.4);
    this.g.windBp.frequency.setTargetAtTime(320 + 240 * gust, t, 0.6);
  }

  toggle() {
    if (!this.started) { this.start(); return; }
    this.muted = !this.muted;
    this.g.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.3);
  }
}

/** Deterministic offline render of the full soundtrack to a 16-bit stereo WAV Uint8Array. */
export async function renderOfflineWav(durationSec = 44, sr = 44100) {
  const frames = Math.ceil(durationSec * sr);
  const ctx = new OfflineAudioContext(2, frames, sr);
  const graph = buildGraph(ctx, 12);
  graph.master.gain.setValueAtTime(0, 0);
  graph.master.gain.linearRampToValueAtTime(0.62, 2.5);
  graph.master.gain.setValueAtTime(0.62, Math.max(2.5, durationSec - 2.8));
  graph.master.gain.linearRampToValueAtTime(0, durationSec);

  // gentle wind swell across the video
  graph.windGain.gain.setValueAtTime(0.045, 0);
  for (let t = 0; t < durationSec; t += 0.5) {
    const gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
    graph.windGain.gain.linearRampToValueAtTime(0.075 * gust, t);
    graph.windBp.frequency.linearRampToValueAtTime(320 + 240 * gust, t);
  }

  // temple bell chimes at key story transitions
  for (const bt of [1.0, 14.8, 28.0, 39.5]) {
    if (bt < durationSec - 2) scheduleBell(ctx, graph, bt, 0.36);
  }

  const r = rng(108);
  const B = 0.42;
  const chords = [0, 3, 1, 4];
  let idx = 9, left = 0, phrases = 0, bassStep = 0, chord = 0;
  let tBass = 0.8, tMel = 0.8;
  while (tBass < durationSec - 1.5) {
    const pat = [0, 3, 5, 3], root = chords[chord];
    scheduleNote(ctx, graph, root + pat[bassStep % 4], tBass, 0.42, 0, r);
    bassStep++;
    if (bassStep % 8 === 0) chord = (chord + (r() < 0.6 ? 1 : 2)) % chords.length;
    tBass += B * 2;
  }
  while (tMel < durationSec - 1.8) {
    if (left <= 0) {
      left = 7 + Math.floor(r() * 6);
      tMel += B * (1 + Math.floor(r() * 3));
      if (++phrases % 3 === 0 && tMel < durationSec - 3) {
        const top = 10 + Math.floor(r() * 4);
        for (let q = 0; q < 7; q++) scheduleNote(ctx, graph, top - 6 + q, tMel + q * 0.05, 0.32 + q * 0.04, 0, r);
        tMel += B * 2;
      }
    }
    const step = r() < 0.75 ? (r() < 0.5 ? -1 : 1) : (r() < 0.5 ? -2 : 2);
    idx = Math.max(6, Math.min(graph.notes.length - 1, idx + step));
    const bend = r() < 0.18 ? (r() < 0.5 ? 0.06 : 0.1) : 0;
    scheduleNote(ctx, graph, idx, tMel, 0.72 + 0.22 * r(), bend, r);
    if (r() < 0.1 && tMel + B * 0.5 < durationSec - 1.5) scheduleNote(ctx, graph, idx + 1, tMel + B * 0.5, 0.45, 0, r);
    tMel += B * [1, 1, 1, 2, 2, 0.5][Math.floor(r() * 6)];
    left--;
  }

  const ab = await ctx.startRendering();
  const L = ab.getChannelData(0), R = ab.getChannelData(1);
  const len = L.length, buf = new ArrayBuffer(44 + len * 4), v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + len * 4, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  ws(36, 'data'); v.setUint32(40, len * 4, true);
  let off = 44;
  for (let i = 0; i < len; i++) {
    const sl = Math.max(-1, Math.min(1, L[i])), srV = Math.max(-1, Math.min(1, R[i]));
    v.setInt16(off, sl < 0 ? sl * 32768 : sl * 32767, true);
    v.setInt16(off + 2, srV < 0 ? srV * 32768 : srV * 32767, true);
    off += 4;
  }
  return new Uint8Array(buf);
}
