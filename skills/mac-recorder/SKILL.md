---
name: mac-recorder
description: Record a Screen Studio-style product demo video of a website — Mac window, smooth zooms, scripted cursor, 60fps MP4. Use when asked for a demo video, screen recording, product walkthrough, or a LinkedIn/X launch clip of a site.
---

# Mac recorder

A demo is produced in two passes. **Record**: Playwright drives the real site in **slow motion** (the page clock, CSS and Motion all run at `rate`, default 0.08), so every capture is dense and dev-server jank can't reach the video. **Render**: frames are resampled to exact 60fps output time and composited into a Mac window on a wallpaper with a spring camera, vector cursor and click ripples. The scripts live in `scripts/`; read their headers for every knob.

Needs: system Chrome (`channel: "chrome"`), ffmpeg with libx264, Node, and `playwright-core` in the work dir. About 1GB of disk per 40s of footage, and around 4GB of free RAM for the render.

## Steps

1. **Storyboard.** Turn the request into scenes, each a camera cue plus cursor actions. Done when every scene has a target element, an action and a hold duration. `scripts/storyboard.example.mjs` is a complete worked example (intro, scroll, menu flips, orbit, click-through, end wide). Coordinates are page px in a 1440×900 viewport.
2. **Set up the work dir** in the scratchpad: `package.json` with `{"private":true}`, `pnpm add playwright-core`, then copy `scripts/storyboard.example.mjs` in as `story.mjs`, point its import at this skill's `scripts/recorder.mjs` (absolute path), and rewrite its scenes. Pre-answer consent popups or cookie banners through `initScript` (localStorage) or `hideCss`. List every route visited in `warmup` so routes compile and images cache before recording starts.
3. **Record**: `node story.mjs` (run in the background; real time ≈ video length ÷ rate, about 8–9 minutes for 40s). Done when the log shows `maxGap` under about 40ms and the timeline's URL sequence matches the storyboard. A long gap or a missing URL change means a click missed its target or a wait timed out.
4. **Render**: `OUT=demo.mp4 HOST=example.com node <skill>/scripts/render.mjs`, run in the work dir (about 4 minutes for 40s at POOL=8). Preview one scene with `ONLY=12-16`. Faster cuts come from the same frames with `SPEED=1.2` / `1.35`: page content speeds up while camera springs and fades keep their natural pace.
5. **Verify**: `python3 <skill>/scripts/smoothness.py demo.mp4`, then look at a contact sheet of stills, one per scene. Done when every spike is explained: page navigations are expected, everything else gets localised and fixed. Localise a spike by diffing the two frames around it to get the pixel bounding box of what changed, crop that region before and after, and look. Loop record → render → verify until no unexplained spike is left.
6. **Deliver**: copy to `~/Videos`, and make a social cut for LinkedIn/X: `ffmpeg -i demo.mp4 -c:v libx264 -preset veryslow -crf 21 -maxrate 8M -bufsize 16M -profile:v high -level 4.2 -pix_fmt yuv420p -movflags +faststart -an social.mp4` (≈14MB per 30s at 1080p60). Then delete `frames/`.

## Gotchas (each one cost a full re-record)

- **WAAPI ignores the slowed clock.** Motion/Framer run opacity and transform on the browser's animation API, timed against the real document timeline, so fades finish instantly in the recording (cards pop, crossfades snap). The recorder deletes `Element.prototype.animate` so Motion falls back to its JS engine. Keep that.
- **Measure only once things settle.** In slow motion a panel animates for about 10× longer in real time; a box read mid-animation sends the click beside the button. `rec.box()` waits for two identical reads.
- **Client-side navigation fires no `load`.** Wait with `rec.holdUntilPath()`, which keeps capturing frames; `waitForURL` stalls the capture and leaves a hole.
- **Scroll runs inside the page** on its own clock (`rec.scrollTo`). Driving it from Node desyncs scroll from frame timestamps whenever the main thread stalls, such as when a virtual list mounts tiles, and the result is visible jumps.
- **Frames carry their paint time** (`__frameT`) rather than Node's clock, for the same reason.
- **Use the Chrome compositor.** Sharp/libvips crop-and-composite rounds positions to whole pixels, so slow camera settles step by 1px and the window jitters against its content. render.mjs uses parallel Chrome pages, which place everything at sub-pixel positions.
- **Cursor shape is debounced** to 70ms in render, so crossing the gaps between links doesn't flicker hand ↔ arrow.
- **Lazy images pop.** Anything revealed on hover (menus, previews) should be `loading="eager"` and preloaded on the site; the recording shows exactly what a fast visitor sees. Report such finds as site bugs.
- **Resources:** a dev server that has compiled many routes can hold 6GB+; check `free -m`, and with the user's OK restart it (or stop idle containers) before rendering. Long background jobs get reaped when memory runs low.

## Tuning

- Zoom 1.6–1.8 for UI detail (a nav or menu), 1.2–1.3 following the cursor over content, 1.0 for scrolls and navigations. Zooming while scrolling reads as dizzy.
- `rate` 0.08 at DPR 2 gives about 7.7ms of virtual time between captures; `SPEED` above about 1.35 starts showing single repeated frames. To go faster, lower `rate` and re-record.
- Camera feel lives in render.mjs: the `spring(ω)` constants (4.2 pan, 3.6 zoom; higher is snappier), cursor scale `s^-0.45`, and fade in/out timings.
- Window, wallpaper and URL bar are plain HTML/CSS in `scripts/stage.html`.
