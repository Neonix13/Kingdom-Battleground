const test = require('node:test');
const assert = require('node:assert/strict');
const GameRoom = require('../game/GameRoom');
const { engage, release, disengage, isEngaged, prune } = require('../game/rules/engagement');
const { simRoom, put, units } = require('./simHelpers');

function setup() {
  const room = simRoom({ p0: [{ typeId: 'soldats', count: 2 }] });
  const A = units(room, 'p0').troops, b = units(room, 'p1').troops[0];
  put(room, A[0], 5, 4, { stance: 'combat' }); put(room, b, 6, 4, { stance: 'combat' }); put(room, A[1], 7, 4, { stance: 'combat' });
  return { room, a: A[0], c: A[1], b };
}

test('engagement : symétrique, sans doublon, coupé des deux côtés', () => {
  const { a, b, c } = setup();
  engage(a, b); engage(a, b); engage(c, b);
  assert.deepEqual([a.engagedWith, b.engagedWith, c.engagedWith], [[b.id], [a.id, c.id], [b.id]]);
  release(b, a);
  assert.deepEqual([isEngaged(a), b.engagedWith], [false, [c.id]]);
});

test('se désengager : 20 de moral une seule fois, tous les liens coupés', () => {
  const { room, a, b, c } = setup();
  engage(a, b); engage(c, b);
  const [mb, ma] = [b.morale, a.morale];
  assert.equal(disengage(room, b), 20);
  assert.equal(b.morale, mb - 20);
  assert.equal(a.morale, ma);
  assert.ok(![a, b, c].some(isEngaged));
  assert.equal(disengage(room, b), 0);
  assert.equal(b.morale, mb - 20);
});

test('engagement : conservé par une sauvegarde, retiré si l\'autre est mort ou plus au contact', () => {
  const { room, a, b, c } = setup();
  engage(a, b); engage(c, b);
  const again = GameRoom.deserialize(JSON.parse(JSON.stringify(room.serialize())));
  assert.deepEqual(again.findUnit(b.id).engagedWith, [a.id, c.id]);
  put(room, c, 9, 4);
  prune(room);
  assert.deepEqual([b.engagedWith, isEngaged(c)], [[a.id], false]);
  room.getPlayer('p0').units = room.getPlayer('p0').units.filter(u => u !== a);
  prune(room);
  assert.equal(isEngaged(b), false);
});

test('une unité engagée commence avec 1 de vitesse en moins, jamais sous 1', () => {
  const { room, a, b } = setup();
  room._initUnitSpeedForTurn(a);
  const free = a.speedRemaining;
  engage(a, b);
  room._initUnitSpeedForTurn(a);
  assert.equal(a.speedRemaining, free - 1);
  a.speed = 1;
  room._initUnitSpeedForTurn(a);
  assert.equal(a.speedRemaining, 1);
});
