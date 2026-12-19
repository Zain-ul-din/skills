// Small offline synthesiser: every sound is computed, so there is no sample or track to license.
// const s = require("./synth.cjs")({ duration }); s.pluck(0.1, 63); s.write("score.wav");
module.exports = function synth({ duration, seed = 7 }) {
  const SR = 48000, N = Math.round(duration * SR), dry = [new Float64Array(N), new Float64Array(N)], wet = [new Float64Array(N), new Float64Array(N)], gates = [];
  const TAU = 2 * Math.PI, hz = (m) => 440 * 2 ** ((m - 69) / 12), rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };
  /** Adds fn(seconds) at time t. pan -1..1, send = reverb amount. */
  function put(t, len, fn, { pan = 0, send = 0.3, gain = 1 } = {}) {
    const a = Math.round(t * SR), n = Math.round(len * SR), L = Math.cos(((pan + 1) * Math.PI) / 4), R = Math.sin(((pan + 1) * Math.PI) / 4), fade = Math.min(0.05, len / 4);
    for (let i = 0; i < n && a + i < N; i++) { const s = i / SR, v = fn(s) * gain * Math.min(1, (len - s) / fade); if (a + i < 0) continue; dry[0][a + i] += v * L; dry[1][a + i] += v * R; wet[0][a + i] += v * L * send; wet[1][a + i] += v * R * send; }
  }
  const attack = (s, a) => Math.min(1, s / a);
  const api = {
    put, hz, rnd,
    /** Plucked string. The melodic voice for fast cuts. */
    pluck(t, m, gain = 0.2, pan = 0, length = 1) { const f = hz(m); put(t, 3 * length, (s) => { let v = 0; for (let h = 1; h <= 8; h++) { const p = f * h; if (p > 9000) break; v += (Math.sin(TAU * p * s) * Math.exp((-s * (1.2 + h)) / length)) / h ** 1.3; } return v * attack(s, 0.004); }, { pan, send: 0.45, gain }); },
    /** Felt piano: soft, low, no pick noise. Sits under interface sounds. */
    felt(t, m, gain = 0.12, pan = 0) { const f = hz(m); put(t, 2.4, (s) => (Math.sin(TAU * f * s) * Math.exp(-s * 2.1) + 0.28 * Math.sin(TAU * f * 2 * s) * Math.exp(-s * 3.6) + 0.07 * Math.sin(TAU * f * 3 * s) * Math.exp(-s * 6)) * attack(s, 0.008), { pan, send: 0.5, gain }); },
    /** Sustained chord. */
    pad(t, len, notes, gain = 0.035) { notes.forEach((m, k) => { const f = hz(m); put(t, len, (s) => (Math.sin(TAU * f * s) + 0.35 * Math.sin(TAU * f * 2 * s) + 0.5 * Math.sin(TAU * f * 0.997 * s)) * attack(s, 0.5) * Math.min(1, (len - s) / 0.7), { pan: notes.length > 1 ? (k / (notes.length - 1)) * 1.2 - 0.6 : 0, send: 0.35, gain }); }); },
    /** Low drum. */
    thump(t, gain = 0.2, { from = 110, to = 46, decay = 9 } = {}) { let ph = 0; put(t, decay < 4 ? 1.8 : 0.6, (s) => { ph += (TAU * (to + (from - to) * Math.exp(-s * 34))) / SR; return Math.sin(ph) * Math.exp(-s * decay) * attack(s, 0.002); }, { send: 0.06, gain }); },
    /** Rising low chord between two times; opens slowly and stays dark, so it builds without hiss. */
    swell(from, to, notes, gain = 0.05) { const len = to - from; notes.forEach((m, k) => { const f = hz(m); let ph = Math.abs(rnd()), a = 0, b = 0; put(from, len, (s) => { const p = s / len, c = 1 - Math.exp((-TAU * (160 + 1500 * p ** 2.2)) / SR); ph = (ph + f / SR) % 1; a += c * (2 * ph - 1 - a); b += c * (a - b); return b * p ** 1.9; }, { pan: k % 2 ? 0.6 : -0.6, send: 0.1, gain }); }); },
    /** Interface click: a firm press, a lighter release. */
    click(t, gain = 0.12) { for (const [o, g, f, body] of [[-0.03, 1, 1900, 190], [0.055, 0.5, 2600, 260]]) { let p = 0; put(t + o, 0.07, (s) => { const n = rnd(), h = n - p; p = n; return (h * 0.5 + Math.sin(TAU * f * s)) * Math.exp(-s * 210) + 0.9 * Math.sin(TAU * body * s) * Math.exp(-s * 70) * attack(s, 0.001); }, { send: 0.1, gain: gain * g }); } },
    /** One key press. */
    key(t, i = 0, gain = 0.12) { let p = 0; put(t, 0.06, (s) => { const n = rnd(), h = n - p; p = n; return (h * 0.5 + Math.sin(TAU * (1500 + 110 * (i % 4)) * s)) * Math.exp(-s * 210) + 0.8 * Math.sin(TAU * (210 + 14 * (i % 4)) * s) * Math.exp(-s * 75); }, { send: 0.1, gain: gain * (i % 2 ? 1.1 : 1) }); },
    /** Message sent, item added. */
    pop(t, gain = 0.2) { let ph = 0; put(t, 0.16, (s) => { ph += (TAU * (430 + 520 * Math.min(1, s / 0.06))) / SR; return Math.sin(ph) * Math.exp(-s * 26) * attack(s, 0.004); }, { gain }); },
    /** Shaker or bells as many tiny grains of filtered noise. Pitchless on purpose. */
    rattle(t, gain = 0.2, pan = 0) { const grains = Array.from({ length: 16 }, (_, i) => [(i / 16) * 0.13 + Math.abs(rnd()) * 0.02, 0.5 + 0.5 * Math.abs(rnd())]); let l = 0, b = 0, o = 0; const k = 2 * Math.sin((Math.PI * 4700) / SR); put(t, 0.42, (s) => { let e = 0; for (const [d, v] of grains) if (s > d) e += v * attack(s - d, 0.005) * Math.exp(-(s - d) * 34); l += k * b; const h = rnd() - l - 0.85 * b; b += k * h; o += 0.55 * (b - o); return o * e * Math.exp(-s * 6) * 0.3; }, { pan, send: 0.35, gain }); },
    /** Full silence between two times, reverb included. */
    silence(from, to) { gates.push([from, to]); },
    write(file) {
      const rev = [0, 1].map((ch) => {
        const comb = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((d) => ({ b: new Float64Array(Math.round(((d + ch * 23) * SR) / 44100)), i: 0, s: 0 })), all = [225, 556, 441, 341].map((d) => ({ b: new Float64Array(Math.round(((d + ch * 23) * SR) / 44100)), i: 0 })), o = new Float64Array(N);
        for (let n = 0; n < N; n++) { const x = (wet[ch][n] * 0.8 + wet[1 - ch][n] * 0.2) * 0.03; let y = 0; for (const c of comb) { const v = c.b[c.i]; c.s = v * 0.72 + c.s * 0.28; c.b[c.i] = x + c.s * 0.86; c.i = (c.i + 1) % c.b.length; y += v; } for (const a of all) { const v = a.b[a.i]; a.b[a.i] = y + v * 0.5; y = v - y; a.i = (a.i + 1) % a.b.length; } o[n] = y * 2.6; }
        return o;
      });
      const out = Buffer.alloc(44 + N * 6); out.write("RIFF", 0); out.writeUInt32LE(36 + N * 6, 4); out.write("WAVEfmt ", 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 6, 28); out.writeUInt16LE(6, 32); out.writeUInt16LE(24, 34); out.write("data", 36); out.writeUInt32LE(N * 6, 40);
      const mix = [0, 1].map((c) => dry[c].map((v, n) => { const t = n / SR; let g = Math.min(1, (N - n) / (SR * 0.35)); for (const [a, b] of gates) if (t >= a && t < b - 0.002) g *= Math.max(0, 1 - (t - a) / 0.06); return (v + rev[c][n]) * g; }));
      // Bring the mix near -15 LUFS-ish by RMS of its loud half, then soft-limit the peaks.
      const blocks = []; for (let n = 0; n + 4800 <= N; n += 4800) { let e = 0; for (let i = n; i < n + 4800; i++) e += mix[0][i] ** 2 + mix[1][i] ** 2; blocks.push(e / 9600); } blocks.sort((a, b) => b - a); const half = blocks.slice(0, Math.max(1, blocks.length >> 1)), rms = Math.sqrt(half.reduce((a, b) => a + b, 0) / half.length) || 1, g = 0.17 / rms;
      for (let n = 0; n < N; n++) for (const c of [0, 1]) { let v = mix[c][n] * g; const a = Math.abs(v); if (a > 0.6) v = Math.sign(v) * (0.6 + 0.25 * Math.tanh((a - 0.6) / 0.25)); out.writeIntLE(Math.round(v * 8388607), 44 + (n * 2 + c) * 3, 3); }
      require("node:fs").writeFileSync(file, out);
    },
  };
  return api;
};
