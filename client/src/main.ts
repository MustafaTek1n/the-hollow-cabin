import './fonts/fonts.css';
import '@fontsource/special-elite/400.css';
import './ui/style.css';
import type { JoinResult, LobbyState } from '../../shared/types';
import { audio } from './audio/engine';
import { Net } from './core/net';
import { progress } from './core/progress';
import { Game } from './game';
import { loadModels } from './render/characters';
import { materials } from './render/materials';
import { h, set } from './ui/dom';
import { Menu } from './ui/menu';

const ui = document.getElementById('ui')!, canvas = document.getElementById('view') as HTMLCanvasElement;

async function boot() {
  const bar = h('i'), note = h('p', {}, 'Lambalar yakılıyor'), splash = h('div', { class: 'splash' }, h('h1', {}, 'The Hollow Cabin'), h('div', { class: 'load' }, bar), note); set(ui, splash);
  if (!document.createElement('canvas').getContext('webgl2')) { note.textContent = 'Bu oyun WebGL 2 gerektiriyor. Donanım hızlandırması açık, güncel bir Chrome, Edge ya da Firefox dene.'; return; }
  const part = [0, 0, 0], step = (i: number) => (f: number) => { part[i] = f; bar.style.width = `${(part[0] * 0.4 + part[1] * 0.25 + part[2] * 0.35) * 100}%`; };
  await Promise.all([materials.load(step(0), 8), loadModels(step(1)), audio.load(step(2)), ...['19px "Hollow Fell"', 'italic 19px "Hollow Fell"', '19px "Hollow Fell SC"', '16px "Special Elite"'].map((f) => document.fonts.load(f))]);

  const net = new Net(), game = new Game(canvas, net), s = net.socket; let lobby: LobbyState | null = null; const said = (r: JoinResult) => { if (r.ok && lobby) menu.setLobby(lobby, r.you); return r.ok ? null : r.error; };
  const menu: Menu = new Menu({
    solo: (n, d) => net.create(n, true, d).then(said), create: (n) => net.create(n, false, 'restless').then(said), join: (n, c) => net.join(n, c).then(said), ready: (r) => s.emit('lobby:ready', r), difficulty: (d) => s.emit('lobby:difficulty', d), start: () => new Promise((ok) => s.emit('lobby:start', (r) => ok(r.ok ? null : r.error ?? 'Başlatılamadı.'))), kick: (id) => s.emit('lobby:kick', id),
    leave: () => { game.talk.leave(); net.leave(); menu.inGame = false; game.stop(); menu.title(); menu.show(true); }, resume: () => { menu.show(false); game.input.lock(); }, chat: (t) => s.emit('chat', t),
    mic: () => { if (game.talk.on) game.talk.disable(); else void game.talk.enable(); },
  });
  set(ui, game.hud.root, game.panels.root, menu.root);
  const wake = () => void audio.unlock().catch((e: Error) => console.error('Ses başlatılamadı:', e.message)); addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  canvas.addEventListener('click', () => { if (game.store.view && !game.ended && !game.seated && !game.panels.open && !menu.visible) game.input.lock(); });
  game.menuOpen = () => menu.visible; game.onPause = () => { menu.pause(); menu.show(true); };

  net.onStatus = (st) => { menu.setStatus(st); game.hud.setNet(st === 'offline' && game.store.view ? 'Bağlantı koptu. Geri dönüş yolunu ararken yerin saklı…' : ''); if (st === 'lost') { menu.inGame = false; game.stop(); menu.title('O masa artık yok.'); menu.show(true); } };
  if (s.connected) net.onStatus('online');
  const meet = () => { if (lobby && net.you && s.connected) game.talk.meet(lobby.players.filter((p) => p.connected && p.id !== net.you).map((p) => p.id)); }; net.onSeat = () => { meet(); net.tellUnlocked(); };
  game.talk.onChange = () => { menu.setMic(game.talk.on, game.talk.problem); if (game.talk.problem && game.store.view && !menu.visible) game.hud.message(game.talk.problem, 'bad'); };
  /** The last page, drawn again when somebody else becomes the dealer: only the dealer has the button to go on. */
  let lastPage: ((dealer: boolean) => void) | null = null, dealt = false; const dealer = () => !!lobby?.players.find((p) => p.id === net.you)?.host;
  s.on('lobby', (l) => { lobby = l; meet(); if (lastPage && l.phase === 'ended' && dealer() !== dealt) lastPage(dealt = dealer()); if (l.phase === 'lobby' && menu.inGame) { menu.inGame = false; game.stop(); menu.show(true); } menu.setLobby(l, net.you); });
  s.on('full', (f) => { lastPage = null; menu.inGame = true; menu.show(false); game.full(f); game.input.lock(); });
  s.on('delta', (d) => game.store.delta(d)); s.on('snap', (n) => { game.store.snap(n); const v = game.store.view; if (!v) return; if (!game.ctl.state) { const mine = n.p.find((p) => p[0] === game.store.you); if (mine) { game.input.yaw = mine[4]; game.input.pitch = -0.12; } } game.ctl.onSnap(n, v, game.store.me); });
  s.on('hand', (c) => { game.store.hand = c; game.setHand(); }); s.on('role', (r) => game.setRole(r)); s.on('doc', (d, open) => game.addDoc(d, open)); s.on('fx', (f) => game.fx(f));
  s.on('chat', (m) => { menu.chat(m.from, m.color, m.text); game.hud.chat(m.from, m.color, m.text); });
  s.on('over', (e) => { game.end(e); const news = progress.finish(e, game.store.you || net.you); net.tellUnlocked(); const l = () => { game.talk.leave(); net.leave(); menu.inGame = false; game.stop(); menu.title(); }; menu.inGame = true; lastPage = (host) => menu.setEnding(game.panels.ending(e, host, () => s.emit('lobby:again'), l, news)); lastPage(dealt = dealer()); menu.show(true); });
  s.on('kicked', (why) => { game.talk.leave(); net.forget(); menu.inGame = false; game.stop(); menu.title(why); menu.show(true); });
  if (new URLSearchParams(location.search).has('room') && !net.seat) menu.openJoin();
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { hollow: game });
}
boot().catch((e: Error) => { console.error(e); set(ui, h('div', { class: 'splash' }, h('h1', {}, 'The Hollow Cabin'), h('p', {}, `Bir şey yüklenemedi: ${e.message}. Sunucuyu kontrol edip sayfayı yenile.`))); });
