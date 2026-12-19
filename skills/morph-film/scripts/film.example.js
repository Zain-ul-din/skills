// Worked example. Copy to film.js in your work dir and rewrite it for your product.
// It loads in the browser (picture) and in Node (sound), so both share one clock.
(function (root) {
  const { accelerate } = root.Film ?? require("./engine.js");
  const ink = "#101114", muted = "#75787f", line = "#e4e5e8", accent = "#2457f5", soft = "#f2f5ff";

  // Pictures are drawn on a 96x96 grid: greys above ~105 become dots, darker ones solid lines, white stays empty.
  const shade = (g, v) => { g.fillStyle = `rgb(${v},${v},${v})`; };
  const art = {
    ring(g) { shade(g, 150); g.beginPath(); g.arc(48, 48, 36, 0, 7); g.fill(); g.stroke(); shade(g, 255); g.beginPath(); g.arc(48, 48, 18, 0, 7); g.fill(); g.stroke(); },
    page(g) { shade(g, 255); g.fillRect(22, 10, 52, 76); g.strokeRect(22, 10, 52, 76); shade(g, 130); g.fillRect(31, 20, 34, 20); g.strokeRect(31, 20, 34, 20); for (const y of [50, 59, 68]) { g.beginPath(); g.moveTo(31, y); g.lineTo(65, y); g.stroke(); } },
    chart(g) { [[16, 30, 190], [38, 50, 140], [60, 68, 110]].forEach(([x, h, v]) => { shade(g, v); g.fillRect(x, 82 - h, 18, h); g.strokeRect(x, 82 - h, 18, h); }); },
    chat(g) { shade(g, 160); g.beginPath(); g.roundRect(12, 18, 72, 46, 10); g.fill(); g.stroke(); shade(g, 255); g.beginPath(); g.moveTo(28, 63); g.lineTo(28, 80); g.lineTo(46, 64); g.fill(); g.stroke(); },
    cube(g) { [["M48 10 82 28 48 46 14 28Z", 235], ["M14 28 48 46V86L14 68Z", 175], ["M82 28 48 46V86L82 68Z", 110]].forEach(([d, v]) => { const p = new Path2D(d); shade(g, v); g.fill(p); g.stroke(p); }); },
    star(g) { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 17 : 38, a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(48 + r * Math.cos(a), 50 + r * Math.sin(a)); } g.closePath(); shade(g, 140); g.fill(); g.stroke(); },
    pin(g) { const p = new Path2D("M48 86Q22 56 22 36A26 26 0 0 1 74 36Q74 56 48 86Z"); shade(g, 200); g.fill(p); g.stroke(p); shade(g, 115); g.beginPath(); g.arc(48, 36, 11, 0, 7); g.fill(); g.stroke(); },
    play(g) { shade(g, 255); g.beginPath(); g.roundRect(10, 20, 76, 56, 8); g.fill(); g.stroke(); shade(g, 120); const p = new Path2D("M40 34 62 48 40 62Z"); g.fill(p); g.stroke(p); },
  };

  const BURST = [1.2, 6], cuts = accelerate(...BURST, 8, 0.3);
  const TYPE = 9.2;
  const film = {
    size: [1920, 1080], duration: 16.5,
    theme: { ink, muted, line, accent, bg: "#ffffff", font: "Inter, 'Helvetica Neue', Arial, sans-serif", display: "Georgia, 'Times New Roman', serif" },
    // fonts: [{ family: "Brand", src: "/brand.woff2", weight: "100 900" }],
    bars: ["#8ea8fb", "#7fd0c0", "#f6c177", "#ef9aa8"],
    art,
    burst: {
      start: BURST[0], stop: BURST[1], cuts, click: [0.1, 0.7],
      // Keep one colour per group: pictures carry the speed, backgrounds change rarely.
      items: [["ring", "Research"], ["page", "Writing"], ["chart", "Reports"], ["chat", "Support"], ["cube"], ["star"], ["pin"], ["play"]].map(([a, label], i) => ({ art: a, label, color: i < 4 ? accent : "#d9480f" })),
      words: [[4, "All of it"], [6, "in one place."]], // names stop being readable below ~0.35s a picture
    },
    states: [
      { word: "Introducing", dots: true, size: [430, 112], bars: 1 },
      { at: 6.8, reveal: true, word: "Your product", size: [490, 112], fit: 0.78, bars: 0.8 },
      { at: 8.4, click: [0, 0.6], size: [440, 56], radius: 12, fill: "#ffffff", stroke: line, shadow: 1, bars: 0.6,
        draw(k, since, t) {
          const { ctx } = k, typed = "reports".slice(0, Math.floor(k.clamp((t - TYPE) / 0.6) * 7.001));
          ctx.strokeStyle = muted; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(-195, -1, 5.6, 0, 7); ctx.moveTo(-190.9, 3.1); ctx.lineTo(-187.2, 6.8); ctx.stroke();
          k.font(17); const w = typed ? k.text(typed, -172, 5.5) : (k.text("What do you need?", -172, 5.5, muted), 0);
          if (t > TYPE - 0.3) k.box(-171 + w, -10, 1.6, 20, 0, accent);
          const p = k.ease.morph((t - TYPE - 0.2) / 0.45); if (p > 0) { ctx.globalAlpha *= p; k.box(176, -16, 32, 32, 8, accent); k.arrow(192, 0, "#fff"); }
        } },
      { at: 10.6, click: [0.873, 0.1], size: [440, 168], center: [0, 20], fill: "#ffffff", stroke: line, shadow: 0.6, backdrop: soft, bars: 0.3,
        draw(k) { k.art("chart", -145, 0, 118); k.font(21, 500); const w = k.text("Weekly report.", -66, -20); k.text(" Ready", -66 + w, -20, muted); k.text("every Monday.", -66, 8, muted); k.font(13); k.text("Updated just now", -66, 40, muted); } },
      { at: 13, click: [0.3, 0.5], size: [206, 50], radius: 25, center: [0, 20], fill: accent, fit: 0.58, bars: 0.5,
        draw(k) { k.font(17, 500); const w = k.width("yourproduct.com"); k.text("yourproduct.com", -(w + 24) / 2, 5.8, "#fff"); k.arrow(w / 2 + 4, 0, "#fff"); } },
    ],
    clicks: [{ at: TYPE - 0.3, point: [0.1, 0.3] }],
    loopAt: 15, loopClick: [0.1, 0.7],
    typing: { at: TYPE, keys: 7, gap: 0.086 },
  };
  root.FILM = film;
  if (typeof module !== "undefined") module.exports = film;
})(typeof window === "undefined" ? {} : window);
