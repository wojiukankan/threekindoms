import { troopInfo, troopTypes } from '../../core/battle/troop-types.js';

const originals = { inf:'soldier', arc:'archer', cav:'cavalry' };

// A formation can use several appearances of one base kind. The inventory
// of optional strips is shared with packs and may be absent in release builds.
export function troopLookRequests(looks, wear, sprites) {
  const extra = troopTypes().map(row => row.appearance).filter(Boolean);
  return ['a','d'].flatMap(side => [...Object.values(wear[side] ?? {}), ...extra]
    .map(key => looks[side] + '-' + key)).filter(key => !sprites['troop-' + key]);
}

export function squadLook(unit, look, wear, sprites) {
  const base = originals[unit.kind], requested = troopInfo(unit.troop)?.appearance;
  return [requested, wear[unit.side]?.[base]].find(key => key && sprites['troop-' + look + '-' + key]) ?? base;
}
