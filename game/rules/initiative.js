// Initiative of a turn (docs/refonte-tour.md): Strategy of the unit's general - distance to him + d20, highest first.
// Without a living general, the die alone.
const { hexDistance } = require('../HexUtils');

function rollInitiative(room) {
  const rolls = [];
  for (const p of room.players) {
    const g = p.units.find(u => u.isGeneral && u.q !== null);
    for (const u of p.units) {
      if (u.q === null) continue;
      const dist = g ? hexDistance(g.q, g.r, u.q, u.r) : null;
      const base = g ? g.strategy - dist : null;
      const d20 = Math.floor(room._random() * 20) + 1;
      rolls.push({ u, luck: room._random(), roll: { unitId: u.id, base, dist, d20, score: (base || 0) + d20 } });
    }
  }
  const near = (x) => (x.roll.dist === null ? Infinity : x.roll.dist);
  const cmp = (a, b) => (a === b ? 0 : a - b);
  rolls.sort((x, y) => y.roll.score - x.roll.score
    || cmp(near(x), near(y))
    || y.roll.d20 - x.roll.d20
    || (y.u.morale || 0) - (x.u.morale || 0)
    || y.u.vitality - x.u.vitality
    || y.luck - x.luck);
  return rolls.map(x => x.roll);
}

module.exports = { rollInitiative };
