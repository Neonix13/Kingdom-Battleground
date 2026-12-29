const test = require('node:test');
const assert = require('node:assert/strict');
const GameRoom = require('../game/GameRoom');
const bots = require('../game/bots');
const sim = require('../game/turns/simultaneous');
const { planOrders } = require('../game/bots/simultaneous');
const { getProfile } = require('../game/bots/profiles');
const { RULES } = require('../game/rules');
const { createProtocol } = require('../game/protocol');
const { createMemoryStore } = require('../server/memoryStore');
const { engage } = require('../game/rules/engagement');
const { field, put } = require('./turnHelpers');

// Moral an order spends for sure: stance changes, plus breaking off from the enemy the unit is locked with
function moraleCost(room, u, o) {
  let cost = 0, stance = u.stance;
  for (const s of [...(o.stance && !o.stanceAt ? [o.stance] : []), ...(o.stanceSteps || []).map(x => x.stance)]) {
    if (s !== stance && s !== 'repos') cost += RULES.turn.stanceMorale;
    stance = s;
  }
  const held = u.engagedWith || [];
  if (held.length && (o.type === 'move' || (o.type === 'attack' && !held.includes(o.targetId)))) cost += RULES.turn.disengageMorale;
  return { cost, stance };
}

test('IA : 10 parties simultanées sans erreur, sans ordre refusé ni dépense de moral suicidaire', { timeout: 90000 }, async () => {
  const pairs = [['recrue', 'veteran'], ['veteran', 'stratege'], ['stratege', 'recrue'], ['stratege', 'stratege'], ['veteran', 'veteran']];
  let orders = 0, attacks = 0;
  const { setOrders } = sim;
  sim.setOrders = (room, playerId, sent, ...rest) => {
    for (const [id, o] of Object.entries(sent || {})) {
      const u = room.findUnit(id);
      orders++;
      if (u.isGeneral) continue;
      const { cost, stance } = moraleCost(room, u, o);
      assert.ok(!cost || u.morale - cost >= 0, `${u.typeId} : moral ${u.morale}, coût ${cost} (${JSON.stringify(o)})`);
      if (o.type === 'attack') { attacks++; assert.ok(!RULES.turn.noAttackStances.includes(stance), `attaque en ${stance}`); }
    }
    const res = setOrders(room, playerId, sent, ...rest);
    assert.ok(!res.error, res.error);
    return res;
  };
  try {
    for (let g = 0; g < 10; g++) {
      const errors = [];
      const store = createMemoryStore({});
      let t = 1e6;
      const protocol = createProtocol({ store, transport: { send: async () => true }, now: () => t, config: { botPace: 0 }, log: { error: (...a) => errors.push(a.join(' ')), warn() {}, log() {} } });
      const room = new GameRoom(`REF${g}`, null, { mapId: 'default', record: false });
      const [a, b] = pairs[g % pairs.length];
      assert.ok(bots.addBot(room, { id: 'b_one', difficulty: a }).ok);
      assert.ok(bots.addBot(room, { id: 'b_two', difficulty: b }).ok);
      room.hostId = 'b_one'; room.mode = 'simultaneous';
      room.setSettings({ maxTurns: 12 });
      room.budget = 5000;
      room.startGame();
      await store.create(room);
      let r = room;
      room.spectators.push({ id: 'w', name: 'W', connected: true });
      for (let i = 0; i < 200 && r && r.phase !== 'ended'; i++) { t += 60000; await protocol.tick(room.roomCode); r = await store.get(room.roomCode); }
      assert.equal(r.phase, 'ended', `partie ${g} (tour ${r.turn})`);
      assert.equal(protocol.bots.stats.failures, 0, JSON.stringify(protocol.bots.stats.errors));
      assert.deepEqual(errors, []);
    }
  } finally { sim.setOrders = setOrders; }
  assert.ok(orders > 200 && attacks > 30, `${orders} ordres, ${attacks} attaques`);
});

const plan = (s, level = 'stratege') => planOrders(s.room, 'p0', { ...getProfile(level), mistake: 0, stance: 1 });

test('IA : en Défense au combat, elle change de posture pour attaquer, ou n\'attaque pas si le moral ne suit pas', () => {
  for (const [morale, attacks] of [[60, true], [9, false]]) {
    const s = field();
    put(s.room, s.a[0], 5, 4, { stance: 'defense_combat', morale, power: 30, vitality: 100 });
    put(s.room, s.b[0], 6, 4, { vitality: 20, maxVitality: 100 });
    const o = plan(s)[s.a[0].id];
    assert.equal(!!o && o.type === 'attack', attacks, `moral ${morale} : ${JSON.stringify(o)}`);
    if (attacks) assert.ok(['combat', 'charge'].includes(o.stance));
  }
});

test('IA : bloquée par une unité, elle ne va pas en attaquer une autre quand son moral ne paie pas le désengagement', () => {
  const s = field({ p1: 2 });
  put(s.room, s.a[0], 5, 4, { stance: 'combat', morale: 15, power: 30, vitality: 100 });
  put(s.room, s.b[0], 6, 4, { vitality: 100 }); put(s.room, s.b[1], 4, 4, { vitality: 5 });
  engage(s.a[0], s.b[0]);
  const o = plan(s)[s.a[0].id];
  assert.ok(!o || o.type !== 'attack' || o.targetId === s.b[0].id, JSON.stringify(o));
});

test('IA : un tireur hors de portée avance et tire dans le même tour', () => {
  const s = field({ types: { p0: 'archer' } });
  put(s.room, Object.assign(s.a[0], { range: 3, visionRange: 12 }), 2, 4, { stance: 'combat' }); put(s.room, s.b[0], 7, 4, { vitality: 50 });
  const o = plan(s)[s.a[0].id];
  assert.equal(o && o.type, 'attack', JSON.stringify(o));
  assert.ok(o.path && o.path.length);
});

test('IA : son itinéraire d\'attaque peut longer un autre ennemi, sauf s\'il est en Riposte', () => {
  const { contactReach } = require('../game/bots/tactics');
  const { buildWorld } = require('../game/bots/world');
  const reach = (stance) => {
    const s = field();
    put(s.room, s.a[0], 3, 4); put(s.room, s.b[0], 5, 3, { stance });
    return contactReach(buildWorld(s.room, 'p0'), s.a[0], 4).contacts.map(c => c.key);
  };
  assert.ok(reach('combat').includes('6,3'), 'contourne au contact');
  assert.ok(reach('riposte').includes('4,4'));
  assert.ok(!reach('riposte').includes('6,3'));
});
