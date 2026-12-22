/** The real server with real sockets: seats, codes, host rules, four players, drop, return and restart. */
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ClientEvents, FullState, JoinResult, LobbyState, ServerEvents, Snap } from '../shared/types';

const PORT = 3191; let lobbies: typeof import('../server/index')['lobbies'];
type C = Socket<ServerEvents, ClientEvents> & { lobby?: LobbyState; full?: FullState; snaps: Snap[]; seat?: JoinResult & { ok: true }; over: number };
const open: C[] = [];
async function client(): Promise<C> { const s = io(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true, reconnection: false }) as unknown as C; s.snaps = []; s.over = 0; s.on('lobby', (l) => (s.lobby = l)); s.on('full', (f) => (s.full = f)); s.on('snap', (n) => s.snaps.push(n)); s.on('over', () => s.over++); await new Promise<void>((ok) => s.on('connect', () => ok())); open.push(s); return s; }
const create = (s: C, name: string) => new Promise<JoinResult>((ok) => s.emit('lobby:create', { name }, (r) => { if (r.ok) s.seat = r; ok(r); }));
const join = (s: C, name: string, code: string, token?: string) => new Promise<JoinResult>((ok) => s.emit('lobby:join', { name, code, token }, (r) => { if (r.ok) s.seat = r; ok(r); }));
const start = (s: C) => new Promise<{ ok: boolean; error?: string }>((ok) => s.emit('lobby:start', ok));
const wait = async (f: () => boolean, ms = 4000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error(`timed out waiting for ${f}`); await new Promise((r) => setTimeout(r, 15)); } };
beforeAll(async () => { process.env.PORT = String(PORT); ({ lobbies } = await import('../server/index')); });
afterAll(() => { for (const c of open) c.disconnect(); });

describe('lobby', () => {
  it('seats four, refuses a fifth, and only starts when everyone is ready', async () => {
    const [a, b, c, d, e] = await Promise.all([1, 2, 3, 4, 5].map(client)); const r = await create(a, '  <Ada>  '); expect(r.ok).toBe(true); const code = a.seat!.code;
    expect((await join(b, 'Bo', code.toLowerCase())).ok).toBe(true); expect((await join(c, 'Bo', code)).ok).toBe(true); expect((await join(d, '', code)).ok).toBe(true); const fifth = await join(e, 'Eve', code); expect(fifth.ok).toBe(false);
    await wait(() => a.lobby?.players.length === 4); expect(a.lobby!.players.map((p) => p.name)).toEqual(['Ada', 'Bo', 'Bo 2', 'Yabancı']); expect(new Set(a.lobby!.players.map((p) => p.color)).size).toBe(4);
    expect(await start(b)).toMatchObject({ ok: false }); expect(await start(a)).toMatchObject({ ok: false }); for (const s of [b, c, d]) s.emit('lobby:ready', true); await wait(() => a.lobby!.players.slice(1).every((p) => p.ready)); expect(await start(a)).toMatchObject({ ok: true });
    await wait(() => [a, b, c, d].every((s) => s.full && s.snaps.length > 5)); expect(new Set([a, b, c, d].map((s) => JSON.stringify(s.full!.view.rooms))).size).toBe(1); expect(a.snaps.at(-1)!.p).toHaveLength(4); expect(a.full!.hand).toHaveLength(3); expect(a.full!.view.players.every((p) => p.cards === 3)).toBe(true);
    expect(JSON.stringify(a.full)).not.toContain('"uid":' + lobbies.find(code)!.match!.players.get(b.seat!.you)!.hand[0].uid + ',"id"'); // other hands are never sent

    // drop and return with the token
    c.disconnect(); await wait(() => a.lobby!.players.find((p) => p.id === c.seat!.you)?.connected === false); const back = await client(); const again = await join(back, 'Bo', code, c.seat!.token); expect(again.ok && again.you).toBe(c.seat!.you); await wait(() => !!back.full); expect(back.full!.you).toBe(c.seat!.you);
    const stranger = await join(e, 'Eve', code); expect(stranger).toMatchObject({ ok: false });

    // the host leaves: someone else deals
    a.emit('lobby:leave'); await wait(() => b.lobby!.players.length === 3 && b.lobby!.players[0].host); const m = lobbies.find(code)!.match!; expect(m.players.get(a.seat!.you)!.life).toBe('dead');

    // the night ends and starts again with a fresh cabin
    const seed = m.seed; m.end('dawn'); await wait(() => b.over === 1 && b.lobby!.phase === 'ended'); b.emit('lobby:again'); await wait(() => b.lobby!.phase === 'lobby'); const hostId = b.lobby!.players.find((p) => p.host)!.id, sock = [b, back, d].find((s) => s.seat!.you === hostId)!; for (const s of [b, back, d]) if (s !== sock) s.emit('lobby:ready', true); await wait(() => b.lobby!.players.filter((p) => !p.host).every((p) => p.ready)); const was = b.full; expect(await start(sock)).toMatchObject({ ok: true }); await wait(() => b.full !== was); expect(b.full!.view.seed).not.toBe(seed); expect(b.full!.view.players).toHaveLength(3); expect(b.full!.view.env.time).toBeLessThan(1);
  });
  it('survives hostile input', async () => {
    const s = await client(); await create(s, 'Mal'); await start(s); await wait(() => !!s.full); const raw = s as unknown as { emit: (ev: string, ...a: unknown[]) => void };
    for (const ev of ['cmds', 'act', 'card', 'item', 'dial', 'ping', 'chat', 'lobby:ready', 'lobby:difficulty', 'lobby:kick', 'lobby:join', 'lobby:create' + 'x']) for (const v of [null, undefined, 1, 'x', {}, [], [null], { id: {} }, { op: 'play', uid: 'x' }, { op: '__proto__' }, { use: 'constructor' }, [{ q: NaN }], { id: 'x', code: 'nope' }, { kind: 'look', x: 1e9, y: 0, z: 0 }]) raw.emit(ev, v);
    const n = s.snaps.length; await wait(() => s.snaps.length > n + 5); expect(s.connected).toBe(true); const inv = lobbies.find(s.seat!.code)!.match!.view.inv; expect(Object.values(inv).every((x) => Number.isInteger(x) && x >= 0)).toBe(true);
  });
});
