# Architecture

```
shared/   types, constants, card catalogue, prop table, collision, movement, prompts   (runs on both sides)
server/   index.ts   HTTP + sockets, input validation, rate limits
          lobby.ts   codes, seats, tokens, host rules, the fixed-step pump
          secure.ts  the same game on https, with its own certificate, for microphones
          world/     templates.ts (rooms by hand), generator.ts (floor plan)
          game/      match.ts (state + tick), cardplay, interactions, objectives, loot, director, lore
          ai/        nav (A* grid), enemy (body + senses), guest, crawler, imitator, mannequin, shadow
client/   src/core   socket, state store, input, prediction, targeting, settings
          src/render materials, geometry kit, prop looks, shells, lights, characters, table, post
          src/audio  engine, talk (voices between players); src/ui  menu, HUD, panels, floor plan
tools/    bakers for textures, models, audio and the title-screen layout
tests/    plan (property), match (rules + bots), lobby (real sockets), e2e (two browsers)
```

## Authority

The server owns one `GameView` per match and runs it at 30 Hz. Clients send intentions only: movement commands, "I am using X", card operations, item use. `shared/prompts.ts` decides what may be done to a thing; the client shows the answer and the server enforces the same function, plus reach and hold time.

Never sent to clients: the contents of containers, the deck order, other players' hands, the Guest's name, cipher lines dealt to someone else, and who the traitor is (`role` goes to that one player).

## Network

| Channel | Rate | Content |
| --- | --- | --- |
| `cmds` | 30 Hz up | numbered input commands. The server accepts at most a small burst, so extra commands buy nothing |
| `snap` | 15 Hz down | players and creatures as compact arrays, plus your own movement state and last acknowledged command |
| `delta` | on change | changed rooms, doors, props, table, inventory, goals, environment |
| `fx` | on event | sounds, messages, flickers: presentation only, never state |
| `full` | on start and on return | the whole view |

Your own movement is predicted with `shared/movement.ts`, the function the server runs, then replayed from each acknowledgement. Everyone else is drawn 140 ms in the past, between two snapshots. Bots measured about 5 KB/s per player.

A dropped player keeps their seat for 90 seconds. The browser holds a random token in session storage, so a reload returns to the same body.

## The floor plan

Rooms are integer rectangles with doorway sockets at half-integer positions. A room fits where one of its sockets meets a free one and nothing overlaps, on three levels joined by ladders. Placements are scored so the plan keeps room to grow; if it is ever boxed in, the generator opens a new doorway, then builds a short passage. The tests grow 1,500 full cabins and require every placement to succeed.

A match is won only through rooms that exist, so stake rooms are dealt into the early deck, return to it if burned or if their holder dies, and the items for a stake are hidden only in rooms that are already open.

## The table

Each player owns one chair (`prop.data` holds the player id). `PlayerSim.hunted` is recomputed every tick from `Enemy.hunting`; it blocks sitting and throws a seated player out. `CardTable.state.turn` names whose turn it is; it moves on after a play, a pass, 45 seconds, or when its holder cannot play. Drawing, burning, voting, the Door and the Name do not need the turn.

Bargain cards pay in `CardTable.pay` when they leave the hand, after `price` has agreed. `Objectives.nudge` moves one open task a step along; it is what Thirteen and "Başkasının Kartı" pay with. The pact lives in `Match.traitor`.

The dead keep their body: `Match.tickGhost` moves it with doors ignored, and `Interactions.haunt` is their whole vocabulary. `present` is still the only list the rest of the game looks at, so a ghost counts for nothing else.

Rules of the night are in `shared/rules.ts`, unlocks in `shared/unlocks.ts`. A browser keeps its own progress and sends the ids; the server accepts only ids on the list.

## Voices between players

`audio/talk.ts` opens one `RTCPeerConnection` per other player, with perfect negotiation over the `rtc` relay. Audio never touches the server. Each voice enters the mixer at its owner's position with the same wall muffling as every other sound. The client reports its loudness (`voice`), and `Match.shout` turns that into noise for creatures. An audio worklet keeps the last few phrases per speaker in memory for the telephone.

## Tasks

`Objectives.tonight` draws seven of nine tasks and deals them in hands of two, two and three (`HANDS`). A finished hand breaks a seal, refills some drawers and brings the room cards the next hand needs near the top. To add a task: a `StakeId`, text in `STAKE_LORE`, its room in `STAKE_ROOM`, its rule in `objectives.ts`, a prompt, a line in `guide.ts`, and what a bot should do.

## Creatures

`Enemy` supplies the body (path following, doors, ladders, vents, attacks with a visible wind-up) and senses (sight through real occluders, light, crouching, noise). Each archetype supplies a state machine:

- **Tall Guest:** attention builds while anyone looks at him, and at full he chases. Ignored, he comes closer. Checks wardrobes.
- **Crawler:** travels between vents and hunts by noise. A flashlight held on it, or a candle, breaks its nerve. Checks under beds.
- **Mannequin:** stands still while seen, walks otherwise, cannot open doors or climb. Shut it in a room.
- **Shadow:** walks from lit room to lit room and puts the lamps out; attacks only in the dark. A light coming on over it, or a candle beside it, burns it.
- **Telephone:** no body. `Threats` places it against a reachable wall, rings, and moves it when answered.
- **Imitator:** wears a teammate's coat and name, makes fake sounds, and approaches whoever is alone. Two people looking at it together expose it.

Nothing spawns by itself. `Threats` (`server/game/threats.ts`) lets a creature in when a danger card is played, when the table's question or the name is answered wrongly, or when the house answers a finished task (`CardTable.answer`). Each arrival carries a condition (`dark`, `song`, `glare`, `feed`, `unmask`, `shut`, `lit`, `answer`); the creature stays until it is met, then calls `Enemy.banish()`. The director only does atmosphere. Creatures arrive out of sight and at least six metres away. When the way out opens, conditions end and the only answer is to run.

## Rendering

- Your hand and its cards (`render/hands.ts`) are drawn by a second, small renderer on a transparent canvas above the scene. It always runs at the screen's own resolution, so the print stays sharp when the scene lowers its resolution. A card you pick up is a plain canvas printed for the exact pixels it covers.
- Drawers, doors and lids are real hollow pieces with contents. `moving` and `moving2` are the parts that open, posed by the prop's `s`.
- Rooms are merged per material, so a typical view is about 70 to 110 draw calls. Only rooms reachable through open doors are drawn.
- A fixed pool of GPU lights follows the most important visible lamps. A shader patch clips each light to its room and lets it out only through open doorways, so nothing leaks through walls without needing a shadow map per lamp.
- Shadow maps: the flashlight, plus zero, one or two room lights depending on quality.
- If frames take longer than 25 ms, the game lowers its render resolution before anything else.

## Decisions worth knowing

- **Own collision instead of Rapier.** The cabin is axis-aligned boxes and circles. A 150-line shared module gives client and server identical answers and has nothing to synchronise.
- **Baked procedural assets.** One consistent look, no licence questions, about 11 MB in total.
- **No Express, no framework.** A static file handler, Socket.IO, and `selfsigned` for the https certificate.

## Adding things

- **Room:** add a `RoomType`, a template in `server/world/templates.ts`, a look in `client/src/render/roomStyle.ts`, and a card in `shared/cards.ts`. The plan tests will tell you if furniture blocks a doorway.
- **Card:** add it to `shared/cards.ts`, its effect to `EFFECTS` in `cardplay.ts`, and its woodcut to `cardArt.ts`. A test fails if two cards do the same thing.
- **Prop:** add its size to `shared/props.ts` and its look to `client/src/render/looks.ts`.
- **Creature:** extend `Enemy`, register it in `spawn.ts`, and give it a model in `tools/bake-models.ts` and poses in `characters.ts`.
