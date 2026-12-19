// Worked example. Copy to score.cjs; every time comes from film.js, so sound and picture can't drift.
const film = require("./film.js"), s = require("./synth.cjs")({ duration: film.duration });
const { burst, states, clicks, typing, loopAt } = film, reveal = states.find((x) => x.reveal).at;

s.felt(0.06, 67, 0.035); s.click(burst.start);                              // opening: almost nothing

const tune = [62, 66, 69, 66, 71, 69, 74, 78];                               // one note per picture
burst.cuts.forEach((t, i) => {
  const heat = i / (burst.cuts.length - 1);
  s.pluck(t, tune[i % tune.length], 0.15 + 0.07 * heat, i % 2 ? 0.3 : -0.3, 1 - 0.5 * heat);
  s.thump(t, i ? 0.17 + 0.13 * heat : 0.05);                                 // the beat speeds up with the pictures
});
s.swell(burst.start + 0.8, burst.stop, [38, 45, 50, 57], 0.06);
// s.silence(burst.stop, reveal);                                            // hard silence on the dot, if wanted

s.thump(reveal, 0.5, { from: 150, to: 38, decay: 2.3 });
[38, 50, 57, 62, 66].forEach((m, i) => s.felt(reveal, m, i ? 0.12 : 0.2, (i - 2) / 4)); // one chord, struck together

const scenes = states.filter((x) => x.at > reveal).map((x) => x.at).concat(loopAt), chords = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 59, 62], [45, 52, 57, 61], [50, 57, 62, 66]];
[reveal, ...scenes].forEach((t, i, all) => s.pad(t - 0.05, (all[i + 1] ?? film.duration) - t + 0.5, chords[i % chords.length]));
scenes.forEach((t, i) => { s.click(t); s.felt(t, [62, 66, 67, 69][i % 4], 0.15, i % 2 ? 0.2 : -0.2); });
clicks.forEach((c) => s.click(c.at));
for (let i = 0; i < typing.keys; i++) s.key(typing.at + (i + 1) * typing.gap, i);
s.write("score.wav");
