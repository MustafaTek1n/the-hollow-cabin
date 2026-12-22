/** Saves one ordinary starting layout for the title screen to look at. Matches never use it. */
import { writeFileSync } from 'node:fs';
import { CabinPlan } from '../server/world/generator';
import { Rng } from '../shared/rng';
const p = new CabinPlan(new Rng(12)); p.start('bedroom'); for (const d of p.doors) d.open = true;
writeFileSync('client/src/menuRoom.json', JSON.stringify({ rooms: p.rooms, doors: p.doors, links: p.links }, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v)));
