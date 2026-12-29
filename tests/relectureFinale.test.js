const test = require('node:test');
const assert = require('node:assert/strict');
const { field, put, at, play } = require('./turnHelpers');
const { engage } = require('../game/rules/engagement');
const { buildWorld } = require('../game/bots/world');
const B = require('../game/bots/battle');
const { planOrders } = require('../game/bots/simultaneous');
const { getProfile } = require('../game/bots/profiles');

const attack = (t, extra = {}) => ({ type: 'attack', targetId: t.id, ...extra });

// Archer (3,4), range 3; target (8,4) out of range; approach computed by the client, up to (5,4)
const approach = (stance, targetPath, extra = {}) => () => {
  const s = field();
  put(s.room, Object.assign(s.a[0], { range: 3 }), 3, 4, { stance, visionRange: 12 });
  put(s.room, s.b[0], 8, 4, { stance: 'marche', speed: 9 });
  s.a[0].speedRemaining = 4; s.b[0].speedRemaining = 9;
  s.order(s.a[0], attack(s.b[0], { path: [[4, 4], [5, 4]], autoPath: true, ...extra }));
  if (targetPath) s.order(s.b[0], { type: 'move', path: targetPath });
  s.first = [s.b[0], s.a[0]];
  return s;
};

test('tireur : la cible est venue à portée avant son tour, il tire sans avancer', () => {
  for (const stance of ['combat', 'marche', 'defense_distance']) {
    const out = play(approach(stance, [[7, 4], [6, 4]]));
    assert.deepEqual([out.fights.length, out.fights[0].kind, ...at(out.a[0])], [1, 'ranged', 3, 4], stance);
  }
});

test('tireur : la cible n\'a pas bougé, il suit son approche puis tire', () => {
  for (const stance of ['combat', 'defense_distance']) {
    const out = play(approach(stance));
    assert.deepEqual([out.fights.length, out.fights[0].kind, ...at(out.a[0])], [1, 'ranged', 5, 4], stance);
  }
});

test('tireur : cible partie hors de portée, l\'approche calculée ne le fait pas bouger en Éparse', () => {
  const out = play(approach('defense_distance', [[9, 4]]));
  assert.deepEqual([out.fights.length, ...at(out.a[0])], [0, 3, 4]);
});

test('tireur : un trajet tracé par le joueur est suivi jusqu\'au bout', () => {
  const out = play(approach('combat', [[7, 4], [6, 4]], { path: [[3, 3], [4, 3]], autoPath: undefined }));
  assert.deepEqual(at(out.a[0]), [4, 3]);
});

test('orientation : une unité qui a frappé reste tournée vers sa cible', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'combat', facing: 3 });
    s.order(s.a[0], attack(s.b[0], { facing: 3 }));
    s.first = [s.a[0]];
    return s;
  });
  assert.equal(out.fights.length, 1);
  assert.equal(out.a[0].facing, 0);
});

test('orientation : engagée depuis le tour précédent et de dos, une unité sans ordre se retourne', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'combat', facing: 0 });
    engage(s.a[0], s.b[0]);
    s.first = [s.b[0], s.a[0]];
    return s;
  });
  assert.equal(out.b[0].facing, 3);
  assert.deepEqual(out.b[0].engagedWith, [out.a[0].id]);
});

test('IA : les pertes attendues en retour sont celles du serveur, même si la cible doit mourir', () => {
  const s = field();
  const [a, t] = [s.a[0], s.b[0]];
  put(s.room, a, 5, 4, { stance: 'combat', vitality: 100, attack: 15, power: 12, facing: 0 });
  put(s.room, t, 6, 4, { stance: 'combat', vitality: 60, defense: 12, power: 12, facing: 3 });
  let sum = 0;
  for (let i = 0; i < 1500; i++) sum += s.room._resolveCombat(a, t, true, true).counterDmgReceived;
  const world = buildWorld(s.room, 'p0');
  const dealt = B.strike(world, a, t, a.q, a.r).expected;
  assert.ok(dealt >= t.vitality, 'coup mortel attendu');
  const back = B.strikeBack(world, a, t);
  assert.ok(Math.abs(back - sum / 1500) < 3, `IA ${back.toFixed(1)}, serveur ${(sum / 1500).toFixed(1)}`);
});

test('brouillard : l\'état envoyé ne cite pas un adversaire caché d\'une unité visible', () => {
  const s = field({ p1: 2 });
  put(s.room, s.ga, 0, 8, { visionRange: 2, strategy: 2 }); put(s.room, s.a[0], 2, 4, { visionRange: 3 }); put(s.room, s.b[0], 4, 4); put(s.room, s.b[1], 11, 4);
  s.b[0].engagedWith = [s.b[1].id, s.a[0].id];
  const state = s.room.getGameState('p0');
  assert.ok(!state.units.some((u) => u.id === s.b[1].id), 'bien cachée');
  assert.deepEqual(state.units.find((u) => u.id === s.b[0].id).engagedWith, [s.a[0].id]);
  assert.equal(s.b[0].engagedWith.length, 2, 'la partie elle-même ne change pas');
});

test('ralliement : une unité qui change de camp n\'exécute pas l\'ordre de son ancien joueur', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.ga, 5, 6, { charisma: 20 }); put(s.room, s.gb, 13, 0);
    put(s.room, s.b[0], 6, 6, { stance: 'marche', facing: 4 });
    s.order(s.b[0], { type: 'hold', stance: 'charge', facing: 1 });
    s.order(s.ga, { type: 'motivate' });
    s.room.isLeaderless = (u) => u.id === s.b[0].id && u.playerId === 'p1';
    s.first = [s.ga, s.b[0]];
    return s;
  }, { ok: (o) => o.of('motivate').some((e) => e.rallied) });
  assert.equal(out.b[0].playerId, 'p0');
  assert.deepEqual([out.b[0].stance, out.b[0].facing], ['marche', 4]);
});

test('brouillard : mon unité bloquée par un ennemi caché reste montrée comme engagée', () => {
  const s = field();
  put(s.room, s.a[0], 2, 4); put(s.room, s.b[0], 3, 4);
  engage(s.a[0], s.b[0]);
  const { canSee } = s.room;
  s.room.canSee = function (id, u, ...rest) { return u.id !== s.b[0].id && canSee.call(this, id, u, ...rest); };
  const state = s.room.getGameState('p0');
  assert.ok(!state.units.some((u) => u.id === s.b[0].id));
  assert.deepEqual(state.units.find((u) => u.id === s.a[0].id).engagedWith, [s.b[0].id]);
});

test('IA : bloquée par un ennemi qu\'elle ne voit pas, elle ne part pas si son moral ne paie pas le désengagement', () => {
  const orders = (morale) => {
    const s = field();
    put(s.room, s.a[0], 2, 4, { stance: 'combat', morale }); put(s.room, s.b[0], 3, 4);
    engage(s.a[0], s.b[0]);
    const { canSee } = s.room;
    s.room.canSee = function (id, u, ...rest) { return u.id !== s.b[0].id && canSee.call(this, id, u, ...rest); };
    return planOrders(s.room, 'p0', getProfile('stratege'))[s.a[0].id];
  };
  assert.equal(orders(500).type, 'move', 'avec du moral, elle avance');
  const o = orders(10);
  assert.ok(!o || o.type !== 'move', JSON.stringify(o));
});
