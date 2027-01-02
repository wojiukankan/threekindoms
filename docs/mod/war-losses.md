# 战争兵损与战后预备兵

[开发指南](development.md) · [战争事件](hooks.md#combat) · [战斗与战后奖励](combat.md)

## 查看双方实际兵损

在 `war.end` 读 `settlement.losses`。其中 `att` 是攻方损失人数，`def` 是守方损失人数。守方主动出击时仍算守方。武将中途倒戈，倒戈前的损失计入原阵营，之后的损失计入新阵营。

```js
mod.on('war.end', ({ settlement, result }) => {
  const losses = settlement.losses;
  if (!losses) return;
  const winner = result.winner;            // 胜方势力编号
  const enemy = losses[settlement.loser]; // 败方兵损
  const credited = settlement.reserveReward?.gain ?? 0;
  // 将需要的数据记入本模组的战报。
});
```

- 白兵战按每次交战结算时实际减少的士兵数累计，已恢复的士兵不算损失。计策按实际扣兵累计，包括波及、追加、伏击命中和逐日伤害。摆下伏兵主动投入的 100 人不计。
- 整场自动战按实际扣兵数累计。武将阵亡、被俘、下野、撤出或倒戈时，剩下的士兵不再折算成损失。武将体力、粮草和预备兵变化也不计入兵损。
- 军团的手动战和自动战采用同一口径。直接占领空城不经过战争结算。自定义计策应使用引擎提供的 `loss` 方法，直接写士兵字段不会自动计入。

## 给胜方增加预备兵

`mod.modify('war.reserveReward', fn)` 在战后安置完武将、确定胜方战城后结算一次，初值为 0。攻城成功就发往攻下的城，守城成功就发往守住的城。它独立于金米奖励 `war.victoryReward`。

```js
mod.modify('war.reserveReward', (amount, { enemyLosses }) =>
  amount + enemyLosses / 10);
```

示例按敌军损失的十分之一增加预备兵。各模组依次修改同一个数，最后统一向下取整，最低为 0，再按 `city.statCap` 的 `reserve` 上限入库。原版上限是 10000 人，已有超额库存会保留。回调只返回数值，避免再手动给城市加兵。

| 回调字段 | 含义 |
| --- | --- |
| `war`、`settlement` | 本场战争和安置结果。军团出征可读 `war.corpsId`。 |
| `side`、`faction` | 胜方阵营 `att` 或 `def`，以及胜方势力编号。 |
| `city`、`cityId` | 获得奖励的战城及其编号。 |
| `officer`、`officerId` | 胜方开战时的主将。全体开战名单为 `war[side].ids`，其中可能包含后来阵亡或离队的人。 |
| `losses`、`ownLosses`、`enemyLosses` | 攻守双方兵损、胜方兵损、败方兵损。 |

实际结算可在 `war.end` 或 `mod.ui.war.results` 中读取，`result` 和 `settlement` 都有 `losses` 和可选的 `reserveReward`。奖励记录包含申请人数 `requested`、原库存 `before`、战后库存 `after`、实际到账 `gain` 和上限 `cap`。例如请求 120 人，库存已达 9970 人，则实际到账 30 人。战报只展示结果，重复查看不会再次发放。

## 战场中断和旧档

在开战前订阅 `war.end`、`war.victoryReward`、`war.reserveReward` 或注册 `mod.ui.war.results` 中任一项，原版规则集就会记录 `war.losses`。战场中断时两个计数会随战争一起保存，恢复后接着累计。没有上述订阅时不会新建统计。

旧中断档若缺少计数，本场的 `losses` 和 `reserveReward` 留空，不估算过去的兵损。下一场正常记录。只查看统计时无需注册奖励。

[接口测试](../../tests/mods/n05-war-losses.test.mjs)
