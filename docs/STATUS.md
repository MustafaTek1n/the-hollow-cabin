# Status

## What was built, phase by phase

| Phase | Built | How it was checked |
| --- | --- | --- |
| 1 Foundation | Vite + Three.js + strict TypeScript, first-person controller, shared collision, 16 room types, lighting, audio | Movement test runs 6,000 random steps and never enters a wall, furniture or a closed door |
| 2 Core gameplay | Floor-plan generator, doors and ladders, interactions, 3D card table, 38 cards in 5 categories, four stakes | 1,500 full cabins grown without a failed placement; every interactable reachable on foot in 24 cabins; every non-room card changes the game, and no two do the same thing |
| 3 Multiplayer | Lobby, codes, readiness, host controls, prediction and interpolation, reconnection, chat, signals | Real sockets: four players, a refused fifth, drop and return, host leaving, restart, malformed input. Two real browsers: see `tests/e2e/run.ts` |
| 4 Horror | Three creatures, event director, hiding, noise, dread, last call | Creatures stay out of furniture for a whole match; hiding, revival and death tests |
| 5 Polish | Portraits, lore, card art, post-processing, captions, settings, five endings | Screens reviewed in a browser |
| 6 Testing | 53 automated tests at the time (more since) plus the two-browser run | Bots played 60 complete matches with one to four players. Every match reached an ending, and 57 ended with at least one player winning |
| 8 Creatures by card, softer sound | Creatures come only from cards, wrong answers and the first two seals, and leave only when their condition is met; every sound effect redesigned | `tests/threats.test.ts`; 48 bot matches; share of energy above 2.5 kHz measured for all 114 sounds |
| 9 Longer nights, quiet screen | Nine tasks, seven a night in three hands; the HUD shows only what changed or needs attention, Tab shows the rest | `tests/tasks.test.ts` plays each new task; screens reviewed; bots timed at three paces |
| 10 Cards in hand, real furniture | First-person hand with a fan of cards, a card opens in the middle with two actions, cards printed at 2.5 to 5 times the old size, twelve pieces of furniture rebuilt hollow with contents | Screens of every opened piece and of each card pose reviewed; two-browser run |
| 11 Table, company, visitors | Own chairs, turns, no sitting while hunted; bargain cards, Thirteen, the Pact; seven night rules; ghosts; mannequin, shadow, telephone; voice chat; unlocks. Ladders no longer block the way, trees keep clear of upper walls, hiding narrows the view, switches carry a pilot light, sounds are never announced as text | `tests/table.test.ts` covers each one; two browsers talk to each other in the end-to-end run; three independent testers went through the features one by one; what they found is fixed and held by `tests/regress.test.ts` |
| 7 Turkish, voices, teaching | Turkish text and fonts, narrated cards, papers and endings, speaking Guest and Imitator, next-step line, first-night tips | `tests/turkish.test.ts`: no English left, every voiced line exists, cuts do not overlap, next step follows the state |

## Found by the testers of phase 11, now fixed

- Voice: two microphones already open when players met could never connect; a player who lost and regained the connection stayed mute. Now exactly one side calls, and a dead line is called again.
- Votes: the dead still voted; a card could be burnt while it was being voted on and then played as well; all names could be tried at once.
- Thirteen: pulling the plug escaped a losing hand.
- Progress: reloading the last page counted the night again; earned cards did not reach the next night at the same table; when the dealer left on the last page nobody could deal again.
- Mannequin: kept people off their chairs while frozen or behind a closed door, and moved at the edge of the screen.
- Shadow: froze for good at a locked room; was not burnt when the power came back.
- House: snow covered the cellar hatch, two lamps hung in a ladder shaft, rugs floated over the hole, and a gap behind the armchair was out of reach of every creature.

## Simplified, and why

- **Collision is not Rapier.** Everything solid is a box or a circle, so a small shared module does the job and keeps client and server identical.
- **Stairs are ladders.** A short climb moves you between floors. It keeps each floor flat and navigation reliable.
- **You cannot carry a fallen teammate.** You can revive them, and they can crawl.
- **Swollen doors and the boiler can be done alone,** more slowly, so solo games are always winnable.
- **Props are not physics objects.** Furniture moves when the house moves it. Players cannot throw things.

## Known limits

- **Frame rate has not been measured on a real graphics card.** The build machine only has software rendering. Typical views are 70 to 110 draw calls and 110,000 to 340,000 triangles including shadows. If it is slow on your machine, set Quality to Low. The game also lowers its own resolution when frames take too long.
- **Sounds were checked by measurement, not by ear.** No sound is allowed to be shrill (`TONE` in `tools/bake-audio.ts` sets a ceiling and a loudness for each kind), but nobody on the build side has heard them.
- **Balance comes from bots.** Median night: 13 minutes for bots that never stop, 30 when they idle about 20 seconds before every job, 62 at about 45 seconds (all 40 nights ended, 37 were won). With shorter rests they win nearly always (36 of 36), so the middle difficulty may be easy for people who play well. The 30 to 60 minutes aimed at for people is inferred from that, not measured. People will take longer, and difficulty for people is untested. The main levers are `hungerSpan` and draw times in `cardplay.ts`, and the dread rate in `director.ts`.
- **Matches live in memory.** Restarting the server ends them.
- **Desktop only.** There are no touch or gamepad controls.
- **Voice chat needs a direct path** between players. There is no TURN server, so some networks will not connect. It was tested with two browsers and a synthetic microphone on one machine, not with people.
- **Turkish only.** All player-facing text is Turkish and sits in the code, not in a language file.
- **Voices.** 138 of 141 lines are recorded; take `aldous` (three papers) is missing and shows as text, and so do the papers and lines of the five newer tasks. Nobody on the build side has heard them: cut points and loudness were set and checked by measuring the recordings (`tools/voice-cut.ts`).
- **References.** The Steam page was read. The two YouTube videos could not be opened from the build environment, so nothing here is based on them.
