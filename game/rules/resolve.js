// Simultaneous mode: resolution of one turn of orders, unit by unit in the order of initiative (docs/refonte-tour.md).
//
// resolveTurn(room, ordersByPlayer, seed) mutates the room (positions, combats, deaths...) and returns
//   { seed, full, views: { [playerId]: { ticks } }, combats, durationMs, viewDurationMs }
// where every view is a list of ticks [{ t, events }] filtered by what that player saw at that moment (timeline.js).
// Tick 0 = initiative. Then every step and every strike has its own tick.
// All dice come from a generator seeded with `seed`: same room + orders + seed = same result.
//
// Timeline events (k = kind), per recipient:
//   initiative { rolls: [{ u, base, dist, d20, score }] }   its own units only, first to act first (spectators: all)
//   activate { u }                                start of the unit's turn
//   move | flee { u, from:[q,r], to:[q,r], f }    unit seen before and after the step (own units always)
//   appear { u, unit, at:[q,r] }   vanish { u }   enemy entering / leaving the recipient's sight
//   stance { u, s }      facing { u, f }      morale { u, d, why: 'stance'|'disengage' }
//   engage | release { u, with }                  two units locked in melee / free of each other
//   breakthrough { u, target, d20, ok }           a charge tries to run through a unit
//   ability { u, playerId, name, effects, targetPlayerId }      motivate { u, success, count, d20?, charisma? }
//   combat { kind: melee|ranged|charge|riposte|duel, log }      log = combat log (views.combatFor)
//   shot_lost { u, targetId }                     (owner only) the target never came within range and sight
const { hexFacing, hexFacingRanged } = require('../HexUtils');
const rules = require('./index');
const { combatFor } = require('../views');
const { rollInitiative } = require('./initiative');
const { createTimeline } = require('./timeline');
const { engage, release, disengage, prune } = require('./engagement');
const { nearestStrike, bestStrikeHex, approach, detour } = require('./pathing');
const { rallyScore, fleePath } = require('./flight');

const { RULES } = rules;
const STILL = ['defense_combat', 'defense_distance', 'repos'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// position of a unit as a path step: [q, r], or [q, r, 1] on the wall walk above a gate
const posOf = (u) => (u.level ? [u.q, u.r, 1] : [u.q, u.r]);

function resolveTurn(room, ordersByPlayer, seed) {
  room._rng = mulberry32(seed);
  try {
    return run(room, ordersByPlayer || {}, seed);
  } finally {
    room._rng = null;
  }
}

function run(room, ordersByPlayer, seed) {
  const T = RULES.turn;
  const tl = createTimeline(room);
  const { ALL, recipients, send, sees, sendSeen } = tl;
  let combats = 0;
  room._record('resolution', { seed });

  const ended = () => room.phase !== 'battle';
  const alive = (u) => { const p = room.getPlayer(u.playerId); return !!p && p.units.includes(u) && u.q !== null; };
  const friends = (a, b) => a.playerId === b.playerId || room.areAllies(a.playerId, b.playerId);
  const known = (u) => ({ sees: (e) => sees(u.playerId, e) });
  const inMelee = (a, b) => room.meleeReach(a, b);
  // a general, or a routed unit, moves like a unit in Combat
  const manner = (u) => (u.isGeneral || u.isFleeing ? 'combat' : u.stance);

  // ---------------- initiative ----------------
  const rolls = rollInitiative(room);
  const ctl = new Map();
  for (const { unitId } of rolls) {
    const u = room.findUnit(unitId);
    const p = room.getPlayer(u.playerId);
    const o = (!p.isEliminated && ordersByPlayer[p.id] && ordersByPlayer[p.id][unitId]) || { type: 'hold' };
    const target = o.type === 'attack' ? room.findUnit(o.targetId) : null;
    ctl.set(unitId, {
      u, o, owner: u.playerId, start: room.nodeOf(u), steps: 0, momentum: 0, attacked: false, defended: false, blocked: false, paid: false,
      lastAttacker: null, noStrike: false, held: [...(u.engagedWith || [])], pending: [],
      targetAt: target && target.q !== null ? posOf(target) : null, plan: null,
    });
  }
  for (const id of recipients) {
    const mine = rolls.filter(r => id === ALL || room.findUnit(r.unitId).playerId === id);
    send(id, { k: 'initiative', rolls: mine.map(({ unitId, ...r }) => ({ u: unitId, ...r })) });
  }
  // an attack without a route follows the way that was open when it was ordered
  for (const c of ctl.values()) {
    if (c.o.type !== 'attack' || c.o.path || c.u.isFleeing) continue;
    const t = targetOf(c);
    if (t && sees(c.u.playerId, t)) c.plan = strikePath(c, t, nearestStrike);
  }

  // ---------------- small steps ----------------
  function targetOf(c) {
    const t = c.o.type === 'attack' ? room.findUnit(c.o.targetId) : null;
    // a target rallied into this side during the turn is no longer an enemy
    return t && alive(t) && !friends(c.u, t) ? t : null;
  }

  function strikePath(c, t, find) {
    const u = c.u;
    const s = find(room, u, t, u.speedRemaining, known(u))
      || (manner(u) === 'charge' && find(room, u, t, u.speedRemaining, { ...known(u), through: true }));
    return s ? s.path : null;
  }

  function payMorale(u, d, why) {
    if (!d || u.isGeneral) return;
    sendSeen(u, { k: 'morale', u: u.id, d: -d, why });
  }

  function setStance(u, s, free = false) {
    if (u.isGeneral || !s || s === u.stance) return;
    if (!free && !T.freeStances.includes(s)) { u.morale -= T.stanceMorale; payMorale(u, T.stanceMorale, 'stance'); }
    u.stance = s;
    room._record('stance', { u: u.id, s });
    sendSeen(u, { k: 'stance', u: u.id, s });
  }

  const linkEvent = (k, a, b) => { for (const id of recipients) if (sees(id, a) && sees(id, b)) send(id, { k, u: a.id, with: b.id }); };
  const partners = (u) => (u.engagedWith || []).map(id => room.findUnit(id)).filter(Boolean);
  function letGo(u, list) { for (const x of list) { release(u, x); linkEvent('release', u, x); } }

  // The unit leaves these enemies by its own choice: 20 morale, once per turn
  function breakOff(c, list) {
    const u = c.u;
    if (!list.length) return;
    if (c.paid) { letGo(u, list); return; }
    c.paid = true;
    const kept = partners(u).filter(x => !list.includes(x));
    const cost = disengage(room, u);
    for (const x of list) linkEvent('release', u, x);
    for (const x of kept) engage(u, x);
    payMorale(u, cost, 'disengage');
  }

  // The unit turns to one enemy: the others are free of it
  function turnTo(c, foe, byChoice) {
    const rest = partners(c.u).filter(x => x !== foe);
    if (byChoice && !(c.u.engagedWith || []).includes(foe.id) && rest.some(x => c.held.includes(x.id))) breakOff(c, rest);
    else letGo(c.u, rest);
  }

  function lock(c, tc) {
    if (!alive(c.u) || !alive(tc.u) || !inMelee(c.u, tc.u)) return;
    c.blocked = tc.blocked = true;
    engage(c.u, tc.u);
    linkEvent('engage', c.u, tc.u);
  }

  let trail = null; // replay: hexes walked since the last flush
  function flushTrail() {
    if (trail && trail.path.length > 1) room._record('move', { u: trail.u, path: trail.path });
    trail = null;
  }

  // One strike of c on tc, with at most one defence test per unit and per turn
  function fight(c, tc, kind) {
    const a = c.u, t = tc.u;
    const aP = room.getPlayer(a.playerId), tP = room.getPlayer(t.playerId);
    flushTrail();
    tl.tick();
    const witness = Object.fromEntries(recipients.map(id => [id, { a: sees(id, a), t: sees(id, t) }]));
    const isCac = kind !== 'ranged';
    room._reveal(a);
    let log;
    if (isCac && a.isGeneral && t.isGeneral) {
      kind = 'duel';
      log = room._resolveDuel(a, t, aP, tP).combatLog;
    } else {
      const defends = isCac && !tc.defended;
      const power = isCac && !a.isGeneral && a.stance === 'charge' ? Math.min(T.charge.max, c.momentum * T.charge.perHex) : 0;
      if (kind === 'melee' && power) kind = 'charge';
      a.facing = isCac ? hexFacing(a.q, a.r, t.q, t.r) : hexFacingRanged(a.q, a.r, t.q, t.r);
      if (defends) { tc.defended = true; room._reveal(t); }
      log = room._applyCombat(a, t, isCac, defends, room._resolveCombat(a, t, isCac, defends, { power }), aP, tP);
    }
    c.momentum = 0;
    if (isCac) tc.lastAttacker = a;
    combats++;
    for (const id of recipients) {
      const out = id === ALL ? log : combatFor(log, { attackerPlayerId: aP.id, targetPlayerId: tP.id, viewerId: id, seeAttacker: witness[id].a, seeTarget: witness[id].t });
      if (out) send(id, { k: 'combat', kind, log: out });
    }
    tl.refreshSight(new Map(), !!(log.targetKilled || log.attackerKilled));
  }

  // ---------------- movement ----------------
  function stepOnto(c, to, kind) {
    const u = c.u, from = posOf(u);
    if (!trail) trail = { u: u.id, path: [from] };
    u.speedRemaining = Math.max(0, rules.snap(u.speedRemaining - room.stepCostNodes(u, room.nodeOf(u), rules.stepKey(to))));
    room._vacate(u);
    room._setPos(u, to[0], to[1], to[2] ? 1 : 0);
    if (!room.occupantAt(room.nodeOf(u))) room._occupy(u);
    if (from[0] !== u.q || from[1] !== u.r) u.facing = hexFacing(from[0], from[1], u.q, u.r);
    u.hasMoved = true;
    c.steps++;
    c.momentum++;
    trail.path.push(posOf(u));
    tl.tick();
    tl.refreshSight(new Map([[u.id, { from, to: posOf(u), kind }]]));
    breakOff(c, partners(u).filter(x => !inMelee(u, x)));
    while (c.pending.length && c.steps >= c.pending[0].at) setStance(u, c.pending.shift().stance);
  }

  const riposters = (u) => {
    const out = [];
    for (const { unitId } of rolls) {
      const f = ctl.get(unitId);
      if (alive(f.u) && f.u.stance === 'riposte' && !f.u.isGeneral && !f.u.isFleeing && !f.attacked && !friends(f.u, u) && inMelee(f.u, u)) out.push(f);
    }
    return out;
  };

  // Walks a route as far as it is open. wants: the enemy it comes to strike from the last hex.
  // Returns { why: 'end' | 'cut' (stopped by a Riposte) | 'foe' (an enemy in the way, now visible) | 'spotted', foe, behind }
  function walk(c, path, kind, wants, spotted) {
    const u = c.u;
    while (path.length) {
      if (manner(u) === 'combat') {
        const ahead = path.map(s => room.occupantAt(rules.stepKey(s))).find(x => x && x !== u && !friends(x, u) && sees(u.playerId, x));
        if (ahead) return { why: 'foe', foe: ahead };
      }
      const way = openWay(u, path);
      if (way.foe && way.first) {
        if (!sees(u.playerId, way.foe)) { room._reveal(way.foe); tl.refreshSight(); }
        return { why: 'foe', foe: way.foe };
      }
      if (!way.n) return { why: 'end' };
      const res = advance(c, path, way.n, kind, wants);
      if (res) return res;
      if (spotted && spotted()) return { why: 'spotted' };
    }
    return { why: 'end' };
  }

  // Number of steps to the next free hex of the route (allies are crossed), 0 when it cannot be reached;
  // through: an enemy on the first hex is crossed too
  function openWay(u, path, through = null) {
    const fresh = rules.hasFullSpeed(u) && u.speedRemaining > 0;
    let cost = 0, from = room.nodeOf(u);
    for (let i = 0; i < path.length; i++) {
      const k = rules.stepKey(path[i]);
      cost = rules.snap(cost + room.stepCostNodes(u, from, k));
      from = k;
      const occ = room.occupantAt(k);
      if (occ && occ !== u && occ !== through) {
        if (!friends(occ, u)) return { n: 0, foe: occ, first: i === 0 };
        continue;
      }
      if (occ && occ === through) continue;
      return { n: cost <= u.speedRemaining + 1e-9 || (i === 0 && fresh && isFinite(cost)) ? i + 1 : 0 };
    }
    return { n: 0 };
  }

  function advance(c, path, n, kind, wants) {
    const u = c.u;
    const before = riposters(u);
    for (let i = 0; i < n; i++) stepOnto(c, path.shift(), kind);
    const now = riposters(u).filter(f => !before.includes(f));
    const strikers = now.filter(f => !(f.u === wants && !path.length && !c.attacked));
    for (const f of strikers) {
      if (!alive(u) || ended()) break;
      f.attacked = true;
      f.u.hasAttacked = true;
      if (!sees(u.playerId, f.u)) { room._reveal(f.u); tl.refreshSight(); }
      turnTo(f, u, false);
      fight(f, c, 'riposte');
      lock(f, c);
      c.lastAttacker = null; // struck on its way, it keeps its facing
    }
    return strikers.length ? { why: 'cut' } : null;
  }

  // Follows a route with the rules of case 3 for the enemies in the way; replan() gives another way (Combat).
  // Returns true when the unit may go on with its movement, false when it is over
  function follow(c, route, { kind = 'move', wants = null, spotted = null, replan }) {
    const u = c.u;
    let path = route.map(s => s.slice());
    const seenAhead = () => path.some(s => { const x = room.occupantAt(rules.stepKey(s)); return x && x !== u && !friends(x, u) && sees(u.playerId, x); });
    if (!c.steps && STILL.includes(manner(u)) && seenAhead()) return false;
    for (let guard = 0; guard < 60; guard++) {
      const res = walk(c, path, kind, wants, spotted);
      if (ended() || !alive(u) || (u.isFleeing && kind !== 'flee')) return false;
      if (res.why === 'end' || res.why === 'spotted') return true;
      if (res.why === 'cut') return false;
      const how = manner(u);
      if (how === 'combat') {
        path = replan() || [];
        if (!path.length) return false;
      } else if (how === 'charge') {
        if (!breakThrough(c, path, res.foe, wants)) return false;
      } else return false;
    }
    return false;
  }

  // Case 3, Charge: d20 <= attack to run through; both units take their losses either way
  function breakThrough(c, path, foe, wants) {
    const u = c.u, tc = ctl.get(foe.id);
    const way = openWay(u, path, foe);
    if (!way.n) return false;
    const d20 = Math.floor(room._random() * 20) + 1;
    const ok = d20 <= u.attack;
    flushTrail();
    tl.tick();
    for (const id of recipients) if (sees(id, u)) send(id, { k: 'breakthrough', u: u.id, target: sees(id, foe) ? foe.id : null, d20, ok });
    fight(c, tc, 'charge');
    if (ended() || !alive(u) || u.isFleeing) return false;
    if (!ok && alive(foe)) { lock(c, tc); return false; }
    return !advance(c, path, way.n, 'move', wants);
  }

  // ---------------- orders ----------------
  function moveOrder(c) {
    const u = c.u, dest = c.o.path[c.o.path.length - 1];
    follow(c, c.o.path, {
      replan: () => detour(room, u, dest, u.speedRemaining, known(u)) || approach(room, u, dest[0], dest[1], u.speedRemaining, known(u)),
    });
  }

  // Case 1 and 8: the target may have moved, or be out of sight
  function pursue(c) {
    const u = c.u, me = u.playerId;
    const shooter = (u.range || 1) > 1;
    const toward = (pos) => detour(room, u, pos, u.speedRemaining, known(u)) || approach(room, u, pos[0], pos[1], u.speedRemaining, known(u));
    const moved = (t) => !t || !sees(me, t) || rules.stepKey(posOf(t)) !== rules.stepKey(c.targetAt);
    // an approach computed for the player (not drawn) ends as soon as the target can be shot, and is dropped if it left
    const auto = shooter && c.o.autoPath;
    const inRange = () => { const t = targetOf(c); return !!t && sees(me, t) && !!room.combatKind(u, t); };
    if (auto && inRange()) return;
    if (c.o.path && !(auto && moved(targetOf(c)))) {
      const end = c.o.path[c.o.path.length - 1];
      if (!follow(c, c.o.path, { wants: targetOf(c), spotted: auto ? inRange : null, replan: () => toward(end) })) return;
    }
    for (let guard = 0; guard < 60; guard++) {
      const t = targetOf(c);
      if (!t) return;
      const visible = sees(me, t);
      const left = !visible || rules.stepKey(posOf(t)) !== rules.stepKey(c.targetAt);
      const kind = visible ? room.combatKind(u, t) : null;
      if (kind && (shooter || !left)) return;
      const how = manner(u);
      if (shooter && STILL.includes(how)) return;
      let path, wants = t;
      if (!left) {
        path = c.plan || strikePath(c, t, nearestStrike) || toward(posOf(t));
        c.plan = null;
      } else if (how === 'combat' || how === 'charge') {
        path = visible ? strikePath(c, t, bestStrikeHex) || toward(posOf(t)) : toward(tl.lastSeen(me, t.id) || c.targetAt);
      } else if (STILL.includes(how)) return;
      else {
        c.noStrike = !shooter;
        wants = null;
        path = toward(c.targetAt);
      }
      if (!path.length) return;
      const spotted = visible ? null : () => sees(me, t);
      const replan = () => (sees(me, t) && strikePath(c, t, nearestStrike)) || toward(sees(me, t) ? posOf(t) : tl.lastSeen(me, t.id) || c.targetAt);
      if (!follow(c, path, { wants, spotted, replan })) return;
      if (c.noStrike) return;
    }
  }

  function strike(c) {
    const u = c.u;
    if (c.o.type !== 'attack' || c.attacked || c.noStrike || T.noAttackStances.includes(manner(u))) return;
    const t = targetOf(c);
    const kind = t && sees(u.playerId, t) ? room.combatKind(u, t) : null;
    if (!kind) return;
    c.attacked = true;
    u.hasAttacked = true;
    const tc = ctl.get(t.id);
    if (kind === 'ranged') { fight(c, tc, 'ranged'); return; }
    turnTo(c, t, true);
    fight(c, tc, 'melee');
    lock(c, tc);
  }

  function setFacing(u, f) {
    if (u.facing === f) return;
    u.facing = f;
    room._record('facing', { u: u.id, f });
    sendSeen(u, { k: 'facing', u: u.id, f });
  }

  function finalFacing(c) {
    const u = c.u;
    if (c.o.facing != null && !c.attacked && !(c.o.marchRest && c.o.marchRest.length)) {
      setFacing(u, c.o.facing);
      const faced = partners(u).find(x => hexFacing(u.q, u.r, x.q, x.r) === u.facing);
      if (faced) turnTo(c, faced, false);
      return;
    }
    const faced = () => partners(u).some(x => hexFacing(u.q, u.r, x.q, x.r) === u.facing);
    // struck after its own turn last time: it turns now to an enemy it was already locked with
    const by = c.lastAttacker || (faced() ? null : partners(u).find(x => c.held.includes(x.id)));
    if (c.attacked || !by || !alive(by) || !inMelee(u, by)) return;
    setFacing(u, hexFacing(u.q, u.r, by.q, by.r));
    turnTo(c, by, false);
  }

  // Abilities, and the general's motivation (which takes his whole turn)
  function useAbilities(c) {
    const { u, o } = c, owner = u.playerId;
    if (o.unitAbility && !u.isGeneral) {
      const ua = o.unitAbility;
      const res = ua.kind === 'vanish' ? room.vanish(owner, u.id)
        : ua.kind === 'sabotage' ? room.sabotage(owner, u.id, ua.q, ua.r)
          : room.build(owner, u.id, ua.q, ua.r, ua.build);
      if (!res.ok) send(owner, { k: 'ability_failed', u: u.id, reason: res.error });
      else if (ua.kind === 'vanish') for (const id of [owner, ALL]) send(id, { k: 'vanish', u: u.id });
      else {
        // the others learn what changed, never the hex the unit stands on
        const ev = { k: 'map_edit', kind: res.kind, target: res.target, q: res.q, r: res.r, from: res.from, to: res.to };
        for (const id of recipients) send(id, id === owner || id === ALL ? { ...ev, q1: res.q1, r1: res.r1, u: u.id } : ev);
      }
    }
    if (o.ability && u.isGeneral) {
      const res = room.useGeneralAbility(owner, null, o.ability.targetId || null);
      if (res.ok) {
        const ev = { k: 'ability', playerId: owner, name: res.combatLog.abilityUsed, effects: res.combatLog.effects, targetPlayerId: res.combatLog.targetPlayerId || null };
        for (const id of recipients) send(id, sees(id, u) ? { ...ev, u: u.id } : ev);
      }
    }
    if (o.type === 'motivate' && u.isGeneral) {
      const res = room.motivateUnit(owner, u.id);
      if (res.ok) {
        const ev = { k: 'motivate', u: u.id, success: res.success, count: res.count, rallied: res.rallied };
        for (const id of recipients) {
          if (id === owner || id === ALL) send(id, { ...ev, d20: res.d20, charisma: res.charisma, moralGain: res.moralGain });
          else if (sees(id, u)) send(id, ev);
        }
      }
    }
    if (o.unitAbility || o.ability || o.type === 'motivate') tl.refreshSight(new Map(), true);
  }

  // Case 10
  function runAway(c) {
    const u = c.u;
    u.march = null;
    setStance(u, !room.isLeaderless(u) && rallyScore(room, u) > 0 ? 'repos' : 'marche');
    const now = u.engagedWith;
    u.engagedWith = c.held;
    room._initUnitSpeedForTurn(u);
    u.engagedWith = now;
    const way = () => fleePath(room, u, u.speedRemaining, known(u));
    follow(c, way(), { kind: 'flee', replan: way });
  }

  function act(c) {
    if (c.u.playerId !== c.owner) c.o = { type: 'hold' }; // rallied during the turn: the orders were its former player's
    const { u, o } = c;
    tl.tick();
    sendSeen(u, { k: 'activate', u: u.id });
    if (u.isFleeing) { runAway(c); return; }
    useAbilities(c);
    c.pending = o.path && !u.isGeneral ? (o.stanceSteps || []).filter(s => s.at <= o.path.length).map(s => ({ ...s })) : [];
    if (o.stance && o.stanceAt) c.pending = [{ at: o.stanceAt, stance: o.stance }, ...c.pending].sort((x, y) => x.at - y.at);
    else setStance(u, o.stance);
    if (!c.blocked) {
      if (o.type === 'move') moveOrder(c);
      else if (o.type === 'attack') pursue(c);
    }
    if (ended() || !alive(u) || u.isFleeing) return;
    // a posture planned further on the route is still taken where the unit was stopped
    if (c.pending.length) setStance(u, c.pending.pop().stance);
    strike(c);
    if (ended() || !alive(u)) return;
    if (o.type === 'attack' && (u.range || 1) > 1 && !c.attacked) for (const id of [u.playerId, ALL]) send(id, { k: 'shot_lost', u: u.id, targetId: o.targetId });
    if (u.isFleeing) return;
    finalFacing(c);
    if (u.stance === 'charge' && !u.isGeneral && room.nodeOf(u) === c.start) setStance(u, 'combat', true);
    // morale spent below zero: it will run at its next turn
    room._checkRout(u);
  }

  for (const { unitId } of rolls) {
    if (ended()) break;
    const c = ctl.get(unitId);
    if (!alive(c.u)) continue;
    act(c);
    flushTrail();
  }
  prune(room);
  return { seed, combats, ...tl.finish() };
}

module.exports = { resolveTurn, mulberry32 };
