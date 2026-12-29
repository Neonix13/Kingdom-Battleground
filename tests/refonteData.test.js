const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTable } = require('../data/balance/schema');
const balance = require('../data/balance');
const { RULES } = require('../game/rules');
const { simRoom, units } = require('./simHelpers');

const GENERALS = {
  mou_bu: [670, 14, 15, 11, 14], gai_mou: [670, 14, 15, 10, 15], shi_ba_shou: [670, 15, 14, 13, 13], ren_pa: [620, 13, 14, 12, 14],
  ou_ki: [550, 13, 13, 13, 14], ou_sen: [550, 12, 12, 15, 13], ri_boku: [440, 11, 12, 16, 12], kei_sha: [440, 12, 12, 15, 13],
  kan_ki: [440, 11, 11, 15, 14], go_kei: [290, 12, 11, 15, 14], go_hou_mei: [120, 10, 10, 17, 13],
};

test('posture Riposte : mêmes chiffres et mêmes angles que Combat', () => {
  const { riposte, combat } = balance.table('stances');
  assert.ok(riposte, 'la posture existe');
  const mods = ({ id, name, icon, ...m }) => m;
  assert.deepEqual(mods(riposte), mods(combat));
  assert.deepEqual(RULES.combat.angleMods.riposte, RULES.combat.angleMods.combat);
  assert.deepEqual(validateTable('stances', balance.table('stances')), []);
});

test('généraux : cinq stats, aux valeurs du document de refonte', () => {
  const list = balance.table('generals');
  assert.deepEqual(validateTable('generals', list), []);
  assert.deepEqual(Object.fromEntries(list.map(g => [g.id, [g.vitality, g.armor, g.force, g.strategy, g.charisma]])), GENERALS);
  for (const g of list) {
    assert.equal(g.maxVitality, g.vitality, g.id);
    assert.ok(!('power' in g) && !('intimidation' in g), g.id);
  }
});

test('un général en jeu n\'a ni Puissance ni Intimidation', () => {
  const g = units(simRoom(), 'p0').general;
  assert.equal(g.vitality, 550);
  assert.ok(!('power' in g) && !('intimidation' in g));
});
