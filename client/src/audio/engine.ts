/** Mix desk: five buses, positioned voices that are muffled by walls, looping beds that cross-fade. */
import * as THREE from 'three';
import { LEVEL_H } from '../../../shared/constants';
import { settings } from '../core/settings';
import manifest from './manifest.json';
import { spokenText, VOICE } from '../../../shared/voice';
import voiced from './voice.json';

type Bus = 'music' | 'ambient' | 'effects' | 'voice';
/** Which recording holds a line, where it starts, how long it lasts and how much to turn it up. Keyed by the words themselves. */
const VOICED = voiced as unknown as Record<string, [file: string, start: number, seconds: number, gain: number]>;
const LOOPS = manifest as Record<string, { loop?: number[] }>;
export interface PlayOptions { at?: { x: number; y: number; z: number; level: number }; vol?: number; rate?: number; bus?: Bus; delay?: number }
interface Bed { gain: GainNode; src: AudioBufferSourceNode; want: number; level: number }
interface Spot { gain: GainNode; src: AudioBufferSourceNode; pan: PannerNode; lp: BiquadFilterNode; at: THREE.Vector3; level: number; vol: number }
export class AudioEngine {
  private ctx: AudioContext | null = null; private bufs = new Map<string, AudioBuffer>(); private bus!: Record<Bus | 'master', GainNode>; private verb!: ConvolverNode; private beds = new Map<string, Bed>(); private spots = new Map<string, Spot>(); private voices = 0;
  private takes = new Map<string, AudioBuffer>(); private queue: { line: string; from: number; until: number; page: boolean }[] = []; private telling: { src: AudioBufferSourceNode; gain: GainNode; page: boolean } | null = null; private duck = 1;
  private raw = new Map<string, ArrayBuffer>(); readonly ear = new THREE.Vector3(); private earLevel = 0; onCaption: (text: string) => void = () => undefined;
  /** Is there an open path between two points, or are walls in the way? Set by the game. */
  heard: (x: number, z: number, level: number) => 'open' | 'near' | 'far' = () => 'open';

  async load(onProgress: (f: number) => void) { const names = Object.keys(LOOPS); let n = 0; await Promise.all(names.map(async (k) => { const r = await fetch(`/audio/${k}.mp3`); if (!r.ok) throw new Error(`Sound ${k} failed to load (${r.status})`); this.raw.set(k, await r.arrayBuffer()); onProgress(++n / names.length); })); }
  /** Browsers only allow sound after a click or key press, so the context is created on the first one. */
  async unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') await this.ctx.resume(); return; } const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' })), g = () => c.createGain(); this.bus = { master: g(), music: g(), ambient: g(), effects: g(), voice: g() }; const lim = c.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.2; this.bus.master.connect(lim).connect(c.destination); for (const b of ['music', 'ambient', 'effects', 'voice'] as const) this.bus[b].connect(this.bus.master);
    const len = c.sampleRate * 1.5, ir = c.createBuffer(2, len, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let l = 0; for (let i = 0; i < len; i++) { const t = i / len; l += (Math.random() * 2 - 1 - l) * (0.7 - 0.5 * t); d[i] = l * (1 - t) ** 3.2; } } this.verb = c.createConvolver(); this.verb.buffer = ir; const wet = g(); wet.gain.value = 0.22; this.verb.connect(wet).connect(this.bus.effects);
    settings.on((s) => { this.bus.master.gain.value = s.master; this.bus.music.gain.value = s.music * 0.7; this.bus.ambient.gain.value = s.ambient * 0.8; this.bus.effects.gain.value = s.effects; this.bus.voice.gain.value = s.voice; });
    await Promise.all([...this.raw].map(async ([k, b]) => { this.bufs.set(k, await c.decodeAudioData(b)); })); this.raw.clear(); void this.loadVoices(c);
  }
  get ready() { return !!this.ctx && this.bufs.size > 0; }

  listener(p: THREE.Vector3, dir: THREE.Vector3, level: number) { this.ear.copy(p); this.earLevel = level; const c = this.ctx; if (!c) return; const l = c.listener, t = c.currentTime + 0.03; if (l.positionX) { l.positionX.linearRampToValueAtTime(p.x, t); l.positionY.linearRampToValueAtTime(p.y, t); l.positionZ.linearRampToValueAtTime(p.z, t); l.forwardX.linearRampToValueAtTime(dir.x, t); l.forwardY.linearRampToValueAtTime(dir.y, t); l.forwardZ.linearRampToValueAtTime(dir.z, t); l.upY.value = 1; } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0); } }
  private muffle(x: number, z: number, level: number): [cut: number, gain: number] { if (level !== this.earLevel) return [520, 0.5]; const h = this.heard(x, z, level); return h === 'open' ? [19000, 1] : h === 'near' ? [1500, 0.72] : [700, 0.5]; }

  // ---- voices --------------------------------------------------------------------------------
  /** The recordings are optional: a line without one stays on screen as text. */
  private async loadVoices(c: AudioContext) {
    const all = [...new Set(Object.values(VOICED).map((l) => l[0]))], list = await fetch('/voice/index.json').then((r) => (r.ok ? (r.json() as Promise<string[]>) : [])).catch(() => [] as string[]), files = all.filter((f) => list.includes(f)), missing = all.filter((f) => !list.includes(f));
    await Promise.all(files.map(async (f) => { try { const r = await fetch(`/voice/${f}.mp3`); if (!r.ok || !r.headers.get('content-type')?.startsWith('audio')) { missing.push(f); return; } this.takes.set(f, await c.decodeAudioData(await r.arrayBuffer())); } catch (e) { console.warn(`Ses kaydı açılamadı: ${f}`, e); } }));
    if (missing.length) console.info(`Seslendirme kaydı yok: ${missing.join(', ')}. "npm run voices" ile indirilebilir.`);
  }
  private clip(line: string | undefined): { b: AudioBuffer; from: number; len: number; gain: number } | null { const l = line === undefined ? undefined : VOICED[line], b = l && this.takes.get(l[0]); return l && b ? { b, from: l[1], len: l[2], gain: l[3] } : null; }
  /** The house speaks one line at a time. An urgent line, or a page you are reading, cuts it short. */
  narrate(line: string, o: { urgent?: boolean; wait?: number; page?: boolean } = {}) {
    if (!this.ctx || !this.clip(line)) return; const now = this.ctx.currentTime, item = { line, from: now + (o.wait ?? 0), until: now + (o.wait ?? 0) + 7, page: !!o.page };
    if (o.urgent || o.page) { this.hushVoice(); this.queue = [item]; } else if (this.queue.length < 3) this.queue.push(item);
  }
  hushVoice(pageOnly = false) { if (pageOnly && !this.telling?.page) return; this.queue = []; const t = this.telling, c = this.ctx; if (!t || !c) return; this.telling = null; t.gain.gain.setTargetAtTime(0, c.currentTime, 0.06); t.src.stop(c.currentTime + 0.3); }
  get speaking() { return !!this.telling; }
  private tell(c: AudioContext) {
    if (this.telling) return; const now = c.currentTime; this.queue = this.queue.filter((q) => q.until > now); const i = this.queue.findIndex((q) => q.from <= now); if (i < 0) return;
    const [q] = this.queue.splice(i, 1), k = this.clip(q.line); if (!k) return; const src = c.createBufferSource(), gain = c.createGain(), room = c.createGain(); src.buffer = k.b; room.gain.value = 0.5; this.shape(gain, now, k.len, 1.1 * k.gain); src.connect(gain).connect(this.bus.voice); gain.connect(room).connect(this.verb);
    const mine = (this.telling = { src, gain, page: q.page }); src.onended = () => { if (this.telling === mine) this.telling = null; gain.disconnect(); room.disconnect(); }; src.start(now, k.from, k.len);
  }
  private shape(g: GainNode, at: number, len: number, vol: number) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.03); g.gain.setValueAtTime(vol, Math.max(at + 0.03, at + len - 0.08)); g.gain.linearRampToValueAtTime(0, at + len); }

  play(id: string, o: PlayOptions = {}) {
    if (id.startsWith(VOICE)) { this.speak(id, o); return; }
    const c = this.ctx; if (!c || !this.bufs.size) return; let b = this.bufs.get(id); if (!b) { const n = this.bufs.get(`${id}${1 + Math.floor(Math.random() * 4)}`); if (!n) { console.warn(`Unknown sound: ${id}`); return; } b = n; } if (this.voices > 44) return;
    const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.playbackRate.value = (o.rate ?? 1) * (0.96 + Math.random() * 0.08); g.gain.value = (o.vol ?? 1) * 0.85; this.voices++; src.onended = () => { this.voices--; g.disconnect(); };
    if (o.at) { const [cut, k] = this.muffle(o.at.x, o.at.z, o.at.level), p = c.createPanner(), lp = c.createBiquadFilter(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.7; p.rolloffFactor = 1.25; p.maxDistance = 40; const y = o.at.level * LEVEL_H + o.at.y; if (p.positionX) { p.positionX.value = o.at.x; p.positionY.value = y; p.positionZ.value = o.at.z; } else p.setPosition(o.at.x, y, o.at.z); lp.type = 'lowpass'; lp.frequency.value = cut; g.gain.value *= k; src.connect(lp).connect(g).connect(p); p.connect(this.bus[o.bus ?? 'effects']); g.connect(this.verb); } else { src.connect(g).connect(this.bus[o.bus ?? 'effects']); }
    src.start(c.currentTime + (o.delay ?? 0));
  }
  /** Somebody in the cabin says something, from where they stand. */
  private speak(id: string, o: PlayOptions) {
    const c = this.ctx, line = spokenText(id), k = this.clip(line); if (!c || !line || !o.at) return; const [cut, m] = this.muffle(o.at.x, o.at.z, o.at.level); this.caption(id); if (!k) return;
    const src = c.createBufferSource(), g = c.createGain(), lp = c.createBiquadFilter(), p = c.createPanner(); src.buffer = k.b; lp.type = 'lowpass'; lp.frequency.value = cut; p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2.6; p.rolloffFactor = 1.1; p.maxDistance = 40; p.positionX.value = o.at.x; p.positionY.value = o.at.level * LEVEL_H + o.at.y; p.positionZ.value = o.at.z;
    this.shape(g, c.currentTime, k.len, (o.vol ?? 1) * 1.35 * k.gain * m); src.connect(lp).connect(g).connect(p).connect(this.bus.voice); g.connect(this.verb); src.onended = () => { g.disconnect(); p.disconnect(); }; src.start(c.currentTime, k.from, k.len);
  }
  /** Only what somebody says, only if asked for, and never from where. */
  private caption(id: string) { const line = id.startsWith(VOICE) ? spokenText(id) : undefined; if (line && settings.value.subtitles) this.onCaption(`“${line}”`); }

  /** A live or recorded voice placed in the cabin like any other sound. Move it with `place`; it is muffled by the same walls. */
  person(): { input: GainNode; place(x: number, y: number, z: number, level: number, vol: number): void; stop(): void } | null {
    const c = this.ctx; if (!c) return null; const input = c.createGain(), lp = c.createBiquadFilter(), pan = c.createPanner(), room = c.createGain(); lp.type = 'lowpass'; lp.frequency.value = 19000; pan.panningModel = 'HRTF'; pan.distanceModel = 'linear'; pan.refDistance = 1.5; pan.maxDistance = 15; pan.rolloffFactor = 1; input.gain.value = 0; room.gain.value = 0.35; input.connect(lp).connect(pan).connect(this.bus.voice); lp.connect(room).connect(this.verb);
    return { input, place: (x, y, z, level, vol) => { const [cut, k] = this.muffle(x, z, level), t = c.currentTime, d = Math.hypot(x - this.ear.x, y - this.ear.y, z - this.ear.z), far = level !== this.earLevel ? 0.6 : 1; pan.positionX.setTargetAtTime(x, t, 0.05); pan.positionY.setTargetAtTime(y, t, 0.05); pan.positionZ.setTargetAtTime(z, t, 0.05); lp.frequency.setTargetAtTime(cut, t, 0.1); input.gain.setTargetAtTime(vol * k * far, t, 0.1); room.gain.setTargetAtTime(d > 15 ? 0 : 0.35 * (1 - d / 15), t, 0.1); }, stop: () => { input.disconnect(); lp.disconnect(); pan.disconnect(); room.disconnect(); } };
  }
  get context() { return this.ctx; }
  /** The storey you are listening from. */
  get floor() { return this.earLevel; }
  /** Set how loud a looping bed should be; it fades there. Beds at zero are stopped. */
  bed(id: string, want: number, bus: Bus = 'ambient') { const have = this.beds.get(id); if (have) { have.want = want; return; } const b = this.bufs.get(id), c = this.ctx; if (!b || !c || want <= 0) return; const src = this.looper(id, b), gain = c.createGain(); gain.gain.value = 0; src.connect(gain).connect(this.bus[bus]); src.start(0, Math.random() * (b.duration * 0.8) + 0.1); this.beds.set(id, { gain, src, want, level: 0 }); }
  private looper(id: string, b: AudioBuffer) { const s = this.ctx!.createBufferSource(), l = LOOPS[id].loop; s.buffer = b; s.loop = true; if (l) { s.loopStart = l[0]; s.loopEnd = Math.min(l[1], b.duration); } return s; }
  /** A loop that belongs to a place: the fire, the gramophone. */
  spot(key: string, id: string, at: THREE.Vector3 | null, level = 0, vol = 1) { const have = this.spots.get(key); if (!at) { if (have) { have.src.stop(); have.gain.disconnect(); have.pan.disconnect(); this.spots.delete(key); } return; } const c = this.ctx, b = this.bufs.get(id); if (have || !c || !b) return; const src = this.looper(id, b), gain = c.createGain(), pan = c.createPanner(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; pan.panningModel = 'HRTF'; pan.refDistance = 1.4; pan.rolloffFactor = 1.5; pan.positionX.value = at.x; pan.positionY.value = at.y; pan.positionZ.value = at.z; gain.gain.value = 0; src.connect(lp).connect(gain).connect(pan).connect(this.bus.ambient); src.start(); this.spots.set(key, { gain, src, pan, lp, at, level, vol }); }
  hush() { for (const b of this.beds.values()) b.want = 0; for (const k of [...this.spots.keys()]) this.spot(k, '', null); }
  update(dt: number) {
    const c = this.ctx; if (!c) return; this.tell(c); this.duck += ((this.telling ? 0.5 : 1) - this.duck) * (1 - Math.exp(-dt * 4)); this.bus.music.gain.value = settings.value.music * 0.7 * this.duck; this.bus.ambient.gain.value = settings.value.ambient * 0.8 * (0.3 + 0.7 * this.duck);
    for (const [k, b] of this.beds) { b.level += (b.want - b.level) * (1 - Math.exp(-dt * (b.want > b.level ? 0.9 : 1.4))); b.gain.gain.value = b.level; if (b.want <= 0 && b.level < 0.004) { b.src.stop(); b.gain.disconnect(); this.beds.delete(k); } }
    for (const s of this.spots.values()) { const [cut, k] = this.muffle(s.at.x, s.at.z, s.level), a = 1 - Math.exp(-dt * 5); s.lp.frequency.value += (cut - s.lp.frequency.value) * a; s.gain.gain.value += (s.vol * k - s.gain.gain.value) * a; }
  }
}
export const audio = new AudioEngine();
