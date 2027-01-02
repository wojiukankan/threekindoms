import { mods } from '../../../../../engine/mod/runtime.js';
import { troopInfo } from '../../../../../engine/core/battle/troop-types.js';

const amount = (n, fallback) => Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback;

// No new queue entries for ordinary troops. Keep the old array of unit
// references so controllers may put an unconfirmed turn back at its head.
export function prepareActions(battle, unit, count) {
  const info = troopInfo(unit.troop);
  const { maxMoves, maxAttacks, maxMeleeAttacks, maxRangedAttacks, extraMoves, volley } = info ?? {};
  const base = { maxMoves, maxAttacks, maxMeleeAttacks, maxRangedAttacks, extraMoves, volley };
  const limits = mods.has('unit.actionLimits')
    ? mods.rule('unit.actionLimits', battle.g, base, { battle, unit, round:battle.round, count }) ?? base : base;
  const extra = amount(limits.extraMoves, 0);
  const attacks = Math.min(amount(limits.maxAttacks, Infinity), extra ? count + (limits.volley ? 1 : 0) : Infinity);
  battle.actionRecords.set(unit, {
    movesLeft:amount(limits.maxMoves, Infinity) + extra, attacksLeft:attacks,
    meleeLeft:amount(limits.maxMeleeAttacks, attacks), rangedLeft:amount(limits.maxRangedAttacks, attacks),
    volley:limits.volley,
    moves:0, attacks:0, melee:0, ranged:0,
  });
  return count + extra;
}

export function available(battle, unit, type) {
  const record = battle.actionRecords?.get(unit);
  if (!record || battle.extraAction?.unit === unit && battle.extraAction.ignoreLimits) return true;
  if (type === 'move') return record.movesLeft > 0;
  return record.attacksLeft > 0 && (type === 'ranged' ? record.rangedLeft : record.meleeLeft) > 0;
}

export function spend(battle, unit, type, target) {
  const record = battle.actionRecords?.get(unit);
  if (!record) return;
  const free = battle.extraAction?.unit === unit && battle.extraAction.ignoreLimits;
  if (type === 'move') {
    record.moves++;
    if (!free) record.movesLeft--;
    if (record.volley) record.attacksLeft = 0;
    return;
  }
  record.attacks++;
  record[type]++;
  if (!free) {
    record.attacksLeft--;
    record[type+'Left']--;
  }
  // A volley gets its second hit only after an actual attack. Moving or
  // waiting consumes the single ordinary slot, with no extra prompt.
  if (record.volley) {
    record.movesLeft = 0;
    if (record.attacks === 1 && record.attacksLeft > 0) {
      (battle.pendingActions ??= []).push({unit, followUp:target});
      battle.queue.unshift(unit);
    }
  }
}

export function actionState(battle, unit) {
  const record = battle.actionRecords?.get(unit);
  const extra = battle.extraAction?.unit === unit ? battle.extraAction : null;
  const left = battle.queue.filter(u => u === unit).length + Number(battle.actingUnit === unit);
  const limit = n => Math.min(left, (n ?? left) + Number(!!extra?.ignoreLimits));
  const attacksLeft = limit(record?.attacksLeft);
  return {
    actionsLeft:left, movesLeft:limit(record?.movesLeft), attacksLeft,
    meleeLeft:Math.min(attacksLeft, limit(record?.meleeLeft)),
    rangedLeft:Math.min(attacksLeft, limit(record?.rangedLeft)),
    moves:record?.moves ?? 0, attacks:record?.attacks ?? 0,
    melee:record?.melee ?? 0, ranged:record?.ranged ?? 0,
    extra:!!extra, source:extra?.source, ignoreLimits:!!extra?.ignoreLimits,
  };
}

// A kill can award at most one extra turn, even if multiple handlers see it.
// Other awards are once per unit per round. Repeated callbacks cannot create
// an endless chain, but a new kill can still earn another turn.
export function grantAction(battle, unit, { source, ignoreLimits = false, defeated } = {}) {
  if (battle.over || battle.preview || !battle.units.includes(unit) || unit.dead || unit.out) return false;
  if (defeated && (!defeated.dead || defeated.side === unit.side || !battle.units.includes(defeated))) return false;
  const awards = defeated ? battle.killAwards ??= new Set() : battle.turnAwards ??= new Set();
  const key = defeated ?? unit;
  if (awards.has(key)) return false;
  awards.add(key);
  (battle.pendingActions ??= []).push({unit, source, ignoreLimits});
  battle.queue.unshift(unit);
  return true;
}
