# 武将特性

[玩法 MOD 开发指南](development.md) · [可用事件和数值](hooks.md)

特性可以跟着武将走。比如一段防御加成，可以让某人天生就有，也可以在这局游戏里临时授予。先在 `register(mod)` 里定义效果，再指定谁拥有它。

```js
export function register(mod) {
  mod.traits.register({
    id:'guard', name:'善守', personal:true, maxLevel:3,
    actor:({battle,target}) => battle.side[target.side].id,
    modifiers:{
      'battle.damage': (damage,{trait}) => Math.max(0,damage-trait.level)
    }
  });
  mod.traits.assign('guan_yu','guard',2);
}
```

这里按白兵战受击方的武将判断。关羽的部队受到普通攻击时少掉 2 点兵力或体力。整场自动结算不会模拟白兵攻击。

- `personal:true` 表示只给持有人生效。只在游戏中途授予时也要写，避免第一次授予前影响所有人。以前写的全局特性仍按自己的 `when` 判断。
- `assign` 在加载时分配，等级可省略，默认 1。可传人物 key、编号或武将对象。建议用人物 key，同一人物在不同剧本中的编号可能不同。重复分配取较高等级。
- `actor` 可以自己指定这次检查谁，返回武将对象、编号或人物 key。省略时依次查事件里的武将、单位、执行人、攻击者、白兵小队所属的武将。城市类事件可以写 `actor:ctx=>ctx.governor`。
- 持有人匹配后才检查 `when`。`when`、`on` 和 `modifiers` 可以读 `ctx.trait.officerId`、`ctx.trait.key` 和 `ctx.trait.level`。没有持有人时不会触发个人效果。

## 在本局中授予和撤销

新局或读档准备好以后，在事件或按钮里拿到 `ctx` 即可使用。下面的代码假设定义特性的 MOD 名叫 `army`。在自己 MOD 里可以把 `'army/guard'` 简写成 `'guard'`。跨 MOD 分配或查询要写完整名字。

```js
const {traits} = ctx;
traits.add(0, 'army/guard');                // 永久 1 级
traits.levelUp(0, 'army/guard');            // 永久升到 2 级
traits.add(0, 'army/guard', {level:3, source:'camp', months:2});
traits.getLevel(0, 'army/guard');           // 3
traits.remove(0, 'army/guard', 'camp');     // 只收回本 MOD 的营地奖励
traits.getLevel(0, 'army/guard');           // 2
```

| 接口 | 用法 |
| --- | --- |
| `add(武将,特性,选项)` | 第三个参数可直接传等级，也可传 `{level,source,temporary,months}`。常驻和限时默认来源分别为 `'permanent'`、`'temporary'`。相同 MOD 的同名来源重复授予取更高等级，重新计算期限。 |
| `levelUp(武将,特性,级数,来源)` | 默认升 1 级。升级已有来源，保留到期时间。没有永久记录时可在天生等级上升级。`maxLevel` 限制最高等级。 |
| `remove(武将,特性,来源)` | 指定来源只删本 MOD 的这份奖励。不传来源会清除各 MOD 的授予记录，并在本局取消天生分配。 |
| `has(武将,特性)`、`getLevel(武将,特性)` | 返回是否持有、当前有效等级。未持有时为 `false` 和 `0`。 |
| `listOf(武将)` | 每项含 `key, name, level, sources`。`sources` 列出来源 MOD、来源名、等级和期限等信息。 |

同一特性有多个来源时只生效一次，取最高等级。`months:2` 包含当月和下月，隔两个月的月初失效。`temporary:true` 不写月数时由授予者在合适的事件里撤销，例如战斗结束。临时效果也随存档保存，中断战斗不会丢失。

增删和升级返回是否真的改了记录。有变化时发送 `officer.traitChanged`，可读 `officer, officerId, key, action, source, before, level`。`action` 是 `add`、`update`、`remove` 或 `expire`。同时到期的来源合并通知一次，可读 sources。低等级来源变动时，有效等级可能没变。监听时需要区分来源，避免自己反复授予。

天生分配和效果函数留在 MOD 里。本局记录只存武将编号、特性键、等级、来源、期限和是否取消天生分配，放在定义方的 `game.mods[模组ID].traits`。停用定义方或授予方时相应效果暂停，存档保留。读旧档不会追补过去的奖励。

## 多个特性和封号一起使用

引擎在本局首次查询某位武将时整理他持有的个人特性和封号。后续同类事件只检查已持有的条目、全局条目和自定义 `actor` 的条目。只有持有人需要的回调才创建上下文。`when` 仍会读当时的兵力、城市或战况。不会把武将的最终属性缓存到下一次行动。

- 用 `personal:true` 明确声明个人特性。普通全局特性第一次在本局授予个人时，其他武将也会按新归属重新判断。
- 授予、升级、移除和到期都会更新归属。封号带来的特性也一起更新。一个回调撤销了某个特性，排在后面的回调会立即看到结果，已经执行过的回调不会重跑。
- 每个存档独立建立索引。请用 `ctx.traits` 和 `ctx.titles` 操作，直接修改存档内部字段可能使索引过期。
- 默认持有人是当前行动武将。如果要让守方武将的特性在受击时生效，可以提供 `actor:ctx => ctx.targetOfficerId`。这类条目需要在事件发生时确定持有人。

## 武将封号

`mod.titles.register` 定义封号。一个武将可以有多个封号，同一封号也可以给多个人。加上 `unique:true` 才是全局只有一个人能持有。想把唯一封号转给别人，先撤销原持有人的封号。

```js
export function register(mod) {
  mod.titles.register({
    id:'duelist', name:'单挑名将', unique:true, maxLevel:3,
    condition:({stats,officerId}) => stats.get(officerId,'duel.wins') >= 20,
    bonus:{war:1},
    modifiers:{
      'duel.damage': (damage,{title}) => damage + title.level
    }
  });
}
```

这个例子在武将统计变化时检查单挑胜场。达到 20 场获得一级封号，每级增加 1 点有效武力和 1 点单挑伤害。武将档案的基础武力不会改变。想让封号自动升级，可以让 `condition` 返回目标等级，比如每 20 胜升一级，返回 `Math.floor(stats.get(officerId,'duel.wins') / 20)`。

- `condition` 只在检查时执行。返回 `true` 表示授予一级，返回正数表示授予指定等级。已经持有相同或更高等级时不会重复授予。条件不再满足时保留已有封号。需要收回时调用 `revoke`。
- 默认监听 `officer.statChanged`。可以用 `events:['officer.levelUp']` 换成其他事件，或写 `events:[]` 只手动检查。事件里没有武将编号时，可用 `actor` 指出检查谁。单挑结束默认检查胜者。bonus 始终按被查询武将计算。条件里只查询数据。发放封号带来的其他事件若又检查同一人的同一封号，不会再次发放。
- `bonus` 写每级加成，例如 `{war:2,int:1}`。需要根据战斗情况决定数值时，用 `modifiers`。`when`、`actor` 和 `on` 与个人特性用法相同，回调里读 `ctx.title.officerId`、`ctx.title.key` 和 `ctx.title.level`。
- `traits:['army/guard',{id:'army/rider',level:2}]` 表示附带两个特性。前者跟封号同级，后者固定二级。撤销封号只取消这份来源，其他封号和武将自己获得的特性照常生效。
- 武将详情自动显示封号名和等级。`display:false` 可以隐藏默认显示，也可以提供 `display:({title})=>({label:'战绩',value:title.level})` 自定义显示。要展示多项说明，可用 `mod.ui.officer.tabs` 配合 `ctx.titles.listOf(officerId)`。

| 本局接口 | 用法 |
| --- | --- |
| `ctx.titles.grant(武将,封号,等级)` | 授予封号或提升到指定等级，默认 1 级。 |
| `ctx.titles.levelUp(武将,封号,级数)` | 提升已有封号，默认升 1 级。 |
| `ctx.titles.revoke(武将,封号)` | 撤销封号。以后再次满足自动条件时仍可获得。 |
| `ctx.titles.check(武将,封号)` | 立即复核一次条件。省略封号时检查所有启用的自动条件。开局或读旧档时如需按已有战绩补发，可在 `new` 或 `load` 里调用。 |
| `ctx.titles.has(武将,封号)`、`ctx.titles.getLevel(武将,封号)` | 查询是否持有、当前等级。未持有时等级为 0。 |
| `ctx.titles.listOf(武将)` | 列出所有持有的封号，每项含 `key, name, level, traits`。 |

跨 MOD 使用完整键，例如 `'court/duelist'`。授予、提升、撤销、复核都返回是否发生变化。变化后发送 `officer.titleChanged`，其中 `action` 为 `grant`、`upgrade` 或 `revoke`，另有 `officer, officerId, key, before, level`。封号按定义方写在 `game.mods[模组ID].titles`，只存封号键、武将编号和等级。读档恢复已有封号不会重发通知。

如果一种特性只通过其他模组或封号授予，定义方应加 `personal:true`。这样授予来源关闭后特性就不会再生效。老模组仅有 when 的特性仍按原来的全局规则计算。
