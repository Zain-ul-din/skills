#!/usr/bin/env node
// node check.cjs video.mp4   — reports what the eye and ear catch late: loop seams, jumps, dead time, hiss, loudness.
const { execFileSync, spawnSync } = require("node:child_process"), file = process.argv[2], run = (a) => execFileSync("ffmpeg", ["-v", "error", "-i", file, ...a, "-"], { maxBuffer: 2 ** 31 - 1 });
const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", file])), video = probe.streams.find((s) => s.codec_type === "video"), audio = probe.streams.some((s) => s.codec_type === "audio"), fps = eval(video.r_frame_rate);
const n = 320 * 180, raw = run(["-vf", "scale=320:180,format=gray", "-f", "rawvideo"]), count = raw.length / n, frame = (i) => raw.subarray(i * n, i * n + n), diff = (a, b) => { let s = 0; for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]); return s / n; };
const d = Array.from({ length: count - 1 }, (_, i) => diff(frame(i + 1), frame(i))), at = (i) => (i / fps).toFixed(2);
console.log(`${video.width}x${video.height} ${fps}fps ${at(count)}s`);
console.log(`loop seam: ${diff(frame(0), frame(count - 1)).toFixed(2)} (under 0.5 is invisible)`);
console.log("jumps (expected only at hard cuts):", d.flatMap((v, i) => (i && i < d.length - 1 && v > 0.8 && v > 2 * Math.max(d[i - 1], d[i + 1]) ? [at(i + 1)] : [])).join(" ") || "none");
const still = []; let from = 0; [...d, 9].forEach((v, i) => { if (v >= 0.004) { if (i - from >= fps * 0.3) still.push(`${at(from)}-${at(i)}`); from = i + 1; } }); console.log("dead time:", still.join(" ") || "none");
if (audio) {
  const b = run(["-vn", "-ac", "1", "-ar", "32000", "-af", "highpass=f=5000,highpass=f=5000", "-f", "f32le"]), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), hiss = [];
  for (let s = 0; s + 16000 <= x.length; s += 16000) { const e = []; for (let i = s; i < s + 16000; i += 320) { let v = 0; for (let j = 0; j < 320; j++) v += x[i + j] ** 2; e.push(v / 320); } const db = 10 * Math.log10(1e-12 + e.sort((p, q) => p - q)[25]); if (db > -45) hiss.push(`${s / 32000}s:${db.toFixed(0)}dB`); }
  console.log("steady hiss above 5kHz:", hiss.join(" ") || "none");
  const l = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" }).stderr; console.log("loudness:", l.match(/I:\s+(-?[\d.]+ LUFS)/g).pop(), " peak:", l.match(/Peak:\s+(-?[\d.]+ dBFS)/g).pop());
}
