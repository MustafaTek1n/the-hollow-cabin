/** Downloads the voice recordings that are missing. Runs before "npm run build" and "npm run dev"; the game also works without them. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
const DIR = 'client/public/voice', LINKS = 'tools/voice-links.json', links = existsSync(LINKS) ? JSON.parse(readFileSync(LINKS, 'utf8')) : {}; // the links are private and short-lived, so a fresh copy of the project may come without them
mkdirSync(DIR, { recursive: true });
const todo = Object.keys(links).filter((f) => !existsSync(`${DIR}/${f}.mp3`)); let got = 0; const failed = [];
await Promise.all(todo.map(async (f) => {
  const why = [];
  for (const url of links[f]) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) { why.push(`HTTP ${r.status}`); continue; }
      const b = Buffer.from(await r.arrayBuffer()), mp3 = b.length > 4000 && (b.subarray(0, 3).toString() === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)); if (!mp3) { why.push('gelen dosya mp3 değil'); continue; }
      writeFileSync(`${DIR}/${f}.part`, b); renameSync(`${DIR}/${f}.part`, `${DIR}/${f}.mp3`); got++; return;
    } catch (e) { why.push(e.cause?.message ?? e.message); }
  }
  failed.push(`${f} (${why.join('; ')})`);
}));
writeFileSync(`${DIR}/index.json`, JSON.stringify(readdirSync(DIR).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort())); // what the game may ask for
if (got) console.log(`Seslendirme: ${got} kayıt indirildi.`);
if (failed.length) console.warn(`Seslendirme: ${failed.length} kayıt indirilemedi, bu replikler yalnızca yazıyla görünecek.\n  ${failed.join('\n  ')}\n  Bağlantıların süresi dolmuş olabilir; docs/KURULUM.md içindeki "Seslendirme" bölümüne bak.`);
if (!todo.length) console.log('Seslendirme: bütün kayıtlar yerinde.');
