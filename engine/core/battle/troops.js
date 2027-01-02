import { troopInfo } from './troop-types.js';
import { data, stat } from '../game/context.js';
import { mods } from '../../mod/runtime.js';

// A formation has ten squad positions plus the general. Larger armies occupy
// the same positions, with the remainder distributed over the first squads.
const limit = 10;
const officerOf = (game, ref) => typeof ref === 'number' ? game.officers[ref] : ref;

// Optional policy for authors. Composition itself need not follow this ladder.
export function canDowngradeTroop(from, to) {
  const a = troopInfo(from)?.base, b = troopInfo(to)?.base;
  return a === 'cav' && b === 'arc' || a === 'arc' && b === 'inf';
}

export function downgradeTroop(slots, index, to) {
  const next = slots.slice();
  if (canDowngradeTroop(slots[index], to)) next[index] = to;
  return next;
}

function deployment(game, ref, options) {
  const officer = officerOf(game, ref);
  const { battle, side, soldiers = officer.soldiers, terrain = battle?.terrain,
    formation = battle?.side[side]?.formation } = options;
  const war = options.war ?? battle?.war;
  const faction = options.faction ?? battle?.side[side]?.faction ??
    (side === 'a' ? war?.attacker : side === 'd' ? war?.defender : undefined);
  return { officer, battle, war, faction, side, soldiers, terrain, formation, castle:side === 'd' && terrain === 5 };
}

function original(game, { officer, soldiers, castle }) {
  const war = stat(game, officer, 'war');
  const band = war >= 80 ? '80-99' : war >= 50 ? '50-79' : '0-49';
  const row = data().composition.find(c => c.level === officer.level && c.war === band) ?? { inf:5, arc:3 };
  const length = Math.min(limit, Math.ceil(soldiers / 100));
  return Array.from({ length }, (_, i) =>
    i < row.inf && !castle ? 'inf' : i < row.inf + row.arc ? 'arc' : 'cav');
}

export function baseTroopComposition(game, ref, options = {}) {
  return original(game, deployment(game, ref, options));
}

function overlay(slots, choices, saved, owner) {
  if (!Array.isArray(choices)) return slots;
  return slots.map((key, i) => {
    if (!troopInfo(choices[i])) return key;
    if (saved) saved[i] = { troop:choices[i], modId:owner };
    return choices[i];
  });
}

// Unlike a deployed line, the owner's template includes currently unoccupied
// positions and references to troop definitions that may not be loaded.
export function savedTroopComposition(game, ref, modId) {
  const slots = game.mods?.[modId]?.troopCompositions?.[officerOf(game,ref).id];
  return Array.isArray(slots) ? slots.slice() : [];
}

// Use only active plugins, in load order. A dormant mod's saved orders remain
// available if the player later re-enables it. Rules and previews get copies.
export function troopComposition(game, ref, options = {}) {
  const detail = deployment(game, ref, options);
  const base = original(game, detail);
  const saved = mods.has('battle.composition') ? Array(base.length).fill(null) : null;
  let slots = base;
  if (game.mods) for (const id of mods.plugins.keys()) {
    slots = overlay(slots, game.mods[id]?.troopCompositions?.[detail.officer.id],saved,id);
  }
  if (!saved) return slots;
  return overlay(slots, mods.rule('battle.composition', game, slots.slice(), { ...detail, saved, base:base.slice() }));
}

// Save keys only, separately from the author's own state and migration schema.
export function setTroopComposition(game, ref, slots, modId) {
  const officer = officerOf(game, ref), record = game.mods?.[modId];
  if (!record || !mods.plugins.has(modId) || !officer) return false;
  const previous = record.troopCompositions?.[officer.id] ?? [];
  const next = Array.isArray(slots) ? Array.from(slots.slice(0, limit), key => typeof key === 'string' ? key : null) : [];
  while (next.length && next.at(-1) === null) next.pop();
  if (previous.length === next.length && next.every((key, i) => key === previous[i])) return false;
  if (next.length) (record.troopCompositions ??= {})[officer.id] = next;
  else delete record.troopCompositions[officer.id];
  mods.emit('officer.compositionChanged', game, {
    officer, modId, previous:previous.slice(), composition:next.slice(),
  });
  return true;
}
