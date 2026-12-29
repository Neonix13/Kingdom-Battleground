// Routes of one unit during the resolution: allies are crossed (never stopped on), enemies its player sees are avoided
const { hexDistance, hexFacing, segmentEdgeKey } = require('../HexUtils');
const rules = require('./index');

function sight(room, u, opts) {
  if (opts && opts.sees) return opts.sees;
  const vis = room.getVisibleHexes(u.playerId);
  return (e) => room.canSee(u.playerId, e, e.q, e.r, vis);
}

// opts.sees(enemy): known to the unit's player; opts.through: may also run through the enemies (charge)
function reach(room, u, budget, opts = {}) {
  const sees = sight(room, u, opts);
  const other = (k) => { const occ = room.occupantAt(k); return occ && occ !== u ? occ : null; };
  const ally = (occ) => room.areAllies(occ.playerId, u.playerId) || occ.playerId === u.playerId;
  const blocked = (k) => { const occ = other(k); return !!occ && (ally(occ) || sees(occ)); };
  const { dist, prev } = rules.reachable(room.moveTable(), {
    start: { q: u.q, r: u.r, level: u.level }, maxCost: budget, minStep: rules.hasFullSpeed(u), mounted: rules.isMounted(u),
    hexAt: (k) => room.hexMap[k] || null, blocked,
    transit: (k) => { const occ = other(k); return !!occ && (ally(occ) || !!opts.through); },
    segAt: (a, b, c, d) => room.segmentData[segmentEdgeKey(a, b, c, d)] || null, ...room.reachOpts(),
  });
  const start = room.nodeOf(u);
  return { dist, prev, start, canStand: (k) => k === start || !blocked(k), pathTo: (k) => rules.pathFromPrev(prev, start, k) };
}

const heightAt = (room) => (k) => room.heightData[k] || 0;

// Closest hex the unit can strike its target from
function nearestStrike(room, u, target, budget, opts) {
  const R = reach(room, u, budget, opts);
  const best = rules.bestAttackHex(R, { start: u, target, range: u.range, canStand: R.canStand, gates: room.gates, heightAt: heightAt(room) });
  return best ? { path: best.path } : null;
}

// Best hex to strike a target in melee: its back, its flank, the height, the terrain, then the closest
function bestStrikeHex(room, u, target, budget, opts) {
  if ((u.range || 1) > 1) return nearestStrike(room, u, target, budget, opts);
  const R = reach(room, u, budget, opts);
  let best = null;
  for (const [k, cost] of R.dist) {
    if (!R.canStand(k)) continue;
    const [q, r, level] = rules.stepOf(k);
    const from = { ...u, q, r, level: level || 0 };
    if (room.combatKind(from, target) !== 'melee') continue;
    const off = (hexFacing(target.q, target.r, q, r) - (target.facing || 0) + 6) % 6;
    const te = level ? {} : room._getTerrainMods(q, r);
    const ground = ['attack_cac', 'puissance_cac', 'intimidation_cac', 'defense_cac', 'armure'].reduce((s, x) => s + (te[x] || 0), 0);
    const rank = [target.isGeneral ? 0 : off === 3 ? 2 : off === 2 || off === 4 ? 1 : 0, room.unitHeight(from), ground, -cost];
    const d = best ? rank.map((v, i) => v - best.rank[i]).find(v => v !== 0) || (k < best.k ? 1 : -1) : 1;
    if (d > 0) best = { k, rank };
  }
  return best ? { path: R.pathTo(best.k) } : null;
}

// As close as possible to (q, r); [] when the unit cannot get any closer
function approach(room, u, q, r, budget, opts) {
  const R = reach(room, u, budget, opts);
  let best = { k: R.start, d: hexDistance(u.q, u.r, q, r), cost: 0 };
  for (const [k, cost] of R.dist) {
    if (!R.canStand(k)) continue;
    const [kq, kr] = rules.stepOf(k);
    const d = hexDistance(kq, kr, q, r);
    if (d < best.d || (d === best.d && best.k !== R.start && (cost < best.cost || (cost === best.cost && k < best.k)))) best = { k, d, cost };
  }
  return R.pathTo(best.k) || [];
}

// Way to dest ([q, r] or [q, r, 1]) around the enemies, null when there is none within the budget
function detour(room, u, dest, budget, opts) {
  const R = reach(room, u, budget, opts);
  const k = rules.stepKey(dest);
  return R.dist.has(k) && R.canStand(k) ? R.pathTo(k) : null;
}

module.exports = { reach, nearestStrike, bestStrikeHex, approach, detour, sight };
