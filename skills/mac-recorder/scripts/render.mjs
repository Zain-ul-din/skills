// Compositor: timeline.json + frames/ (in the cwd) -> 1080p60 MP4 with a Mac
// window, wallpaper, spring camera, vector cursor and click ripples.
// Rendering happens in POOL parallel Chrome pages (sub-pixel exact; sharp-based
// compositing rounds positions and makes slow camera settles step).
//
//   OUT=demo.mp4 SPEED=1.35 POOL=8 HOST=example.com node render.mjs
//   ONLY=12-16 renders just that output-time window (seconds) for previews.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(path.join(process.cwd(), "package.json"));
const { chromium } = require("playwright-core");

const WORK = process.cwd();
const STAGE = new URL("./stage.html", import.meta.url).pathname;
const OUT = process.env.OUT ?? path.join(WORK, "demo.mp4");
const FPS = 60, W = 1920, H = 1080;
const ONLY = process.env.ONLY ? process.env.ONLY.split("-").map(Number) : null;
const POOL = Number(process.env.POOL ?? 8);
const tl = JSON.parse(fs.readFileSync(path.join(WORK, "timeline.json"), "utf8"));
const { frames, events, cams, total } = tl;
const HOST = process.env.HOST ?? new URL(tl.base).host;

// Window geometry must match stage.html (16:10 viewport, e.g. 1440x900).
const CW = 1472, K = CW / tl.vw, OX = 224, OY = 62 + 36;
const toComp = (x, y) => ({ x: OX + x * K, y: OY + y * K });

// ---------- per-frame parameters (sequential: springs) ----------------------
function searchT(t) {
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (frames[m].t < t) lo = m + 1; else hi = m; }
  return lo;
}
const spring = (omega) => ({ x: 0, v: 0, step(target, dt) {
  const a = -2 * omega * this.v - omega * omega * (this.x - target); this.v += a * dt; this.x += this.v * dt; } });
const camX = spring(4.2), camY = spring(4.2), camS = spring(3.6);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeOut = (p) => 1 - Math.pow(1 - p, 3);

// SPEED > 1 plays the recording faster; springs and fades stay in output time.
const SPEED = Number(process.env.SPEED ?? 1);
const outTotal = total / SPEED;
const nOut = Math.floor((outTotal / 1000) * FPS), dt = 1 / FPS;
const jobs = [];
let camIdx = -1, init = false;
let shownKind = "default", pendingKind = "default", pendingSince = 0;
for (let i = 0; i < nOut; i++) {
  const tOut = (i / FPS) * 1000, t = tOut * SPEED;
  const lo = searchT(t), b = frames[lo], a = frames[Math.max(0, lo - 1)];
  const p = b.t === a.t ? 1 : clamp((t - a.t) / (b.t - a.t), 0, 1);
  const cur = { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
  // Cursor shape: switch only once the new shape has held for 70ms, so
  // crossing the gaps between links doesn't flicker hand/arrow.
  const rawKind = p < 0.5 ? a.kind : b.kind;
  if (rawKind !== pendingKind) { pendingKind = rawKind; pendingSince = t; }
  if (pendingKind !== shownKind && t - pendingSince >= 70) shownKind = pendingKind;
  const kind = shownKind;
  const f = Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b;
  const cp = toComp(cur.x, cur.y);

  while (camIdx + 1 < cams.length && cams[camIdx + 1].t <= t) camIdx++;
  const cam = cams[Math.max(0, camIdx)] ?? { scale: 1, focus: null };
  let target = { x: W / 2, y: H / 2 };
  if (cam.focus === "cursor") target = cp;
  else if (cam.focus) target = toComp(cam.focus.x, cam.focus.y);
  if (!init || (cam.snap && Math.abs(cam.t - t) < 20)) {
    camS.x = cam.scale; camX.x = target.x; camY.x = target.y; camS.v = camX.v = camY.v = 0; init = true;
  }
  camS.step(cam.scale, dt);
  const s = camS.x;
  camX.step(clamp(target.x, W / 2 / s, W - W / 2 / s), dt);
  camY.step(clamp(target.y, H / 2 / s, H - H / 2 / s), dt);
  const cx = clamp(camX.x, W / 2 / s, W - W / 2 / s), cy = clamp(camY.x, H / 2 / s, H - H / 2 / s);

  let cscale = Math.pow(s, -0.45), ripple = null;
  for (const e of events) {
    const d = t - e.t;
    if (d > -90 && d < 160) cscale *= 1 - 0.16 * Math.sin(Math.PI * clamp((d + 90) / 250, 0, 1));
    if (d >= 0 && d < 520) { const q = d / 520, ep = toComp(e.x, e.y); ripple = { ...ep, r: 10 + easeOut(q) * 26, o: 0.85 * (1 - q) }; }
  }
  const fade = Math.max(tOut < 350 ? 1 - tOut / 350 : 0, tOut > outTotal - 600 ? (tOut - (outTotal - 600)) / 600 : 0);
  if (ONLY && (tOut < ONLY[0] * 1000 || tOut > ONLY[1] * 1000)) continue;
  jobs.push({ file: f.file, url: f.url, s, cx, cy, cp, kind, cscale, ripple, fade });
}

// ---------- Chrome workers: sub-pixel exact compositing ---------------------
const browser = await chromium.launch({ channel: "chrome" });
const workers = await Promise.all(Array.from({ length: POOL }, async () => {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await ctx.newPage();
  await page.goto(`file://${STAGE}`);
  return { page, cdp: await ctx.newCDPSession(page) };
}));
async function compose(j, w) {
  await w.page.evaluate((s) => window.update(s), {
    src: `file://${path.join(WORK, "frames", j.file)}`, url: j.url, host: HOST, cam: { s: j.s, x: j.cx, y: j.cy },
    cx: j.cp.x, cy: j.cp.y, cscale: j.cscale, kind: j.kind, fade: j.fade,
    ripple: j.ripple && { x: j.ripple.x, y: j.ripple.y, s: j.ripple.r / 22, o: j.ripple.o },
  });
  const { data } = await w.cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 93 });
  return Buffer.from(data, "base64");
}

// ---------- pool + ordered pipe to ffmpeg -------------------------------------
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT], { stdio: ["pipe", "inherit", "inherit"] });

const results = new Map();
let next = 0, written = 0;
const started = Date.now();
async function flush() {
  while (results.has(written)) {
    const buf = results.get(written); results.delete(written);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    written++;
    if (written % 300 === 0) console.log(`${written}/${jobs.length} frames, ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }
}
await Promise.all(workers.map(async (w) => {
  while (next < jobs.length) {
    const i = next++;
    // Keep memory bounded if the head of the queue is slow.
    while (i - written > POOL * 6) await new Promise((r) => setTimeout(r, 5));
    results.set(i, await compose(jobs[i], w));
    await flush();
  }
}));
await flush();
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await browser.close();
console.log("wrote", OUT, `${jobs.length} frames in ${((Date.now() - started) / 1000).toFixed(0)}s`);
