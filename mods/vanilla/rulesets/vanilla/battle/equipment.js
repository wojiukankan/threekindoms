import { changeEquipment } from '../commands.js';
import { rule } from '../../../../../engine/core/ruleset.js';
import { mods } from '../../../../../engine/mod/runtime.js';
import { data, entityId, entityKey, isRuler } from '../../../../../engine/core/game/context.js';
import { namedRewards, rulerReward } from '../data/duel-rewards.js';

const armorOffset=24;
export function battleEquipment(g,officer) {
  const rows=data().equipment, weapon=rows[officer.weapon], armor=rows[armorOffset+officer.armor];
  const stats={atk:weapon?.atk||0,def:armor?.dfn||0,wgrp:Math.floor(officer.weapon/8),
    weight:(weapon?.weight||0)+(armor?.weight||0)};
  for (const {value} of mods.entries('definition:equipment')) {
    if (!value.bonus || !value.base || (value.base!==weapon?.key && value.base!==armor?.key)) continue;
    for (const k of ['atk','def','weight']) stats[k]+=value.bonus[k]??0;
  }
  return stats;
}

// Named drops take precedence even when the level or chance test fails.
export const duelLoot = rule('duelLoot', function duelLoot(g,winner,dead,r) {
  const original=rollLoot(g,winner,dead,r);
  const item=mods.has('duel.loot') ? mods.rule('duel.loot',g,original?.eq??null,
    {winner,dead,officer:g.officers[winner]}) : original?.eq;
  if (!Number.isInteger(item) || !data().equipment[item]) return null;
  if (original?.eq===item && original.once) g[original.once]=true;
  changeEquipment(g,winner,item,'duel');
  return item;
});

function rollLoot(g,winner,dead,r) {
  const officer=g.officers[winner], who=entityKey('officers',dead);
  let rule=namedRewards[who];
  for (const {value} of mods.entries('definition:equipment')) {
    if (value.drop?.from===who && value.base && who) rule={item:value.base,chance:value.drop.chance,maxLevel:value.drop.maxLevel};
  }
  rule??=isRuler(g,dead) ? rulerReward : null;
  if (!rule || (rule.once && g[rule.once]) || officer.level>rule.maxLevel) return null;
  if (rule.chance!=null && r(100)>=rule.chance) return null;
  const eq=entityId('equipment',rule.item);
  if (eq==null) return null;
  return {eq,once:rule.once};
}
