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
| `add(武将,特性,选项)` | 第三个参数可直接传等级，也可传 `{level,source,temporary,months}`。默认来源为 `'permanent'`。相同 MOD 的同名来源重复授予取更高等级，重新计算期限。 |
| `levelUp(武将,特性,级数,来源)` | 默认升 1 级。升级已有来源，保留到期时间。没有永久记录时可在天生等级上升级。`maxLevel` 限制最高等级。 |
| `remove(武将,特性,来源)` | 指定来源只删本 MOD 的这份奖励。不传来源会清除各 MOD 的授予记录，并在本局取消天生分配。 |
| `has(武将,特性)`、`getLevel(武将,特性)` | 返回是否持有、当前有效等级。未持有时为 `false` 和 `0`。 |
| `listOf(武将)` | 每项含 `key, name, level, sources`。`sources` 列出来源 MOD、来源名、等级和期限等信息。 |

同一特性有多个来源时只生效一次，取最高等级。`months:2` 包含当月和下月，隔两个月的月初失效。`temporary:true` 不写月数时由授予者在合适的事件里撤销，例如战斗结束。临时效果也随存档保存，中断战斗不会丢失。

增删和升级返回是否真的改了记录。有变化时发送 `officer.traitChanged`，可读 `officer, officerId, key, action, source, before, level`。`action` 是 `add`、`update`、`remove` 或 `expire`。低等级来源变动时，有效等级可能没变。监听时需要区分来源，避免自己反复授予。

天生分配和效果函数留在 MOD 里。本局记录只存武将编号、特性键、等级、来源、期限和是否取消天生分配，放在定义方的 `game.mods[模组ID].traits`。停用定义方或授予方时相应效果暂停，存档保留。读旧档不会追补过去的奖励。
