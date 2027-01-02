# 白兵普攻的穿透与多目标

原版普攻仍只打一个目标。模组可以用 `unit.attackTargets` 让一次普攻波及其他敌人。手动白兵和电脑白兵走同一套结算，适用于主将和士兵小队。单挑、计策和跳过棋盘的简化战斗各走原有流程。

## 查询射线和命中范围

- `battle.attackRay(attacker, target)` 返回同一射线上的敌人，按从近到远排列，包含首目标。也可传方向，例如 `battle.attackRay(attacker, [1, 0])` 查正右方。
- 只沿上下左右四个方向，射程从攻击者所在格算起，使用 `battle.attackRange(attacker)` 的最终值。友军可以穿过，墙、地图边界或紧贴攻击者的敌人会挡住这条射线。退场和死亡单位不参与。传入的敌人若不是射线上首个可射目标，返回空数组。
- `battle.attackTargets(attacker, target, ranged)` 返回预计会打到的 `[{unit, scale}]`。第三个参数可省略，贴身按近战处理。近战副目标限攻击者上下左右相邻的敌人，两名主将贴身时保留单挑规则。远射副目标限该射线上的后排敌人。
- 查询不会扣行动、造成伤害或抽取随机数。要判断当前还能选谁，先查 `battle.getAvailableTargets(attacker)`。穿透不会让玩家或电脑直接选中被挡住的敌人。

## 添加副目标

下面的示例只在有第二个敌人时追加一次伤害，倍率为 0.7。安装数值钩子本身不会开启穿透。

```js
mod.rules.register('unit.attackTargets', ({ ranged, ray, previous }) => {
  if (!ranged || !ray[1]) return previous;
  return [...previous, { unit: ray[1], scale: 0.7 }];
});
```

规则收到 `battle, unit, attacker, target, ranged, ray, previous`。其中 `unit` 和 `attacker` 都是攻击者，`target` 是主目标，`ray` 在近战时为空数组。近战可用 `battle.adjEnemies(attacker)` 查相邻敌人。回调可能在预览时执行，请保持只读，避免在这里抽随机数、扣次数或再次调用 `battle.attackTargets`。

`previous` 初值是 `[{unit:target, scale:1}]`。返回新数组可调整其他模组传来的副目标，返回 `undefined` 沿用上一结果。每项可写单位本身，也可写 `{unit, scale}`。倍率默认为 1，须为大于 0 的有限数。同一单位只取首个有效倍率。主目标总是最先结算，倍率固定为 1。远射按从近到远、近战按相邻格顺序处理，忽略不在范围内的单位。

## 伤害和事件

1. 出手时确定目标。主目标未命中则结束波及，主目标小队被消灭仍可穿透。每名副目标分别计算防御、兵种克制、火矢、命中和暴击。副目标在 `battle.damage` 后乘 `scale`，再经数值钩子 `unit.secondaryDamage`，最后向下取整、计算暴击及实际扣减。
2. 各目标依次触发 [普攻事件](combat.md)，包括 `unit.beforeAttack`、`unit.attack`、`unit.afterAttack` 和适用时的 `unit.killed`。攻击事件、基础威力、兵种攻防与克制、命中和伤害钩子均可读取 `secondary`、`primaryTarget`、`scale`。主目标的 `secondary` 为 false。只想每次出手触发一次的效果，可以排除 `secondary` 和 `counter`。
3. 副目标按实际扣减计算经验，战后按真实战损统一结算战绩。击败主将按原有死亡、俘虏规则处理，战斗一旦结束便停止后续伤害。副目标不会再扩散、反击或扣除额外行动。所有目标处理完毕后，仍在场且相邻的近战主目标才有机会还击。[连射](action-limits.md)的每一箭都是一次普攻。
4. 最终返回的主攻击事件有副目标时带 `secondaryHits` 数组。每项都是独立攻击事件，包含 `secondary:true, primaryTarget, scale` 和该次实际伤害 `dmg`。主目标自己的 `unit.afterAttack` 触发时副目标尚未结算。战场依次播放穿透或近战波及、受击、兵力恢复与退场。

例如让骑兵受到的副目标伤害再减半，直接调整已经乘过倍率的值即可。

```js
mod.modify('unit.secondaryDamage', (damage, { target }) =>
  target.kind === 'cav' ? damage / 2 : damage
);
```
