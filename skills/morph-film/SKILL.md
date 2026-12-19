---
name: morph-film
description: Make a looping launch film from scratch in code, where one shape morphs through every scene (word, search bar, card, button) with a cursor, camera, dithered art and an original score timed to the cuts. Use when asked for a launch or teaser video, a motion piece for X, LinkedIn or Reels, or music and interface sounds for one.
---

# Morph film

A film is **one element that never leaves the screen**: each state changes its text, size, radius and colour, and a cursor causes the change. The picture is a pure function of time, so any frame can be rendered alone and the last frame equals the first. The sound is synthesised from the same times.

To record a real, running site instead, use a screen-recording skill such as `mac-recorder`.

Needs Node, system Chrome, ffmpeg with libx264, and `playwright-core` in the work dir.

## Steps

1. **Grill.** Ask in rounds, each question with a recommended answer: where it's posted (sets the size), who it's for, the states in order, the one line it must land, the mood of the sound, and any reference video. Study a reference yourself with ffmpeg (cut times, loudness per second, what stays fixed on screen) and take its structure, never its footage or music. Done when the user confirms a table of time, picture and sound.
2. **Set up.** Copy `scripts/` into a work dir in the scratchpad, run `pnpm init && pnpm add playwright-core` there, and rename `film.example.js` to `film.js` and `score.example.cjs` to `score.cjs`. Rewrite `film.js` with the product's real words, colours, fonts and art.
3. **Sheet.** `node shoot.cjs sheet 0 1.2 …` with a time for every state and the middle of every transition. Fix blank frames, clipped text and a cursor sitting on words. Done when the user approves the sheet.
4. **Score.** Read [`SOUND.md`](SOUND.md), rewrite `score.cjs`, then `node score.cjs && node shoot.cjs preview preview.mp4 score.wav`. Done when the user approves the preview *by ear*. You can't hear it, so say so and ask what to listen for.
5. **Render.** `node shoot.cjs render out.mp4 score.wav` in the background; it prints an estimate after a second of footage. Then `node check.cjs out.mp4` and explain every line it reports: jumps belong only at hard cuts, dead time only where a hold was asked for.
6. **Deliver.** Copy the film, `film.js` and `score.cjs` somewhere permanent. State what is invented (names, prices, results) so the user can replace it, and whether the link shown is live.

Later sound changes never need a new render: `ffmpeg -i out.mp4 -i score.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k new.mp4`. Keep the previous version each time, since the user will ask to go back.

## film.js

`film.example.js` shows every field in use. The shape of it:

| Field | Meaning |
|---|---|
| `size`, `duration`, `theme`, `fonts` | Frame, seconds, colours, font files beside `film.js` |
| `states[]` | `at` seconds, `size` in UI px, `radius`, `center`, `fill`, `stroke`, `shadow`, `backdrop`, `bars` (edge bars, 0 to 1), `fit` (share of the frame width it fills) |
| `states[].click` | Where the cursor clicks to cause this state, `[-1..1, -1..1]` inside the **previous** shape |
| `states[].word` | Display text. `dots: true` draws it dithered; `reveal: true` opens it from the dot after a burst |
| `states[].draw(kit, since, t)` | Contents, centred on 0,0. `kit` has `text`, `font`, `box`, `arrow`, `art`, `ease` and the raw `ctx` |
| `burst` | Optional run of quick cuts: `cuts` (use `accelerate`), `items` (`art`, `label`, `color`), `words` |
| `art` | Pictures drawn on a 96×96 canvas: greys become dots, dark becomes line |
| `loopAt` | When the last state turns back into the first |

Drop `burst` and the `reveal` state for a plain morph film. Set `size: [1080, 1920]` for vertical and lay states out for it.

## Motion rules

- **Pace:** 1.4 to 2.3 seconds a state. Leave 1.2 between changes so the camera lands first.
- **Burst:** the picture keeps one spot and size while its content cuts. Names are readable above about 0.35s a picture; below that, build one short line across the cuts with `words`.
- **Flashing:** keep one background colour per group of pictures. Full-screen colour changes above three a second can trigger seizures.
- **Cursor:** rest it beside words, clicking the lower edge of a shape.
- **Opening:** the first frame is also the thumbnail, so it must read while paused.

## Gotchas

- **Dots shimmer** when a dithered word is sampled in a box that is resizing. Sample at the word's true size (the engine does); scale pixel art as one finished image.
- **Memory:** check `free -m` first. A render wants about 1.5 GB beside whatever is already running.
