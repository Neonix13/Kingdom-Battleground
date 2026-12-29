// Timeline of a resolution, one list of ticks [{ t, events }] per recipient (every player, and ALL for spectators with
// full vision), filtered by what that recipient sees at that moment. A tick with nothing to show is dropped from the
// recipient's list, and its ticks are numbered on their own: neither the order nor the gaps tell of hidden units.
const rules = require('./index');

const ALL = '*';

function createTimeline(room) {
  const { playback: P } = rules.RULES.simultaneous;
  const recipients = [...room.players.map(p => p.id), ALL];
  const views = Object.fromEntries(recipients.map(id => [id, [{ t: 0, events: [] }]]));
  const vision = new Map();   // playerId -> visible hexes, recomputed when its units move or die
  const lastSeen = Object.fromEntries(room.players.map(p => [p.id, new Map()]));

  const onBoard = () => room.players.flatMap(p => p.units.filter(u => u.q !== null));
  function computeSight() {
    const out = {}, units = onBoard();
    for (const p of room.players) {
      if (p.isEliminated || !vision.has(p.id)) vision.set(p.id, room.getVisibleHexes(p.id));
      const vis = vision.get(p.id);
      out[p.id] = new Set();
      for (const u of units) {
        if (u.playerId !== p.id && !room.canSee(p.id, u, u.q, u.r, vis)) continue;
        out[p.id].add(u.id);
        lastSeen[p.id].set(u.id, u.level ? [u.q, u.r, 1] : [u.q, u.r]);
      }
    }
    out[ALL] = new Set(units.map(u => u.id));
    return out;
  }
  let seen = computeSight();

  const current = (id) => views[id][views[id].length - 1];
  const send = (id, ev) => { if (ev) current(id).events.push(ev); };
  const sees = (id, u) => id === ALL || u.playerId === id || seen[id].has(u.id);

  return {
    ALL, recipients, send, sees,
    tick() {
      for (const id of recipients) {
        const last = current(id);
        if (last.t === 0 || last.events.length) views[id].push({ t: last.t + 1, events: [] });
      }
    },
    // event for the recipients who see unit u (its owner and the spectators included)
    sendSeen(u, ev) { for (const id of recipients) if (sees(id, u)) send(id, ev); },
    // moved: Map unitId -> { from, to, kind }; emits move / appear / vanish. everyone: units died or the map changed
    refreshSight(moved = new Map(), everyone = false) {
      const units = onBoard();
      if (everyone) vision.clear();
      for (const u of units) if (moved.has(u.id)) vision.delete(u.playerId);
      const next = computeSight();
      for (const id of recipients) {
        for (const u of units) {
          const was = sees(id, u), now = next[id].has(u.id), m = moved.get(u.id);
          if (m && was && now) send(id, { k: m.kind, u: u.id, from: m.from, to: m.to, f: u.facing });
          else if (!was && now) send(id, { k: 'appear', u: u.id, unit: room._slimUnit(u, room.getPlayer(u.playerId)), at: [u.q, u.r] });
          else if (was && !now) send(id, { k: 'vanish', u: u.id });
        }
      }
      seen = next;
    },
    // last hex where a player saw a unit: [q, r] or [q, r, 1]
    lastSeen: (playerId, unitId) => lastSeen[playerId].get(unitId) || null,
    finish() {
      const out = {};
      for (const id of recipients) {
        const list = views[id];
        if (list.length > 1 && !current(id).events.length) list.pop();
        out[id] = { ticks: list };
      }
      const full = out[ALL];
      delete out[ALL];
      const has = (tk, k) => tk.events.some(e => e.k === k);
      const dur = (ticks) => Math.max(P.minMs, ticks.reduce((s, tk) => s + P.tickMs + (has(tk, 'combat') ? P.combatMs : 0) + (has(tk, 'initiative') ? P.initiativeMs : 0), 0));
      return {
        full, views: out, durationMs: dur(full.ticks),
        viewDurationMs: Object.fromEntries(Object.entries(out).map(([id, v]) => [id, dur(v.ticks)])),
      };
    },
  };
}

module.exports = { createTimeline, ALL };
