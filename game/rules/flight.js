// Routed units: score of their hex (rally) and way out (docs/refonte-tour.md, case 10)
const { hexDistance } = require('../HexUtils');
const rules = require('./index');
const { reach, sight } = require('./pathing');

const others = (room, u) => room.players.flatMap(p => p.units).filter(x => x !== u && x.q !== null);
const friend = (room, u, x) => x.playerId === u.playerId || room.areAllies(u.playerId, x.playerId);

// +10 per allied unit next to it, +9 at 2 hexes ... +1 at 10; the same amounts taken off for the enemies
function rallyScore(room, u) {
  const { radius } = rules.RULES.turn.flight;
  let score = 0;
  for (const x of others(room, u)) {
    const pts = Math.max(0, radius + 1 - Math.max(1, hexDistance(u.q, u.r, x.q, x.r)));
    score += friend(room, u, x) ? pts : -pts;
  }
  return score;
}

// To the reachable hex the farthest from every enemy in sight; [] when it cannot do better than where it stands
function fleePath(room, u, budget, opts = {}) {
  const sees = sight(room, u, opts);
  const enemies = others(room, u).filter(x => !friend(room, u, x) && sees(x));
  if (!enemies.length) return [];
  const R = reach(room, u, budget, { sees });
  let best = null;
  for (const [k, cost] of R.dist) {
    if (!R.canStand(k)) continue;
    const [q, r] = rules.stepOf(k);
    const ds = enemies.map(e => hexDistance(q, r, e.q, e.r));
    const cand = { k, near: Math.min(...ds), sum: ds.reduce((s, d) => s + d, 0), cost };
    if (!best || cand.near > best.near || (cand.near === best.near && (cand.sum > best.sum || (cand.sum === best.sum && (cost < best.cost || (cost === best.cost && k < best.k)))))) best = cand;
  }
  return best ? R.pathTo(best.k) || [] : [];
}

module.exports = { rallyScore, fleePath };
