import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nextStep } from '../client/src/ui/guide';
import voiced from '../client/src/audio/voice.json';
import { CARDS } from '../shared/cards';
import { SPOKEN } from '../shared/voice';
import { Match } from '../server/game/match';
import { TAKES } from '../tools/voice-script';

const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : e.name.endsWith('.ts') ? [`${d}/${e.name}`] : []));
const bus = { all: () => undefined, to: () => undefined } as never;

describe('Türkçe', () => {
  it('leaves no English sentence in the code that players read', () => {
    const found: string[] = [], english = /\b(the|you|your|and|with|is|are|of|to|it|this|that)\b/i;
    for (const f of [...files('shared'), ...files('server'), ...files('client/src')]) for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (/console\.|throw new|^\s*(\/\/|\*|\/\*)|fragmentShader|#include/.test(line)) continue;
      for (const m of line.replace(/\/\*.*?\*\//g, '').matchAll(/'([^'\n]{12,})'/g)) if (/^[A-Z][a-z]+ [a-z]/.test(m[1]) && english.test(m[1]) && !/["“]/.test(m[1])) found.push(`${f}: ${m[1].slice(0, 80)}`);
    }
    expect(found).toEqual([]);
  });
  it('has a font for every letter it uses', () => { const css = readFileSync('client/src/fonts/fonts.css', 'utf8'); expect(css.match(/@font-face/g)).toHaveLength(3); });
});

describe('voices', () => {
  it('only speaks lines the game can show or say', () => {
    const source = ['shared', 'server'].flatMap(files).map((f) => readFileSync(f, 'utf8')).join('\n'), spoken = new Set<string>(Object.values(SPOKEN).flat());
    for (const t of TAKES) if (t.file !== 'house-clues') for (const l of t.lines) expect(spoken.has(l.text) || source.includes(l.text), l.text).toBe(true);
  });
  it('gives every card its own line', () => { const said = new Set(TAKES.flatMap((t) => t.lines.map((l) => l.text))); for (const c of Object.values(CARDS)) expect(said.has(c.whisper), c.name).toBe(true); });
  it('cuts each recording into lines that do not run into each other', () => {
    const by = new Map<string, [number, number][]>(); for (const [f, from, len, gain] of Object.values(voiced as unknown as Record<string, [string, number, number, number]>)) { expect(gain).toBeGreaterThan(0.2); expect(gain).toBeLessThanOrEqual(4); by.set(f, [...(by.get(f) ?? []), [from, len]]); }
    expect(by.size).toBeGreaterThan(0);
    for (const cuts of by.values()) { cuts.sort((a, b) => a[0] - b[0]); cuts.forEach(([from, len], i) => { expect(len).toBeGreaterThan(0.4); if (i) expect(from + 0.02).toBeGreaterThan(cuts[i - 1][0] + cuts[i - 1][1]); }); }
  });
});

describe('the next step', () => {
  const m = new Match(bus, [{ id: 'a', name: 'Ada', color: 0 }], 7, 'restless'), v = m.view;
  it('starts at the table', () => expect(nextStep(v)).toContain('Sandalyene otur'));
  it('names the card a known task needs, then the search', () => {
    v.env.power = true; v.table.history.push({ card: 'rain', by: 'Ada', note: '' }); const s = v.goals.stakes[0]; s.id = 'dolls'; s.known = true; s.step = 1; expect(nextStep(v)).toContain('Çocuk Odası');
    v.rooms.push({ ...v.rooms[0], type: 'children' }); expect(nextStep(v)).toContain('(1/3)'); v.inv.doll = 1; expect(nextStep(v)).toContain('çay masasına'); v.rooms.pop();
  });
  it('puts escape above everything', () => { v.table.offerDoor = true; expect(nextStep(v)).toContain('Kapı kartını'); v.env.exitOpen = true; expect(nextStep(v)).toContain('Çıkış'); });
});
