# 白兵行动次数与追加行动

[兵种与编成](troops.md) · [白兵战事件](effects.md) · [手动控制器](hooks.md#ui)

## 每回合可行动几次

兵种的 `actions` 经 `unit.actionCount` 调整后决定基础行动总次数。每个位置可用来移动一格、攻击一次或待机。以下字段可在 `mod.troops.register` 里选填，也可由规则按小队或主将调整。

| 字段 | 含义 |
|---|---|
| `maxMoves` | 本回合可以移动几次。退出战场也算一次移动。 |
| `maxAttacks` | 本回合共享的攻击次数，近战和远射合计。 |
| `maxMeleeAttacks`、`maxRangedAttacks` | 在共享次数内各自的上限。主将接触发起单挑算一次近战，单挑中各招不重复扣。 |
| `extraMoves` | 在基础次数和可移动次数上额外加几次，不增加可攻击次数。可以先移动再攻击，也可以先攻击再移动。 |
| `volley` | 设为 `true` 启用原地连击。本回合移动后不能攻击，攻击后不能移动。首次主动攻击后若还剩攻击次数，自动追加一击。 |

默认不另外限制次数，额外移动为 0。上限向下取整，负数按 0。总次数与各项上限同时生效。例如总数 3、移动上限 2、攻击上限 1，可先走一步、打一击、再走一步。若总数只有 2，就只能完成其中两步。未命中也算攻击，待机只消耗一个行动位置。查询、切换预览和暂停取消选格不扣次数。主将被咒缚时仍然不能移动。

`mod.rules.register('unit.actionLimits', fn)` 在正式布阵、换回合建立行动队列时收到 `battle, round, unit, count, previous`。count 是经过调整的基础行动总数。返回新对象时展开 previous 保留其他模组的设置。普通兵种和主将都可以使用。

「精锐兵种」的弩兵设置 `actions:1, maxMoves:1, maxAttacks:2, volley:true`。只有点攻击才会安排第二击。两击分别判定命中、伤害和反击，首击落空也会追击。只要原目标还活着，第二击就锁定它，不再调用手动选格或电脑选敌。原目标被击灭后按当前射程和遮挡重新选敌，手动模式由玩家点选，其他模式由电脑选择。没有合法目标就结束。反击不会触发连击。

骑射兵用 `actions:2, maxRangedAttacks:1`。移动和近战共用总次数，只有远射额外受限。吕布「飞将」将总次数提高到 3，保留远射上限。马超「铁骑」通过 `ignoreLimits:true` 追加独立行动，允许再次远射。

```js
mod.rules.register('unit.actionLimits', ({ previous, unit }) => {
  if (unit.kind === 'gen') return { ...previous, extraMoves:(previous.extraMoves ?? 0) + 1 };
});
```

## 当前可选动作

手动控制器调用 `battle.getAvailableMoves(unit)` 和 `battle.getAvailableTargets(unit)` 就能得到剩余次数允许的选项。当前行动时读 `battle.actionState(unit)` 获取快照。

- `actionsLeft` 包含正在选择的这一步。`movesLeft, attacksLeft, meleeLeft, rangedLeft` 是计入总次数后的剩余额度。实际可走格和可攻击目标还要看地形、站位和射程。
- `moves, attacks, melee, ranged` 是本回合已经执行的次数，包括额外行动。普通攻击进入 `unit.beforeAttack` 时已计入本击。
- `extra`、`source`、`ignoreLimits` 表示这一步是否由追加行动产生、来自哪里、是否独立于常规次数。

主将远射敌将时按远射扣次数，只有近身才会进入单挑。手动选格途中暂停时，界面调用 `battle.cancelChoice()` 把当前行动放回队首。再次选择时会保留追加来源和独立额度。

`mod.rules.register('ai.battleAction', fn)` 在按将令自动执行的每个非退却行动触发。参数有 `battle, round, unit, cmd, remaining, moves, attacks, previous`。remaining 是上述快照，moves 为坐标对列表，attacks 为包含 unit 和 ranged 的目标列表。可按手动控制器的格式返回 `{type:'move',x,y}`、`{type:'attack',target:attacks[0].unit}` 或 `{type:'wait'}`。返回 undefined 沿用上一条规则，没有选择时继续原版判断。无效选择按待机处理。整场战争直接结算不执行小队行动。

## 追加一步

正式战斗进行中调用 `battle.grantAction(unit, {source, ignoreLimits, defeated})`，成功时返回 true 并把该单位插入下一行动位置。原有待执行动作仍保留。source 建议使用带模组 ID 的来源名。

在 `battle.deployed` 或电脑新回合战术结算中追加的行动，会排在本回合的普通行动之前。若接连追加多步，最后追加的一步最先执行。

默认这一步也消耗剩余的移动或攻击次数。设置 `ignoreLimits:true` 时仅这一步可以独立移动或攻击，不改变普通额度，仍遵守地形、射程等规则。一般追加每队每回合一次。由击灭触发时，传入 `unit.killed` 的目标对象作为 defeated，同一场白兵战中每个已击灭的敌人只可用于追加一次，新的击灭可继续追加。阵亡、退场单位不会再行动。
