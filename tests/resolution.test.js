const test = require('node:test');
const assert = require('node:assert/strict');
const { field, put, at, play, duo, cost, events } = require('./turnHelpers');

const duel1 = (stA = 'combat', stB = 'combat', order = (s) => [s.a[0], s.b[0]]) => () => {
  const s = field();
  put(s.room, s.a[0], 5, 4, { stance: stA }); put(s.room, s.b[0], 6, 4, { stance: stB, facing: 3 });
  s.first = order(s);
  return s;
};

// ---- ordres ----
test('ordre : changer de posture ne coûte pas de vitesse', () => {
  const { room, a } = field();
  put(room, a[0], 2, 4, { stance: 'combat' });
  a[0].speedRemaining = 3;
  const path = [[3, 4], [4, 4], [5, 4]];
  assert.ok(room.turns.setOrders(room, 'p0', { [a[0].id]: { type: 'move', path, stance: 'repos' } }).ok);
  assert.ok(room.turns.setOrders(room, 'p0', { [a[0].id]: { type: 'move', path, stanceSteps: [{ at: 1, stance: 'marche' }, { at: 3, stance: 'riposte' }] } }).ok);
});

test('ordre : pas d\'attaque en Riposte ni en Défense au combat, sauf si l\'ordre en change avant', () => {
  const { room, a, b } = field();
  put(room, a[0], 2, 4); put(room, b[0], 4, 4);
  const set = (o) => room.turns.setOrders(room, 'p0', { [a[0].id]: { type: 'attack', targetId: b[0].id, ...o } });
  for (const stance of ['riposte', 'defense_combat']) {
    a[0].stance = stance;
    assert.match(set({}).error || '', /ne peut pas attaquer/, stance);
    assert.ok(set({ stance: 'combat' }).ok, stance);
    a[0].stance = 'combat';
    assert.match(set({ stance }).error || '', /ne peut pas attaquer/, stance);
    assert.match(set({ path: [[3, 4]], stanceSteps: [{ at: 1, stance }] }).error || '', /ne peut pas attaquer/, stance);
  }
});

test('ordre : « charge » n\'existe plus', () => {
  const { room, a, b } = field();
  put(room, a[0], 2, 4); put(room, b[0], 4, 4);
  assert.ok(room.turns.setOrders(room, 'p0', { [a[0].id]: { type: 'charge', targetId: b[0].id } }).error);
});

// ---- boucle ----
test('les unités jouent une par une, dans l\'ordre d\'initiative', () => {
  const out = play(() => {
    const s = field({ p0: 2 });
    put(s.room, s.a[0], 2, 2); put(s.room, s.a[1], 2, 6); put(s.room, s.b[0], 10, 4);
    s.order(s.a[0], { type: 'move', path: [[3, 2], [4, 2]] });
    s.order(s.a[1], { type: 'move', path: [[3, 6], [4, 6]] });
    s.order(s.b[0], { type: 'move', path: [[9, 4]] });
    s.first = [s.a[1], s.b[0], s.a[0]];
    return s;
  });
  assert.deepEqual(out.of('activate').map(e => e.u), out.all.find(e => e.k === 'initiative').rolls.map(r => r.u));
  assert.deepEqual(out.of('move').map(e => e.u), [out.a[1].id, out.a[1].id, out.b[0].id, out.a[0].id, out.a[0].id]);
});

test('initiative : un joueur ne reçoit le détail que de ses propres unités', () => {
  const { room } = field();
  const res = room.turns.resolve(room, 1);
  const mine = events(res, 'p0').find(e => e.k === 'initiative').rolls.map(r => r.u).sort();
  assert.deepEqual(mine, room.getPlayer('p0').units.map(u => u.id).sort());
});

test('posture : −10 de moral à l\'étape prévue, Repos gratuit', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 2, 4, { stance: 'combat' });
    s.order(s.a[0], { type: 'move', path: [[3, 4], [4, 4], [5, 4]], stanceSteps: [{ at: 1, stance: 'marche' }, { at: 3, stance: 'repos' }] });
    s.first = [];
    return s;
  });
  const u = out.a[0];
  assert.deepEqual(cost(out, u), [['stance', -10]]);
  assert.deepEqual(out.all.filter(e => e.u === u.id && (e.k === 'move' || e.k === 'stance')).map(e => e.s || e.to.join()), ['3,4', 'marche', '4,4', '5,4', 'repos']);
});

test('une unité attaquée ne bouge plus, mais change de posture, se tourne et frappe sa cible à portée', () => {
  const out = play(() => {
    const s = duel1()();
    s.order(s.a[0], { type: 'attack', targetId: s.b[0].id });
    s.order(s.b[0], { type: 'move', path: [[7, 4], [8, 4]], stance: 'repos', facing: 1 });
    return s;
  });
  assert.deepEqual(at(out.b[0]), [6, 4]);
  assert.deepEqual([out.b[0].stance, out.b[0].facing], ['repos', 1]);
  const out2 = play(() => {
    const s = duel1()();
    s.order(s.a[0], { type: 'attack', targetId: s.b[0].id });
    s.order(s.b[0], { type: 'attack', targetId: s.a[0].id, stance: 'charge' });
    return s;
  });
  assert.deepEqual(out2.fights.map(duo), [[out2.a[0].id, out2.b[0].id], [out2.b[0].id, out2.a[0].id]]);
});

test('le défenseur se défend quelle que soit sa posture, une seule fois par tour', () => {
  for (const stance of ['repos', 'marche', 'combat', 'riposte', 'defense_combat']) {
    const out = play(() => {
      const s = field({ p0: 2 });
      put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, s.a[1], 7, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance });
      s.order(s.a[0], { type: 'attack', targetId: s.b[0].id });
      s.order(s.a[1], { type: 'attack', targetId: s.b[0].id });
      s.first = [s.a[0], s.a[1]];
      return s;
    });
    assert.deepEqual(out.fights.map(f => f.log.defenseChoice), ['counter', 'rien'], stance);
    assert.equal(out.fights[1].log.counterDmgReceived, 0);
  }
});

test('un tir n\'use pas la défense, n\'arrête pas la cible et n\'engage personne', () => {
  const out = play(() => {
    const s = field({ p0: 2 });
    put(s.room, Object.assign(s.a[0], { range: 3 }), 3, 4, { stance: 'combat' });
    put(s.room, s.a[1], 9, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'combat' });
    s.order(s.a[0], { type: 'attack', targetId: s.b[0].id });
    s.order(s.b[0], { type: 'move', path: [[7, 4], [8, 4]] });
    s.order(s.a[1], { type: 'attack', targetId: s.b[0].id });
    s.first = [s.a[0], s.b[0], s.a[1]];
    return s;
  });
  assert.deepEqual(out.fights.map(f => [f.kind, f.log.defenseChoice]), [['ranged', 'rien'], ['melee', 'counter']]);
  assert.deepEqual(at(out.b[0]), [8, 4]);
  assert.deepEqual(out.a[0].engagedWith || [], []);
});

test('après une mêlée, les deux unités commencent le tour suivant engagées, avec 1 de vitesse en moins', () => {
  const out = play(() => {
    const s = duel1()();
    s.order(s.a[0], { type: 'attack', targetId: s.b[0].id });
    return s;
  });
  assert.deepEqual([out.a[0].engagedWith, out.b[0].engagedWith], [[out.b[0].id], [out.a[0].id]]);
  assert.deepEqual([out.a[0].speedRemaining, out.b[0].speedRemaining], [3, 3]);
});

test('capacité et motivation partent au tour d\'initiative du général', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 1, 8);
    s.order(s.ga, { type: 'motivate', ability: {} });
    s.first = [s.b[0], s.ga];
    return s;
  });
  const i = (k, u) => out.all.findIndex(e => e.k === k && e.u === u.id);
  assert.ok(i('ability', out.ga) > i('activate', out.ga));
  assert.ok(i('motivate', out.ga) > i('activate', out.ga));
  assert.ok(i('activate', out.ga) > i('activate', out.b[0]));
});

test('unité détruite ou mise en fuite avant son tour : ses ordres sont ignorés', () => {
  for (const hurt of [{ vitality: 1 }, { morale: 0 }]) {
    const out = play(() => {
      const s = duel1()();
      Object.assign(s.b[0], hurt);
      s.order(s.a[0], { type: 'attack', targetId: s.b[0].id });
      s.order(s.b[0], { type: 'attack', targetId: s.a[0].id });
      return s;
    });
    assert.deepEqual(out.fights.map(duo), [[out.a[0].id, out.b[0].id]]);
  }
});

test('général tué : la partie finie arrête net la résolution', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.gb, 6, 4); s.gb.vitality = 1;
    put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, s.b[0], 10, 4);
    s.order(s.a[0], { type: 'attack', targetId: s.gb.id });
    s.order(s.b[0], { type: 'move', path: [[9, 4]] });
    s.first = [s.a[0], s.gb, s.b[0]];
    return s;
  });
  assert.equal(out.room.phase, 'ended');
  assert.equal(out.all.filter(e => e.k === 'activate').pop().u, out.a[0].id);
  assert.equal(out.of('move').length, 0);
});

test('duel : un général qui attaque un général, l\'un des deux meurt', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.ga, 5, 4); put(s.room, s.gb, 6, 4);
    s.order(s.ga, { type: 'attack', targetId: s.gb.id });
    s.first = [];
    return s;
  });
  assert.equal(out.fights[0].kind, 'duel');
  assert.equal(out.fights[0].log.generalKilled, true);
});

test('récupération en fin de tour, avant le calcul de la vitesse ; à 1 de moral l\'unité est rendue au joueur', () => {
  const { room, a } = field();
  put(room, a[0], 3, 4, { stance: 'repos', isFleeing: true, morale: -1, maxMorale: 50 });
  room.balance = null;
  const gain = room._getStanceMods(a[0]).moral_tour;
  assert.ok(gain >= 2, 'le Repos rend du moral');
  room.turns.resolve(room, 1);
  assert.equal(a[0].isFleeing, false);
  assert.ok(a[0].morale >= 1);
});
