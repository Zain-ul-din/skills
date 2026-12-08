// Worked example (findio.pk, Dec 2026): hero intro -> products -> back up ->
// fast Explore/Resources mega-menu flips -> orbit over menu items -> click
// through to /r -> masonry scroll -> sidebar nav. Copy, then rewrite the scenes.
//
// Coordinates are page CSS px in a 1440x900 viewport. Measure live targets with
// rec.box(locator) rather than hardcoding them.
// After copying to your work dir, point this at the skill's scripts/recorder.mjs (absolute path).
import { createRecorder } from "./recorder.mjs";

const rec = await createRecorder({
  base: process.env.BASE ?? "http://localhost:3000",
  warmup: ["/", "/r", "/r/motion-design"],
  // Site-specific: pre-answer a consent popup so it never appears.
  initScript: `try { localStorage.setItem("findio_sound_consent", "denied"); } catch {}`,
  cursor: { x: 1180, y: 760 },
});
const { page, hold, moveTo, orbit, scrollTo, click, cam, box, holdUntilPath } = rec;

await rec.begin("/");

// 1) Hero intro plays out; camera starts close and breathes out.
cam(1.18, { x: 720, y: 300 }, { snap: true });
await hold(900);
cam(1.0, { x: 720, y: 450 });
await moveTo(960, 560, 1600, { bend: 0.1 });
await hold(1500);

// 2) Scroll to products; zoom follows the cursor over a few cards.
cam(1.0);
await scrollTo(760, 1500);
await moveTo(560, 430, 700);
cam(1.25, "cursor");
await hold(350);
await moveTo(600, 610, 650);
await hold(300);
await moveTo(640, 300, 650);
await hold(250);
cam(1.0);
await scrollTo(1500, 1300);
await moveTo(820, 520, 600);
await hold(400);

// 3) Back to the top.
await scrollTo(0, 1500);
await hold(250);

// 4) Zoom on the header; flip between two mega-menu triggers, quick.
const explore = await box(page.getByRole("button", { name: "Explore" }));
const resources = await box(page.getByRole("button", { name: "Resources" }));
cam(1.75, { x: (explore.x + resources.x) / 2, y: 190 });
await moveTo(explore.x, explore.y + 2, 750);
await hold(550);
const hops = [resources, explore, resources, explore, resources];
for (const [i, b] of hops.entries()) {
  await moveTo(b.x + (i % 2 ? -4 : 6), b.y + 2, 260, { bend: 0.05 });
  await hold(i === hops.length - 1 ? 650 : 380);
}

// 5) Orbit over the menu's links so each hover swaps the preview card.
const links = page.locator("#mega-menu-panel ul a");
const boxes = [];
for (let i = 0; i < (await links.count()); i++) boxes.push(await box(links.nth(i)));
const x0 = Math.min(...boxes.map((b) => b.x - b.width / 2)), x1 = Math.max(...boxes.map((b) => b.x + b.width / 2));
const y0 = Math.min(...boxes.map((b) => b.y)), y1 = Math.max(...boxes.map((b) => b.y));
const panel = await box(page.locator("#mega-menu-panel > div"));
cam(1.6, { x: panel.x, y: panel.y + 10 });
await orbit({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, (x1 - x0) * 0.3, (y1 - y0) * 0.42, 4200);
await hold(300);

// 6) Click through.
const viewAll = await box(page.locator("#mega-menu-panel").getByRole("link", { name: "View all" }));
await moveTo(viewAll.x, viewAll.y, 650);
await hold(250);
cam(1.0);
await click();
await holdUntilPath("/r", 1100);

// 7) Cinematic scroll + hovers.
await moveTo(860, 560, 700);
await scrollTo(900, 2200);
cam(1.3, "cursor");
await moveTo(420, 380, 700);
await hold(350);
await moveTo(760, 520, 650);
await hold(350);
await moveTo(1080, 360, 650);
await hold(300);
cam(1.0);
await scrollTo(2600, 2600);
await hold(200);

// 8) Sidebar link, then settle and end wide.
const link = await box(page.locator('main aside a[href="/r/motion-design"]').first());
cam(1.45, "cursor");
await moveTo(link.x - 20, link.y, 1000);
await hold(300);
await click();
await holdUntilPath("/r/motion-design", 500);
cam(1.0);
await moveTo(720, 600, 900);
await hold(700);
await moveTo(1000, 650, 700);
await hold(1200);
cam(1.0, { x: 720, y: 450 });
await hold(800);

await rec.finish();
