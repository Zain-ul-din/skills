# Sound

`synth.cjs` computes every sound, so nothing needs a licence. Asked for "something like" a known track, write an original with the same arc and mood, and say so. When the user wants a real instrument or a produced song, ask them for a licensed file and cut the film to it: synthesis is good at plucks, piano, pads and clicks, and poor at realistic bells, brass and voices.

## The arc

| Film | Sound |
|---|---|
| Opening word | Almost nothing: one faint note and a click |
| Burst | One note and one drum per picture, both speeding up with the cuts; `swell` underneath |
| Collapse to the dot | Let it die away, or `silence(from, to)` |
| Reveal | One deep `thump` and one chord struck together |
| Scenes after it | `pad` and a few `felt` notes, no beat. The viewer is reading, so clicks, keys and pops lead |

Take every time from `film.js`. To feel rhythmic, hold one steady beat and change how many pictures fit on it; evenly shrinking gaps feel rushed.

## What listeners complain about

| They say | Usual cause | Fix |
|---|---|---|
| "ssssh" | Filtered-noise riser, or several high notes ringing over each other | Cut the riser; move notes down an octave or shorten them |
| "tickkk" | A chord strummed about 10 ms apart, or noise on each attack | Strike it together with `felt` |
| "Beating steel" | Sustained partials that aren't whole multiples (2.76×, 5.4×) | Whole-number overtones, or `rattle`, which has no pitch |
| "Too sharp" | Attack under 3 ms, energy above 5 kHz | 8 to 20 ms attack, lower notes |
| "Annoying" | A high sound repeating on a fixed interval under content | Remove it there; keep it for the build |
| "I can't hear it" | It sits under louder sounds in the same range | Compare that band just before and during the hit; aim for about 6 to 10 dB |

Find the cause before changing anything: render the score with one voice removed at a time and compare `volumedetect` through a band filter at the moment they name. Change only that voice, and report what changed and what stayed.
