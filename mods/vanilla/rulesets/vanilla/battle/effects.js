// Battle-local effects. Native tactics stay in side.fx so the original action
// restrictions, AI choices and time of revealing a cast stay independent.
import { mods } from '../../../../../engine/mod/runtime.js';

const native = {
  fire: {kind:'arc', strength:1},
  xbow: {kind:'arc', strength:2},
  morale: {strength:5},
};

function scope(target) {
  if (target == null) return {};
  if (typeof target === 'string') return {side:target};
  const unit = target.unit ?? (target.idx != null ? target : undefined);
  const side = unit?.side ?? target.side ?? target.key;
  return {source:target.source, side:side?.key ?? side, kind:unit?.kind ?? target.kind, unit};
}

// A unit inherits effects from its kind, side and the whole battle. Removal
// instead selects the named scope, so dispelling one unit cannot clear an army.
const matches = (row, q, exact = false) =>
  (q.source == null || row.source === q.source) &&
  (q.side == null || (!exact && row.side == null) || row.side === q.side) &&
  (q.kind == null || (!exact && row.kind == null) || row.kind === q.kind) &&
  (q.unit == null || (!exact && row.unit == null) || row.unit === q.unit);
const same = (row, q) => row.id === q.id && row.source === q.source &&
  row.side === q.side && row.kind === q.kind && row.unit === q.unit;

// Keep the public array in application order. Buckets reference the same
// records, so a refresh or an extra stack is visible immediately. The index
// is transient and also works after a rule set restores a plain array.
function link(byId, row) {
  const group = byId.get(row.id);
  if (group) group.push(row);
  else byId.set(row.id,[row]);
}

function index(rows) {
  if (rows.byId) return rows.byId;
  const byId = new Map();
  for (const row of rows) link(byId,row);
  Object.defineProperties(rows,{
    byId:{value:byId},
    revision:{value:0, writable:true},
  });
  return byId;
}

function group(rows, id) {
  return rows?.length ? index(rows).get(id) : undefined;
}

function append(rows, row) {
  link(index(rows),row);
  rows.push(row);
  rows.revision++;
}

// Remove a whole batch before notifying listeners. Only the changed buckets
// need rebuilding. Both the list and its index retain application order.
function detach(rows, removed) {
  const byId = index(rows), gone = new Set(removed);
  for (const id of new Set(removed.map(row => row.id))) {
    const group = byId.get(id).filter(row => !gone.has(row));
    if (group.length) byId.set(id,group);
    else byId.delete(id);
  }
  let kept = 0;
  for (const row of rows) if (!gone.has(row)) rows[kept++] = row;
  rows.length = kept;
  rows.revision++;
}

export function addEffect(battle, id, options = {}) {
  const spec = mods.definition('effects', id) ?? (Object.hasOwn(native, id) ? native[id] : null);
  if (!spec) return;
  const stacking = options.stacking ?? spec.stacking ?? 'refresh';
  const duration = stacking === 'permanent' || (options.permanent ?? spec.permanent)
    ? Infinity : Math.floor(options.duration ?? spec.duration ?? 1);
  if (!(duration > 0)) return;
  const max = Math.max(1, Math.floor(options.maxStacks ?? spec.maxStacks ?? Infinity));
  const stacks = Math.min(max, Math.max(1, Math.floor(options.stacks ?? spec.stacks ?? 1)));
  const strength = options.strength ?? spec.strength ?? 1;
  if (!Number.isFinite(stacks) || !Number.isFinite(strength * stacks)) return;
  const row = {id, ...scope(options), stacks, strength:strength * stacks, remaining:duration};
  row.source ??= spec.source ?? id;
  row.kind ??= spec.kind;
  row.side ??= spec.side;
  if (group(battle.effectCooldowns,id)?.some(c => same(c,row))) return;

  const rows = battle.modEffects ??= [];
  const old = stacking !== 'independent' && group(rows,id)?.find(e => same(e,row));
  if (old) {
    if (stacking === 'extend') {
      old.remaining += duration;
    } else if (stacking === 'stack') {
      const gain = Math.min(stacks, Math.max(0, max - old.stacks));
      old.stacks += gain;
      old.strength += gain * strength;
      old.remaining = Math.max(old.remaining, duration);
    } else if (stacking === 'max' && old.strength >= row.strength) {
      if (old.strength === row.strength) old.remaining = Math.max(old.remaining, duration);
    } else Object.assign(old, row);
  } else append(rows,row);
  const cooldown = Math.floor(options.cooldown ?? spec.cooldown ?? 0);
  if (cooldown > 0) append(battle.effectCooldowns ??= [],{...row, remaining:cooldown});
  const applied=old || row;
  effectEvent(battle, applied, 'applied');
  return applied;
}

export function effectEvent(battle, row, reason) {
  const event=reason==='applied'?'battle.effectApplied':'battle.effectExpired';
  if (mods.has(event) && !battle.preview) mods.emit(event,battle.g,{
    battle,round:battle.round,reason,id:row.id,source:row.source,unit:row.unit,
    side:row.side,officer:battle.side[row.side]?.o,effect:{...row},
  });
}

function tick(rows) {
  if (!rows?.length) return;
  let expired;
  for (const row of rows) if (--row.remaining <= 0) (expired ??= []).push(row);
  if (expired) detach(rows,expired);
  return expired;
}

export function tickEffects(battle) {
  tick(battle.effectCooldowns);
  const expired = tick(battle.modEffects);
  // Effects granted by expiry callbacks start at full duration.
  if (expired) for (const row of expired) effectEvent(battle,row,'expired');
}

export function effectCooldown(battle, id, target) {
  const rows = group(battle.effectCooldowns,id);
  if (!rows) return 0;
  const q = scope(target);
  let left = 0;
  for (const row of rows) if (matches(row,q)) left = Math.max(left,row.remaining);
  return left;
}

// Keep the active tactic visible to the same queries, including its real morale
// roll. The damage formula already includes the active morale increase in F.
function active(battle, id, q, exact = false) {
  if (!Object.hasOwn(native, id)) return [];
  return Object.values(battle.side).filter(S => S.fx[id] > 0 &&
    matches({side:S.key,kind:native[id].kind,source:'tactic'},q,exact));
}

export function removeEffect(battle, id, target = {}) {
  const q = scope(target);
  const removed = group(battle.modEffects,id)?.filter(row => matches(row,q,true)) ?? [];
  if (removed.length) detach(battle.modEffects,removed);
  for (const side of active(battle,id,q,true)) {
    side.fx[id] = 0;
    if (id === 'morale' && side.baseF != null) { side.F = side.baseF; side.baseF = null; }
    removed.push({id,side:side.key,source:'tactic',remaining:0});
  }
  for (const row of removed) effectEvent(battle,row,'removed');
  return removed.length;
}

export function effectValue(battle, id, target, field = 'stacks') {
  const rows = group(battle.modEffects,id), tactic = Object.hasOwn(native,id);
  if (!rows && !tactic) return 0;
  const q = scope(target);
  let total = 0;
  if (rows) for (const row of rows) if (matches(row,q)) total += row[field];
  if (tactic) for (const S of active(battle,id,q)) {
    total += field === 'stacks' ? 1 : id === 'morale' ? S.F - (S.baseF ?? S.F) : native[id].strength;
  }
  return total;
}

// Hot path for attacks and range previews, with no allocations in the base game.
export function passiveStrength(battle, id, unit) {
  const rows = group(battle.modEffects,id);
  if (!rows) return 0;
  let total = 0;
  const q = scope(unit);
  for (const row of rows) if (matches(row,q)) total += row.strength;
  return total;
}

export function appendBadges(battle, side, out) {
  for (const row of battle.modEffects ?? []) {
    if (row.unit?.out || row.unit?.dead || (row.side != null && row.side !== side)) continue;
    const spec = mods.definition('effects',row.id);
    if (spec?.hidden || (!spec && !Object.hasOwn(native,row.id))) continue;
    const badge = {id:row.id,n:row.remaining,on:row.kind ?? 'all',unit:row.unit,stacks:row.stacks,strength:row.strength,source:row.source};
    if (spec) {
      badge.name = spec.name ?? spec.id;
      badge.char = spec.badge ?? Array.from(badge.name)[0];
      badge.description = spec.description ?? badge.name;
      badge.bad = !!spec.bad;
    }
    out.push(badge);
  }
}
