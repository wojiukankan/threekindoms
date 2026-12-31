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

## 给白兵战添加效果

`mod.effects.register` 登记效果，返回带 MOD 名的完整键，例如 `my-mod/focus`。只有调用 `battle.addEffect` 后才生效。效果只跟着当前白兵战，不会写进武将基础属性，下场白兵战从空白状态开始。

下例让攻方弓兵在前两个回合每轮多行动一次。请把代码放进 `register(mod)`。如果改成监听 `battle.roundStart`，当轮行动顺序已经排好。

```js
const focus = mod.effects.register({
  id:'focus', name:'专注', badge:'专', description:'每层多行动一次',
  duration:2, stacking:'stack', maxStacks:2,
  modifiers:{
    'unit.actionCount':(count, {effectStacks}) => count + effectStacks,
  },
});

mod.on('battle.deployed', ({battle}) => {
  battle.addEffect(focus, {source:'training', side:'a', kind:'arc'});
});
```

和特性一样，定义可写 `modifiers`、`on` 和 `when`。回调只在有匹配效果时运行，`effectStacks` 是总层数，`effectStrength` 是总强度。默认依次看 `unit`、`attacker`、`event.u` 和 `side`。给防守者减伤时写 `actor:ctx => ctx.target`。没有指定对象的回合事件按全场汇总，一次只调用一遍。

### 效果作用在哪些人身上

| 传给 `addEffect` 的参数 | 范围 |
| --- | --- |
| `{}` | 全场 |
| `{side:'d'}` | 守方全军。也可以传 `battle.side.d` 作为 side 的值 |
| `{kind:'arc'}` | 双方所有弓兵 |
| `{side:'a', kind:'inf'}` | 攻方步兵 |
| `{unit:battle.units[1]}` | 当前战斗里的这个小队 |
| `{side:'a', kind:'gen'}` | 攻方主将 |

`source` 用于区分装备、技能和其他来源，省略时等于效果键。不同来源各自计时、各自叠加。查询小队时会合计所有覆盖它的效果，包括全场和全军效果。查询一方时会合计覆盖该方及其下属小队的效果。省略筛选条件时查询整场。

```js
const unit = battle.gen('a');
battle.addEffect(focus, {unit, source:'banner', duration:3, cooldown:4});
battle.hasEffect(focus, unit);
battle.getEffectStacks(focus, {unit, source:'banner'});
battle.getEffectStrength(focus, unit);
battle.removeEffect(focus, {unit, source:'banner'});
battle.getEffectCooldown(focus, {unit, source:'banner'});
```

移除时只删除与指定条件相符的记录，返回删除条数。例如指定 `unit` 不会清除全军效果，指定 `source` 会删除这个来源在所有匹配对象上的效果。仅传效果键就会移除该键的所有来源，包括同名主动战术。

查询效果时，游戏先按完整键找到对应的记录，再检查来源和作用范围。请用 `battle.addEffect` 和 `battle.removeEffect` 管理效果，直接改 `battle.modEffects` 数组或记录的键会让查询和实际显示不一致。只想判断某个小队是否有该效果，可以调用 `battle.hasEffect(key, unit)`，它也会计入原版主动战术。

### 计时和叠加

在定义或添加时指定 `duration`、`cooldown` 和 `stacking`，添加时的选项优先。持续时间默认 1 回合，冷却默认 0。两者都从生效当轮开始，在回合结束时减一。冷却期间对同一来源、同一目标再次添加会返回 `undefined`，不会改变已有状态。提前移除效果不会重置冷却。正常添加会返回生效的记录。

`stacks` 是初始层数，`strength` 是每层强度，两者默认都是 1。`maxStacks` 限制单条记录的层数，默认不限。同一效果、来源和作用范围再次相遇时，按下表处理。

| stacking | 处理方式 |
| --- | --- |
| `refresh` | 默认方式，替换为这次的强度、层数和持续时间 |
| `extend` | 延长剩余时间，保留原来的强度和层数 |
| `stack` | 叠加层数和相应强度，到上限后不再增加，剩余时间取较长者 |
| `independent` | 每次新增一条，各自到期 |
| `max` | 保留总强度较高的记录。相同时保留较长的剩余时间 |
| `permanent` | 本场常驻。也可以给其他叠加策略加 `permanent:true` |

主将卡显示效果、层数和剩余回合，常驻显示 ∞。小队只显示自己受到的效果标记。`badge` 适合一个字，省略时用名字首字。`bad:true` 标记负面效果，`hidden:true` 隐藏标记。多语言名称和说明可用 `mod.t` 提供。

### 和主动战术一起用

三个原版战术可以直接作为效果键使用，无需登记。主动战术来源为 `tactic`，额外效果请使用其他来源。主动战术仍占用原来的战术位置，额外效果既不消耗战术点，也不占这个位置。两者在小队和主将卡上分开显示，各自到期。

| 键 | 额外效果的默认强度 | 主动与被动同时存在时 |
| --- | --- | --- |
| `xbow` | 弓兵射程加 2 格 | 主动再加 2 格。手动选敌和电脑选敌共用 `battle.xbowBonus(unit)` |
| `fire` | 弓兵远射火矢强度加 1 | 仍只抽一次原版火矢随机数，乘以总强度后向下取整。近战不触发 |
| `morale` | 攻击计算中的基础值加 5 | 主动保留原版随机增量，额外强度另加。任一来源结束不清除另一来源 |

```js
mod.on('battle.deployed', ({battle}) => {
  battle.addEffect('xbow', {side:'a', source:'equipment', strength:1, permanent:true});
});
```

此时攻方弓兵平时射程 5 格，发动强弩后达到 7 格，主动战术到期后回到 5 格。

## 获得和移除通知

`battle.effectApplied` 在添加、刷新、叠加和原版持续战术生效后通知。未付费、未命中、效果时长为零或尚在冷却时没有新增效果通知。`battle.effectExpired` 在倒计时结束（reason 为 expired）或调用 removeEffect 主动移除（removed）后通知。战斗结束时清理整场常驻效果请监听 battle.end。

上下文提供 battle、round、id、source、side（a、d 或全场时为空）、unit（限指定单位时）、reason 和 effect。原版战术的来源是 tactic，常驻特性和装备可另设来源。相同键的不同来源独立通知。咒缚的 side 标识施术方。

同一批到期的效果和冷却先一起清除，再按效果添加顺序发出通知。比如两项效果同时到期，第一条通知里已经查不到第二项旧效果。此时重新添加第二项，新效果保留完整时长，随后收到的第二条通知仍描述已到期的旧记录。要区分这两者，可以查看通知的 `effect` 和当前的 `battle.getEffectStacks(id, unit)`。

同一事件中，前一个回调增删效果，后面的回调会立即按变动后的状态判断是否生效。只刷新持续时间或叠加层数时，原有记录的显示顺序不变。
