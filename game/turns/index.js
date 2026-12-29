// Turn controllers decide who may act and when a turn/round ends; GameRoom keeps the rules resolution.
// Interface: start(room), currentPlayerId(room), canAct(room, playerId), endTurn(room) -> { newRound, fled },
// settle(room) -> null | { newRound, fled }.
// sequential: kept for the tutorial only, no longer offered in the rooms.
// simultaneous: everyone plans secret orders, then all resolve together (setOrders, commit, resolve, stateFor).
const sequential = require('./sequential');
const simultaneous = require('./simultaneous');

const CONTROLLERS = { sequential, simultaneous };

const MODES = [
  { id: 'simultaneous', name: 'Simultané (ordres secrets)', available: true },
];

function getTurnController(mode) {
  return CONTROLLERS[mode] || sequential;
}

function isModeAvailable(mode) {
  return MODES.some(m => m.id === mode);
}

module.exports = { getTurnController, isModeAvailable, MODES };
