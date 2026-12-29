const test = require('node:test');
const assert = require('node:assert/strict');
const { simRoom, put, units } = require('./simHelpers');

// d20: every die shows this value
const die = (room, n) => { room._rng = () => (n - 0.5) / 20; };
const seeded = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function duelists() {
  const room = simRoom();
  const A = units(room, 'p0'), B = units(room, 'p1');
  put(room, A.troops[0], 5, 4, { stance: 'combat', facing: 0 });
  put(room, B.troops[0], 6, 4, { stance: 'combat', facing: 3 });
  put(room, A.general, 0, 8); put(room, B.general, 13, 0);
  const apply = (a, t, isCac, defends, res) => room._applyCombat(a, t, isCac, defends, res, room.getPlayer(a.playerId), room.getPlayer(t.playerId));
  return { room, ga: A.general, gb: B.general, a: A.troops[0], b: B.troops[0], apply };
}
const go = (u) => Math.max(1, Math.floor(u.vitality / 5));

test('général contre troupe : Force × (Force + d20) / 2, réduit par l\'armure × Go ; moral = Charisme × (Charisme + d20) / 2', () => {
  const { room, ga, b } = duelists();
  put(room, ga, 6, 5); b.facing = 5; put(room, b, 6, 4, { facing: 5 });
  die(room, 12);
  const r = room._resolveCombat(ga, b, true, false);
  const angle = r.breakdown.modAngle || 0;
  assert.equal(r.dmgReceived, Math.round(13 * (13 + 12) / 2 * 100 / (100 + (b.armor - angle) * go(b))));
  assert.equal(r.moralDmg, Math.round(14 * (14 + 12) / 2));
});

test('un général se défend avec les mêmes formules', () => {
  const { room, gb, a } = duelists();
  put(room, gb, 6, 3); put(room, a, 6, 4);
  die(room, 7);
  const r = room._resolveCombat(a, gb, true, true);
  assert.equal(r.counterDmgReceived, Math.round(15 * (15 + 7) / 2 * 100 / (100 + a.armor * go(a))));
  assert.equal(r.counterMoralDmg, Math.round(14 * (14 + 7) / 2));
});

test('troupe contre général : armure × 20, qu\'il soit blessé ou non', () => {
  const { room, gb, a } = duelists();
  put(room, gb, 6, 3); put(room, a, 6, 4);
  die(room, 1);
  const full = room._resolveCombat(a, gb, true, false);
  assert.equal(full.dmgReceived, Math.round(go(a) * a.power * 100 / (100 + 14 * 20)));
  gb.vitality = 1;
  assert.equal(room._resolveCombat(a, gb, true, false).dmgReceived, full.dmgReceived);
});

test('usure : la troupe attaquée perd 1 d\'armure, l\'attaquant 1 s\'il reçoit des dégâts, un général jamais', () => {
  const { room, ga, gb, a, b, apply } = duelists();
  die(room, 1);
  const [aArm, bArm] = [a.armor, b.armor];
  apply(a, b, true, false, room._resolveCombat(a, b, true, false));
  assert.deepEqual([a.armor, b.armor], [aArm, bArm - 1]);
  apply(a, b, true, true, room._resolveCombat(a, b, true, true));
  assert.deepEqual([a.armor, b.armor], [aArm - 1, bArm - 2]);
  put(room, gb, 5, 5);
  apply(a, gb, true, true, room._resolveCombat(a, gb, true, true));
  assert.equal(gb.armor, 14);
  if (b.vitality > 0) {
    put(room, ga, 6, 5);
    apply(ga, b, true, true, room._resolveCombat(ga, b, true, true));
    assert.equal(ga.armor, 13);
  }
});

test('sans test de défense, ou visé par un tir : rien n\'est rendu et les dégâts ne sont pas divisés', () => {
  const { room, a, b } = duelists();
  die(room, 1);
  const none = room._resolveCombat(a, b, true, false), full = room._resolveCombat(a, b, true, true);
  assert.deepEqual([none.counterDmgReceived, none.counterMoralDmg, none.breakdown.defReussite], [0, 0, null]);
  assert.ok(full.counterDmgReceived > 0);
  assert.equal(full.dmgReceived, none.dmgReceived);
  const shot = room._resolveCombat(a, b, false, true);
  assert.deepEqual([shot.counterDmgReceived, shot.counterMoralDmg, shot.breakdown.defReussite], [0, 0, null]);
  assert.equal(shot.dmgReceived, room._resolveCombat(a, b, false, false).dmgReceived);
});

test('moral sous zéro : l\'unité fuit en gardant sa posture', () => {
  const { room, a, b, apply } = duelists();
  b.stance = 'defense_combat'; b.morale = 3;
  const r = room._resolveCombat(a, b, true, false);
  r.dmgReceived = 0; r.moralDmg = 4;
  apply(a, b, true, false, r);
  assert.equal(b.isFleeing, true);
  assert.equal(b.stance, 'defense_combat');
});

test('duel : à mort, coups alternés en commençant par l\'attaquant', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const { room, ga, gb } = duelists();
    put(room, ga, 5, 5); put(room, gb, 6, 5);
    room._rng = seeded(seed);
    const log = room._resolveDuel(ga, gb, room.getPlayer('p0'), room.getPlayer('p1')).combatLog;
    const d = log.duel;
    const [win, lose] = d.winnerId === ga.id ? [ga, gb] : [gb, ga];
    assert.equal(d.loserId, lose.id);
    assert.equal(lose.vitality, 0);
    assert.ok(win.vitality > 0);
    d.rounds.forEach((r, i) => assert.equal(r.attacker, i % 2 ? gb.id : ga.id));
    assert.equal(d.rounds[0].dmg, Math.round(13 * (13 + d.rounds[0].d20) / 2 * 100 / (100 + 14 * 20)));
    assert.equal(log.generalKilled, true);
  }
});

test('aperçu : la troupe visée au contact se défend quelle que soit sa posture, jamais contre un tir', () => {
  const { room, a, b } = duelists();
  for (const stance of ['repos', 'marche', 'riposte', 'combat']) {
    b.stance = stance;
    const p = room.previewAttack('p0', a.id, b.id);
    assert.equal(p.choice, 'counter', stance);
    assert.ok(p.counter.max > 0, stance);
  }
});
