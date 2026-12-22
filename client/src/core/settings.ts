export type Quality = 'low' | 'medium' | 'high';
export interface Settings {
  sensitivity: number; invertY: boolean; fov: number; headBob: boolean;
  quality: Quality; resolution: number; brightness: number;
  master: number; music: number; ambient: number; effects: number; voice: number;
  /** Talking to each other: how loud they are, and whether the microphone is always open or only while V is held. */
  chat: number; micHold: boolean;
  subtitles: boolean; tips: boolean; reduceFlashing: boolean; holdToggle: boolean; crouchToggle: boolean; textScale: number;
  /** Which screen layout these preferences were saved for. */
  screen: number;
}
const DEFAULTS: Settings = {
  sensitivity: 1, invertY: false, fov: 74, headBob: true, quality: 'medium', resolution: 1, brightness: 1,
  master: 0.8, music: 0.6, ambient: 0.8, effects: 0.9, voice: 1, chat: 1, micHold: false, subtitles: false, screen: 3, tips: true, reduceFlashing: false, holdToggle: false, crouchToggle: false, textScale: 1,
};
const KEY = 'hollow-cabin.settings';
type Listener = (s: Settings) => void;

/** Player preferences. Storage can be unavailable (private windows), in which case they last for the visit. */
class SettingsStore {
  value: Settings = { ...DEFAULTS }; private listeners = new Set<Listener>();
  constructor() {
    try { const raw = localStorage.getItem(KEY); if (raw) { const old = JSON.parse(raw) as Partial<Settings>; this.value = { ...DEFAULTS, ...old, ...(old.screen === DEFAULTS.screen ? {} : { subtitles: DEFAULTS.subtitles, screen: DEFAULTS.screen }) }; } }
    catch (e) { console.warn('Ayarlar okunamadı; varsayılanlar kullanılıyor.', e); }
  }
  set<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.value[k] = v; for (const l of this.listeners) l(this.value);
    try { localStorage.setItem(KEY, JSON.stringify(this.value)); } catch (e) { console.warn('Ayarlar kaydedilemedi.', e); }
  }
  on(l: Listener) { this.listeners.add(l); l(this.value); return () => this.listeners.delete(l); }
}
export const settings = new SettingsStore();
