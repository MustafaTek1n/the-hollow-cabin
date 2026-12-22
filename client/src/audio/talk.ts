/**
 * Talking to each other. Voices go straight from player to player (WebRTC); the game server only passes on the introductions and
 * is told how loud each of us is, because what lives in the cabin can hear us too. You hear a voice from where its owner stands.
 */
import type { Net } from '../core/net';
import { settings } from '../core/settings';
import { audio } from './engine';

export interface Speaker { x: number; y: number; z: number; level: number; /** Dead or gone: heard only by others who are. */ beyond: boolean }
interface Peer { pc: RTCPeerConnection; /** Which attempt this is, so that a late answer to an older one is ignored. */ gen: string; ice: (RTCIceCandidateInit | null)[]; ready: boolean; since: number; voice: ReturnType<typeof audio.person>; meter: AnalyserNode | null; tag: HTMLAudioElement | null; level: number; sender: RTCRtpSender | null }
interface Wire { gen?: string; desc?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit | null; /** Please call me. */ want?: boolean }

/** Copies what passes through to the page in blocks, for the telephone's memory. */
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(2048); this.n = 0; } process(i) { const c = i[0][0]; if (c) for (let k = 0; k < c.length; k++) { this.b[this.n++] = c[k]; if (this.n === 2048) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; } });`;

export class Talk {
  on = false; /** Last thing that kept the microphone from opening, in words for the player. */ problem = ''; level = 0; onChange: () => void = () => undefined;
  private mic: MediaStream | null = null; private track: MediaStreamTrack | null = null; private meter: AnalyserNode | null = null; private peers = new Map<string, Peer>(); private roster: string[] = []; private held = false; private muted = false; private sentAt = 0; private data = new Float32Array(1024);
  private tapReady: Promise<boolean> | null = null; private phrases = new Map<string, AudioBuffer[]>(); private asked = 0;
  constructor(private net: Net) { net.socket.on('rtc', (p) => void this.receive(p.from, p.data as Wire).catch((e: Error) => console.warn('Ses bağlantısı kurulamadı:', e.message))); net.socket.on('disconnect', () => this.hangUp()); }

  /** Can this page have a microphone at all? Browsers only allow it on https or on this same computer. */
  static get allowed() { return !!navigator.mediaDevices?.getUserMedia; }
  get speaking() { return this.on && this.level > 0.12; }
  get silent() { return !this.on || this.muted || (settings.value.micHold && !this.held); }
  heard(id: string) { return (this.peers.get(id)?.level ?? 0) > 0.1; }

  async enable(): Promise<void> {
    if (this.on) return; const n = ++this.asked; this.problem = '';
    if (!Talk.allowed) { const at = await fetch('/health').then((r) => r.json() as Promise<{ secure?: number }>).then((r) => r.secure ?? 0, () => 0); this.problem = `Tarayıcı, mikrofona yalnızca güvenli adreste izin verir.${at ? ` Şu adresi aç: https://${location.hostname}:${at}` : ''}`; this.onChange(); return; }
    try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } }); }
    catch (e) { this.problem = (e as Error).name === 'NotFoundError' ? 'Mikrofon bulunamadı.' : 'Mikrofona izin verilmedi. Adres çubuğundaki kilit simgesinden açabilirsin.'; this.onChange(); return; }
    if (n !== this.asked) { for (const t of this.mic.getTracks()) t.stop(); this.mic = null; return; }
    await audio.unlock(); this.track = this.mic.getAudioTracks()[0]; this.on = true; this.muted = false; this.gate();
    const c = audio.context; if (c) { const src = c.createMediaStreamSource(this.mic); this.meter = c.createAnalyser(); this.meter.fftSize = 1024; src.connect(this.meter); void this.remember(src, 'me'); }
    for (const id of this.roster) this.reach(id); this.onChange();
  }
  disable() {
    this.asked++; if (!this.on) return; this.on = false; this.level = 0; for (const p of this.peers.values()) void p.sender?.replaceTrack(null);
    for (const t of this.mic?.getTracks() ?? []) t.stop(); this.mic = this.track = null; this.meter?.disconnect(); this.meter = null; this.onChange();
  }
  /** V: hold it to speak, or press it to fall silent, whichever was chosen. The first press opens the microphone. */
  key(down: boolean) { if (!this.on) { if (down) void this.enable(); return; } if (settings.value.micHold) this.held = down; else if (down) this.muted = !this.muted; this.gate(); this.onChange(); }
  private gate() { if (this.track) this.track.enabled = !this.silent; }

  // ---- who is here ---------------------------------------------------------------------------
  /**
   * Of every two players exactly one calls, the one whose id sorts first, so two calls can never cross. A line is opened when
   * either of them has a microphone, always with room for a voice both ways; opening or closing a microphone later only changes
   * what is sent, never the line. A line that has not come up, or has gone down, is thrown away and called again.
   */
  meet(ids: string[]) {
    const fresh = ids.filter((id) => !this.roster.includes(id)); this.roster = ids; for (const id of [...this.peers.keys()]) if (!ids.includes(id)) { this.drop(id); this.phrases.delete(id); this.tries.delete(id); }
    if (this.on) for (const id of fresh) this.reach(id);
  }
  leave() { this.meet([]); this.phrases.clear(); }
  /** The connection to the server went away: everybody else will have hung up on us. */
  hangUp() { for (const id of [...this.peers.keys()]) this.drop(id); this.roster = []; }
  private tries = new Map<string, number>(); private asks = new Map<string, number>();
  private calls(id: string) { return this.net.you < id; }
  private drop(id: string) { const p = this.peers.get(id); if (!p) return; this.peers.delete(id); p.pc.onconnectionstatechange = p.pc.onicecandidate = p.pc.ontrack = null; p.pc.close(); p.voice?.stop(); p.meter?.disconnect(); if (p.tag) p.tag.srcObject = null; }
  /** Make sure a line to this player exists and carries our voice, if we have one. */
  private reach(id: string) { const p = this.peers.get(id); if (p) { void p.sender?.replaceTrack(this.track); return; } if (this.calls(id)) void this.call(id); else { this.asks.set(id, performance.now()); this.send(id, { want: true }); } }
  private send(to: string, data: Wire) { this.net.socket.emit('rtc', { to, data }); }
  private open(id: string, gen: string): Peer {
    this.drop(id); const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }), p: Peer = { pc, gen, ice: [], ready: false, since: performance.now(), voice: null, meter: null, tag: null, level: 0, sender: null }; this.peers.set(id, p);
    pc.onicecandidate = (e) => this.send(id, { gen, ice: e.candidate?.toJSON() ?? null }); pc.onconnectionstatechange = () => { p.since = performance.now(); if (pc.connectionState === 'connected') this.tries.delete(id); };
    pc.ontrack = (e) => this.hear(id, p, new MediaStream([e.track])); return p;
  }
  private async call(id: string) {
    const p = this.open(id, Math.random().toString(36).slice(2, 10)); p.sender = p.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender; await p.sender.replaceTrack(this.track);
    await p.pc.setLocalDescription(await p.pc.createOffer()); if (this.peers.get(id) === p && p.pc.localDescription) this.send(id, { gen: p.gen, desc: p.pc.localDescription });
  }
  private async receive(from: string, w: Wire) {
    if (!w || typeof w !== 'object' || !this.roster.includes(from)) return;
    if (w.want) { const p = this.peers.get(from); if (this.calls(from) && !(p && (p.pc.connectionState === 'connected' || performance.now() - p.since < 4000))) await this.call(from); return; }
    let p = this.peers.get(from);
    if (w.desc?.type === 'offer' && !this.calls(from) && w.gen) {
      p = this.open(from, w.gen); await p.pc.setRemoteDescription(w.desc); const t = p.pc.getTransceivers()[0]; if (!t) return; t.direction = 'sendrecv'; p.sender = t.sender; await t.sender.replaceTrack(this.track);
      await p.pc.setLocalDescription(await p.pc.createAnswer()); await this.settle(p); if (this.peers.get(from) === p && p.pc.localDescription) this.send(from, { gen: p.gen, desc: p.pc.localDescription }); return;
    }
    if (!p || p.gen !== w.gen) return;
    if (w.desc?.type === 'answer' && p.pc.signalingState === 'have-local-offer') { await p.pc.setRemoteDescription(w.desc); await this.settle(p); } else if (w.ice !== undefined) { if (p.ready) await p.pc.addIceCandidate(w.ice ?? undefined); else p.ice.push(w.ice); }
  }
  /** Addresses that arrived before the description they belong to. */
  private async settle(p: Peer) { p.ready = true; for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c ?? undefined); }
  private watchAt = 0;
  private watch() {
    const now = performance.now(); if (now < this.watchAt) return; this.watchAt = now + 1000;
    for (const [id, p] of [...this.peers]) { const n = this.tries.get(id) ?? 0, st = p.pc.connectionState; if (st === 'connected' || now - p.since < (st === 'disconnected' || st === 'failed' ? 3000 : 8000) + n * 4000) continue; this.tries.set(id, Math.min(6, n + 1)); if (this.calls(id)) void this.call(id).catch((e: Error) => console.warn('Ses yeniden aranamadı:', e.message)); else { this.drop(id); this.reach(id); } }
    if (this.on) for (const id of this.roster) if (!this.peers.has(id) && now - (this.asks.get(id) ?? 0) > 6000) this.reach(id);
  }
  private hear(id: string, p: Peer, stream: MediaStream) {
    p.voice?.stop(); p.meter?.disconnect(); const c = audio.context; if (!c) { this.waiting = [...this.waiting.filter((q) => q[0] !== id), [id, stream]]; return; }
    p.tag ??= new Audio(); p.tag.muted = true; p.tag.srcObject = stream; void p.tag.play().catch(() => undefined /* only there to keep the stream flowing in Chrome; the sound itself goes through the mixer */);
    const src = c.createMediaStreamSource(stream); p.voice = audio.person(); p.meter = c.createAnalyser(); p.meter.fftSize = 1024; src.connect(p.meter); if (p.voice) src.connect(p.voice.input); void this.remember(src, id); this.onChange();
  }
  private waiting: [string, MediaStream][] = [];
  /** Speaking from the other side: not for our ears, and not for the telephone's. */
  private apart = new Set<string>();

  // ---- every frame ---------------------------------------------------------------------------
  private loud(m: AnalyserNode | null): number { if (!m) return 0; m.getFloatTimeDomainData(this.data); let s = 0; for (const x of this.data) s += x * x; return Math.min(1, Math.sqrt(s / this.data.length) * 3.2); }
  /** `where` is null outside a match: then everybody simply sits at the same table. */
  update(now: number, where: Map<string, Speaker> | null, beyond: boolean) {
    this.watch(); this.apart = new Set(where && !beyond ? [...where].filter((q) => q[1].beyond).map((q) => q[0]) : []);
    if (this.waiting.length && audio.context) { const w = this.waiting; this.waiting = []; for (const [id, s] of w) { const p = this.peers.get(id); if (p) this.hear(id, p, s); } }
    const mine = this.silent ? 0 : this.loud(this.meter); this.level = Math.max(mine, this.level * 0.9); if (this.on && where && mine > 0.12 && !beyond && now - this.sentAt > 0.22) { this.sentAt = now; this.net.socket.emit('voice', Math.round(mine * 100) / 100); }
    const g = settings.value.chat * 1.5, e = audio.ear; for (const [id, p] of this.peers) { p.level = Math.max(this.loud(p.meter), p.level * 0.88); if (!p.voice) continue; if (!where) { p.voice.place(e.x, e.y, e.z - 0.5, audio.floor, g); continue; } const s = where.get(id); if (!s || (s.beyond && !beyond)) p.voice.place(e.x, e.y, e.z, audio.floor, 0); else p.voice.place(s.x, s.y, s.z, s.level, g); }
  }

  // ---- the telephone -------------------------------------------------------------------------
  /** Keep the last few things each of us said, in this browser's memory only, so the telephone has something to say back. */
  private async remember(src: AudioNode, who: string) {
    const c = audio.context; if (!c?.audioWorklet) return; this.tapReady ??= c.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))).then(() => true, (e: Error) => { console.warn('Telefon sesleri aklında tutamayacak:', e.message); return false; }); if (!(await this.tapReady)) return;
    const tap = new AudioWorkletNode(c, 'tap', { numberOfOutputs: 0 }); src.connect(tap); let run: Float32Array[] = [], quiet = 0;
    tap.port.onmessage = (m: MessageEvent<Float32Array>) => {
      if (this.apart.has(who)) { run = []; quiet = 0; return; } const b = m.data; let s = 0; for (const x of b) s += x * x; const loud = Math.sqrt(s / b.length) > 0.018, dur = (n: number) => (n * b.length) / c.sampleRate; quiet = loud ? 0 : quiet + 1; if (loud || run.length) run.push(b); if (!run.length || (dur(quiet) < 0.45 && dur(run.length) < 3.2)) return;
      if (dur(run.length - quiet) > 0.6) { const out = c.createBuffer(1, run.length * b.length, c.sampleRate), d = out.getChannelData(0); run.forEach((q, i) => d.set(q, i * b.length)); const l = this.phrases.get(who) ?? []; l.push(out); if (l.length > 4) l.shift(); this.phrases.set(who, l); } run = []; quiet = 0;
    };
  }
  get remembered() { return [...this.phrases.values()].reduce((n, l) => n + l.length, 0); }
  /** One of your own voices, thin and far away. False if none has been heard yet. */
  mimic(at: { x: number; y: number; z: number; level: number }): boolean {
    const c = audio.context, all = [...this.phrases.entries()].flatMap(([who, l]) => l.map((b) => ({ who, b }))), others = all.filter((q) => q.who !== 'me'), pool = others.length ? others : all; if (!c || !pool.length) return false;
    const { b } = pool[Math.floor(Math.random() * pool.length)], src = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), v = audio.person(); if (!v) return false; let top = 0.05; for (const x of b.getChannelData(0)) top = Math.max(top, Math.abs(x));
    src.buffer = b; src.playbackRate.value = 0.9; hp.type = 'highpass'; hp.frequency.value = 420; lp.type = 'lowpass'; lp.frequency.value = 2500; const g = c.createGain(); g.gain.value = Math.min(6, 0.6 / top); src.connect(hp).connect(lp).connect(g).connect(v.input); v.place(at.x, at.y, at.z, at.level, 1.2); src.onended = () => setTimeout(() => v.stop(), 600); src.start(c.currentTime + 0.15); return true;
  }
}
