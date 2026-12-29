const assert = require('node:assert/strict');
const { simRoom, put, units, events } = require('./simHelpers');

// Never dies nor routs by accident; every die is a success, the damage stays small
const SOLID = { vitality: 500, maxVitality: 500, morale: 5000, maxMorale: 5000, power: 1, intimidation: 1, attack: 20, defense: 20, armor: 10, maxArmor: 10, speed: 4 };

// Battle on the plain 14 × 9 map: generals in opposite corners, troops placed by the test
function field({ p0 = 1, p1 = 1, types = {}, settings } = {}) {
  const army = (n, type = 'soldats') => (n ? [{ typeId: type, count: n }] : []);
  const room = simRoom({ p0: army(p0, types.p0), p1: army(p1, types.p1), settings });
  const A = units(room, 'p0'), B = units(room, 'p1');
  put(room, A.general, 0, 8); put(room, B.general, 13, 0);
  [...A.troops, ...B.troops].forEach((u, i) => put(room, Object.assign(u, SOLID), i, 0));
  const order = (u, o) => {
    const res = room.turns.setOrders(room, u.playerId, { [u.id]: o });
    assert.ok(res.ok, res.error);
  };
  return { room, ga: A.general, gb: B.general, a: A.troops, b: B.troops, order };
}
const at = (u) => (u.level ? [u.q, u.r, 1] : [u.q, u.r]);

// Plays the turn of build() with the first seed that makes the units act in the wanted order
// (build returns { room, first: [units in the order wanted], ...})
function play(build, { ok = () => true } = {}) {
  for (let seed = 1; seed <= 4000; seed++) {
    const s = build();
    const want = s.first.map(u => u.id);
    const res = s.room.turns.resolve(s.room, seed);
    const all = events(res);
    const order = all.find(e => e.k === 'initiative').rolls.map(r => r.u).filter(id => want.includes(id));
    if (order.join() !== want.join()) continue;
    const out = { ...s, res, all, seed, of: (k, u) => all.filter(e => e.k === k && (!u || e.u === u.id)), fights: all.filter(e => e.k === 'combat') };
    if (ok(out)) return out;
  }
  throw new Error('aucune graine ne donne cet ordre');
}
const duo = (f) => [f.log.attackerId, f.log.targetId];
const cost = (out, u) => out.of('morale', u).map(e => [e.why, e.d]);

module.exports = { SOLID, field, put, units, events, at, play, duo, cost };
