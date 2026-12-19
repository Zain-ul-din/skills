// morph-film engine. One element morphs between states; every frame is a pure
// function of time, so renders are exact and the last frame equals the first.
// Units inside a state are "UI pixels"; the camera scales them to fill the frame.
(function (root) {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // Cubic-bezier easings. None overshoots: overshoot reads as bounce.
  function bezier(x1, y1, x2, y2) {
    const f = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
    return (v) => {
      if (v <= 0) return 0;
      if (v >= 1) return 1;
      let lo = 0, hi = 1;
      for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; f(x1, x2, m) < v ? (lo = m) : (hi = m); }
      return f(y1, y2, (lo + hi) / 2);
    };
  }
  const MORPH = bezier(0.5, 0, 0.08, 1), CAMERA = bezier(0.45, 0, 0.12, 1), MOVE = bezier(0.5, 0, 0.2, 1), SOFT = bezier(0.4, 0, 0.2, 1);
  // 8x8 ordered-dither thresholds, 0..1.
  const BAYER = Array.from({ length: 64 }, (_, i) => {
    const x = i % 8, y = i >> 3;
    let v = 0;
    for (let b = 0; b < 3; b++) { const p = (x >> b) & 1, q = (y >> b) & 1; v += ((p ^ q) * 2 + q) << (2 * (2 - b)); }
    return (v + 0.5) / 64;
  });
  const bayer = (i, j) => BAYER[(((j % 8) + 8) % 8) * 8 + (((i % 8) + 8) % 8)];

  /** Cut times from `start` to `stop`, each hold shorter than the last, ending near `last` seconds. */
  function accelerate(start, stop, n, last = 0.2) {
    let lo = 0.5, hi = 1;
    for (let k = 0; k < 50; k++) { const r = (lo + hi) / 2; let s = 0; for (let i = 0; i < n; i++) s += last / r ** (n - 1 - i); s > stop - start ? (lo = r) : (hi = r); }
    const out = []; let t = start;
    for (let i = 0; i < n; i++) { out.push(t); t += last / lo ** (n - 1 - i); }
    return out;
  }

  function start(film) {
    const [W, H] = film.size ?? [1920, 1080], T = film.duration, th = film.theme;
    const SS = Number(new URLSearchParams(location.search).get("ss")) || 2; // supersampling keeps edges sharp
    const canvas = document.createElement("canvas");
    canvas.width = W * SS; canvas.height = H * SS; canvas.style.width = "100%";
    document.body.append(canvas);
    const x = canvas.getContext("2d");

    // Any CSS colour → [r,g,b].
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const memo = new Map();
    const rgb = (c) => {
      if (Array.isArray(c)) return c;
      if (!memo.has(c)) { probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); memo.set(c, [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3)); }
      return memo.get(c);
    };
    const css = (c, a = 1) => `rgba(${rgb(c).map(Math.round).join(",")},${a})`;
    const mix = (a, b, p) => rgb(a).map((v, i) => lerp(v, rgb(b)[i], p));

    // ---- states. The first one is repeated at `loopAt`, which closes the loop.
    const B = film.burst ?? null;
    const norm = (s) => ({ radius: 14, center: [0, 0], fill: null, stroke: null, shadow: 0, backdrop: th.bg, fit: 0.74, bars: 0, ...s });
    const S = film.states.map(norm);
    S.push({ ...S[0], at: film.loopAt, click: film.loopClick ?? [0, 0.6] });
    const DOT = 9;
    const before = (i) => (S[i].reveal ? { ...S[i], size: [DOT, DOT], radius: 0, bars: 0 } : S[Math.max(0, i - 1)]);
    const zoom = (s) => Math.min((W * s.fit) / s.size[0], (H * 0.7) / s.size[1]);
    const at = (t) => { let i = 0; while (i + 1 < S.length && t >= S[i + 1].at) i++; return i; };
    const SHAPE = 0.82, CAM = 1.12; // seconds

    const extra = film.clicks ?? [];
    const CLICKS = [...(B ? [B.start] : []), ...S.filter((s, i) => i && !s.reveal).map((s) => s.at), ...extra.map((c) => c.at)];
    const press = (t) => CLICKS.reduce((m, c) => { const d = t - c; return Math.max(m, d < 0 ? SOFT((d + 0.09) / 0.09) : 1 - SOFT(d / 0.3)); }, 0);

    function shape(t) {
      const i = at(t), b = S[i], a = before(i), p = i ? MORPH((t - b.at) / SHAPE) : 1;
      return {
        w: lerp(a.size[0], b.size[0], p), h: lerp(a.size[1], b.size[1], p), r: lerp(a.radius, b.radius, p),
        x: lerp(a.center[0], b.center[0], p), y: lerp(a.center[1], b.center[1], p),
        fill: mix(a.fill ?? b.fill ?? th.bg, b.fill ?? a.fill ?? th.bg, p),
        // A container appears at once, so the element never vanishes between states.
        solid: b.fill ? (a.fill ? 1 : SOFT((t - b.at) / 0.16)) : 0,
        stroke: lerp(a.stroke ? 1 : 0, b.stroke ? 1 : 0, p), shadow: lerp(a.shadow, b.shadow, p), k: 1 - 0.03 * press(t),
      };
    }
    function camera(t) {
      const i = at(t), b = S[i], a = before(i), p = i ? CAMERA((t - b.at) / CAM) : 1;
      return {
        z: Math.exp(lerp(Math.log(zoom(b.reveal ? b : a)), Math.log(zoom(b)), p)),
        x: lerp(a.center[0], b.center[0], p), y: lerp(a.center[1], b.center[1], p), bars: lerp(a.bars, b.bars, p),
        // The backdrop settles while the shape still moves; a slow fade shows as steps once video-compressed.
        bg: mix(a.backdrop, b.backdrop, i ? SOFT((t - b.at) / 0.5) : 1),
      };
    }

    // ---- cursor: a screen-space path through the real targets
    let path = [];
    const toScreen = (t, [u, v]) => { const s = shape(t), c = camera(t); return [W / 2 + (s.x + (u * s.w) / 2 - c.x) * c.z, H / 2 + (s.y + (v * s.h) / 2 - c.y) * c.z]; };
    function buildPath() {
      path = S.filter((s, i) => i && !s.reveal).map((s) => ({ t: s.at, p: toScreen(s.at - 0.001, s.click ?? [0, 0.6]) }));
      for (const c of extra) path.push({ t: c.at, p: toScreen(c.at, c.point) });
      if (B) {
        path.push({ t: B.start, p: toScreen(0, B.click ?? [0.1, 0.7]) }, { t: B.start + 1.2, p: [W * 0.78, H + 90] });
        const back = S.find((s) => s.at > B.stop && !s.reveal);
        path.push({ t: back.at - 1.15, p: [W * 0.7, H + 90] });
      }
      path.sort((a, b) => a.t - b.t);
      path.push({ t: path[0].t + T, p: path[0].p }); // wraps, so the loop has no cursor jump
    }
    function cursor(t) {
      const q = t < path[0].t ? t + T : t;
      let i = 0; while (i + 1 < path.length && q >= path[i + 1].t) i++;
      const a = path[i], b = path[Math.min(i + 1, path.length - 1)];
      const p = MOVE((q - a.t - 0.1) / Math.max(0.01, b.t - a.t - 0.2)), dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], arc = Math.sin(Math.PI * p) * 0.07;
      return [lerp(a.p[0], b.p[0], p) - dy * arc, lerp(a.p[1], b.p[1], p) + dx * arc];
    }
    function drawCursor(t) {
      if (film.cursor === false) return;
      const [X, Y] = cursor(t), k = 2.9 * (1 - 0.1 * press(t));
      x.setTransform(SS * k, 0, 0, SS * k, X * SS, Y * SS); x.beginPath();
      [[0, 0], [0, 17], [3.9, 13.3], [6.4, 19.2], [9.1, 18], [6.6, 12.3], [12, 12.3]].forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
      x.closePath(); x.lineJoin = "round"; x.strokeStyle = "#fff"; x.lineWidth = 2.4; x.stroke(); x.fillStyle = "#0b0b0c"; x.fill();
    }

    // ---- drawing kit handed to every state's draw(kit, t)
    const kit = {
      ctx: x, theme: th, clamp, lerp, ease: { morph: MORPH, soft: SOFT, move: MOVE },
      font(size, weight = 400, family = th.font) { x.font = `${weight} ${size}px ${family}`; x.textBaseline = "alphabetic"; },
      text(s, X, Y, color = th.ink) { x.fillStyle = css(color); x.fillText(s, X, Y); return x.measureText(s).width; },
      width: (s) => x.measureText(s).width,
      box(X, Y, w, h, r, color) { x.beginPath(); x.roundRect(X, Y, w, h, r); x.fillStyle = css(color); x.fill(); },
      arrow(X, Y, color) { x.strokeStyle = css(color); x.lineWidth = 1.6; x.lineCap = x.lineJoin = "round"; x.beginPath(); x.moveTo(X - 5.5, Y); x.lineTo(X + 5.5, Y); x.moveTo(X + 1.2, Y - 4.3); x.lineTo(X + 5.5, Y); x.lineTo(X + 1.2, Y + 4.3); x.stroke(); },
      /** Dithered picture by name, centred at X,Y. */
      art(name, X, Y, size, color = th.accent) { x.save(); x.imageSmoothingEnabled = false; x.drawImage(tinted(name, color), X - size / 2, Y - size / 2, size, size); x.restore(); },
    };

    // ---- dithered pictures: draw in greys on 96x96; black = solid line, grey = dots, white = empty
    const ART = {}, tints = new Map();
    function makeArt(name, draw) {
      const c = document.createElement("canvas"); c.width = c.height = 96;
      const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, 96, 96);
      g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 2; g.lineJoin = g.lineCap = "round"; draw(g);
      const d = g.getImageData(0, 0, 96, 96);
      for (let i = 0; i < 9216; i++) {
        const ink = 1 - (d.data[i * 4] + d.data[i * 4 + 1] + d.data[i * 4 + 2]) / 765, solid = ink > 0.6;
        d.data[i * 4 + 3] = solid ? 255 : ink > bayer(i % 96, (i / 96) | 0) ? 150 : 0;
      }
      g.putImageData(d, 0, 0); ART[name] = c;
    }
    function tinted(name, color) {
      const key = name + css(color);
      if (!tints.has(key)) {
        if (!ART[name]) throw new Error(`No art called "${name}"`);
        const c = document.createElement("canvas"); c.width = c.height = 96; const g = c.getContext("2d");
        g.drawImage(ART[name], 0, 0); g.globalCompositeOperation = "source-in"; g.fillStyle = css(color); g.fillRect(0, 0, 96, 96); tints.set(key, c);
      }
      return tints.get(key);
    }

    // ---- words as dots. Sampled at true size, so the grid never shimmers while the shape resizes.
    const CELL = 2, words = new Map();
    function mask(s) {
      if (!words.has(s)) {
        const c = document.createElement("canvas"); c.width = Math.ceil(s.size[0] / CELL); c.height = Math.ceil(s.size[1] / CELL);
        const g = c.getContext("2d", { willReadFrequently: true }); g.scale(1 / CELL, 1 / CELL); g.textAlign = "center"; g.font = wordFont(s);
        g.fillText(s.word, s.size[0] / 2, s.size[1] / 2 + (s.wordSize ?? 72) * 0.31); words.set(s, { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data });
      }
      return words.get(s);
    }
    const wordFont = (s) => `${s.wordWeight ?? 400} ${s.wordSize ?? 72}px ${th.display ?? th.font}`;
    const inside = (X, Y, w, h, r) => { const R = Math.min(r, h / 2, w / 2), dx = Math.abs(X) - (w / 2 - R), dy = Math.abs(Y) - (h / 2 - R); return Math.abs(X) < w / 2 && Math.abs(Y) < h / 2 && !(dx > 0 && dy > 0 && dx * dx + dy * dy > R * R); };
    /** Dots that go from a filled shape (q=0) to a word (q=1); `cover` hides them dot by dot. */
    function dots(s, box, q, cover, color, solid, wave = -9) {
      const m = mask(s), n = Math.ceil(Math.max(box.w, s.size[0]) / 2 / CELL), v = Math.ceil(Math.max(box.h, s.size[1]) / 2 / CELL);
      x.fillStyle = css(color); x.beginPath();
      for (let j = -v; j < v; j++) for (let i = -n; i < n; i++) {
        const edge = bayer(i, j); if (edge >= cover) continue;
        const X = (i + 0.5) * CELL, Y = (j + 0.5) * CELL, inBox = inside(X, Y, box.w, box.h, box.r); let on;
        if (bayer(i + 3, j + 5) < q) {
          const u = Math.floor(X / CELL + m.w / 2), w = Math.floor(Y / CELL + m.h / 2);
          const a = u < 0 || w < 0 || u >= m.w || w >= m.h ? 0 : m.d[(w * m.w + u) * 4 + 3] / 255, d = (u / m.w - wave) / 0.13;
          on = (q >= 1 || inBox) && (solid ? a > 0.43 : a * (1.12 - 0.62 * clamp((w / m.h - 0.22) / 0.6) + (Math.abs(d) < 1 ? 0.62 * (1 - d * d) ** 2 : 0)) > edge + 0.02);
        } else on = inBox;
        if (on) x.rect(i * CELL, j * CELL, CELL * 1.002, CELL * 1.002);
      }
      x.fill();
    }

    /** Dithered colour bars running in from both edges. */
    function bars(t, c) {
      const list = film.bars; if (!list?.length) return;
      const r = S.find((s) => s.reveal), kick = r && t >= r.at && t < r.at + 1.2 ? 0.7 * (1 - SOFT((t - r.at) / 1.1)) * SOFT((t - r.at) / 0.12) : 0;
      const amount = c.bars + kick; if (amount <= 0.01) return;
      const n = 8, cell = 3, half = 188, edge = W / 2 / c.z + Math.abs(c.x) + 6, reach = [0.9, 0.55, 0.75, 0.4, 0.85, 0.5, 0.7, 0.6], groups = {};
      for (const sd of [-1, 1]) for (let j = Math.floor(-half / cell); j < half / cell; j++) {
        const row = (j * cell + half) / ((half * 2) / n), k = Math.floor(row), f = row - k; if (k < 0 || k >= n || f < 0.08 || f > 0.92) continue;
        const color = sd > 0 ? n - 1 - k : k, len = Math.max(1, (edge - 196) * reach[(color * 3 + (sd > 0 ? 1 : 0)) % 8] * amount);
        for (let q = 0; q * cell < edge - 196; q++) {
          const d = 1.08 - (q * cell) / len; if (d <= 0) break;
          const gi = Math.round((edge - q * cell) / cell); if (Math.min(d, 0.78) <= bayer(gi * sd, j)) continue;
          (groups[color % list.length] ??= []).push(sd * gi * cell, j * cell);
        }
      }
      for (const k in groups) { x.fillStyle = css(list[k], 0.5); x.beginPath(); const g = groups[k]; for (let i = 0; i < g.length; i += 2) x.rect(g[i], g[i + 1], cell * 1.002, cell * 1.002); x.fill(); }
    }

    // ---- burst: one fixed spot, pictures cut through it faster and faster, then collapse to a dot
    let nested = false;
    function burst(t) {
      const reset = () => { x.setTransform(1, 0, 0, 1, 0, 0); x.filter = "none"; x.globalAlpha = 1; };
      reset();
      const n = B.items.length, reveal = S.find((s) => s.reveal);
      if (t >= B.stop) {
        x.fillStyle = css(th.bg); x.fillRect(0, 0, canvas.width, canvas.height);
        const p = MORPH((t - B.stop) / 0.42), dot = DOT * zoom(reveal) * SS, size = lerp(576 * SS, dot, p);
        x.translate((W * SS) / 2, lerp(H * 0.4, H / 2, p) * SS); x.imageSmoothingEnabled = false;
        if (p < 0.97) { x.globalAlpha = 1 - clamp((p - 0.6) / 0.3); x.drawImage(tinted(B.items[n - 1].art, th.accent), -size / 2, -size / 2, size, size); }
        x.globalAlpha = clamp((p - 0.55) / 0.3); x.fillStyle = css(th.accent); x.fillRect(-dot / 2, -dot / 2, dot, dot); x.globalAlpha = 1; return;
      }
      let k = 0; while (k + 1 < n && t >= B.cuts[k + 1]) k++;
      const since = t - B.cuts[k], item = B.items[k], heat = k / Math.max(1, n - 1), open = k ? 1.01 : SOFT(since / 0.3) * 1.01, ink = item.ink ?? "#fff";
      if (open < 1) { nested = true; render(B.start - 0.001); nested = false; reset(); }
      x.save(); x.fillStyle = css(item.color);
      if (open < 1) { const c = 12 * SS; x.beginPath(); for (let j = 0; j * c < canvas.height; j++) for (let i = 0; i * c < canvas.width; i++) if (bayer(i, j) < open) x.rect(i * c, j * c, c, c); x.fill(); x.clip(); } else x.fillRect(0, 0, canvas.width, canvas.height);
      const hit = Math.exp(-since / 0.13) * (0.55 + 0.45 * heat), cell = 10 * SS, bh = (H * SS) / 8; x.fillStyle = css(ink, 0.34); x.beginPath();
      for (const sd of [0, 1]) for (let j = 0; j * cell < canvas.height; j++) {
        const row = Math.floor((j * cell) / bh), f = (j * cell) / bh - row; if (f < 0.08 || f > 0.92) continue;
        const len = (70 + ((150 * ((row * 5 + k * 3 + sd * 2) % 8)) / 7) * (0.45 + 0.55 * heat) + 190 * hit * (0.5 + (0.5 * ((row * 3 + k * 5 + sd) % 5)) / 4)) * SS;
        for (let i = 0; i * cell < len * 1.1; i++) if (Math.min(1.08 - (i * cell) / len, 0.78) > bayer(i, j)) x.rect(sd ? canvas.width - (i + 1) * cell : i * cell, j * cell, cell, cell);
      }
      x.fill();
      const beat = 1 + 0.055 * Math.exp(-since / 0.09), side = Math.min(576, H * 0.54) * SS; // the spot stays put; it only beats
      x.translate((W * SS) / 2, H * 0.4 * SS); x.save(); x.scale(beat, beat); x.imageSmoothingEnabled = false; x.drawImage(tinted(item.art, ink), -side / 2, -side / 2, side, side); x.restore();
      let line = null; for (const [i, w] of B.words ?? []) if (k >= i) line = w;
      x.textAlign = "center"; x.fillStyle = css(ink); x.font = `400 ${(line ? 150 : 78) * SS}px ${th.display ?? th.font}`; x.fillText(line ?? item.label ?? "", 0, H * (line ? 0.455 : 0.418) * SS);
      x.textAlign = "left"; x.restore(); if (!nested) drawCursor(t);
    }

    function render(time) {
      const t = ((time % T) + T) % T, reveal = S.find((s) => s.reveal);
      if (B && t >= B.start && t < reveal.at) return burst(t);
      const s = shape(t), c = camera(t), i = at(t), b = S[i], a = S[Math.max(0, i - 1)], since = t - b.at, first = i === 0 || i === S.length - 1;
      x.setTransform(1, 0, 0, 1, 0, 0); x.filter = "none"; x.globalAlpha = 1; x.fillStyle = css(c.bg); x.fillRect(0, 0, canvas.width, canvas.height);
      const z = c.z * SS; x.setTransform(z, 0, 0, z, (W * SS) / 2 - c.x * z, (H * SS) / 2 - c.y * z);
      bars(t, c);
      x.save(); x.translate(s.x, s.y); x.scale(s.k, s.k);
      const outline = () => { x.beginPath(); x.roundRect(-s.w / 2, -s.h / 2, s.w, s.h, Math.min(s.r, s.h / 2)); };
      if (s.solid > 0) {
        x.save(); if (s.shadow > 0.01) { x.shadowColor = `rgba(12,10,9,${0.13 * s.shadow * s.solid})`; x.shadowBlur = 20 * z; x.shadowOffsetY = 10 * z; }
        outline(); x.fillStyle = css(s.fill, s.solid); x.fill(); x.restore();
      }
      // Contents cross over: the old blurs out while the new blurs in, overlapping so no frame is blank.
      const layer = (st, alpha, blur, entering) => {
        if (alpha <= 0.003) return; x.save(); x.globalAlpha = alpha; if (blur > 0.3) x.filter = `blur(${blur * SS}px)`;
        if (entering) { const g = Math.min(1, s.w / st.size[0], s.h / st.size[1]); x.scale(g, g); } // scales with the shape, never cropped
        if (st.word) { x.font = wordFont(st); x.textBaseline = "alphabetic"; x.textAlign = "center"; x.fillStyle = css(st.color ?? th.ink); x.fillText(st.word, 0, (st.wordSize ?? 72) * 0.31); x.textAlign = "left"; }
        st.draw?.(kit, t - (st === b ? b.at : st.at), t); x.restore();
      };
      x.save(); if (s.solid > 0 && !(since < 0.4 && !a.fill)) { outline(); x.clip(); }
      if (i && !b.reveal && since < 0.4 && !(a.word && a.dots)) layer(a, 1 - SOFT((since - 0.02) / 0.3), SOFT(since / 0.32) * 9, false);
      if (!(b.word && b.dots)) { const p = i ? SOFT((since - (b.reveal ? 0.36 : 0.1)) / 0.34) : 1; layer(b, p, (1 - p) * 9, i && !b.reveal); }
      x.restore();
      if (s.stroke > 0 && s.solid > 0) { outline(); x.strokeStyle = css(b.stroke ?? a.stroke ?? th.line, s.stroke * s.solid); x.lineWidth = 1; x.stroke(); }
      if (b.word && b.dots) { // a word made of dots; a wave runs through it so the opening is never still
        const lead = B ? B.start : S[1].at, q = i ? SOFT((since - 0.05) / 0.62) * 1.01 : 1.01;
        dots(b, { w: s.w, h: s.h, r: s.r }, q, 1.01, i && a.fill && since < 0.3 ? mix(a.fill, th.accent, SOFT(since / 0.3)) : th.accent, false, first && i === 0 && t < lead ? lerp(-0.2, 1.3, t / lead) : -9);
      } else if (b.reveal && b.word && since < 0.62) dots(b, { w: s.w, h: s.h, r: 0 }, SOFT((since - 0.04) / 0.34) * 1.01, 1 - SOFT((since - 0.36) / 0.24) * 1.01, th.accent, true);
      else if (i && a.word && a.dots && since < 0.4) dots(a, { w: 0, h: 0, r: 0 }, 1.01, 1 - SOFT(since / 0.36) * 1.01, th.accent, false);
      x.restore(); if (!nested) drawCursor(t);
    }

    root.render = render;
    root.ready = (async () => {
      for (const f of film.fonts ?? []) { const face = new FontFace(f.family, `url(${f.src})`, { weight: f.weight ?? "400" }); await face.load(); document.fonts.add(face); }
      for (const [name, draw] of Object.entries(film.art ?? {})) makeArt(name, draw);
      buildPath(); render(0);
    })();
  }
  root.Film = { start, accelerate, ease: { SOFT, MORPH, MOVE } };
  if (typeof module !== "undefined") module.exports = root.Film;
})(typeof window === "undefined" ? {} : window);
