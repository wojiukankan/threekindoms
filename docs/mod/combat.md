# 武将和战斗接口

[开发手册](development.md) · [基础钩子](hooks.md)

## 属性和行动

用 `G.officerStat(game,id,key)` 或 `ctx.actions.officer.stat(id,key)` 读武将属性。普通属性走 `officer.stat`，体力上限 `maxHp` 和带兵上限 `troopCap` 分别走各自的数值钩子。读原始值可用 `game.officers[id]`。写加成时直接用回调的第一个参数，避免递归查询同一属性。

| 数值钩子 | 含义 |
| --- | --- |
| `officer.troopCap` | 默认 1000。分兵、征兵缺额、电脑和军团补兵共用 `G.troopCap(game,id)`，向下取整，最低 0。降低上限不主动删兵。超过千人仍按最多十队均分。 |
| `officer.expGain` | 调整一次训练或战斗实际获得的经验。 |
| `war.actionGain`、`war.actionCap` | 战争地图的每次行动力恢复量和上限。提供 field、war、side 及在场主将 unit。双方各有一份行动力，预测和实际恢复共用公式。单人移动消耗沿用 war.moveCost。 |
| `battle.tacticPoints` | 白兵战双方初始计策点。提供 battle、side 对象、officer。 |
| `battle.captureChance`、`battle.escapeChance` | 满足原版围降条件后被俘的概率、主将撤退时免于追击的概率，单位为百分数。战争整场自动结算的被俘率仍用 war.captureChance。 |

分兵可用 `actions.city.assignTroops(cid,id,delta)`，正负值各调整一批。分兵或电脑常规补兵实际改变人数时，`officer.troopsChanged` 提供 officer、city、before、delta、source。战损与直接修改士兵数不算分兵。

`actions.officer.equip(id,item)` 走换装流程，会登记已取得的限购装备。`G.changeEquipment(game,id,item,source)` 用于只换装备并发送通知，不改变限购标记。`unequip(id,'weapon'|'armor')` 换回该栏基础装备。换装、电脑购买或单挑掉落替换装备时，先通知 `officer.unequipped`（item 是旧编号，replacement 是新编号），再通知 `officer.equipped`（item 是新编号，previous 是旧编号）。同一件装备不触发卸下。

## 归属、命中与伤害

白兵小队本身没有武将编号。回调中的 `officerId` 和 `officer` 代表当前行动者所属武将，`targetOfficerId` 代表目标所属武将。武将 0 也是有效编号。单挑结束时 officerId 是胜者，平局可能没有胜者。

1. 普通攻击先发 `unit.beforeAttack`，提供 battle、attacker、target、ranged。
2. 原版伤害和 `battle.damage` 算完后，`unit.hitChance` 和 `unit.criticalChance` 依次决定命中和暴击，单位为百分数。默认 100、0，确定的结果不多抽随机数。`unit.criticalDamage` 的输入是两倍伤害。
3. 扣血后依次通知 `unit.attack` 和 `unit.afterAttack`。两者是同一次攻击，选一个统计即可。可读 hit、critical、damage（实扣）、source（melee、ranged 或 fire）和原有 event。未命中为 0 伤害。
4. 普攻击灭小队、击杀主将或爆炎击杀还会发 `unit.killed`。爆炎的 source 为 blast。被俘不算击杀。撤出地图时发 `unit.retreat`，主将追击结果见 event.pursuit。

`officer.factionChanged` 通知诱纳、战场倒戈和战后确认改属的俘虏，提供 previous、faction、officer 和 source。占城通知提供 commander、ids 和 source（empty 或 war），俘虏通知提供俘获方的 side、captorFaction、commander。指挥官代表领军一方，不能据此推断他亲手击败了每个俘虏。

## 结算和奖励

- `mod.modify('war.victoryReward',fn)` 调整胜方入城的钱粮。输入是胜方战后军资，按 resource 的 gold、rice 各算一次。提供 war、settlement、city、side、faction、主将 officer。结果取非负整数，入库仍受原有上限限制。守住城也算胜利。
- `mod.rules.register('duel.loot',fn)` 只在单挑确定斩杀后计算，previous 是原版或装备定义抽出的装备编号，无掉落为 null。可读 winner、dead 和胜者 officer，返回装备编号、null 或 undefined。换装统一通知，替换掉的一次性宝物不消耗原版标记。
- [兵种和电脑](troops.md)介绍单队、个人和全军的战力钩子、补给、将令与施计决策。

## 战争地图与白兵布阵

从战争地图正式发起一次交战，创建白兵对象、算完初始战术点后触发一次 `war.skirmishStart` 事件。参数为 `field, war, day, attacker, defender, battle`。attacker 和 defender 是本次接战的地图单位。随后可能反复预览阵型，最后才触发正式部署的 `battle.start`。电脑交战同样走这条路径，整场自动结算没有接战事件。

- 通过 `battle.field`、`battle.war` 查战场和本次战争。单独构造的练习战可以没有这些字段。不要把对象引用写进存档。
- 在 `battle.tacticPoints` 调用时就能读 `battle.side.a.faction` 与 `battle.side.d.faction`。单挑使用相同的两方数据。每方的 `fieldUnit` 指向本次交战的战争地图单位。白兵 a 表示先出手的一方，守城军主动接战时也可能为 a。判断势力用 faction，判断电脑操作用控制状态。
- 编成回调 `battle.composition` 也可读 `war, faction`。从白兵战传入时按所在方判断，整场自动战斗、战场耗粮或出征估粮按战争攻守方判断。未提供战争信息时可能为空。也可在 `G.troopComposition` 的第三个参数显式传入这两个值。

### 调整开局位置

`mod.rules.register('battle.deployPosition', fn)` 在双方主将与小队生成后、应用自带效果前，按战场单位顺序逐个查询。回调收到 `battle, unit, side, officer, officerId, faction, preview, previous`。side 为白兵一方对象，previous 初值是 `[x,y]`。返回坐标对或沿用前一个结果。可用 `battle.passable(unit,x,y)` 查询空位与地形。越界、占用或不能通过的目标保留原位，先落位的单位占据新格。预览和正式部署用同一规则，勿在这里抽随机数、发奖励或消耗次数。需要一次性处理时放在 `battle.deployed`。

## 反击与白兵体力恢复

- `unit.basePower` 是数值钩子。普通攻击已算完士气、弓兵远近战折损与火矢，尚未代入兵力和装备。回调收到 `battle, attacker, target, ranged, counter, officerId, targetOfficerId`。结果向下取整，最低为 0。要改最后的伤害仍用 `battle.damage`。
- `mod.rules.register('unit.counterAttack', fn)` 在普通近战结束、双方仍在场且相邻时查询。返回 true 立即由受击者还击，默认 false。此时 `unit` 和 `officerId` 是准备还击的一方，`target` 是原出手者，`event`、`hit`、`critical` 和实扣的 `damage` 描述原攻击。未命中也会查询，可按 hit 决定。远射、爆炎、单挑与反击本身不触发此规则。
- 反击按反击方当前兵力走普通攻击流程，照常计算命中、暴击、经验、击灭或被俘。它不占用任何行动或攻击次数。反击的命中、伤害、攻击事件及普攻击灭事件带 `counter:true`，需要区分来源时读这个值。原动作的 `event.counter` 保存返回的攻击事件，界面先后播放两击。击灭后要追加动作可用 [grantAction](action-limits.md)。
- 白兵中用 `battle.recoverHp('a' 或 'd', amount, source)` 恢复主将体力。返回实际增加量，同步更新棋盘和战斗状态，战后统一写回。恢复量向下取整，不超过本局有效体力上限，预览、退场和战斗结束后不生效。击败敌方主将的最后一击仍允许攻击方在 `unit.afterAttack` 中恢复体力，此时战果还未写回。实际增加后触发 `battle.hpRecovered`，提供 `battle, round, side, unit, officer, before, gain, source`，side 为一方对象。按造成的伤害计算恢复量时，读取 `unit.afterAttack` 的 damage 即可，无需再监听 unit.attack。

## 恢复小队兵力

`battle.recoverTroops(unit, amount, source)` 恢复本场仍在场的士兵小队，返回实际恢复人数。数量向下取整，以该队布阵时的 `unit.startHp` 为上限。各队人数可能不同，也可能超过 100。预览、已被消灭或撤退的小队、主将以及结算后的调用均返回 0。击败主将的最后一击仍可在攻击方的 `unit.afterAttack` 中恢复。

实际恢复后触发 `unit.troopsRecovered`，提供 `battle, round, side, unit, officer, officerId, before, gain, source`。攻击结算期间的恢复记在攻击事件 `event.recoveries` 中，每项为 `{unit,gain}`，命中演出同步更新兵力。战后按剩余人数统一写回武将，战损按净损失计算。

```js
mod.on('unit.afterAttack', ({battle, attacker, damage}) => {
  if (attacker.kind !== 'gen' && damage > 0)
    battle.recoverTroops(attacker, damage / 10, mod.id);
});
```
