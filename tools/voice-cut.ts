/**
 * Moves every cut in client/src/audio/voice.json into the silence around it, evens out loudness, and finds the lines in
 * recordings that came without word timings. Needs ffmpeg and the recordings in client/public/voice.
 * Usage: npx tsx tools/voice-cut.ts
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { TAKES } from './voice-script';

type Cut = [file: string, start: number, seconds: number, gain: number];
const OUT = 'client/src/audio/voice.json', RATE = 16000, HOP = 160, LOUD = -19;
const lines = JSON.parse(readFileSync(OUT, 'utf8')) as Record<string, Cut>;
const db = (v: number) => 20 * Math.log10(v + 1e-6);

for (const take of TAKES) {
  const f = `client/public/voice/${take.file}.mp3`; if (!existsSync(f)) { console.log(`${take.file}: no recording`); continue; }
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { maxBuffer: 1 << 28 }), pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~1)));
  const env = Array.from({ length: Math.floor(pcm.length / HOP) }, (_, i) => { let s = 0; for (let k = 0; k < HOP; k++) s += (pcm[i * HOP + k] / 32768) ** 2; return db(Math.sqrt(s / HOP)); });
  const speech = [...env].sort((a, b) => a - b)[Math.floor(env.length * 0.9)], quiet = (i: number) => env[i] < speech - 27, gaps: { a: number; b: number }[] = [];
  for (let i = 0; i < env.length; i++) if (quiet(i)) { let j = i; while (j < env.length && quiet(j)) j++; if (j - i >= 9) gaps.push({ a: i / 100, b: j / 100 }); i = j; }
  const inner = gaps.filter((g) => g.a > 0.3 && g.b < env.length / 100 - 0.3), n = take.lines.length, total = env.length / 100, chars = take.lines.map((l) => l.text.length + 8), sum = chars.reduce((a, b) => a + b, 0);
  const timed = take.lines.every((l) => lines[l.text]?.[0] === take.file), at = (k: number) => lines[take.lines[k].text][1];
  // Choose one gap between each pair of lines: near the reported time if there is one, otherwise where line lengths fit best. Long gaps are likelier.
  const cost = (k: number, from: number, g: { a: number; b: number }) => (timed ? 6 * Math.abs((g.a + g.b) / 2 - at(k + 1)) : 9 * Math.abs(Math.log((g.a - from) / ((chars[k] / sum) * total)))) - 4 * Math.min(0.6, g.b - g.a);
  let row = [{ g: -1, c: 0, path: [] as number[] }];
  for (let k = 0; k < n - 1; k++) {
    const next: typeof row = [];
    inner.forEach((g, i) => { let best: (typeof row)[number] | null = null; for (const p of row) { if (p.g >= i) continue; const from = p.g < 0 ? 0 : inner[p.g].b; if (g.a - from < 0.35) continue; const c = p.c + cost(k, from, g); if (!best || c < best.c) best = { g: i, c, path: [...p.path, i] }; } if (best) next.push(best); });
    row = next; if (!row.length) throw new Error(`${take.file}: not enough pauses for ${n} lines`);
  }
  if (!timed) for (const p of row) { const from = p.g < 0 ? 0 : inner[p.g].b; p.c += 9 * Math.abs(Math.log((total - from) / ((chars[n - 1] / sum) * total))); }
  const pick = row.reduce((a, b) => (b.c < a.c ? b : a)).path.map((i) => inner[i]), first = gaps[0]?.a === 0 ? gaps[0].b : 0, last = gaps.at(-1)!, end = last && last.b >= total - 0.02 ? last.a : total; let worst = 0;
  take.lines.forEach((l, k) => {
    const head = k ? pick[k - 1] : { a: 0, b: first }, tail = k < n - 1 ? pick[k] : { a: end, b: total }, from = Math.max(head.b - 0.06, (head.a + head.b) / 2), to = Math.min(tail.a + 0.16, (tail.a + tail.b) / 2);
    const part = env.slice(Math.floor(from * 100), Math.ceil(to * 100)).sort((a, b) => a - b), level = part[Math.floor(part.length * 0.9)]; let peak = 0; for (let i = Math.floor(from * RATE); i < to * RATE && i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]) / 32768);
    const gain = Math.min(10 ** ((LOUD - level) / 20), 0.95 / peak, 4); if (timed) worst = Math.max(worst, Math.abs(from - at(k)));
    lines[l.text] = [take.file, Number(from.toFixed(2)), Number((to - from).toFixed(2)), Number(gain.toFixed(2))];
  });
  console.log(`${take.file}: ${n} lines, ${timed ? `moved by at most ${worst.toFixed(2)} s` : 'found by length'}, level ${speech.toFixed(0)} dB`);
}
writeFileSync(OUT, `{\n${Object.entries(lines).map(([t, c]) => ` ${JSON.stringify(t)}: ${JSON.stringify(c)}`).join(',\n')}\n}\n`);
