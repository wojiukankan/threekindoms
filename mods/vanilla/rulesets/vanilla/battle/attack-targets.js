import { mods } from '../../../../../engine/mod/runtime.js';

const ARROW = [0, 4, 5];
const directions = [[0,-1],[0,1],[-1,0],[1,0]];

// Manual and computer targeting stop at the first foe. A penetration query
// follows the same ray past that foe, still counting range from the shooter.
function trace(battle, attacker, dx, dy, range, targets, through, skipGen) {
  for (let d = 1; d <= range; d++) {
    const x = attacker.x + dx*d, y = attacker.y + dy*d;
    if (!battle.inside(x,y) || !ARROW.includes(battle.map[y][x])) break;
    const unit = battle.at(x,y);
    if (!unit || unit.side === attacker.side) continue;
    if (d === 1 || (skipGen && unit.kind === 'gen')) break;
    if (through) targets.push(unit);
    else {
      targets.push({unit,ranged:true});
      break;
    }
  }
}

export function rangedTargets(battle, attacker, range, first, skipGen) {
  const targets = [];
  if (range < 2) return targets;
  for (const [dx,dy] of directions) {
    trace(battle,attacker,dx,dy,range,targets,false,skipGen);
    if (first && targets.length) break;
  }
  return targets;
}

export function attackRay(battle, attacker, toward) {
  const direction = Array.isArray(toward);
  const [dx,dy] = direction ? toward :
    [Math.sign(toward.x - attacker.x), Math.sign(toward.y - attacker.y)];
  if (!directions.some(([x,y]) => x === dx && y === dy)) return [];
  const ray = [];
  trace(battle,attacker,dx,dy,battle.attackRange(attacker),ray,true,false);
  return direction || ray[0] === toward ? ray : [];
}

export function attackTargets(battle, attacker, target, ranged) {
  const ray = ranged ? battle.attackRay(attacker,target) : [];
  const candidates = ranged ? ray : battle.adjEnemies(attacker);
  if (!candidates.includes(target)) return [];
  // Two generals meeting in melee enter a duel, never a regular hit.
  if (!ranged && attacker.kind === 'gen' && target.kind === 'gen') return [];
  const targets = [{unit:target,scale:1}];
  if (!mods.has('unit.attackTargets')) return targets;
  const rows = mods.rule('unit.attackTargets',battle.g,[{unit:target,scale:1}],{
    battle, unit:attacker, attacker, target, ranged, ray:ray.slice(),
  });
  if (!Array.isArray(rows)) return targets;
  // The primary always resolves first. Other entries must still be distinct,
  // live enemies in reach, even when a rule changed its input arrays in place.
  const scales = new Map();
  for (const row of rows) {
    const unit = row?.unit ?? row, scale = row?.scale ?? 1;
    if (unit !== target && !scales.has(unit) && Number.isFinite(scale) && scale > 0)
      scales.set(unit,scale);
  }
  for (const unit of candidates) {
    if (!ranged && attacker.kind === 'gen' && unit.kind === 'gen') continue;
    if (scales.has(unit)) targets.push({unit,scale:scales.get(unit)});
  }
  return targets;
}
