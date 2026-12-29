// Units locked in melee until the next resolution: unit.engagedWith = [unitId, ...], always symmetric
const { RULES } = require('./index');

const list = (u) => u.engagedWith || (u.engagedWith = []);
const isEngaged = (u) => !!(u.engagedWith && u.engagedWith.length);

function engage(a, b) {
  if (!list(a).includes(b.id)) a.engagedWith.push(b.id);
  if (!list(b).includes(a.id)) b.engagedWith.push(a.id);
}

function release(a, b) {
  a.engagedWith = list(a).filter(id => id !== b.id);
  b.engagedWith = list(b).filter(id => id !== a.id);
}

// Leaves the melee by its own choice: pays the price once, whatever the number of enemies; returns the morale paid
function disengage(room, u) {
  if (!isEngaged(u)) return 0;
  for (const id of [...u.engagedWith]) {
    const other = room.findUnit(id);
    if (other) release(u, other);
  }
  u.engagedWith = [];
  if (u.isGeneral) return 0;
  u.morale -= RULES.turn.disengageMorale;
  return RULES.turn.disengageMorale;
}

function prune(room) {
  for (const p of room.players) {
    for (const u of p.units) {
      if (!isEngaged(u)) continue;
      u.engagedWith = u.engagedWith.filter(id => {
        const other = room.findUnit(id);
        return !!other && other.q !== null && u.q !== null && !room.areAllies(u.playerId, other.playerId) && room.meleeReach(u, other);
      });
    }
  }
}

module.exports = { engage, release, disengage, isEngaged, prune };
