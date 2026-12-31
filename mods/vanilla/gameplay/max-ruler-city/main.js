import { t } from '../../../../engine/i18n/i18n.js';

// The original's ruler-select 秘技 (hold START, ↑↓←→ ×3 at 「クンシュを えらんでください」, before A):
// the player ruler's seat city starts maxed, every level. Read from the unmodified ROM in FCEUmm
// (research/player-commands-evidence.md): 金/米/人口/土地/后备兵 9999, 产业 999, 防灾/统治/宝 99.
// Officers and the faction's other cities are untouched; 土地 9999 is above the 999 development cap.
export function maxRulerCity(g) {
  const c = g.cities[g.factions[g.player].city];
  Object.assign(c, { gold: 9999, rice: 9999, pop: 9999, land: 9999, reserve: 9999, industry: 999, disaster: 99, gov: 99, treasure: 99 });
  g.cheat = true;
  return g;
}

export function register(mod) {
  mod.register('setup:level', {
    level:0, name:t('setup.cheat'), description:t('setup.cheat_tip'),
    sound:'sfx-chime', notice:t('setup.cheat_done'),
    sequence:Array(3).fill(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']).flat(),
    apply:maxRulerCity,
  });
}
