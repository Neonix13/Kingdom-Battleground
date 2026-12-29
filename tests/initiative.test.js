const test = require('node:test');
const assert = require('node:assert/strict');
const { rollInitiative } = require('../game/rules/initiative');
const { mulberry32 } = require('../game/rules/resolve');
const { simRoom, put, units } = require('./simHelpers');

function setup() {
  const room = simRoom({ p0: [{ typeId: 'soldats', count: 2 }], p1: [{ typeId: 'soldats', count: 1 }] });
  const A = units(room, 'p0'), B = units(room, 'p1');
  put(room, A.general, 0, 4); put(room, B.general, 13, 4);
  put(room, A.troops[0], 1, 4); put(room, A.troops[1], 3, 4); put(room, B.troops[0], 12, 4);
  return { room, ga: A.general, gb: B.general, a: A.troops[0], a2: A.troops[1], b: B.troops[0] };
}
// dice: { unitId: d20 } ; the last draw of each unit only breaks perfect ties
function fixed(room, dice, tie = () => 0.5) {
  const ids = room.players.flatMap(p => p.units.map(u => u.id));
  let i = 0;
  room._rng = () => { const id = ids[Math.floor(i / 2)]; return i++ % 2 ? tie(id) : ((dice[id] || 10) - 0.5) / 20; };
  const out = rollInitiative(room);
  room._rng = null;
  return out;
}
const pos = (rolls, u) => rolls.findIndex(r => r.unitId === u.id);

test('initiative : Stratégie du général − distance + d20, triée du plus grand au plus petit', () => {
  const { room, ga, a2, b } = setup();
  const rolls = fixed(room, { [ga.id]: 4, [a2.id]: 9, [b.id]: 20 });
  const of = (u) => rolls.find(r => r.unitId === u.id);
  assert.deepEqual(of(ga), { unitId: ga.id, base: 13, dist: 0, d20: 4, score: 17 });
  assert.deepEqual(of(a2), { unitId: a2.id, base: 10, dist: 3, d20: 9, score: 19 });
  assert.deepEqual(of(b), { unitId: b.id, base: 10, dist: 1, d20: 20, score: 30 });
  assert.deepEqual(rolls.map(r => r.score), rolls.map(r => r.score).sort((x, y) => y - x));
});

test('initiative : la base peut être négative', () => {
  const { room, a2, ga } = setup();
  ga.strategy = 1;
  assert.equal(fixed(room, {}).find(r => r.unitId === a2.id).base, -2);
});

test('initiative : sans général, le dé seul', () => {
  const { room, a, ga } = setup();
  room.getPlayer('p0').units = room.getPlayer('p0').units.filter(u => u !== ga);
  assert.deepEqual(fixed(room, { [a.id]: 7 }).find(r => r.unitId === a.id), { unitId: a.id, base: null, dist: null, d20: 7, score: 7 });
});

test('égalité 1 : la plus proche de son général, une unité sans général en dernier', () => {
  const { room, a, a2, b, gb } = setup();
  let rolls = fixed(room, { [a.id]: 5, [a2.id]: 7 });
  assert.equal(rolls[pos(rolls, a)].score, rolls[pos(rolls, a2)].score);
  assert.ok(pos(rolls, a) < pos(rolls, a2));
  room.getPlayer('p1').units = [b];
  void gb;
  rolls = fixed(room, { [a2.id]: 5, [b.id]: 15 });
  assert.equal(rolls[pos(rolls, a2)].score, rolls[pos(rolls, b)].score);
  assert.ok(pos(rolls, a2) < pos(rolls, b));
});

test('égalité 2 : le plus gros dé', () => {
  const { room, a, b } = setup(); // base 12 contre 10, même distance
  const rolls = fixed(room, { [a.id]: 5, [b.id]: 7 });
  assert.equal(rolls[pos(rolls, a)].score, rolls[pos(rolls, b)].score);
  assert.ok(pos(rolls, b) < pos(rolls, a));
});

test('égalités 3, 4 et 5 : moral, puis hommes, puis hasard', () => {
  const { room, a, a2 } = setup();
  put(room, a2, 0, 5);
  a.morale = 40; a2.morale = 50; a.vitality = 100; a2.vitality = 90;
  let rolls = fixed(room, { [a.id]: 5, [a2.id]: 5 });
  assert.ok(pos(rolls, a2) < pos(rolls, a), 'moral');
  a.morale = 50;
  rolls = fixed(room, { [a.id]: 5, [a2.id]: 5 });
  assert.ok(pos(rolls, a) < pos(rolls, a2), 'hommes');
  a.vitality = 90;
  const first = (id) => (x) => (x === id ? 0.9 : 0.1);
  rolls = fixed(room, { [a.id]: 5, [a2.id]: 5 }, first(a.id));
  const w1 = pos(rolls, a) < pos(rolls, a2);
  rolls = fixed(room, { [a.id]: 5, [a2.id]: 5 }, first(a2.id));
  assert.notEqual(w1, pos(rolls, a) < pos(rolls, a2), 'hasard');
});

test('initiative : même graine, même ordre', () => {
  const run = () => { const { room } = setup(); room._rng = mulberry32(42); return rollInitiative(room).map(r => [r.d20, r.score]); };
  assert.deepEqual(run(), run());
});
