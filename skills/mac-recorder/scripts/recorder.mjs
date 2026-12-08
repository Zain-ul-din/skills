// Slow-motion recording engine. The page's clock (performance.now, Date.now,
// rAF, timers), CSS/WAAPI animations and Motion all run at `rate`; cursor,
// scroll and camera cues are driven on that same virtual clock. Every captured
// JPEG is tagged with the exact virtual time it was painted at, so render.mjs
// can resample to a perfect 60fps.
//
// Run from a work dir that has playwright-core installed (`pnpm add playwright-core`).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(path.join(process.cwd(), "package.json"));
const { chromium } = require("playwright-core");

const clockScript = ({ rate, initScript, hideCss }) => `(() => {
  const RATE = ${rate};
  const rp = performance.now.bind(performance);
  const base0 = rp();
  let goReal = null; // clock frozen until __go(): intros wait at frame 0
  const vnow = () => goReal === null ? base0 : base0 + (rp() - goReal) * RATE;
  performance.now = vnow;
  const rDateNow = Date.now.bind(Date); const d0 = rDateNow();
  Date.now = () => d0 + (vnow() - base0);
  const rRAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => rRAF(() => cb(vnow()));
  const rST = window.setTimeout.bind(window), rSI = window.setInterval.bind(window);
  window.setTimeout = (fn, d, ...a) => rST(fn, (Number(d) || 0) / RATE, ...a);
  window.setInterval = (fn, d, ...a) => rSI(fn, (Number(d) || 0) / RATE, ...a);
  window.__go = () => { if (goReal === null) goReal = rp(); };
  // Motion/Framer hand opacity+transform to WAAPI, which runs on the real
  // document timeline and ignores the clock above: fades would finish
  // instantly. Without it they animate in JS on the virtual clock.
  delete Element.prototype.animate;
  // In-page scroll on the virtual clock + the virtual time of the latest paint.
  let lastFrameV = base0;
  const tick = () => {
    lastFrameV = vnow();
    const sc = window.__scroll;
    if (sc) {
      const p = Math.min(1, (lastFrameV - sc.start) / sc.dur);
      window.scrollTo(0, sc.from + (sc.to - sc.from) * (-(Math.cos(Math.PI * p) - 1) / 2));
      if (p >= 1) window.__scroll = null;
    }
    rRAF(tick);
  };
  rRAF(tick);
  window.__scrollTo = (to, dur) => { window.__scroll = { from: window.scrollY, to, start: vnow(), dur }; };
  window.__frameT = () => (goReal === null ? 0 : lastFrameV - base0);
  window.__cursorAt = (x, y) => {
    let n = document.elementFromPoint(x, y);
    while (n && n !== document.body) { if (n.matches?.("a,button,[role=button],label,summary,select")) return "pointer"; n = n.parentElement; }
    return "default";
  };
  const style = () => { const s = document.createElement("style");
    s.textContent = "nextjs-portal{display:none!important} html{scroll-behavior:auto!important} *{cursor:none!important} ${hideCss}";
    document.documentElement.appendChild(s); };
  if (document.documentElement) style(); else document.addEventListener("DOMContentLoaded", style);
  ${initScript}
})();`;

export const ease = {
  inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  out: (p) => 1 - Math.pow(1 - p, 3),
  inOutSine: (p) => -(Math.cos(Math.PI * p) - 1) / 2,
};

/**
 * @param {object} o
 * @param {string} o.base            Site origin, e.g. http://localhost:3000
 * @param {number} [o.rate=0.08]     Slow-motion factor (real seconds per virtual second = 1/rate)
 * @param {{width:number,height:number}} [o.viewport]
 * @param {number} [o.dpr=2]         Capture density; 2 keeps text crisp at ~1.8x zoom
 * @param {string[]} [o.warmup]      Paths to visit at normal speed first (compile routes, cache images)
 * @param {string} [o.initScript]    Extra JS run before page scripts (e.g. dismiss consent via localStorage)
 * @param {string} [o.hideCss]       Extra CSS (hide dev overlays, cookie banners)
 * @param {{x:number,y:number}} [o.cursor] Starting cursor position (page px)
 */
export async function createRecorder(o) {
  const rate = o.rate ?? 0.08;
  const viewport = o.viewport ?? { width: 1440, height: 900 };
  const dpr = o.dpr ?? 2;
  const work = process.cwd();
  fs.rmSync(path.join(work, "frames"), { recursive: true, force: true });
  fs.mkdirSync(path.join(work, "frames"));

  const browser = await chromium.launch({ channel: "chrome", args: ["--disable-quic", "--hide-scrollbars"] });

  if (o.warmup?.length) {
    const warm = await browser.newContext({ viewport, deviceScaleFactor: dpr });
    if (o.initScript) await warm.addInitScript(o.initScript);
    const p = await warm.newPage();
    for (const u of o.warmup) {
      await p.goto(o.base + u, { waitUntil: "networkidle", timeout: 120000 });
      await p.evaluate(async () => { for (let y = 0; y < 6000; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } });
    }
    await warm.close();
  }

  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: "light" });
  await context.addInitScript(clockScript({ rate, initScript: o.initScript ?? "", hideCss: o.hideCss ?? "" }));
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Animation.enable");

  const frames = [], events = [], cams = [];
  let cur = o.cursor ?? { x: viewport.width * 0.8, y: viewport.height * 0.85 };
  let kind = "default", start = 0, n = 0;
  const T = () => (performance.now() - start) * rate; // virtual ms since begin()

  async function frame() {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86, optimizeForSpeed: true });
    const t = await page.evaluate(() => window.__frameT());
    const file = `f${String(n++).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(work, "frames", file), Buffer.from(data, "base64"));
    frames.push({ t, file, x: cur.x, y: cur.y, kind, url: new URL(page.url()).pathname });
  }
  async function hold(ms) { const end = T() + ms; while (T() < end) await frame(); }
  async function setMouse(x, y) {
    cur = { x, y };
    await page.mouse.move(x, y);
    kind = await page.evaluate(([x, y]) => window.__cursorAt(x, y), [x, y]);
  }
  /** Curved, eased move, like a hand on a mouse. bend 0 = straight. */
  async function moveTo(x, y, ms, { bend = 0.18, easing = ease.inOut } = {}) {
    const a = { ...cur }, s = T();
    const dx = x - a.x, dy = y - a.y;
    const c = { x: a.x + dx / 2 - dy * bend, y: a.y + dy / 2 + dx * bend };
    for (;;) {
      const p = Math.min(1, (T() - s) / ms), e = easing(p);
      await setMouse((1 - e) ** 2 * a.x + 2 * (1 - e) * e * c.x + e * e * x, (1 - e) ** 2 * a.y + 2 * (1 - e) * e * c.y + e * e * y);
      await frame();
      if (p >= 1) break;
    }
  }
  /** One eased lap of an ellipse (start at angle 0 = right edge). */
  async function orbit(center, rx, ry, ms) {
    await moveTo(center.x + rx, center.y, Math.min(500, ms / 6));
    const s = T();
    for (;;) {
      const p = Math.min(1, (T() - s) / ms), a = ease.inOutSine(p) * Math.PI * 2;
      await setMouse(center.x + rx * Math.cos(a), center.y - ry * Math.sin(a));
      await frame();
      if (p >= 1) break;
    }
  }
  /** Scroll runs inside the page on its clock, so main-thread stalls can't desync it. */
  async function scrollTo(y, ms) {
    await page.evaluate(([y, d]) => window.__scrollTo(y, d), [y, ms]);
    const end = T() + ms + 30;
    while (T() < end) {
      await page.mouse.move(cur.x, cur.y); // hover follows the content
      kind = await page.evaluate(([x, y]) => window.__cursorAt(x, y), [cur.x, cur.y]);
      await frame();
    }
  }
  async function click() {
    events.push({ type: "click", t: T(), x: cur.x, y: cur.y });
    await page.mouse.down(); await hold(70); await page.mouse.up();
  }
  /** Camera cue from now: scale + focus ({x,y} page px | "cursor" | null = centre). */
  const cam = (scale, focus = null, opts = {}) => cams.push({ t: T(), scale, focus, ...opts });
  /** Centre box of a locator, read only once it stops moving (in slow motion animations take ~10x longer). */
  async function box(locator) {
    let prev = null;
    for (let i = 0; i < 300; i++) {
      const b = await locator.boundingBox();
      if (b && prev && Math.abs(b.x - prev.x) + Math.abs(b.y - prev.y) + Math.abs(b.width - prev.width) < 0.5) {
        return { ...b, x: b.x + b.width / 2, y: b.y + b.height / 2 };
      }
      prev = b;
      await frame();
    }
    throw new Error("element never settled");
  }
  /** Keep capturing until the URL path matches (client-side nav), then at least minMs. */
  async function holdUntilPath(p, minMs = 0) {
    const s = T();
    while (new URL(page.url()).pathname !== p || T() - s < minMs) {
      await frame();
      if (T() - s > 8000) throw new Error("no navigation to " + p);
    }
  }
  /** Load the first page, then start the clock: t=0 is the first painted frame of its intro. */
  async function begin(firstPath = "/") {
    await page.goto(o.base + firstPath, { waitUntil: "networkidle", timeout: 120000 });
    await page.evaluate(() => document.fonts.ready);
    await cdp.send("Animation.setPlaybackRate", { playbackRate: rate });
    await page.waitForTimeout(500);
    await page.mouse.move(cur.x, cur.y);
    start = performance.now();
    await page.evaluate(() => window.__go());
  }
  async function finish() {
    frames.sort((a, b) => a.t - b.t);
    const total = T();
    fs.writeFileSync(path.join(work, "timeline.json"), JSON.stringify({
      base: o.base, rate, vw: viewport.width, vh: viewport.height, dpr, total, frames, events, cams,
    }));
    let maxGap = 0;
    for (let i = 1; i < frames.length; i++) maxGap = Math.max(maxGap, frames[i].t - frames[i - 1].t);
    console.log(`frames=${frames.length} duration=${(total / 1000).toFixed(1)}s avgGap=${(total / frames.length).toFixed(1)}ms maxGap=${maxGap.toFixed(0)}ms`);
    await browser.close();
  }

  return { page, browser, T, frame, hold, setMouse, moveTo, orbit, scrollTo, click, cam, box, holdUntilPath, begin, finish };
}
