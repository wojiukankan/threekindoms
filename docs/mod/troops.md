# 白兵编成与兵种

每次白兵战布阵时，游戏分别计算攻守双方的兵种。阵型预览、手动白兵和电脑控制的白兵使用同一套编成。直接结算整场战争不会逐队行动。

## 查看编成

局内用 `ctx.G.troopComposition(game, officer, options)` 查询实际编成。第二个参数可传武将编号或武将对象。返回按位置排列的新数组，依次对应战场上的第 1 至第 10 队，不含主将。原版步兵、弓兵、骑兵分别是 `inf`、`arc`、`cav`。

`G.baseTroopComposition(game, officer, options)` 只查原版编成，武力包含当前属性加成。两种查询的 `options` 都可以省略。

| 选项 | 用途 |
| --- | --- |
| `soldiers` | 预览指定兵力，不修改武将。省略时用武将现有兵力。 |
| `side` | `a` 是攻方，`d` 是守方。 |
| `terrain` | 白兵战地形编号。守方在城内（5）会把原版步兵换成弓兵。 |
| `formation` | 阵型编号，供编成规则使用。 |
| `battle` | 当前白兵战对象，可从中取得地形和对应一方的阵型。战略界面预览时通常没有。 |

兵力向上取整到百人决定队数，最多十队。士兵均分，余数优先给前几队。兵力为 0 时只有主将，兵力为 1203 时前三队各 121 人，其余七队各 120 人。原版按等级和武力查[编成表](../../database/troops/composition.json)，按步、弓、骑的顺序填满实际队数。例如 8 级、武力 80 的武将带 1000 人时有 4 弓 6 骑，带 300 人时只有 3 弓。

## 按槽调整

`mod.rules.register('battle.composition', fn)` 的回调收到上述选项和 `officer`、`officerId`、`castle`、`base`、`previous`。`castle` 表示守方在城内。原版编成 `base` 已包含守城换兵。游戏先按模组加载顺序叠加已保存的个人编成，再把结果交给规则，后一条规则从 `previous` 取得上一条结果。

返回完整数组，或返回 `undefined` 保留上一条的结果。最终数组中无法识别的键和空位沿用该位置进入规则前的兵种，超出实际队数的部分不参战。阵型预览会多次调用，查询中不要抽随机数、扣费或写存档。

如果你的模组只允许骑换弓、弓换步，可用 `G.canDowngradeTroop(from, to)` 判断这一步是否可行。`G.downgradeTroop(slots, index, to)` 返回副本，按从 0 开始的数组下标换一队，不符合这个顺序时副本不变。其他编成规则可以自行决定怎么换。

```js
mod.rules.register('battle.composition', ({ G, previous, castle }) => {
  if (castle) return G.downgradeTroop(previous, 4, 'arc');
});
```

## 武将面板和存档

`mod.ui.officer.composition(fn)` 在武将面板增加入口，返回值与 `mod.ui.officer.tabs` 相同，也可返回标签、节点或空值。回调额外提供 `officer`、`live`、`base`、`composition` 和 `setComposition(slots)`。查看战斗资料时 `live` 带有当时的兵力，面板查询的是用这份兵力重新布阵的结果。修改只影响以后布阵。

```js
mod.ui.officer.composition(({ composition, ui, setComposition }) => ({
  label: mod.t('formation'),
  render: close => ui.h('div', {}, composition.join(' / '),
    ui.h('button', { onclick:() => { setComposition(null); close(); } }, mod.t('reset'))),
}));
```

其他局内操作可用 `G.setTroopComposition(game, officer, slots, mod.id)`，与面板的 `setComposition` 一样，只存本模组给该武将的模板。数组中 `null` 表示该位置不指定，自身模板最多记十队。后加载的模组只覆盖指定的位置。传入 `null` 清除本模组的模板。兵力减少时暂时用不到的位置会保留，补兵后重新生效。

写入有变化时返回 `true` 并通知 `officer.compositionChanged`。事件提供 `officer`、`officerId`、`modId`、`previous`、`composition`，最后两项是该模组修改前后的模板副本，无模板时为空数组。重复写入同样的模板返回 `false`，不会重复通知。游戏按模组 ID 将模板保存在本局 `game.mods[mod.id].troopCompositions` 中。停用后忽略，重新启用后继续读取。
