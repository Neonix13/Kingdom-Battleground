// Bots in the simultaneous mode (game/turns/simultaneous.js, docs/refonte-tour.md): each planning phase a bot
// sends its whole order set (set_orders, replace) then validates it (commit_orders).
// Planning: every melee unit lists the contact hexes it can reach this turn without being caught by a Riposte,
// with the expected exchange (angle of attack, run-up of a charge, the defender hitting back, morale spent); strikes are then assigned
// greedily so that units gang up on the same targets. Units that do not strike hold in a sensible stance facing the
// threat, broken units fall back, shooters keep behind the line, the general stays behind his troops.
// The tactical depth scales with profile.tactics (0..1).
const GENERALS = require('../data/generals');
const rules = require('../rules');

const { RULES } = rules;
const { hexDistance, hexKey, hexFacing } = require('../HexUtils');
const { buildWorld, inRange, centroid, loneGeneralGoal, unitValue } = require('./world');
const B = require('./battle');
const T = require('./tactics');
const Strat = require('./strategy');
const { rngFor, pick } = require('./rng');
const { distanceField } = require('./pathing');

const S = RULES.turn;
const parseKey = (k) => k.split(',').map(Number);

function pathTo(prev, u, q, r) {
  return rules.pathFromPrev(prev, hexKey(u.q, u.r), hexKey(q, r));
}

// Morale a stance change takes, and whether the unit can pay for it without breaking
const stanceCost = (u, stance) => (!stance || stance === u.stance || S.freeStances.includes(stance) ? 0 : S.stanceMorale);
const canPay = (u, cost) => !cost || u.morale - cost >= 0;
const isEngaged = (u) => !!(u.engagedWith && u.engagedWith.length); // even with an enemy it cannot see
// Attacking someone else than the units it is locked with, or walking away from them
const breakCost = (world, u, targetId) => (isEngaged(u) && !(targetId && u.engagedWith.includes(targetId)) ? S.disengageMorale : 0);

// Morale this order is sure to spend
function moraleCost(world, u, order) {
  if (u.isGeneral) return 0;
  const leaves = order.type === 'move' || (order.type === 'attack' && (u.range || 1) <= 1) || (order.path && order.path.length);
  return stanceCost(u, order.stance) + (leaves ? breakCost(world, u, order.type === 'attack' ? order.targetId : null) : 0);
}

const isLancer = (room, u) => { const ab = room.ability(u); return !!ab && ab.type === 'anti_cavalry'; };
const isMountedCat = (u) => u.category === 'Chevaux' || u.category === 'Chars';

// Best hex of reach from which a shooter has a target in range, away from enemy melee units, behind its own line
function firingSpot(world, profile, u, reach, targets) {
  let best = null;
  const tactics = profile.tactics || 0;
  for (const [k, cost] of reach) {
    const [q, r] = parseKey(k);
    if (world.enemies.some(e => !B.isRanged(e) && hexDistance(q, r, e.q, e.r) <= 1)) continue;
    const ts = targets.filter(t => inRange(world, u, q, r, t));
    if (!ts.length) continue;
    const threat = T.meleeThreat(world, q, r);
    const screened = world.mine.some(m => m !== u && !B.isRanged(m) && !m.isGeneral
      && ts.some(t => hexDistance(m.q, m.r, t.q, t.r) < hexDistance(q, r, t.q, t.r)));
    const s = Math.max(...ts.map(t => B.targetScore(world, profile, u, t, q, r))) - cost * 0.5
      - threat.n * 8 * profile.focus + (screened ? 6 * tactics : 0) + world.height(q, r) * tactics;
    if (!best || s > best.s) best = { q, r, s };
  }
  return best;
}

// Expected exchange when u strikes e from contact hex (q, r) after a run of `run` hexes, in its best stance.
// null when it cannot attack (no stance to attack in, or not enough morale)
function exchange(world, profile, u, e, q, r, run) {
  let best = null;
  const leave = breakCost(world, u, e.id);
  const valueRatio = unitValue(e) / Math.max(1, unitValue(u));
  for (const stance of new Set([u.stance, 'combat', 'charge'])) {
    if (S.noAttackStances.includes(stance)) continue;
    const morale = leave + stanceCost(u, stance);
    if (!canPay(u, morale)) continue;
    const from = { ...u, q, r, stance, facing: hexFacing(q, r, e.q, e.r) };
    const dealt = B.strike(world, from, e, q, r, stance === 'charge' ? { power: Math.min(S.charge.max, run * S.charge.perHex) } : null);
    const taken = B.strikeBack(world, from, e);
    const dealtFrac = Math.min(1.2, dealt.expected / Math.max(1, e.vitality));
    const takenFrac = Math.min(1.2, taken / Math.max(1, u.vitality));
    const risk = 40 * takenFrac * (0.4 + 0.6 * (profile.tactics || 0));
    let score = 40 * dealtFrac * Math.min(2, valueRatio) - risk - 40 * (profile.tactics || 0) * morale / Math.max(20, u.morale);
    score += profile.focus * ((dealt.kill ? 35 * dealt.pHit : 0) + (e.isGeneral ? 40 * dealtFrac : 0) + (1 - e.vitality / (e.maxVitality || 1)) * 20);
    if (!best || score > best.score) best = { score, dealt: dealt.expected, risk, stance };
  }
  return best;
}

// { [unitId]: order } for this turn
function planOrders(room, playerId, profile) {
  const world = buildWorld(room, playerId);
  if (!world.player || world.player.isEliminated) return {};
  const tactics = profile.tactics || 0;
  const objectives = Strat.assignments(world, profile);
  const ability = B.abilityStep(world, profile);
  const balance = T.globalBalance(world);
  const defensive = profile.holdIfWeaker && world.enemies.length > 0 && balance < 0.8;
  const cands = [];
  const decided = new Set();
  const troops = world.mine.filter(m => !m.isGeneral);
  const enemyC = T.enemyCentroid(world);

  // ---------- strikes (melee units), assigned greedily so that units gang up ----------
  const strikeOpts = [];
  const unitRng = new Map();
  for (const u of world.mine) {
    const rng = rngFor(room.roomCode, room.turn, 'sim', u.id);
    const roll = rng();
    unitRng.set(u.id, { rng, roll, blunder: roll < profile.mistake });
  }
  for (const u of troops) {
    if (u.isFleeing || B.isRanged(u) || profile.hold) continue;
    const { blunder, roll } = unitRng.get(u.id);
    if (blunder && roll < profile.mistake * 0.4) continue;
    const opts = [];
    const asg = objectives.get(u.id);
    // a unit that holds (or has nearly reached) its post / objective only strikes next to it; scouts and saboteurs avoid fights
    const tether = asg && ((asg.hold && hexDistance(u.q, u.r, asg.q, asg.r) <= 1) || asg.kind === 'scout' || asg.kind === 'sabotage') ? asg : null;
    // already in contact: strike without moving
    for (const e of world.enemies) {
      if (hexDistance(u.q, u.r, e.q, e.r) !== 1 || e.isFleeing && tactics < 0.5) continue;
      opts.push({ e, q: u.q, r: u.r, path: null, run: 0 });
    }
    if ((tactics > 0 || !opts.length) && !(tether && tether.kind !== 'objective' && tether.kind !== 'post')) {
      const { contacts } = T.contactReach(world, u, u.speedRemaining || 0);
      for (const c of contacts) {
        // units holding a post or an objective only strike next to it
        if (tether && hexDistance(c.q, c.r, tether.q, tether.r) > 1) continue;
        for (const e of c.adj) opts.push({ e, q: c.q, r: c.r, path: c.path, run: c.path.length });
      }
    }
    for (const o of opts) {
      const x = exchange(world, profile, u, o.e, o.q, o.r, o.run);
      if (!x) continue;
      // other enemies next to the contact hex hit back too
      const others = world.enemies.filter(f => f !== o.e && !f.isFleeing && !B.isRanged(f) && hexDistance(f.q, f.r, o.q, o.r) <= 1).length;
      const te = B.terrainScore(world, o.q, o.r);
      let s = x.score - others * 12 * (0.5 + tactics) + te * profile.terrain * 0.8 - (o.path ? o.path.length * 0.3 : 0);
      if (blunder) s += (unitRng.get(u.id).rng() - 0.5) * 60;
      strikeOpts.push({ u, ...o, x, s });
    }
  }
  // greedy assignment: best exchanges first; a target already struck gets a bonus (local superiority) until it is
  // expected to die, then later strikes on it lose their value
  const assigned = new Map(); // enemyId -> expected damage
  const usedHex = new Set();
  strikeOpts.sort((a, b) => b.s - a.s);
  const remaining = strikeOpts.slice();
  while (remaining.length) {
    let bi = -1, bs = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const o = remaining[i];
      if (decided.has(o.u.id) || usedHex.has(hexKey(o.q, o.r)) && o.path) continue;
      const already = assigned.get(o.e.id) || 0;
      let s = o.s;
      // its one defence of the turn has probably gone to the first striker
      if (already > 0) s += already >= o.e.vitality * 1.1 ? -45 : 18 * tactics + o.x.risk * 0.5;
      if (s > bs) { bs = s; bi = i; }
    }
    if (bi < 0) break;
    const o = remaining.splice(bi, 1)[0];
    const inContact = !o.path;
    const threshold = defensive ? (inContact ? -10 : 18) : (inContact ? -20 : 4 - 10 * tactics);
    if (bs < threshold) continue;
    decided.add(o.u.id);
    if (o.path) usedHex.add(hexKey(o.q, o.r));
    assigned.set(o.e.id, (assigned.get(o.e.id) || 0) + o.x.dealt);
    const order = { type: 'attack', targetId: o.e.id };
    if (o.path && o.path.length) order.path = o.path;
    if (o.x.stance !== o.u.stance) order.stance = o.x.stance;
    cands.push({ unitId: o.u.id, prio: 100 + bs, order });
  }

  for (const u of world.mine) {
    if (u.isFleeing || decided.has(u.id)) continue;
    const { rng, roll, blunder } = unitRng.get(u.id);
    if (blunder && roll < profile.mistake * 0.4) continue;
    const { dist: reach, prev } = B.reachFrom(world, u, true);

    // ---------- general ----------
    if (u.isGeneral) {
      const gd = GENERALS.find(g => g.id === u.generalId);
      const radius = Math.floor(((gd && gd.charisma) || 10) / 5);
      const near = world.mine.filter(m => !m.isGeneral && hexDistance(m.q, m.r, u.q, u.r) <= radius);
      const abilityOrder = ability ? { ability: ability.data.targetId ? { targetId: ability.data.targetId } : {} } : {};
      if (rng() < profile.motivate && (near.some(m => m.isFleeing) || near.filter(m => m.morale < m.maxMorale * 0.5).length >= 2)) {
        cands.push({ unitId: u.id, prio: 80, order: { type: 'motivate', ...abilityOrder } });
        continue;
      }
      const foes = world.enemies.filter(t => hexDistance(u.q, u.r, t.q, t.r) <= (u.speedRemaining || 0) + 1 && !t.isFleeing || inRange(world, u, u.q, u.r, t));
      const fair = foes.filter(t => (t.isGeneral
        ? blunder || profile.caution === 0 || u.force >= t.force - (profile.focus >= 1 ? 1 : 2)
        : profile.caution <= 1 || t.vitality < t.maxVitality * 0.35 || t.isFleeing || !troops.length
          || (tactics > 0 && u.vitality > u.maxVitality * 0.4 && T.meleeThreat(world, t.q, t.r).n <= 2)));
      if (fair.length && !profile.hold) {
        const t = fair.slice().sort((a, b) => B.targetScore(world, profile, u, b, u.q, u.r) - B.targetScore(world, profile, u, a, u.q, u.r))[0];
        cands.push({ unitId: u.id, prio: 95, order: { type: 'attack', targetId: t.id, ...abilityOrder } });
        continue;
      }
      const hunt = !profile.hold && loneGeneralGoal(world);
      if (hunt && reach.size) {
        const dest = B.approachDest(world, profile, u, reach, hunt, null);
        const path = dest && pathTo(prev, u, dest.q, dest.r);
        if (path && path.length) { cands.push({ unitId: u.id, prio: 70, order: { type: 'move', path, ...abilityOrder } }); continue; }
      }
      const c = centroid(troops);
      const keep = profile.caution + 1;
      // behind the troops: the army centre pushed away from the enemy, out of reach of enemy melee and shooters
      let anchor = c;
      if (c && enemyC && tactics > 0) {
        const dq = c.q - enemyC.q, dr = c.r - enemyC.r;
        const len = Math.max(1, hexDistance(c.q, c.r, enemyC.q, enemyC.r));
        anchor = { q: Math.round(c.q + dq / len * 2), r: Math.round(c.r + dr / len * 2) };
      }
      const exposed = (q, r) => world.enemies.some(e => hexDistance(e.q, e.r, q, r) < keep)
        || (tactics > 0 && T.rangedThreat(world, q, r) > 0);
      if (anchor && reach.size && (hexDistance(u.q, u.r, anchor.q, anchor.r) > 2 || exposed(u.q, u.r))) {
        let best = null, bs = -Infinity;
        for (const [k] of reach) {
          const [q, r] = parseKey(k);
          const d = world.enemies.length ? Math.min(...world.enemies.map(e => hexDistance(q, r, e.q, e.r))) : Infinity;
          const s = -hexDistance(q, r, anchor.q, anchor.r) * 1.5 - (d < keep ? (keep - d) * 6 : 0)
            - T.rangedThreat(world, q, r) * 8 * tactics - (T.meleeThreat(world, q, r).n * 3 + T.meleeThreat(world, q, r).cavalry * 6) * tactics;
          if (s > bs) { bs = s; best = { q, r }; }
        }
        const path = best && pathTo(prev, u, best.q, best.r);
        if (path && path.length) { cands.push({ unitId: u.id, prio: ability ? 75 : exposed(u.q, u.r) ? 72 : 15, order: { type: 'move', path, ...abilityOrder } }); continue; }
      }
      if (ability) cands.push({ unitId: u.id, prio: 75, order: { type: 'hold', ...abilityOrder } });
      continue;
    }

    // ---------- unit abilities ----------
    const asg = objectives.get(u.id);
    const sab = !blunder && Strat.sabotageTarget(world, u, asg);
    const sabAb = sab && room.ability(u);
    if (sab && sabAb && (u.speedRemaining || 0) >= sabAb.cost) {
      cands.push({ unitId: u.id, prio: 65, order: { type: 'hold', unitAbility: { kind: 'sabotage', q: sab.q, r: sab.r } } });
      continue;
    }
    const ua = blunder ? null : B.unitAbilityPlan(world, u, asg);
    if (ua) {
      const unitAbility = ua.kind === 'build' ? { kind: 'build', build: ua.build, q: ua.q, r: ua.r } : { kind: 'vanish' };
      cands.push({ unitId: u.id, prio: 60, order: { type: 'hold', unitAbility } });
      continue;
    }

    // ---------- broken units fall back ----------
    const broken = u.morale < u.maxMorale * 0.3 || u.vitality < u.maxVitality * 0.25;
    if (broken && tactics > 0 && world.enemies.some(e => hexDistance(e.q, e.r, u.q, u.r) <= 6) && reach.size) {
      const gen = world.mine.find(m => m.isGeneral);
      let best = null, bs = -Infinity;
      for (const [k] of reach) {
        const [q, r] = parseKey(k);
        const d = Math.min(...world.enemies.map(e => hexDistance(q, r, e.q, e.r)));
        const s = Math.min(d, 6) * 3 - (gen ? hexDistance(q, r, gen.q, gen.r) * 0.8 : 0) - T.meleeThreat(world, q, r).n * 4;
        if (s > bs) { bs = s; best = { q, r }; }
      }
      const path = best && pathTo(prev, u, best.q, best.r);
      if (path && path.length) { cands.push({ unitId: u.id, prio: 85, order: { type: 'move', path } }); continue; }
    }

    // ---------- shooters ----------
    const strikeReach = (u.speedRemaining || 0) + (u.range || 1);
    // shooters posted on a wall walk: get there, then shoot from it (or wait in ranged defence)
    if (B.isRanged(u) && asg && asg.kind === 'post') {
      if (u.q === asg.q && u.r === asg.r) {
        const ts = world.enemies.filter(t => inRange(world, u, u.q, u.r, t));
        if (ts.length) {
          const t = ts.slice().sort((a, b) => B.targetScore(world, profile, u, b, u.q, u.r) - B.targetScore(world, profile, u, a, u.q, u.r))[0];
          cands.push({ unitId: u.id, prio: 100 + B.targetScore(world, profile, u, t, u.q, u.r), order: { type: 'attack', targetId: t.id } });
        } else if (u.stance !== 'defense_distance') cands.push({ unitId: u.id, prio: 45, order: { type: 'hold', stance: 'defense_distance' } });
        continue;
      }
      const dest = reach.size ? B.approachDest(world, profile, u, reach, asg, null) : null;
      const path = dest && pathTo(prev, u, dest.q, dest.r);
      if (path && path.length) { cands.push({ unitId: u.id, prio: 70, order: { type: 'move', path } }); continue; }
    }
    if (B.isRanged(u)) {
      let targets = world.enemies.filter(t => hexDistance(u.q, u.r, t.q, t.r) <= strikeReach || inRange(world, u, u.q, u.r, t));
      const allowed = targets.length && (!profile.hold || targets.some(t => hexDistance(u.q, u.r, t.q, t.r) <= (profile.engageRadius || 0) + (u.range || 1)));
      const inContact = world.enemies.some(e => !B.isRanged(e) && hexDistance(e.q, e.r, u.q, u.r) === 1);
      // out of range, or caught in melee: walk to a firing position first
      if (allowed && (inContact && profile.retreatRanged || !targets.some(t => inRange(world, u, u.q, u.r, t))) && reach.size) {
        const spot = firingSpot(world, profile, u, reach, targets);
        const path = spot && pathTo(prev, u, spot.q, spot.r);
        if (path && path.length) {
          const there = targets.filter(t => inRange(world, u, spot.q, spot.r, t))
            .sort((a, b) => B.targetScore(world, profile, u, b, spot.q, spot.r) - B.targetScore(world, profile, u, a, spot.q, spot.r))[0];
          const order = { type: 'attack', targetId: there.id, path };
          if (!inContact) order.autoPath = true;
          if (S.noAttackStances.includes(u.stance)) order.stance = B.attackStance(u);
          cands.push({ unitId: u.id, prio: 90 + spot.s * 0.1, order });
          continue;
        }
      }
      targets = targets.filter(t => inRange(world, u, u.q, u.r, t));
      if (targets.length && allowed) {
        // volleys are coordinated with the strikes already planned: finish what the melee leaves standing, no arrows
        // wasted on a unit expected to fall anyway
        const volley = (t) => {
          const base = B.targetScore(world, profile, u, t, u.q, u.r);
          const already = assigned.get(t.id) || 0;
          if (!tactics || !already) return base;
          if (already >= t.vitality * 1.1) return base - 40 * tactics;
          const mine = B.strike(world, u, t, u.q, u.r).expected;
          return base + 12 * tactics + (already + mine >= t.vitality ? 25 * tactics : 0);
        };
        const t = blunder ? pick(rng, targets) : targets.slice().sort((a, b) => volley(b) - volley(a))[0];
        if (!blunder) assigned.set(t.id, (assigned.get(t.id) || 0) + B.strike(world, u, t, u.q, u.r).expected);
        const order = { type: 'attack', targetId: t.id };
        const st = B.attackStance(u);
        if (st && (S.noAttackStances.includes(u.stance) || (st !== u.stance && u.stance === 'repos' && rng() < profile.stance))) order.stance = st;
        cands.push({ unitId: u.id, prio: 100 + B.targetScore(world, profile, u, t, u.q, u.r), order });
        continue;
      }
      // nothing to shoot: wait for the enemy in ranged defence when it is coming
      const close = world.enemies.length && Math.min(...world.enemies.map(e => hexDistance(e.q, e.r, u.q, u.r))) <= 7;
      if (close && tactics > 0 && u.stance !== 'defense_distance' && world.enemies.some(B.isRanged) && rng() < profile.stance) {
        cands.push({ unitId: u.id, prio: 45, order: { type: 'hold', stance: 'defense_distance' } });
        continue;
      }
      if (close && tactics > 0) continue;
    }

    if (profile.hold) continue;

    // ---------- melee units without a strike: hold the line or advance with the army ----------
    const threat = T.meleeThreat(world, u.q, u.r);
    const objective = objectives.get(u.id);
    if (objective && objective.q === u.q && objective.r === u.r && objective.hold !== false && objective.kind !== 'scout' && objective.kind !== 'flank') {
      const hold = holdOrder(world, profile, u, rng, threat, objective.stance);
      if (hold) cands.push({ unitId: u.id, prio: 55, order: hold });
      continue;
    }
    // outnumbered and within their reach without a good strike: brace (stance + facing), unless an objective calls
    if (!objective && tactics > 0 && !B.isRanged(u) && threat.n > 0 && defensive) {
      const hold = holdOrder(world, profile, u, rng, threat);
      if (hold) cands.push({ unitId: u.id, prio: 58, order: hold });
      continue;
    }
    const goal = objective || (blunder ? world.enemyGuess : B.armyGoal(world));
    if (!goal) continue;
    const prio = objective ? (objective.kind === 'post' ? 66 : 60) : 20 + hexDistance(u.q, u.r, goal.q, goal.r) * 0.1;
    if (!reach.size) continue;
    // Advance: keep together (no unit far ahead of the army) and do not end next to enemy melee units in the open
    let limit = null;
    if (!objective && Number.isFinite(profile.cohesion) && troops.length > 1) {
      const field = distanceField(room, goal.q, goal.r, false);
      const vals = troops.map(m => field.get(hexKey(m.q, m.r))).filter(v => v != null);
      if (vals.length > 1) limit = vals.reduce((s, v) => s + v, 0) / vals.length - profile.cohesion;
    }
    let dest = B.approachDest(world, profile, u, reach, goal, limit);
    // whoever strikes first takes almost no loss: wait out of their reach until they come, but not forever
    if (dest && tactics > 0 && room.turn % 4 && !B.isRanged(u) && T.meleeThreat(world, dest.q, dest.r).n > 0) {
      const safe = new Map([...reach].filter(([k]) => { const [q, r] = parseKey(k); return !T.meleeThreat(world, q, r).n; }));
      dest = safe.size ? B.approachDest(world, profile, u, safe, goal, limit) : null;
    }
    if (dest && tactics > 0 && world.enemies.length && !objective) {
      // approaching the enemy: stop where its melee units cannot reach us with a run-up, in a fighting stance
      const t2 = T.meleeThreat(world, dest.q, dest.r);
      if (t2.n > 0 && (u.stance === 'marche' || u.stance === 'repos')) {
        const hold = holdOrder(world, profile, u, rng, threat.n ? threat : t2);
        if (hold) { cands.push({ unitId: u.id, prio: 50, order: hold }); continue; }
      }
    }
    const path = dest && pathTo(prev, u, dest.q, dest.r);
    if (path && path.length) {
      const order = { type: 'move', path };
      // enemies close: leave the march (or rest) stance on the way, it answers a charge badly
      const near = world.enemies.length && Math.min(...world.enemies.map(e => hexDistance(e.q, e.r, dest.q, dest.r))) <= 7;
      if (near && tactics > 0 && !B.isRanged(u) && (u.stance === 'marche' || u.stance === 'repos') && rng() < profile.stance) {
        order.stance = T.meleeThreat(world, dest.q, dest.r).cavalry > 0 && !isLancer(room, u) ? 'defense_combat' : 'combat';
      }
      cands.push({ unitId: u.id, prio, order });
    }
  }

  cands.sort((a, b) => b.prio - a.prio);
  const out = {};
  const check = room.turns.validateOrder;
  for (const c of cands) {
    let order = c.order;
    const u = room.findUnit(c.unitId);
    // never break its own morale: do without the stance, or without the order
    if (!canPay(u, moraleCost(world, u, order))) {
      const { stance, ...bare } = order;
      order = bare;
      if (!canPay(u, moraleCost(world, u, order))) continue;
      if (order.type === 'hold' && order.facing == null && !order.unitAbility) continue;
    }
    if (check) {
      const res = check(room, playerId, u, order);
      if (res.error || !res.order) continue;
    }
    out[c.unitId] = order;
  }
  return out;
}

// Order for a melee unit that waits for the enemy: a defensive stance (Défense de combat against cavalry or when
// outmatched, Combat otherwise) and a facing toward the threat when its flank or back is exposed. null = nothing to do.
function holdOrder(world, profile, u, rng, threat, prefer = null) {
  const order = { type: 'hold' };
  const room = world.room;
  if (rng() < profile.stance) {
    // a post imposes its stance; otherwise brace against cavalry, leave march / rest
    let want = prefer;
    if (!want && threat.cavalry > 0 && !isLancer(room, u)) want = 'defense_combat';
    else if (!want && (u.stance === 'marche' || u.stance === 'repos')) want = 'combat';
    if (want && want !== u.stance) order.stance = want;
  }
  const tactics = profile.tactics || 0;
  if (tactics >= 0.5) {
    const face = T.threatFacing(world, u);
    if (face != null && face !== u.facing) {
      const stance = order.stance || u.stance;
      const now = T.worstExposure(world, u, u.q, u.r, u.facing || 0, stance);
      const then = T.worstExposure(world, u, u.q, u.r, face, stance);
      if (then < now) order.facing = face;
    }
  }
  return order.stance || order.facing != null ? order : null;
}

// Next protocol step of a bot in a simultaneous battle: send the orders, then validate them
function planStep(room, bot, profile) {
  const sim = room.sim;
  if (sim && sim.committed && sim.committed[bot.id]) return null;
  if (!sim || !sim.orders || sim.orders[bot.id] === undefined) {
    return { action: 'set_orders', data: { orders: planOrders(room, bot.id, profile), replace: true } };
  }
  return { action: 'commit_orders', data: { turn: room.turn } };
}

module.exports = { planStep, planOrders };
