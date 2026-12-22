/** The single gate every world interaction passes through: reach, permission, hold time, then effect. */
import { DT, REACH } from '../../shared/constants';
import { doorPrompt, GHOST_COST, GHOST_KNOCK, ghostPrompt, linkPrompt, playerPrompt, propPrompt, type Prompt } from '../../shared/prompts';
import { PROPS } from '../../shared/props';
import { dist2 } from '../../shared/geom';
import type { DoorState, ItemId, PropState, RoomState } from '../../shared/types';
import type { Match } from './match';
import type { PlayerSim } from './player';

type Target =
  | { t: 'door'; door: DoorState } | { t: 'link'; id: string; x: number; z: number; level: number }
  | { t: 'player'; other: PlayerSim } | { t: 'prop'; room: RoomState; prop: PropState };

export class Interactions {
  constructor(private m: Match) {}

  private find(p: PlayerSim, id: string): { target: Target; prompt: Prompt | null; reach: boolean } | null {
    const v = this.m.view, me = p.meta(), m = this.m;
    const door = v.doors.find((d) => d.id === id);
    if (door) return door.hidden ? null : { target: { t: 'door', door }, prompt: doorPrompt(v, door), reach: m.inReach(p, door.x, door.z, door.level) };
    const link = v.links.find((l) => l.id === id);
    if (link) return { target: { t: 'link', id, x: link.x, z: link.z, level: link.level }, prompt: linkPrompt(link, p.move.level), reach: (p.move.level === link.level || p.move.level === link.level + 1) && dist2(p.move.x, p.move.z, link.x, link.z) < REACH + 0.3 };
    const other = m.players.get(id);
    if (other) return other === p ? null : { target: { t: 'player', other }, prompt: playerPrompt(v, other.meta()), reach: m.inReach(p, other.move.x, other.move.z, other.move.level) };
    const f = m.findProp(id);
    if (!f) return null;
    // Big furniture is reached at its edge, not its centre.
    const def = PROPS[f.prop.kind], edge = Math.min(Math.max(def.w, def.d) / 2, 1.1);
    return { target: { t: 'prop', ...f }, prompt: propPrompt(v, f.room, f.prop, me), reach: m.inReach(p, f.prop.x, f.prop.z, f.room.level, REACH + edge * 0.6) };
  }

  request(pid: string, id: string | null) {
    const p = this.m.players.get(pid);
    if (p?.ghost && id) return this.haunt(p, id);
    if (!p || !p.present || p.climb || this.m.ending) return;
    if (id === null) { p.hold = null; return; }
    if (p.hidden && id !== p.hidden) return;
    if (p.seated) return;
    const f = this.find(p, id);
    if (!f || !f.prompt || !(f.reach || p.hidden === id)) return;
    if (f.prompt.blocked) {
      if (f.target.t === 'door') { this.m.sound('door_locked', { x: f.target.door.x, z: f.target.door.z, level: f.target.door.level }); this.m.noise(p.pos, 4, p); }
      return;
    }
    if (f.prompt.hold > 0) p.hold = { id, t: 0, need: f.prompt.hold, noiseAt: 0 };
    else this.run(p, f.target);
  }

  tick() {
    for (const p of this.m.players.values()) {
      const h = p.hold; if (!h) continue;
      const f = p.free ? this.find(p, h.id) : null;
      if (!f || !f.prompt || f.prompt.blocked || !f.reach) { p.hold = null; continue; }
      if (f.target.t === 'prop' && (f.target.prop.kind === 'boiler' || f.target.prop.kind === 'flue_lever')) { h.t += DT; h.need = 0; continue; } // continuous: Objectives reads these
      let rate = 1;
      if (f.target.t === 'door' && f.target.door.lock === 'swollen') {
        const helpers = this.m.present.filter((q) => q.hold?.id === h.id).length;
        rate = this.m.present.length > 1 ? (helpers > 1 ? 2.2 : 0.25) : 1; // two shoulders, or one very patient one
      }
      h.t += DT * rate;
      if (this.m.now > h.noiseAt) {
        h.noiseAt = this.m.now + 0.8;
        if (f.target.t === 'door') { this.m.noise(p.pos, 7, p); this.m.sound('door_strain', { x: f.target.door.x, z: f.target.door.z, level: f.target.door.level }, { vol: 0.7 }); }
        else if (f.target.t === 'prop' && PROPS[f.target.prop.kind].act === 'search') { this.m.noise(p.pos, 2.5, p); this.m.sound('rummage', { ...p.pos, y: 0.8 }, { vol: 0.6 }); }
      }
      if (h.t >= h.need) { p.hold = null; this.run(p, f.target); }
    }
  }

  /** The dead: a door, a lamp, a tune, a knock on the wall. */
  private haunt(p: PlayerSim, id: string) {
    const m = this.m, me = { ...p.meta(), battery: Math.floor(p.battery) }; if (p.climb || m.ending) return;
    if (id === 'knock') {
      if (p.battery < GHOST_KNOCK) return; p.battery -= GHOST_KNOCK; m.sound('knock', { ...p.pos }); m.fx({ k: 'flicker', room: m.roomOf(p.pos)?.id ?? 1, dur: 0.8 }); m.noise(p.pos, 10); return;
    }
    const link = m.view.links.find((l) => l.id === id); if (link) { if ([link.level, link.level + 1].includes(p.move.level) && dist2(p.move.x, p.move.z, link.x, link.z) < REACH + 0.6) m.startClimb(p, id, true); return; }
    const door = m.view.doors.find((d) => d.id === id) ?? null, f = m.findProp(id), at = door ?? f?.prop; if (!at || !m.inReach(p, at.x, at.z, door?.level ?? f!.room.level)) return;
    const q = ghostPrompt(m.view, f?.room ?? null, f?.prop ?? null, door, null, me); if (!q || q.blocked) return; p.battery -= GHOST_COST;
    if (door) { m.setDoor(door, !door.open); m.sound(door.open ? 'door_creak' : 'slam', { x: door.x, z: door.z, level: door.level }, { vol: 0.6 }); m.noise(p.pos, 5); return; }
    this.prop(p, f!.room, f!.prop);
  }

  private run(p: PlayerSim, t: Target) {
    const m = this.m;
    switch (t.t) {
      case 'door': return this.door(p, t.door);
      case 'link': return m.startClimb(p, t.id);
      case 'player': {
        const o = t.other;
        if (o.life === 'down') { const kit = m.take('medkit'); m.revive(o, kit ? 35 + Math.round(m.healing * 0.67) : 35); m.stats.revives++; m.say(`${o.name} yeniden ayakta. Kaldıran: ${p.name}.`, 'good'); }
        else if (m.take('medkit')) { o.hp = Math.min(100, o.hp + m.healing); m.sound('cloth', { ...o.pos }); m.say(`${p.name} yaranı sardı.`, 'good', o.id); }
        return;
      }
      case 'prop': return this.prop(p, t.room, t.prop);
    }
  }

  private door(p: PlayerSim, d: DoorState) {
    const m = this.m;
    if (d.lock === 'key') { if (!m.take('key')) return; d.lock = ''; m.sound('unlock', { x: d.x, z: d.z, level: d.level }); m.setDoor(d, true); return; }
    if (d.lock === 'swollen' || d.lock === 'nailed') { d.lock = ''; d.until = 0; m.doorChanged(d); m.sound('door_burst', { x: d.x, z: d.z, level: d.level }); m.noise(p.pos, 10, p); m.setDoor(d, true, true); return; }
    m.setDoor(d, !d.open); m.noise(p.pos, 3.5, p);
  }

  private prop(p: PlayerSim, room: RoomState, q: PropState) {
    const m = this.m, at = { x: q.x, z: q.z, y: q.y + 0.5, level: room.level };
    switch (PROPS[q.kind].act) {
      case 'search': m.patch(room, q, { s: 1 }); m.sound('drawer', at); m.loot.open(p, room, q); return;
      case 'take': m.dropProp(room, q.id); m.sound('pickup', at); m.loot.gain(p, q.data as ItemId); return;
      case 'read': {
        const doc = m.loot.docOn(q.id); if (!doc) return;
        m.dropProp(room, q.id); m.sound('paper', at); m.goals.foundDoc(doc, p); return;
      }
      case 'gift': m.dropProp(room, q.id); m.sound('drawer', at); m.loot.parcel(p); m.unmark('parcel'); return;
      case 'hide': {
        if (p.hidden === q.id) { p.hidden = null; p.move.x = p.hideFrom.x; p.move.z = p.hideFrom.z; }
        else { p.hideFrom = { x: p.move.x, z: p.move.z }; p.hidden = q.id; p.hiddenAt = m.now; p.move.x = q.x; p.move.z = q.z; p.move.vx = p.move.vz = 0; for (const e of m.enemies) e.sawHide(p); }
        m.sound(q.kind === 'wardrobe' ? 'wardrobe' : 'cloth', at); m.noise(p.pos, 2, p); return;
      }
      case 'switch': m.setLit(room, !room.lit); m.sound('switch', at); if (room.lit && m.view.env.power && !p.ghost) m.threats.lit(room); /* the dead can light the way, but the Shadow only fears the living */ return;
      case 'phone': m.threats.answered(p); return;
      case 'inspect':
        if (q.kind === 'clock' && room.type !== 'attic' && m.goals.stake('clock')?.done === false) return m.goals.clock(p, room, q);
        if (q.kind === 'painting' && q.data && m.goals.stake('portraits')?.done === false) return m.goals.portrait(p, room, q);
        if (q.kind === 'painting') m.goals.portrait(p, room, q);
        if (q.kind === 'clock') { m.say(`Saat ${12 - Math.min(11, Math.floor(m.now / 300))}. Geriye doğru işliyor.`, 'plain', p.id); m.sound('tick', at); }
        else if (q.kind === 'mirror') { const n = m.present.filter((o) => o.move.level === p.move.level && dist2(o.move.x, o.move.z, q.x, q.z) < 4).length; const wrong = m.enemies.some((e) => e.kind === 'imitator'); m.say(wrong ? 'Aynada birinizin yüzü yok.' : n > 1 ? 'Buradaki herkesin yansıması var. Güzel.' : 'Yorgun görünüyorsun. Gözünü ilk kaçıran sen değilsin.', wrong ? 'dread' : 'plain', p.id); }
        else { const w = m.now < m.view.env.watcherUntil; m.say(w ? 'Önce gözler kıpırdıyor.' : m.director.portraitLine(q.v), w ? 'dread' : 'plain', p.id); if (w) m.addDread(4); }
        return;
      case 'sit': p.sitFrom = { x: p.move.x, z: p.move.z }; p.seated = true; p.move.x = q.x; p.move.z = q.z; p.move.vx = p.move.vz = 0; m.sound('chair', at, { vol: 0.6 }); return;
      case 'fuse': m.director.restorePower(p); return;
      case 'dial': m.fx({ k: 'glow', ids: [q.id], dur: 0 }, p.id); return; // the client opens the dial; the code comes back through `dial`
      case 'altar': m.goals.altar(p, room, q); return;
      case 'dolls': m.goals.seatDoll(p, room, q); return;
      case 'gramophone': m.patch(room, q, { s: q.s ? 0 : 1 }); m.director.gramophone(room, q); return;
      case 'musicbox': m.patch(room, q, { s: 1 }); m.sound('music_box', at); m.addDread(-5); m.noise(at, 6, p); m.after(45, () => { if (m.findProp(q.id)) m.patch(room, q, { s: 0 }); }); return;
      case 'answer': m.director.answerKnock(p, room, q); return;
      case 'exit': m.goals.escape(p); return;
      case undefined: case 'table': case 'lever': case 'boiler': return;
    }
  }

  useItem(pid: string, item: ItemId) {
    const m = this.m, p = m.players.get(pid);
    if (!p || !p.free || m.ending) return;
    switch (item) {
      case 'battery': if (p.battery > 85) { m.say('Fenerin hâlâ güçlü.', 'plain', p.id); return; } if (m.take('battery')) { p.battery = 100; m.sound('switch', { ...p.pos }); } return;
      case 'medkit': if (p.hp >= 95) { m.say('Yaralı değilsin.', 'plain', p.id); return; } if (m.take('medkit')) { p.hp = Math.min(100, p.hp + m.healing); m.sound('cloth', { ...p.pos }); } return;
      case 'candle': {
        const room = m.roomOf(p.pos); if (!room || !m.take('candle')) return;
        const spot = m.nav.standable(p.move.level, p.move.x - Math.sin(p.yaw) * 0.6, p.move.z - Math.cos(p.yaw) * 0.6) ?? p.pos;
        const c = m.addProp(room, { kind: 'placed_candle', x: spot.x, y: 0, z: spot.z, rot: 0, v: 0, s: 1 });
        m.sound('match', { ...spot, level: p.move.level }); m.addDread(-5); m.threats.lit(room, spot);
        m.after(240, () => { const f = m.findProp(c.id); if (f) m.dropProp(f.room, c.id); });
        return;
      }
      case 'nails': {
        const d = m.view.doors.filter((q) => q.level === p.move.level && !q.lock && dist2(q.x, q.z, p.move.x, p.move.z) < 1.9).sort((a, b) => dist2(a.x, a.z, p.move.x, p.move.z) - dist2(b.x, b.z, p.move.x, p.move.z))[0];
        if (!d) { m.say('Çivilemek için bir kapının yanında dur.', 'plain', p.id); return; }
        if (!m.take('nails')) return;
        m.setDoor(d, false, true); d.lock = 'nailed'; d.until = m.now + 60; m.doorChanged(d); m.sound('hammer', { x: d.x, z: d.z, level: d.level }); m.noise(p.pos, 8, p);
        m.after(60, () => { if (d.lock === 'nailed' && m.now >= d.until - 0.1) { d.lock = ''; m.doorChanged(d); m.sound('door_burst', { x: d.x, z: d.z, level: d.level }, { vol: 0.7 }); } });
        return;
      }
      default: return;
    }
  }
}
