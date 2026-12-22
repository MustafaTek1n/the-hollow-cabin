import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { Server } from 'socket.io';
import type { ClientEvents, Cmd, Difficulty, PingKind, ServerEvents } from '../shared/types';
import { validUnlocks } from '../shared/unlocks';
import { secureServer } from './secure';
import { cleanName, Lobbies, type Lobby } from './lobby';

const PORT = Number(process.env.PORT) || 3000;
/** The same game with a certificate, for microphones. Next door to the plain one: 3000 and 3443. 0 turns it off. */
const SECURE = process.env.SECURE_PORT !== undefined ? Number(process.env.SECURE_PORT) : PORT + 443 < 65_536 ? PORT + 443 : 0;
const ROOT = join(process.cwd(), 'dist', 'client');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png',
  '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

const serve: RequestListener = (req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, lobbies: lobbies.size, secure: securePort })); return; }
  let path: string;
  try { path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])); } catch { res.writeHead(400).end('Geçersiz istek'); return; }
  let file = join(ROOT, path);
  if (!file.startsWith(ROOT + sep) && file !== ROOT) { res.writeHead(403).end('Erişim yok'); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) file = extname(path) ? '' : join(ROOT, 'index.html');
  if (!file || !existsSync(file)) { res.writeHead(404).end(existsSync(ROOT) ? 'Bulunamadı' : 'İstemci derlenmemiş. "npm run build" çalıştır ya da "npm run dev" ile 5173 portunu aç.'); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
  createReadStream(file).on('error', (e) => { console.error('static file error', e.message); res.destroy(); }).pipe(res);
};
const http = createServer(serve);

let securePort = 0;
const io = new Server<ClientEvents, ServerEvents>(http, { maxHttpBufferSize: 64_000, pingInterval: 5000, pingTimeout: 8000 });
export const lobbies = new Lobbies();

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const validCmd = (c: unknown): c is Cmd => { const k = c as Cmd; return !!k && num(k.q) && num(k.f) && num(k.r) && num(k.b) && num(k.yaw) && num(k.pitch); };
const DIFFS: Difficulty[] = ['merciful', 'restless', 'merciless'];
const PINGS: PingKind[] = ['look', 'come', 'danger', 'quiet'];
/** Every fifth of a second is plenty for a human and useless for a flood. */
const limiter = (perSecond: number) => { let tokens = perSecond, at = Date.now(); return () => { const n = Date.now(); tokens = Math.min(perSecond, tokens + ((n - at) / 1000) * perSecond); at = n; if (tokens < 1) return false; tokens--; return true; }; };

io.on('connection', (socket) => {
  let lobby: Lobby | null = null, me = '';
  const calm = limiter(20), chatty = limiter(2);
  const leave = () => { if (lobby) { const l = lobby; lobby = null; l.leave(me); } };
  const ackOr = (f: unknown): ((r: never) => void) => (typeof f === 'function' ? (f as (r: never) => void) : () => undefined);

  socket.on('lobby:create', (p, ack) => {
    leave(); const l = lobbies.create(); if (DIFFS.includes(p?.difficulty as Difficulty)) l.difficulty = p.difficulty!;
    const r = l.join(socket, cleanName(p?.name), undefined, validUnlocks(p?.unlocked)); if (r.ok) { lobby = l; me = r.you; }
    ackOr(ack)(r as never); if (r.ok && p?.solo) l.start(me);
  });
  socket.on('lobby:join', (p, ack) => {
    const l = lobbies.find(p?.code); if (!l) { ackOr(ack)({ ok: false, error: 'Bu koda ait bir masa yok.' } as never); return; }
    if (lobby && lobby !== l) leave();
    const r = l.join(socket, cleanName(p?.name), typeof p?.token === 'string' ? p.token : undefined, validUnlocks(p?.unlocked));
    if (r.ok) { lobby = l; me = r.you; } ackOr(ack)(r as never);
  });
  socket.on('lobby:ready', (v) => { const s = lobby?.seats.find((q) => q.id === me); if (s && lobby!.phase === 'lobby') { s.ready = !!v; lobby!.sync(); } });
  socket.on('lobby:unlocked', (ids) => { const s = lobby?.seats.find((q) => q.id === me); if (s) s.unlocked = validUnlocks(ids); });
  socket.on('lobby:difficulty', (d) => { if (lobby?.isHost(me) && lobby.phase === 'lobby' && DIFFS.includes(d)) { lobby.difficulty = d; lobby.sync(); } });
  socket.on('lobby:start', (ack) => ackOr(ack)((lobby ? lobby.start(me) : { ok: false, error: 'Bir masada değilsin.' }) as never));
  socket.on('lobby:kick', (id) => { if (typeof id === 'string') lobby?.kick(me, id); });
  socket.on('lobby:again', () => lobby?.again(me));
  socket.on('lobby:leave', leave);

  const match = () => (lobby?.phase === 'playing' ? lobby.match : null);
  socket.on('cmds', (c) => { if (Array.isArray(c) && c.length <= 40 && c.every(validCmd)) match()?.commands(me, c); });
  socket.on('act', (p) => { if (calm() && p && (p.id === null || typeof p.id === 'string')) match()?.acts.request(me, p.id); });
  socket.on('card', (p) => { if (calm() && p && typeof p.op === 'string') match()?.table.op(me, p); });
  socket.on('item', (p) => { if (calm() && p) match()?.acts.useItem(me, p.use); });
  socket.on('dial', (p) => { if (calm() && p && typeof p.id === 'string') match()?.goals.dial(me, p.id, p.code); });
  socket.on('ping', (p) => {
    const m = match(), who = m?.players.get(me); if (!m || !who?.present || !chatty() || !p || !PINGS.includes(p.kind) || !num(p.x) || !num(p.y) || !num(p.z)) return;
    if (Math.hypot(p.x - who.move.x, p.z - who.move.z) > 25) return;
    m.fx({ k: 'ping', by: me, kind: p.kind, x: p.x, y: p.y, z: p.z, level: who.move.level });
  });
  socket.on('chat', (t) => {
    const s = lobby?.seats.find((q) => q.id === me); if (!s || !chatty() || typeof t !== 'string') return;
    const text = t.replace(/\p{C}/gu, '').trim().slice(0, 160); if (text) for (const q of lobby!.seats) q.socket?.emit('chat', { from: s.name, color: s.color, text });
  });
  socket.on('betray', () => { if (calm()) match()?.betray(me); });
  // Voices travel between the players' own machines; the server only introduces them, and hears how loud they are.
  const wires = limiter(60), loud = limiter(6);
  socket.on('rtc', (p) => { if (!lobby?.seats.some((q) => q.id === me && q.socket === socket) || !wires() || !p || typeof p.to !== 'string' || (JSON.stringify(p.data ?? null) ?? '').length > 12_000) return; const to = lobby.seats.find((q) => q.id === p.to); if (to && to.id !== me) to.socket?.emit('rtc', { from: me, data: p.data }); });
  socket.on('voice', (level) => { if (num(level) && loud()) match()?.shout(me, Math.min(1, Math.max(0, level))); });
  socket.on('sync', () => { const m = match(), p = m?.players.get(me); if (m && p && calm()) m.full(p); });
  socket.on('disconnect', () => { if (lobby) { const s = lobby.seats.find((q) => q.id === me); if (s?.socket === socket) lobby.dropped(me); } });
  socket.on('error', (e) => console.error('socket error', e.message));
});

http.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `${PORT} portu kullanımda. PORT=3001 gibi boş bir portla başlat.` : e); process.exit(1); });
const ips = Object.values(networkInterfaces()).flat().flatMap((i) => (i && i.family === 'IPv4' && !i.internal ? [i.address] : []));
http.listen(PORT, () => {
  console.log(`The Hollow Cabin açık: http://localhost:${PORT}${ips.length ? `\nAynı ağdaki arkadaşların için: ${ips.map((ip) => `http://${ip}:${PORT}`).join('  ')}` : ''}`);
  if (SECURE) void secureServer(serve, ips).then((https) => {
    https.on('error', (e: NodeJS.ErrnoException) => console.error(`Mikrofonlu adres açılamadı (${e.code ?? e.message}). Oyun ${PORT} portunda çalışmaya devam ediyor.`));
    https.listen(SECURE, () => { securePort = SECURE; io.attach(https); console.log(`Mikrofonla konuşmak için: ${ips.map((ip) => `https://${ip}:${SECURE}`).join('  ') || `https://localhost:${SECURE}`}\nTarayıcı sertifikayı tanımadığını söyler. "Gelişmiş" deyip devam edin; sertifikayı bu bilgisayar üretti.`); });
  }, (e: Error) => console.error(`Mikrofonlu adres hazırlanamadı: ${e.message}. Oyun ${PORT} portunda çalışmaya devam ediyor.`));
});
