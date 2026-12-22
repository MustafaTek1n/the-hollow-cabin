/**
 * Turns ElevenLabs results into what the game needs: client/src/audio/voice.json says where each line sits in each recording,
 * tools/voice-links.json says where to download the recordings (the links expire after about two days).
 * Usage: npx tsx tools/voice-import.ts result.json [more.json]   (saved answers of creative_get_flow_run_status)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { promptOf, TAKES } from './voice-script';

interface Word { text: string; start: number; end: number }
interface Media { generation_id: string; prompt: string; duration_secs: number; master_url: string; words?: Word[] }
interface Result { media?: Media[]; generation_links?: { generation_id: string; download_url: string; fallback_download_url?: string }[] }
const OUT = 'client/src/audio/voice.json', LINKS = 'tools/voice-links.json';
const read = <T>(f: string, none: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : none);
const lines = read<Record<string, [file: string, start: number, seconds: number]>>(OUT, {}), links = read<Record<string, string[]>>(LINKS, {});
const words = (s: string) => s.split(/\s+/).filter(Boolean);

for (const f of process.argv.slice(2)) {
  const r = read<Result>(f, {});
  for (const m of r.media ?? []) {
    const take = TAKES.find((t) => promptOf(t) === m.prompt); if (!take) { console.warn(`No take has this text: ${m.prompt.slice(0, 60)}`); continue; }
    const link = r.generation_links?.find((g) => g.generation_id === m.generation_id); links[take.file] = [link?.download_url ?? m.master_url, ...(link?.fallback_download_url ? [link.fallback_download_url] : [])];
    if (!m.words) { console.warn(`${take.file}: no word timings, so the recording is linked but its lines are not cut yet`); continue; }
    const timed = m.words, want = words(m.prompt); if (want.length !== timed.length || want.some((w, i) => w !== timed[i].text)) throw new Error(`${take.file}: the word list does not match the script`);
    let i = 0; const cut: { text: string; from: number; to: number }[] = [];
    for (const l of take.lines) { i += words(l.cue ?? '').length; const n = words(l.said ?? l.text).length; cut.push({ text: l.text, from: timed[i].start, to: timed[i + n - 1].end }); i += n; }
    cut.forEach((c, k) => { // a little air on both sides, but never a neighbour's voice
      const from = Math.max(0, c.from - 0.08, k ? cut[k - 1].to : 0), to = Math.min(m.duration_secs, c.to + 0.35, cut[k + 1]?.from ?? Infinity);
      lines[c.text] = [take.file, Number(from.toFixed(3)), Number((to - from).toFixed(3))];
    });
    console.log(`${take.file}: ${take.lines.length} lines, ${m.duration_secs.toFixed(1)} s`);
  }
}
for (const t of Object.keys(lines)) if (!TAKES.some((k) => k.lines.some((l) => l.text === t))) delete lines[t];
writeFileSync(OUT, `${JSON.stringify(lines, null, 1)}\n`); writeFileSync(LINKS, `${JSON.stringify(links, null, 1)}\n`);
const all = TAKES.flatMap((t) => t.lines); console.log(`${all.filter((l) => lines[l.text]).length} of ${all.length} lines voiced; missing takes: ${TAKES.filter((t) => !links[t.file]).map((t) => t.file).join(', ') || 'none'}`);
