#!/usr/bin/env node
// Run in the work dir, with these scripts copied beside film.js.
//   node shoot.cjs sheet 0 1.5 3 …      one contact sheet (sheet.png) at those seconds
//   node shoot.cjs preview out.mp4 [score.wav]   quarter-size, 30fps, for judging timing with sound
//   node shoot.cjs render  out.mp4 [score.wav]   full size, supersampled
const { chromium } = require("playwright-core"), http = require("node:http"), fs = require("node:fs"), path = require("node:path"), { spawn, execFileSync } = require("node:child_process");
const [mode, ...args] = process.argv.slice(2), here = process.cwd();
const TYPES = { ".js": "text/javascript", ".html": "text/html" };
(async () => {
  const server = http.createServer((q, r) => {
    const name = path.basename(q.url.split("?")[0]) || "index.html", file = [path.join(here, name), path.join(__dirname, name)].find((f) => fs.existsSync(f));
    r.writeHead(file ? 200 : 404, { "content-type": TYPES[path.extname(name)] ?? "application/octet-stream" }); r.end(file ? fs.readFileSync(file) : "");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ channel: "chrome", args: ["--font-render-hinting=none"] });
  try {
    const page = await browser.newPage(); page.on("pageerror", (e) => console.error("page error:", e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?ss=${mode === "preview" ? 0.5 : mode === "sheet" ? 1 : 2}`); await page.evaluate(() => window.ready);
    const film = await page.evaluate(() => ({ size: FILM.size, T: FILM.duration }));
    const grab = async (t) => Buffer.from((await page.evaluate((t) => { render(t); return document.querySelector("canvas").toDataURL("image/jpeg", 0.95); }, t)).split(",")[1], "base64");
    if (mode === "sheet") {
      const dir = fs.mkdtempSync(path.join(here, ".sheet-"));
      for (const [i, t] of args.entries()) fs.writeFileSync(`${dir}/${String(i).padStart(3, "0")}.jpg`, await grab(+t));
      execFileSync("ffmpeg", ["-y", "-v", "error", "-i", `${dir}/%03d.jpg`, "-vf", `scale=640:-1,tile=4x${Math.ceil(args.length / 4)}:padding=6:color=gray`, "-frames:v", "1", "-update", "1", "sheet.png"]); fs.rmSync(dir, { recursive: true }); return;
    }
    if (mode !== "preview" && mode !== "render") throw new Error("mode: sheet | preview | render");
    const small = mode === "preview", fps = small ? 30 : 60, [out, wav] = args, size = film.size.map((v) => (small ? v / 2 : v)).join(":"), last = Math.round(film.T * fps);
    const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-", ...(wav ? ["-i", wav] : []),
      // accurate_rnd + full_chroma_int: without them pure white encodes as light grey.
      "-vf", `scale=${size}:flags=lanczos+accurate_rnd+full_chroma_int:in_range=full:in_color_matrix=bt601:out_color_matrix=bt709:out_range=tv,format=yuv420p`,
      "-c:v", "libx264", "-preset", small ? "veryfast" : "slow", "-crf", "18", "-profile:v", "high", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", ...(wav ? ["-c:a", "aac", "-b:a", "256k"] : []), "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
    const began = Date.now();
    for (let i = 0; i <= last; i++) { if (!ff.stdin.write(await grab(i / fps))) await new Promise((r) => ff.stdin.once("drain", r)); if (i === 60) console.log(`about ${Math.ceil((((Date.now() - began) / 60) * last) / 60000)} min for ${last + 1} frames`); }
    ff.stdin.end(); const code = await new Promise((r) => ff.on("close", r)); if (code) throw new Error(`ffmpeg exited with ${code}`);
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
