import { DEFAULT_SCENARIO } from '../core/entity/scenario.js';
import { rulesetId, vanilla } from '../core/ruleset.js';
import { DEFAULT_MAP } from '../resources/maps.js';

const base = new Set(['scenario.' + DEFAULT_SCENARIO, 'map.' + DEFAULT_MAP, 'ruleset.' + vanilla.id]);
export const baseContent = key => base.has(key);

// Older managers saved disabled controls along with the editable gameplay rows.
// Only a choice made in the new manager overrides the catalog's defaults.
export function contentChoice(prefs, key) {
  const row = prefs[key];
  if (!base.has(key) && row?.explicit === true && typeof row.enabled === 'boolean') return row.enabled;
}

// Filter the new-game menu only. Keep hidden sources available to saves and links.
export function campaignEnabled(prefs, row, showSamples = false) {
  if (row.id === DEFAULT_SCENARIO) return true;
  const enabled = contentChoice(prefs, 'scenario.' + row.id) ?? (!row.sample || showSamples);
  const map = row.map?.id ?? row.map ?? DEFAULT_MAP;
  return enabled && contentChoice(prefs, 'map.' + map) !== false
    && contentChoice(prefs, 'ruleset.' + rulesetId(row.ruleset)) !== false;
}

export function packMenuVisible(prefs, bundledPacks, localPacks, currentPack, showAll) {
  return !!(showAll || currentPack || localPacks.some(p => contentChoice(prefs, 'pack.' + p.id) !== false)
    || bundledPacks.some(p => contentChoice(prefs, 'pack.' + p.id) === true));
}
