const test = require('node:test');
const assert = require('node:assert/strict');
const { hexDistance } = require('../game/HexUtils');
const { rallyScore, fleePath } = require('../game/rules/flight');
const { engage } = require('../game/rules/engagement');
const { field, put, at, play, cost } = require('./turnHelpers');

const rout = { morale: -30, maxMorale: 500, isFleeing: true };
const chased = (extra = {}, more = () => {}) => () => {
  const s = field();
  put(s.room, s.a[0], 6, 4, { stance: 'combat', ...rout, ...extra }); put(s.room, s.b[0], 7, 4, { stance: 'combat' });
  more(s);
  s.first = [s.b[0], s.a[0]];
  return s;
};

test('score de ralliement : ±10 au contact, ±1 à 10 cases, 0 au-delà', () => {
  const s = field({ p0: 2 });
  put(s.room, s.ga, 0, 0); put(s.room, s.gb, 13, 8);
  put(s.room, s.a[0], 1, 4, rout); put(s.room, s.a[1], 2, 4); put(s.room, s.b[0], 11, 4);
  const score = (d) => (d <= 10 ? 11 - d : 0);
  const want = () => score(hexDistance(1, 4, 0, 0)) + score(1) - score(hexDistance(1, 4, s.b[0].q, 4)) - score(hexDistance(1, 4, 13, 8));
  assert.equal(score(1), 10);
  assert.equal(rallyScore(s.room, s.a[0]), want());
  put(s.room, s.b[0], 12, 4);
  assert.equal(rallyScore(s.room, s.a[0]), want());
});

test('cas 10 : l\'unité fuit à son tour, passe en Marche (−10) et s\'éloigne le plus possible', () => {
  const out = play(chased());
  assert.deepEqual(cost(out, out.a[0]), [['stance', -10]]);
  assert.equal(out.a[0].stance, 'marche');
  assert.ok(out.of('flee', out.a[0]).length > 0);
  const far = (q, r) => Math.min(hexDistance(q, r, out.b[0].q, out.b[0].r), hexDistance(q, r, out.gb.q, out.gb.r));
  assert.ok(far(...at(out.a[0])) >= 5, String(at(out.a[0])));
  assert.ok(out.all.findIndex(e => e.k === 'flee') > out.all.findIndex(e => e.k === 'activate' && e.u === out.a[0].id));
});

test('cas 10 : déjà en Marche, elle ne paie plus la posture', () => {
  assert.deepEqual(cost(play(chased({ stance: 'marche' })), { id: null }).length, 0);
  const out = play(chased({ stance: 'marche' }));
  assert.deepEqual(cost(out, out.a[0]), []);
});

test('cas 10 : bloquée en combat, elle paie 20 de moral et fuit', () => {
  const out = play(chased({ stance: 'marche' }, (s) => { engage(s.a[0], s.b[0]); }));
  assert.deepEqual(cost(out, out.a[0]), [['disengage', -20]]);
  assert.notDeepEqual(at(out.a[0]), [6, 4]);
  assert.deepEqual(out.b[0].engagedWith, []);
});

test('fuite : jamais hors de la carte, sur place si elle est encerclée', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 13, 4, { stance: 'marche', ...rout }); put(s.room, s.b[0], 11, 4);
    s.first = [];
    return s;
  });
  assert.ok(out.room.hexMap[at(out.a[0]).join()] && out.room.getPlayer('p0').units.includes(out.a[0]));
  const s = field({ p1: 6 });
  put(s.room, s.a[0], 5, 4, { stance: 'marche', ...rout });
  [[6, 4], [6, 3], [5, 3], [4, 4], [4, 5], [5, 5]].forEach(([q, r], i) => put(s.room, s.b[i], q, r));
  assert.deepEqual(fleePath(s.room, s.a[0], 4), []);
});

test('ralliement : score positif, Repos gratuit, et elle continue de s\'éloigner', () => {
  const out = play(() => {
    const s = field({ p0: 3 });
    put(s.room, s.a[0], 4, 4, { stance: 'marche', ...rout }); put(s.room, s.a[1], 3, 4); put(s.room, s.a[2], 4, 5);
    put(s.room, s.b[0], 8, 4);
    s.first = [];
    return s;
  });
  assert.equal(out.a[0].stance, 'repos');
  assert.deepEqual(cost(out, out.a[0]), []);
  assert.notDeepEqual(at(out.a[0]), [4, 4]);
  assert.equal(out.a[0].isFleeing, true);
});

test('retour au contrôle : à 0 de moral elle fuit encore, à 1 le joueur la reprend', () => {
  for (const [morale, fleeing] of [[0, true], [1, false]]) {
    const s = field();
    put(s.room, s.a[0], 3, 4, { stance: 'marche', ...rout });
    const gain = s.room._getStanceMods(s.a[0]).moral_tour || 0;
    s.a[0].morale = morale - gain;
    put(s.room, s.b[0], 5, 4);
    s.room.turns.resolve(s.room, 3);
    assert.deepEqual([s.a[0].morale, s.a[0].isFleeing], [morale, fleeing]);
  }
});

test('motivation : une unité en fuite revient à 1 de moral, pas à 0', () => {
  for (const [morale, fleeing] of [[-10, true], [-9, false]]) {
    const s = field();
    put(s.room, s.a[0], 1, 8, { ...rout, morale });
    const charisma = 14;
    s.room._rng = () => (charisma - 1 - 0.5) / 20; // marge de 1 : +10
    assert.ok(s.room.motivateUnit('p0', s.ga.id).ok);
    assert.equal(s.a[0].isFleeing, fleeing, String(morale));
  }
});

test('troupes sans général : elles fuient et ne reviennent jamais au joueur', () => {
  const s = field();
  put(s.room, s.a[0], 6, 4, { stance: 'marche', morale: 500 }); put(s.room, s.b[0], 7, 4);
  s.room._checkVictory = () => {};
  const p = s.room.getPlayer('p0');
  p.units = p.units.filter(u => u !== s.ga);
  s.room._rebuildUnitMap();
  s.room._loseGeneral(p);
  s.a[0].morale = 100;
  const res = s.room.turns.resolve(s.room, 1);
  assert.equal(s.a[0].isFleeing, true);
  assert.notDeepEqual(at(s.a[0]), [6, 4]);
  assert.equal(res.full.ticks[0].events.find(e => e.k === 'initiative').rolls.find(r => r.u === s.a[0].id).base, null);
});
