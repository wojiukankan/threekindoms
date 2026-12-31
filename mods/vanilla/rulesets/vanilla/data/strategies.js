import { t } from '../../../../../engine/i18n/i18n.js';

// 16 计略 (6.3): name, player cost, AI cost (AI decides with the player table, then pays its own). The name is looked up when read
// (locales field.strat_<key>), so STRATS[id].name is in the language shown.
export const STRAT_KEYS = ['fire', 'trap', 'decoy', 'waylay', 'torrent', 'fire_arrows', 'feint_strike', 'wildfire',
  'win_over', 'rockfall', 'chain', 'ten_ambush', 'flood', 'repeater', 'inferno', 'qimen'];
export const STRATS = [
  [6, 6], [5, 5], [4, 4], [6, 6], [7, 7], [8, 8], [8, 8], [8, 12],
  [10, 10], [9, 9], [9, 9], [10, 15], [10, 14], [8, 15], [12, 25], [10, 20],
].map(([cost, ai], id) => ({ id, get name() { return t(`field.strat_${STRAT_KEYS[id]}`); }, cost, ai }));
// What each 计略 does and where it can be cast (`legal` below, `cast` for the effect), for the 计略 menu's tips
// (feedback R10, 2026-11-02): `does` is the effect, `where` the condition on the target or on the caster (field.does_<key>,
// field.where_<key>, looked up when read).
export const STRAT_INFO = STRAT_KEYS.map((k) => ({ get does() { return t(`field.does_${k}`); }, get where() { return t(`field.where_${k}`); } }));
