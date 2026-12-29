const test = require('node:test');
const assert = require('node:assert/strict');
const GameRoom = require('../game/GameRoom');
const { simRoom, put, units, events } = require('./simHelpers');

// Generals in the corners with a short sight so that fog of war matters on the small test map
function park(room) {
  put(room, units(room, 'p0').general, 0, 8, { visionRange: 3 });
  put(room, units(room, 'p1').general, 13, 0, { visionRange: 3 });
}

function setup(armies) {
  const room = simRoom(armies);
  park(room);
  return { room, A: units(room, 'p0').troops, B: units(room, 'p1').troops, T: room.turns };
}

function order(room, pid, orders) {
  const res = room.turns.setOrders(room, pid, orders);
  assert.ok(res.ok, res.error);
  return res;
}

const at = (u) => [u.q, u.r];
const combats = (res, who) => events(res, who).filter(e => e.k === 'combat');

test('simultané : case disputée → la première à jouer la prend, l\'autre s\'arrête devant', () => {
  const winners = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const { room, A, B, T } = setup({ p0: [{ typeId: 'soldats', count: 1 }], p1: [{ typeId: 'soldats', count: 1 }] });
    put(room, A[0], 4, 4); put(room, B[0], 8, 4);
    order(room, 'p0', { [A[0].id]: { type: 'move', path: [[5, 4], [6, 4]] } });
    order(room, 'p1', { [B[0].id]: { type: 'move', path: [[7, 4], [6, 4]] } });
    const res = T.resolve(room, seed);
    const first = events(res).find(e => e.k === 'move').u === A[0].id;
    winners.add(first);
    assert.deepEqual([at(A[0]), at(B[0])], first ? [[6, 4], [7, 4]] : [[5, 4], [6, 4]]);
    assert.equal(combats(res).length, 0, 'un déplacement n\'attaque pas');
  }
  assert.equal(winners.size, 2);
});

test('simultané : tir perdu quand la cible reste hors de portée, montré au tireur seul', () => {
  const { room, A, B, T } = setup({ p0: [{ typeId: 'archer', count: 1 }, { typeId: 'soldats', count: 1 }] });
  const archer = A.find(u => u.typeId === 'archer'), spot = A.find(u => u.typeId === 'soldats');
  put(room, archer, 3, 4, { stance: 'defense_distance' }); put(room, spot, 11, 6); put(room, B[0], 13, 4);
  order(room, 'p0', { [archer.id]: { type: 'attack', targetId: B[0].id } });
  const res = T.resolve(room, 10);
  assert.equal(combats(res).length, 0);
  assert.deepEqual(at(archer), [3, 4]);
  assert.ok(events(res, 'p0').some(e => e.k === 'shot_lost' && e.u === archer.id));
  assert.ok(!events(res, 'p1').some(e => e.k === 'shot_lost'));
});

test('simultané : un tireur ne tire que sur ordre (plus de tir de réaction)', () => {
  const { room, A, B, T } = setup({ p0: [{ typeId: 'archer', count: 1 }] });
  put(room, A[0], 4, 4, { stance: 'defense_distance' }); put(room, B[0], 8, 4);
  order(room, 'p1', { [B[0].id]: { type: 'move', path: [[7, 4], [6, 4]] } });
  assert.equal(combats(T.resolve(room, 12)).length, 0);
  assert.deepEqual(at(B[0]), [6, 4]);
});

test('simultané : ennemi caché en forêt sur la route → il apparaît quand l\'unité bute dessus', () => {
  const { room, A, B, T } = setup();
  put(room, A[0], 4, 2, { stance: 'marche' }); put(room, B[0], 7, 2);
  assert.ok(room.isConcealedFrom('p0', B[0]));
  order(room, 'p0', { [A[0].id]: { type: 'move', path: [[5, 2], [6, 2], [7, 2]] } });
  const res = T.resolve(room, 13);
  assert.deepEqual(at(A[0]), [6, 2]);
  assert.equal(events(res, 'p0').find(e => e.u === B[0].id).k, 'appear');
});

test('simultané : brouillard — chronologie filtrée par la vision à chaque tick', () => {
  const { room, A, B, T } = setup({ p1: [{ typeId: 'soldats', count: 2 }] });
  put(room, A[0], 4, 4); put(room, B[0], 11, 8); put(room, B[1], 9, 4);
  order(room, 'p1', {
    [B[0].id]: { type: 'move', path: [[10, 8], [9, 8]] },
    [B[1].id]: { type: 'move', path: [[8, 4], [7, 4]] },
  });
  const res = T.resolve(room, 14);
  const seen = events(res, 'p0');
  const text = JSON.stringify(res.views.p0);
  assert.ok(!text.includes(`"${B[0].id}"`), 'une unité jamais vue n\'apparaît pas dans la chronologie');
  const ap = seen.find(e => e.u === B[1].id);
  assert.equal(ap.k, 'appear', 'entrée dans la vision : descripteur complet');
  assert.deepEqual(ap.at, [7, 4]);
  assert.equal(ap.unit.typeId, 'soldats');
  assert.ok(!seen.some(e => e.k === 'move' && e.u === B[1].id && e.from[0] === 9), 'pas de trajet hors de vue');
  assert.ok(events(res, 'p1').filter(e => e.k === 'move').length === 4, 'le propriétaire voit tout');
  const apA = events(res, 'p1').find(e => e.u === A[0].id);
  assert.equal(apA.k, 'appear', 'l\'unité immobile de A apparaît quand B arrive à portée de vue');
});

test('simultané : déterminisme — même salle, mêmes ordres, même graine → même résultat', () => {
  const { room, A, B } = setup({ p0: [{ typeId: 'soldats', count: 2 }, { typeId: 'archer', count: 1 }], p1: [{ typeId: 'soldats', count: 2 }, { typeId: 'lancier', count: 1 }] });
  put(room, A[0], 4, 4); put(room, A[1], 4, 5); put(room, A[2], 3, 4);
  put(room, B[0], 7, 4); put(room, B[1], 7, 5); put(room, B[2], 8, 4);
  order(room, 'p0', { [A[0].id]: { type: 'attack', targetId: B[0].id }, [A[1].id]: { type: 'attack', targetId: B[1].id, stance: 'charge' }, [A[2].id]: { type: 'attack', targetId: B[0].id } });
  order(room, 'p1', { [B[0].id]: { type: 'move', path: [[6, 4]] }, [B[1].id]: { type: 'attack', targetId: A[1].id, stance: 'combat' } });
  const data = JSON.stringify(room.serialize());
  const load = () => GameRoom.deserialize(JSON.parse(data));
  const r1 = load(), r2 = load();
  const res1 = r1.turns.resolve(r1, 424242), res2 = r2.turns.resolve(r2, 424242);
  assert.deepEqual(res1, res2);
  assert.deepEqual(r1.serialize(), r2.serialize());
  assert.ok(combats(res1).length >= 2);
  const r3 = load();
  r3.turns.resolve(r3, 1);
  const diff = JSON.stringify(r3.serialize().players) !== JSON.stringify(r1.serialize().players);
  assert.ok(diff, 'une autre graine donne d\'autres dés');
});

test('simultané : toutes les unités peuvent recevoir un ordre (pas de points de commandement)', () => {
  const { room, A, T } = setup({ p0: [{ typeId: 'soldats', count: 9 }] });
  A.forEach((u, i) => put(room, u, 2 + (i % 5), 3 + Math.floor(i / 5) * 2));
  const orders = Object.fromEntries(A.map(u => [u.id, { type: 'hold', stance: 'defense_combat' }]));
  const res = T.setOrders(room, 'p0', orders);
  assert.ok(res.ok, res.error);
  assert.equal(Object.keys(res.orders).length, A.length);
  assert.equal(T.commandPoints, undefined);
});

test('simultané : validation des ordres', () => {
  const { room, A, B, T } = setup({ p0: [{ typeId: 'soldats', count: 2 }, { typeId: 'archer', count: 1 }] });
  put(room, A[0], 4, 4); put(room, A[1], 4, 5); put(room, A[2], 3, 4); put(room, B[0], 12, 8);
  assert.ok(T.setOrders(room, 'p0', { [A[0].id]: { type: 'hold' } }).ok, 'tenir sans posture ne coûte rien');
  assert.deepEqual(room.sim.orders.p0, {});
  assert.match(T.setOrders(room, 'p0', { [A[0].id]: { type: 'move', path: [[5, 4], [6, 4], [7, 4], [8, 4]] } }).error, /trop long/);
  assert.match(T.setOrders(room, 'p0', { [A[0].id]: { type: 'move', path: [[5, 4], [7, 4]] } }).error, /Chemin invalide/);
  assert.equal(T.setOrders(room, 'p0', { [A[0].id]: { type: 'attack', targetId: B[0].id } }).error, 'Cible introuvable.', 'cible invisible');
  assert.equal(T.setOrders(room, 'p0', { [A[0].id]: { type: 'attack', targetId: A[1].id } }).error, 'Cible introuvable.');
  assert.ok(T.setOrders(room, 'p0', { [B[0].id]: { type: 'hold', stance: 'combat' } }).error, 'unité adverse');
  put(room, B[0], 6, 4);
  assert.ok(T.setOrders(room, 'p0', { [A[0].id]: { type: 'attack', targetId: B[0].id, facing: 2 } }).ok);
  T.commit(room, 'p0');
  assert.match(T.setOrders(room, 'p0', { [A[1].id]: { type: 'hold', stance: 'combat' } }).error, /validés/);
});

test('simultané : fin de tour — objectifs, tour suivant, vitesse et ordres réinitialisés, recharge des capacités', () => {
  const { room, A, B, T } = setup({ settings: { victoryMode: 'capture', victoryPoints: 100 } });
  const gen = units(room, 'p0').general;
  put(room, A[0], 4, 6); put(room, B[0], 12, 1);
  order(room, 'p0', { [A[0].id]: { type: 'move', path: [[5, 6], [6, 6]] }, [gen.id]: { type: 'hold', ability: {} } });
  const res = T.resolve(room, 15);
  assert.ok(events(res, 'p1').some(e => e.k === 'ability' && e.name), 'capacité annoncée à tous');
  assert.equal(room.turn, 2);
  assert.equal(room.objectives[0].owner, 'p0');
  assert.equal(room.scores.p0, 1, 'points au début du tour suivant');
  assert.equal(A[0].speedRemaining, 3, 'vitesse réinitialisée pour la planification');
  assert.deepEqual(room.sim.orders, {});
  assert.equal(gen.abilityCooldown, 2, 'recharge 3, décomptée en fin de tour');
  assert.ok(room.activeEffects.some(e => e.type === 'power_boost'));
  assert.equal(room.getCurrentPlayerId(), null);
  assert.equal(room.canAct('p0'), false, 'pas d\'action immédiate en mode simultané');
});

test('simultané : duel quand un général attaque le général adverse', () => {
  const room = simRoom();
  const gA = units(room, 'p0').general, gB = units(room, 'p1').general;
  put(room, units(room, 'p0').troops[0], 0, 0); put(room, units(room, 'p1').troops[0], 13, 8);
  put(room, gA, 5, 4); put(room, gB, 6, 4);
  order(room, 'p0', { [gA.id]: { type: 'attack', targetId: gB.id } });
  const res = room.turns.resolve(room, 16);
  const c = combats(res);
  assert.equal(c.length, 1);
  assert.equal(c[0].kind, 'duel');
  assert.ok(c[0].log.duel);
});

test('simultané : motivation, le détail du jet pour son joueur seul', () => {
  const { room, A, T } = setup();
  const gen = units(room, 'p0').general;
  put(room, A[0], 4, 4); put(room, gen, 4, 5);
  order(room, 'p0', { [gen.id]: { type: 'motivate' } });
  const res = T.resolve(room, 17);
  assert.equal(typeof events(res, 'p0').find(e => e.k === 'motivate' && e.u === gen.id).d20, 'number');
  assert.ok(!events(res, 'p1').some(e => e.k === 'motivate' && e.d20 !== undefined));
});

test('simultané : un déplacement passe à côté d\'un ennemi sans l\'attaquer', () => {
  const { room, A, B, T } = setup();
  assert.match(T.setOrders(room, 'p0', { [A[0].id]: { type: 'hold', stance: 'percee' } }).error, /Posture/);
  put(room, A[0], 4, 4); put(room, B[0], 7, 3, { stance: 'repos' });
  order(room, 'p0', { [A[0].id]: { type: 'move', path: [[5, 4], [6, 4], [7, 4]] } });
  const res = T.resolve(room, 19);
  assert.equal(combats(res).length, 0);
  assert.deepEqual(at(A[0]), [7, 4]);
});

test('simultané : capacités d\'unité en ordre (bâtisseurs, assassin) au début de la résolution ; char qui piétine', () => {
  const { room, A, B, T } = setup({ p0: [{ typeId: 'batisseurs', count: 1 }, { typeId: 'assassin', count: 1 }, { typeId: 'char', count: 1 }], p1: [{ typeId: 'soldats', count: 2 }] });
  const b = A.find(u => u.typeId === 'batisseurs'), a = A.find(u => u.typeId === 'assassin'), c = A.find(u => u.typeId === 'char');
  put(room, b, 2, 2); put(room, a, 0, 1); put(room, c, 4, 4); put(room, B[0], 5, 4); put(room, B[1], 6, 4);
  assert.ok(room.turns.setOrders(room, 'p0', { [b.id]: { type: 'hold', unitAbility: { kind: 'build', build: 'pont', q: 3, r: 2 } } }).error, 'pas de rivière ici');
  order(room, 'p0', {
    [b.id]: { type: 'hold', unitAbility: { kind: 'build', build: 'barriere', q: 3, r: 2 } },
    [a.id]: { type: 'hold', unitAbility: { kind: 'vanish' } },
    [c.id]: { type: 'attack', targetId: B[0].id },
  });
  const res = T.resolve(room, 11);
  const { segmentEdgeKey } = require('../game/HexUtils');
  assert.equal(room.segmentData[segmentEdgeKey(2, 2, 3, 2)], 'barriere');
  assert.ok(events(res, 'p0').some(e => e.k === 'map_edit'));
  assert.equal(a.vanishedDay, room.dayNumber());
  const hit = combats(res, 'p0').filter(e => e.log.attackerId === c.id);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].log.targetId, B[0].id);
});

test('simultané : plusieurs changements de posture le long du trajet, chacun après son pas', () => {
  const { room, A, T } = setup();
  put(room, A[0], 2, 4, { speed: 9, speedRemaining: 9, stance: 'marche' });
  const path = [[3, 4], [4, 4], [5, 4], [6, 4]];
  assert.match(T.setOrders(room, 'p0', { [A[0].id]: { type: 'move', path, stanceSteps: [{ at: 3, stance: 'combat' }, { at: 1, stance: 'repos' }] } }).error, /désordre/);
  assert.match(T.setOrders(room, 'p0', { [A[0].id]: { type: 'move', path, stanceSteps: [{ at: 9, stance: 'combat' }] } }).error, /posture/);
  order(room, 'p0', { [A[0].id]: { type: 'move', path, stanceSteps: [{ at: 1, stance: 'combat' }, { at: 3, stance: 'defense_combat' }] } });
  assert.equal(room.sim.orders.p0[A[0].id].stanceSteps.length, 2);
  const res = T.resolve(room, 3);
  const ev = events(res).filter(e => e.u === A[0].id);
  const sts = ev.filter(e => e.k === 'stance');
  assert.deepEqual(sts.map(e => e.s), ['combat', 'defense_combat']);
  assert.equal(ev.filter(e => e.k === 'move' && e.t <= sts[0].t).length, 1, 'combat après le 1er pas');
  assert.equal(ev.filter(e => e.k === 'move' && e.t <= sts[1].t).length, 3, 'défense après le 3e pas');
  assert.deepEqual(at(A[0]), [6, 4]);
  assert.equal(A[0].stance, 'defense_combat');
});

test('simultané : posture sur une étape du trajet — payée au départ, prise après le n-ième pas', () => {
  const { room, A, T } = setup();
  put(room, A[0], 2, 4, { speed: 6, stance: 'marche' });
  assert.match(T.setOrders(room, 'p0', { [A[0].id]: { type: 'move', path: [[3, 4], [4, 4], [5, 4]], stance: 'defense_combat', stanceAt: 5 } }).error, /posture/);
  order(room, 'p0', { [A[0].id]: { type: 'move', path: [[3, 4], [4, 4], [5, 4]], stance: 'defense_combat', stanceAt: 2 } });
  const res = T.resolve(room, 3);
  const ev = events(res).filter(e => e.u === A[0].id);
  const st = ev.find(e => e.k === 'stance');
  assert.ok(st, 'changement de posture');
  assert.ok(st.t > 0, 'pas au tick 0');
  const movesBefore = ev.filter(e => e.k === 'move' && e.t <= st.t).length;
  assert.equal(movesBefore, 2, 'après le 2e pas');
  assert.deepEqual(at(A[0]), [5, 4]);
  assert.equal(A[0].stance, 'defense_combat');
});

test('simultané : un sabotage ne trahit pas la case de l\'espion, et n\'est annoncé qu\'une fois (pendant la lecture)', () => {
  const { segmentEdgeKey } = require('../game/HexUtils');
  const { room, A, B, T } = setup({ p0: [{ typeId: 'espion', count: 1 }] });
  const spy = A[0];
  put(room, spy, 4, 4); put(room, B[0], 6, 4);
  room.mapEdits = { seg: { [segmentEdgeKey(4, 4, 5, 4)]: 'bridge' }, ter: {} };
  room._applyMapEdits();
  room.drainEvents();
  order(room, 'p0', { [spy.id]: { type: 'hold', unitAbility: { kind: 'sabotage', q: 5, r: 4 } } });
  const res = T.resolve(room, 3);
  assert.equal(room.segmentData[segmentEdgeKey(4, 4, 5, 4)], 'river');
  assert.ok(!room.drainEvents().some((e) => e.event === 'map_edit'), 'pas d\'annonce immédiate en plus de la lecture');
  const seenB = events(res, 'p1').filter((e) => e.k === 'map_edit');
  assert.equal(seenB.length, 1);
  assert.equal(seenB[0].q1, undefined, 'case de l\'espion absente');
  assert.equal(seenB[0].r1, undefined);
  assert.equal(seenB[0].u, undefined);
  const mine = events(res, 'p0').find((e) => e.k === 'map_edit');
  assert.deepEqual([mine.q1, mine.r1], [4, 4], 'le propriétaire garde le détail');
});
