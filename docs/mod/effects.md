# 白兵战事件和战术

[玩法开发指南](development.md) · [钩子速查表](hooks.md)

这里的 `battle` 是两名武将交战的白兵战。双方分别是 `battle.side.a`（攻方）和 `battle.side.d`（守方）。一名主将和他的各支小队都在 `battle.units` 里。战争地图的计略另见[武将技能和战争计策](skills.md)。

## 白兵战的时间顺序

在 `register(mod)` 中用 `mod.on` 监听下表的同步事件。每个事件都有 `battle` 和 `round`。选阵时切换预览不会触发这些事件。手动控制、委任和运行整场白兵战的 `runAuto()` 共用这套时机。直接计算整场战争胜负的自动结算没有白兵战过程。

| 事件 | 时机 |
| --- | --- |
| `battle.start` | 正式部署一次，双方主将和选好的阵形均已确定，还没创建小队。 |
| `battle.deployed` | 双方小队都已就位，还没排第一次行动顺序。可以给指定小队挂效果，也来得及影响开局主动施计。 |
| `battle.roundStart` | 本回合第一次推进白兵战时触发一次。开局电脑和暂停中的玩家都可以在此之前使用战术。 |
| `battle.roundEnd` | 本回合包围、撤军判定之后，持续战术扣回合之前。正常结束、包围被俘和第 30 回合到时的 `partial` 为 false。已开始的回合被击杀、撤退等提前结束时，会在最终结算前补发一次，`partial` 为 true。 |
| `battle.end` | 白兵战结束后第一次取结果时触发，`result` 包含双方剩余兵力、体力、去向和结束原因。界面和战争地图再次取结果时不会重发。 |

用代码预览时调用 `battle.deploy({preview:true})`，正式部署调用 `battle.deploy()`。只在正式部署时建立行动队列。战前布置效果请用 `battle.start` 或 `battle.deployed`。如果开局战术直接决出胜负，就没有实际开始的行动回合。

## 战术点和持续回合

- `mod.modify('battle.tacticCost', fn)` 调整战术点消耗。玩家按钮、电脑判断和实际扣点共用 `battle.tacticCost('a', id)`，电脑查询第三个参数传 true。
- `mod.modify('battle.tacticDuration', fn)` 调整持续时间。咒缚、士气向上默认 4 回合，火矢、强弩默认 3 回合，均包括施放当回合。挑发、爆炎是即时战术，`battle.tacticDuration('a', id)` 直接返回 0。
- 两项数值均向下取整，最低 0。费用为 0 表示免费，回合数为 0 不保留持续状态。查询会因界面重绘或电脑选招重复执行，请勿在里面改变存档或抽随机数。
- `mod.on('battle.tacticUsed', fn)` 在实际使用战术后通知一次。战术点不足或已有持续战术导致无法施放时不通知。已支付但判定失败时也会通知。查看 `success`、实扣 `cost`、实际 `duration` 和 `event`。电脑挑发命中时，`event.ask` 表示等待玩家答复，答复不会重复扣点或通知。

这三处都有 `battle, round, side, officer, officerId, id, ai`。其中 `side` 是施放方对象，`side.key` 是 a 或 d，`id` 是战术标识，`ai` 表示本次由电脑选招。

```js
mod.modify('battle.tacticCost', (n, {id, officer}) =>
  id === 'fire' && officer.int >= 90 ? n - 2 : n);

mod.modify('battle.tacticDuration', (n, {id}) => id === 'xbow' ? n + 1 : n);

mod.on('battle.tacticUsed', ({id, success, officerId, state}) => {
  if (id === 'bind' && success) state.set('lastBinder', officerId);
});
```

战术标识为 `bind` 咒缚、`taunt` 挑发、`xbow` 强弩、`morale` 士气向上、`fire` 火矢、`blast` 爆炎。
