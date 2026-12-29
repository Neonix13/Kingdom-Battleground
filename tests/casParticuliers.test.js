const test = require('node:test');
const assert = require('node:assert/strict');
const { field, put, at, play, duo, cost } = require('./turnHelpers');

const attack = (t, extra = {}) => ({ type: 'attack', targetId: t.id, ...extra });
const move = (path, extra = {}) => ({ type: 'move', path, ...extra });
const line = (r, from, to) => { const out = []; for (let q = from; q <= to; q++) out.push([q, r]); return out; };

// A (3,4) attacks B (5,4); B plays first and leaves along `path`
const gone = (stance, path, extra = {}, more = () => {}) => () => {
  const s = field();
  put(s.room, s.a[0], 3, 4, { stance, speed: 6 }); put(s.room, s.b[0], 5, 4, { stance: 'marche', speed: 8 });
  s.a[0].speedRemaining = 6; s.b[0].speedRemaining = 8;
  s.order(s.a[0], attack(s.b[0], extra));
  s.order(s.b[0], move(path));
  more(s);
  s.first = [s.b[0], s.a[0]];
  return s;
};

// ---- cas 1 ----
test('cas 1 : en Marche, A va sur la case où était B, sans l\'attaquer', () => {
  const out = play(gone('marche', [[6, 4], [7, 4]]));
  assert.deepEqual(at(out.a[0]), [5, 4]);
  assert.equal(out.fights.length, 0);
});

test('cas 1 : en Combat et en Charge, A rattrape B et la frappe de dos', () => {
  for (const stance of ['combat', 'charge']) {
    const out = play(gone(stance, [[6, 4], [7, 4]])); // B looks east, A arrives from the west
    assert.equal(out.fights.length, 1, stance);
    assert.equal(out.fights[0].log.breakdown.angleName, 'dos');
    assert.deepEqual(at(out.a[0]), [6, 4]);
  }
});

test('cas 1 : trop loin pour sa vitesse, A s\'approche au plus près sans attaquer', () => {
  const out = play(gone('combat', line(4, 6, 12), {}, (s) => { s.a[0].visionRange = 12; s.a[0].speedRemaining = 3; }));
  assert.deepEqual(at(out.a[0]), [6, 4]);
  assert.equal(out.fights.length, 0);
});

test('cas 1 : B perdue de vue, A va à son dernier endroit connu, et l\'attaque si elle la redécouvre', () => {
  const lost = play(gone('combat', line(4, 6, 11)));
  assert.equal(lost.fights.length, 0);
  assert.ok(lost.a[0].q > 5, 'elle a suivi la piste');
  const found = play(gone('combat', line(4, 6, 10), {}, (s) => { s.a[0].visionRange = 3; s.a[0].speedRemaining = 12; }));
  assert.deepEqual(found.fights.map(duo), [[found.a[0].id, found.b[0].id]]);
});

test('cas 1 : en Éparse et au Repos, A reste sur place', () => {
  for (const stance of ['defense_distance', 'repos']) {
    const out = play(gone(stance, [[6, 4], [7, 4]]));
    assert.deepEqual(at(out.a[0]), [3, 4], stance);
    assert.equal(out.fights.length, 0);
  }
});

test('cas 1 : les points de passage et leurs postures passent d\'abord', () => {
  const out = play(gone('marche', [[6, 4], [7, 4]], { path: [[3, 3], [4, 3]], stanceSteps: [{ at: 2, stance: 'combat' }] }));
  assert.deepEqual(out.of('move', out.a[0]).slice(0, 2).map(e => e.to), [[3, 3], [4, 3]]);
  assert.equal(out.a[0].stance, 'combat');
  assert.equal(out.fights.length, 1);
});

// ---- cas 2 ----
test('cas 2 : A traverse un allié, mais ne s\'arrête jamais dessus', () => {
  const run = (ally, speed) => play(() => {
    const s = field({ p0: 2 });
    put(s.room, s.a[0], 3, 4, { stance: 'riposte' }); put(s.room, s.a[1], ally, 4);
    s.a[0].speedRemaining = speed;
    s.order(s.a[0], move([[4, 4], [5, 4], [6, 4]].slice(0, speed)));
    s.first = [s.a[0]];
    return s;
  });
  assert.deepEqual(at(run(4, 3).a[0]), [6, 4], 'traverse');
  assert.deepEqual(at(run(6, 3).a[0]), [5, 4], 'destination occupée');
  assert.deepEqual(at(run(4, 1).a[0]), [3, 4], 'vitesse épuisée sur l\'allié');
  const out = run(4, 3);
  assert.equal(out.room.occupantAt('4,4'), out.a[1]);
  assert.equal(out.room.occupantAt('6,4'), out.a[0]);
});

// ---- cas 3 : D (5,4) sur la route de A (3,4) ----
const wall = (stance, o = {}) => () => {
  const s = field({ p1: 2 });
  put(s.room, s.a[0], 3, 4, { stance, attack: o.attack != null ? o.attack : 20 });
  put(s.room, s.b[0], 5, 4, { stance: 'combat', facing: 3 }); put(s.room, s.b[1], 8, 4, { stance: 'combat', facing: 3 });
  s.a[0].speedRemaining = o.speed || 6;
  s.order(s.a[0], o.attackB ? attack(s.b[1], { path: line(4, 4, 7) }) : move(line(4, 4, 7)));
  if (o.d) s.order(s.b[0], o.d(s));
  s.first = [s.a[0], s.b[0]];
  return s;
};

test('cas 3 : en Marche et en Riposte, A s\'arrête devant D', () => {
  for (const stance of ['marche', 'riposte']) {
    const out = play(wall(stance));
    assert.deepEqual(at(out.a[0]), [4, 4], stance);
    assert.equal(out.fights.length, 0);
  }
});

test('cas 3 : en Combat, A contourne D', () => {
  const out = play(wall('combat', { attackB: true, speed: 8 }));
  assert.deepEqual(out.fights.map(duo), [[out.a[0].id, out.b[1].id]]);
  assert.ok(!out.of('move', out.a[0]).some(e => e.to.join() === '5,4'));
});

test('cas 3 : un général contourne comme une unité en Combat', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.ga, 3, 4); put(s.room, s.b[0], 5, 4); s.ga.speedRemaining = 7;
    s.order(s.ga, move(line(4, 4, 7)));
    s.first = [s.ga];
    return s;
  });
  assert.deepEqual(at(out.ga), [7, 4]);
});

test('cas 3 : percée réussie, A traverse D et garde son attaque ; D perd sa défense mais pas ses actions', () => {
  const out = play(wall('charge', { attackB: true, d: () => move([[5, 3]]) }));
  const br = out.of('breakthrough', out.a[0])[0];
  assert.deepEqual([br.target, br.ok], [out.b[0].id, true]);
  assert.deepEqual(out.fights.map(duo), [[out.a[0].id, out.b[0].id], [out.a[0].id, out.b[1].id]]);
  const clash = out.fights[0].log;
  assert.ok(clash.dmgReceived > 0 && clash.counterDmgReceived > 0);
  assert.deepEqual(at(out.a[0]), [7, 4]);
  assert.deepEqual(at(out.b[0]), [5, 3], 'D joue ses actions');
  assert.deepEqual(out.b[0].engagedWith || [], []);
});

test('cas 3 : D frappée par une percée ne peut plus se défendre ce tour', () => {
  const out = play(() => {
    const s = field({ p0: 2 });
    put(s.room, s.a[0], 3, 4, { stance: 'charge' }); put(s.room, s.a[1], 5, 5, { stance: 'combat' }); put(s.room, s.b[0], 5, 4, { stance: 'combat' });
    s.order(s.a[0], move([[4, 4], [5, 4], [6, 4]])); s.order(s.a[1], attack(s.b[0]));
    s.first = [s.a[0], s.a[1]];
    return s;
  });
  assert.deepEqual(out.fights.map(f => f.log.defenseChoice), ['counter', 'rien']);
});

test('cas 3 : percée ratée, A est stoppée et engagée avec D, dégâts des deux côtés', () => {
  const out = play(wall('charge', { attack: 10 }), { ok: (o) => o.of('breakthrough')[0].ok === false });
  assert.ok(out.of('breakthrough')[0].d20 > 10);
  assert.deepEqual(at(out.a[0]), [4, 4]);
  assert.deepEqual(out.a[0].engagedWith, [out.b[0].id]);
  assert.ok(out.fights[0].log.dmgReceived > 0 && out.fights[0].log.counterDmgReceived > 0);
});

test('cas 3 : pas de percée sans case libre derrière', () => {
  const out = play(() => {
    const s = field({ p1: 2 });
    put(s.room, s.a[0], 3, 4, { stance: 'charge' }); put(s.room, s.b[0], 5, 4, { stance: 'combat' }); put(s.room, s.b[1], 6, 4, { stance: 'combat' });
    s.order(s.a[0], move([[4, 4], [5, 4], [6, 4]]));
    s.first = [s.a[0]];
    return s;
  });
  assert.equal(out.of('breakthrough').length, 0);
  assert.deepEqual(at(out.a[0]), [4, 4]);
});

test('cas 3 : en défense et au Repos, le déplacement est annulé', () => {
  for (const stance of ['defense_combat', 'defense_distance', 'repos']) {
    assert.deepEqual(at(play(wall(stance)).a[0]), [3, 4], stance);
  }
});

// ---- cas 4 ----
const passBy = (stF, o = {}) => () => {
  const s = field({ p0: 2 });
  put(s.room, s.a[0], 3, 4, { stance: 'combat' }); put(s.room, s.a[1], 3, 5, { stance: 'combat' });
  put(s.room, s.b[0], 5, 3, { stance: stF, facing: 0 });
  s.order(s.a[0], move([[4, 4], [5, 4], [6, 4]]));
  if (o.second) s.order(s.a[1], move([[4, 5], [5, 4]]));
  s.first = [s.a[0], s.a[1]];
  return s;
};

test('cas 4 : passage libre à côté d\'un ennemi', () => {
  const out = play(passBy('combat'));
  assert.deepEqual(at(out.a[0]), [6, 4]);
  assert.equal(out.fights.length, 0);
});

test('cas 4 : un ennemi en Riposte arrête A au premier contact et la frappe ; A garde son orientation', () => {
  const out = play(passBy('riposte'));
  assert.deepEqual(at(out.a[0]), [4, 4]);
  assert.deepEqual(out.fights.map(f => [f.kind, ...duo(f), f.log.defenseChoice]), [['riposte', out.b[0].id, out.a[0].id, 'counter']]);
  assert.equal(out.a[0].facing, 0, 'orientation de marche');
  assert.deepEqual(out.a[0].engagedWith, [out.b[0].id]);
});

test('cas 4 : la Riposte ne frappe qu\'une fois par tour', () => {
  const out = play(passBy('riposte', { second: true }));
  assert.equal(out.fights.length, 1);
  assert.deepEqual(at(out.a[1]), [5, 4]);
});

test('cas 4 : si A arrive au contact sur sa case d\'attaque, c\'est elle qui attaque', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 3, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'riposte', facing: 3 });
    s.order(s.a[0], attack(s.b[0]));
    s.first = [s.a[0]];
    return s;
  });
  assert.deepEqual(out.fights.map(f => [f.kind, ...duo(f)]), [['melee', out.a[0].id, out.b[0].id]]);
});

test('cas 4 : contourner une Riposte pour la prendre de dos se fait arrêter au premier contact', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 4, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'riposte', facing: 3 });
    s.a[0].speedRemaining = 6;
    s.order(s.a[0], attack(s.b[0], { path: [[5, 4], [6, 3], [7, 3]] }));
    s.first = [s.a[0]];
    return s;
  });
  assert.deepEqual([out.fights[0].kind, ...duo(out.fights[0])], ['riposte', out.b[0].id, out.a[0].id]);
  assert.deepEqual(at(out.a[0]), [5, 4]);
});

// ---- cas 5 : F cachée dans la forêt (7,2) ----
const hidden = (stance, stF = 'combat', o = {}) => () => {
  const s = field();
  put(s.room, s.a[0], 4, 2, { stance }); put(s.room, s.b[0], 7, 2, { stance: stF, facing: 0 });
  s.a[0].speedRemaining = 8;
  assert.equal(s.room.canSee('p0', s.b[0]), false, 'F est cachée');
  s.order(s.a[0], move([[5, 2], [6, 2], [7, 2], [8, 2]]));
  s.first = [s.a[0]];
  return s;
};

test('cas 5 : ennemi caché sur la route : révélé, puis cas 3 selon la posture', () => {
  for (const stance of ['marche', 'riposte', 'defense_combat', 'defense_distance', 'repos']) {
    const out = play(hidden(stance));
    assert.deepEqual(at(out.a[0]), [6, 2], stance);
    assert.equal(out.fights.length, 0);
  }
  assert.deepEqual(at(play(hidden('combat')).a[0]), [8, 2]);
  const ch = play(hidden('charge'));
  assert.equal(ch.of('breakthrough')[0].ok, true);
  assert.deepEqual(at(ch.a[0]), [8, 2]);
});

test('cas 5 : ennemi caché en Riposte : arrêt au premier contact et attaque', () => {
  const out = play(hidden('combat', 'riposte'));
  assert.deepEqual(at(out.a[0]), [6, 2]);
  assert.equal(out.fights[0].kind, 'riposte');
});

// ---- cas 6 ----
test('cas 6 : deux unités qui s\'attaquent : deux combats, B prend sa posture prévue et se tourne vers A', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 3, 4, { stance: 'combat' }); put(s.room, s.b[0], 5, 4, { stance: 'marche', facing: 0 });
    s.order(s.a[0], attack(s.b[0]));
    s.order(s.b[0], attack(s.a[0], { path: [[5, 5], [4, 5]], stanceSteps: [{ at: 1, stance: 'combat' }] }));
    s.first = [s.a[0], s.b[0]];
    return s;
  });
  assert.deepEqual(out.fights.map(duo), [[out.a[0].id, out.b[0].id], [out.b[0].id, out.a[0].id]]);
  assert.deepEqual([at(out.b[0]), out.b[0].stance, out.b[0].facing], [[5, 4], 'combat', 3]);
  assert.deepEqual(cost(out, out.b[0]), [['stance', -10]]);
});

// ---- cas 7 ----
const pincer = (first) => () => {
  const s = field({ p0: 2 });
  put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, s.a[1], 7, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'combat', facing: 3 });
  s.order(s.a[0], attack(s.b[0])); s.order(s.a[1], attack(s.b[0]));
  s.first = first(s);
  return s;
};

test('cas 7 : B ne se défend pas contre C, se tourne vers elle à son tour, et libère A', () => {
  const out = play(pincer((s) => [s.a[0], s.a[1], s.b[0]]));
  assert.deepEqual(out.fights.map(f => f.log.defenseChoice), ['counter', 'rien']);
  assert.equal(out.fights[1].log.breakdown.angleName, 'dos', 'C profite du dos de B');
  assert.equal(out.b[0].facing, 0);
  assert.deepEqual([out.a[0].engagedWith, out.a[1].engagedWith, out.b[0].engagedWith], [[], [out.b[0].id], [out.a[1].id]]);
  assert.equal(out.a[0].speedRemaining, 4, 'A sans malus');
  assert.deepEqual(cost(out, out.b[0]), []);
});

test('cas 7 : si B a déjà joué, elle ne se tourne pas ce tour', () => {
  const out = play(pincer((s) => [s.b[0], s.a[0], s.a[1]]));
  assert.equal(out.b[0].facing, 3);
  assert.equal(out.b[0].engagedWith.length, 2);
});

// ---- cas 8 et 9 ----
const archer = (stance, path, o = {}) => () => {
  const s = field();
  put(s.room, Object.assign(s.a[0], { range: 3 }), 3, 4, { stance, visionRange: 12 }); put(s.room, s.b[0], 6, 4, { stance: 'marche', speed: 9 });
  s.a[0].speedRemaining = o.speed || 4; s.b[0].speedRemaining = 9;
  s.order(s.a[0], attack(s.b[0])); s.order(s.b[0], move(path));
  s.first = [s.b[0], s.a[0]];
  return s;
};

test('cas 8 : cible déplacée mais à portée : l\'archer tire sans bouger', () => {
  for (const stance of ['combat', 'marche', 'defense_distance', 'repos']) {
    const out = play(archer(stance, [[5, 5]]));
    assert.deepEqual([out.fights.length, out.fights[0].kind, ...at(out.a[0])], [1, 'ranged', 3, 4], stance);
  }
});

test('cas 8 : hors de portée : en Combat il se rapproche puis tire, en Éparse il reste', () => {
  const out = play(archer('combat', line(4, 7, 8)));
  assert.equal(out.fights[0].kind, 'ranged');
  assert.deepEqual(at(out.a[0]), [5, 4]);
  const still = play(archer('defense_distance', line(4, 7, 8)));
  assert.deepEqual([still.fights.length, ...at(still.a[0])], [0, 3, 4]);
});

test('cas 9 : on tire normalement sur une unité engagée au corps à corps', () => {
  const out = play(() => {
    const s = field({ p0: 2 });
    put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, Object.assign(s.a[1], { range: 3 }), 6, 7, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'combat' });
    s.order(s.a[0], attack(s.b[0])); s.order(s.a[1], attack(s.b[0]));
    s.first = [s.a[0], s.a[1]];
    return s;
  });
  assert.deepEqual(out.fights.map(f => f.kind), ['melee', 'ranged']);
  assert.deepEqual(out.a[1].engagedWith || [], []);
});

// ---- cas 11 ----
test('cas 11 : +1 de puissance par case parcourue, plafonné à 5, seulement en Charge', () => {
  const run = (stance, n) => play(() => {
    const s = field();
    put(s.room, s.a[0], 1, 4, { stance, visionRange: 12 }); put(s.room, s.b[0], 2 + n, 4, { stance: 'combat', facing: 3 });
    s.a[0].speedRemaining = 9;
    s.order(s.a[0], attack(s.b[0]));
    s.first = [s.a[0]];
    return s;
  }).fights[0];
  for (const [n, bonus] of [[0, 0], [1, 1], [3, 3], [5, 5], [7, 5]]) assert.equal(run('charge', n).log.breakdown.extraPower, bonus, `${n} cases`);
  assert.equal(run('charge', 3).kind, 'charge');
  assert.equal(run('combat', 3).log.breakdown.extraPower, 0);
});

test('cas 11 : l\'élan repart de zéro après une percée', () => {
  const out = play(wall('charge', { attackB: true }));
  assert.deepEqual(out.fights.map(f => f.log.breakdown.extraPower), [1, 3]);
});

test('cas 11 : en Charge sans avoir changé de case, retour en Combat sans perdre de moral', () => {
  const out = play(() => {
    const s = field({ p0: 2 });
    put(s.room, s.a[0], 3, 4, { stance: 'charge' }); put(s.room, s.a[1], 3, 6, { stance: 'charge' });
    s.order(s.a[1], move([[4, 6]]));
    s.first = [];
    return s;
  });
  assert.deepEqual([out.a[0].stance, out.a[1].stance], ['combat', 'charge']);
  assert.deepEqual(cost(out, out.a[0]), []);
});

// ---- cas 12 et 13 ----
const locked = (target) => () => {
  const s = field({ p1: 2 });
  put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4, { stance: 'combat' }); put(s.room, s.b[1], 4, 4, { stance: 'combat' });
  const { engage } = require('../game/rules/engagement');
  engage(s.a[0], s.b[0]);
  s.order(s.a[0], attack(s.b[target]));
  s.first = [s.a[0]];
  return s;
};

test('cas 12 : attaquer une autre unité que celle qui la bloque coûte 20 de moral', () => {
  const out = play(locked(1));
  assert.deepEqual(cost(out, out.a[0]), [['disengage', -20]]);
  assert.deepEqual([out.a[0].engagedWith, out.b[0].engagedWith], [[out.b[1].id], []]);
  assert.equal(out.a[0].facing, 3);
});

test('cas 13 : attaquer à nouveau la même unité ne coûte rien', () => {
  const out = play(locked(0));
  assert.deepEqual(cost(out, out.a[0]), []);
  assert.deepEqual(duo(out.fights[0]), [out.a[0].id, out.b[0].id]);
});

test('quitter le contact coûte 20 de moral une seule fois', () => {
  const out = play(() => {
    const s = field({ p1: 2 });
    put(s.room, s.a[0], 5, 4, { stance: 'combat' }); put(s.room, s.b[0], 6, 4); put(s.room, s.b[1], 6, 3);
    const { engage } = require('../game/rules/engagement');
    engage(s.a[0], s.b[0]); engage(s.a[0], s.b[1]);
    s.order(s.a[0], move([[4, 4], [3, 4]]));
    s.first = [s.a[0]];
    return s;
  });
  assert.deepEqual(cost(out, out.a[0]), [['disengage', -20]]);
  assert.deepEqual(at(out.a[0]), [3, 4]);
});

// ---- robustesse ----
test('unité encerclée en Combat : elle reste sur place', () => {
  const out = play(() => {
    const s = field({ p1: 7 });
    put(s.room, s.a[0], 5, 4, { stance: 'combat', visionRange: 12 });
    [[6, 4], [6, 3], [5, 3], [4, 4], [4, 5], [5, 5]].forEach(([q, r], i) => put(s.room, s.b[i], q, r, { stance: 'combat' }));
    put(s.room, s.b[6], 9, 4);
    s.order(s.a[0], attack(s.b[6]));
    s.first = [s.a[0]];
    return s;
  });
  assert.deepEqual([at(out.a[0]), out.fights.length], [[5, 4], 0]);
});

test('marche sur plusieurs tours arrêtée par une Riposte : elle s\'annule', () => {
  const out = play(() => {
    const s = field();
    put(s.room, s.a[0], 1, 4, { stance: 'marche' }); put(s.room, s.b[0], 4, 3, { stance: 'riposte' });
    s.a[0].speedRemaining = 4;
    s.order(s.a[0], move(line(4, 2, 11), { march: true }));
    s.first = [s.a[0]];
    return s;
  });
  assert.equal(out.fights[0].kind, 'riposte');
  assert.equal(out.a[0].march || null, null);
});
