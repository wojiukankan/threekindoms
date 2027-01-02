import { mods } from '../../mod/runtime.js';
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
  const base = originals[unit.kind], spec = troopInfo(unit.troop);
  return [spec?.spriteSheet && spec.key, spec?.appearance, wear[unit.side]?.[base]]
    .find(key => key && sprites['troop-' + look + '-' + key]) ?? base;
}

// A sheet is relative to the mod that registered the troop. ZIPs provide blob
// URLs for the same paths. Never put texture references in troop definitions.
const sheetIndices = new WeakMap();
export async function loadTroopSheets(units, looks, sprites, loadTexture) {
  const needed = new Map();
  for (const {side, troop} of units) {
    const spec = troopInfo(troop);
    if (!spec?.spriteSheet) continue;
    const look = looks[side], key = 'troop-' + look + '-' + spec.key;
    if (!sprites[key]) needed.set(key, {spec, look});
  }
  await Promise.all([...needed].map(async ([key, {spec, look}]) => {
    const plugin = mods.plugins.get(spec.owner);
    const dir = spec.spriteSheet + '/';
    const url = file => plugin.asset ? plugin.asset(dir + file) : new URL(dir + file, plugin.base).href;
    try {
      if (!sheetIndices.has(spec)) {
        sheetIndices.set(spec, fetch(url('index.json')).then(response => response.json()));
      }
      const index = await sheetIndices.get(spec);
      const strip = async (meta, file) => {
        const tex = await loadTexture(url(file));
        return {meta, tex};
      };
      const [side, turn] = await Promise.all([
        strip(index.side, look + '.png'),
        index.turn && strip(index.turn, look + '-turn.png').catch(() => null),
      ]);
      sprites[key] = {...side, turn};
    } catch (error) {
      sheetIndices.delete(spec);
      console.warn('troop sheet', spec.key, error);
    }
  }));
}
