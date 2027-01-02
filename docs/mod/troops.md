# 白兵编成与兵种

[玩法 MOD 开发指南](development.md) · [白兵战效果](effects.md) · [联调指南](compatibility.md)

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

`saved` 和实际队伍一一对应。每个位置为 `null`（没有有效指定）或 `{ troop, modId }`（最后生效的模板及来源）。即使选的兵种和原版相同，仍能识别出玩家选过。自动配兵时可用 `saved[i] ? previous[i] : pick(i)` 保留指定位置。停用的模组和未加载的兵种不占位置。后续规则改的是 `previous`，不会重算 `saved`。

如果你的模组只允许骑换弓、弓换步，可用 `G.canDowngradeTroop(from, to)` 判断这一步是否可行。`G.downgradeTroop(slots, index, to)` 返回副本，按从 0 开始的数组下标换一队，不符合这个顺序时副本不变。其他编成规则可以自行决定怎么换。

```js
mod.rules.register('battle.composition', ({ G, previous, castle }) => {
  if (castle) return G.downgradeTroop(previous, 4, 'arc');
});
```

## 武将面板和存档

面板回调的 `template` 是当前模组给这名武将保存的完整模板副本，等同于 `G.savedTroopComposition(game, officer, mod.id)`。没有模板时返回空数组。编辑时从这份副本开始，保留缺兵时未出战的队伍、空位和暂时找不到的兵种。改完再调用 `setComposition` 保存。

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

## 注册额外兵种

`mod.troops.register(spec)` 返回完整键，例如 `my-mod/scout`。把这个键写进编成，普通骑兵和自定义骑兵就可以同时上场。仅登记资料不会替任何武将换兵。

```js
const scout = mod.troops.register({
  id:'scout', name:mod.t('scout'), base:'cav', actions:2,
  range:3, terrain:[0,2], attack:0.9, defense:1.1,
  counter:{ inf:1.2 }, appearance:'cavalry'
});
```

| 字段 | 作用 |
| --- | --- |
| `id`、`name` | 本模组内的短 ID 和当前语言的名称。 |
| `base` | 必填，取 `inf`、`arc`、`cav`。决定将令分组、行动顺序和原版兵种修正。 |
| `actions` | 每回合的基础行动次数，向下取整。默认步、弓各 1 次，骑 2 次。 |
| `range` | 直线攻击的最远格数，向下取整，最少 1。默认弓 4，其他兵种 1。弓兵的强弩效果另算。 |
| `terrain` | 可走的白兵战地形编号数组，例如 `[0,2]`。指定后替代原武将军种的通行表。省略时沿用原表，平军 `[0]`、山军 `[0,2]`、水军 `[0,3,4]`。 |
| `attack`、`defense` | 攻击和防御倍率，默认 1。防御倍率小于等于 0 时按 1 计算。 |
| `counter` | 对目标的伤害倍率。先查完整键，再查基底，例如 `{'other-mod/guard':0.8, inf:1.2, gen:1.1}`。也可以用一个数字作用于所有目标，默认 1。 |
| `spriteSheet` | 玩法目录内的 PNG 动作图目录，优先于 `appearance`，详见下文。 |
| `projectile` | 可选。填 `bullet` 使用枪口闪光、烟雾和直线弹道。默认使用弓箭，不改变射程和伤害。 |
| `appearance` | 复用 `soldier`、`archer`、`cavalry`，也接受 `inf`、`arc`、`cav`。本地有额外素材时可用 `hillman`、`ashigaru`、`elephant`、`steppe`。资源缺失时沿用武将、势力或基底的外观。 |
| `upkeep`、`abilities` | 补给倍率和能力列表，可从兵种资料读取，默认分别为 1 和空数组。 |

`G.troopTypes()` 列出三种原版兵和已加载的扩展兵种。`G.troopInfo(key)` 根据原版短键或扩展完整键返回资料，未知键返回 `undefined`。缺少定义或基底无效时，编成中对应的槽沿用原兵种，存档里的键仍保留。换兵辅助函数按双方基底判断。

战场上 `unit.kind` 仍是原版类别，`unit.troop` 是实际兵种键。主将两者都是 `gen`，不占小队位置。阵型预览按实际兵种显示数量，用基底形状标记位置。自定义队伍的兵力条显示兵种名称首字，暂停或按住 Alt 时，兵力条右侧只显示人数。下达将令时，相同基底的小队仍一起执行命令。

## 白兵数值和移动

给兵种或主将设置独立移动次数、近战及远射次数，按剩余次数让电脑选择行动，或在结算后追加一步，见[白兵行动次数与追加行动](action-limits.md)。

| 名称 | 类别 | 参数和时机 |
| --- | --- | --- |
| `unit.actionCount` | 数值 | `battle, unit`，建行动队列时调整基础次数。 |
| `unit.attackRange` | 数值 | `battle, unit`，调整含强弩效果的最远射程。 |
| `unit.canMove` | 规则 | `battle, unit, x, y, terrain`，`previous` 是这个空格的通行判断。返回布尔值。占用格、越界格仍由原版处理。 |
| `unit.attackPower` | 数值 | 调整攻击方的攻击倍率。 |
| `unit.defensePower` | 数值 | 调整受击方的防御倍率。 |
| `unit.counterBonus` | 数值 | 调整攻击方针对当前目标的克制倍率。 |

后三项都提供 `battle, unit, attacker, target, ranged`。防御回调的 `unit` 是受击方，另外两项是攻击方。原版伤害算完兵种和装备修正后，乘攻击倍率和克制倍率，再除以防御倍率，最后交给 `battle.damage` 并向下取整。

手动选格和电脑选目标共用射程与遮挡判断。相邻敌人可以近战，远射只沿上下左右四个方向，墙壁或第一个敌人会挡住射线。移动和射程会在预览时反复查询，回调请只返回结果。

## 远征和每日耗粮

`G.warFoodCost(game, ids, {side, war, field, preview})` 返回全军一天的耗米量，不会扣米。`ids` 是武将编号数组，第三个参数可省略，默认取攻方 `att` 和预览模式。战场上用 `field.foodCost('att')` 或 `field.foodCost('def')` 查询当前仍在场的部队。

远征物资预览、电脑筹粮和换日扣粮使用同一算法。先按实际人数分队，每队人数乘其 `upkeep`，全军相加后每千人耗米 4，向下取整。没有指定具体白兵战的地形和阵型时，编成规则只按攻方 `a`、守方 `d` 区分。例如一名武将带 251 人，三队人数是 84、84、83。第一队补给倍率为 4，其余为 1，每天按 503 人算，耗米 2。

`war.foodCost` 可继续修改这个日耗数字，参数有 `ids`、`side`、`war`、`field`、`preview`。远征预览时还没有 `field`，只提供出发城、目标城、双方势力和出征名单等已知信息。预览和电脑估粮时 `preview` 为真，实际换日扣米时为假。查询可能重复，回调不要自行扣米。

`G.marchFoodCost(game, {from, to, ids})` 估算出征带米量，`from` 和 `to` 是出发城和目标城编号。电脑攻城先补齐各自的带兵上限，再用出征名单估粮。军团用当前实带人数估粮，照旧至少带 30 米，城内留 50 米。两者都按小队人数乘 `upkeep`，全军合计每千人带 120 米，不足一米向上取整。如果 `war.foodCost` 改变了整天的耗米量，就按修改后的日耗带足 30 天。这一步只估算，出发时才从城里取米。

电脑策略里的 `strengthCheck(game, target, n, ids)` 会在补兵前收到出征武将人数 `n` 和对应编号数组 `ids`，旧的三参数写法仍然可用。「电脑好战」用名单里每个人的 `G.troopCap(game, id)` 总和预估补满后的兵力，守军仍按实际带兵人数计算，双方预备兵都不算。

整场自动结算也按小队的 `upkeep` 计算人数，沿用原版按整百人和战斗天数估算总耗米的办法。开战估算守军军粮能否支撑，结算时按幸存部队计算实扣，攻方获胜时才扣攻方军粮。自动结算没有每日行动，因此不再调用每日的 `war.foodCost`。

## 自动战斗战力

整场自动结算时，每队的等效人数为实际人数乘以 `√(attack × defense × 克制倍率)`。克制倍率按敌方各兵种的实际人数加权平均。默认各项为 1。三个数值钩子按小队、武将、全军的顺序生效。

| 名称 | 返回值和额外参数 |
| --- | --- |
| `war.autoTroopStrength` | 单队等效人数。提供 `officer`、`officerId`、`commander`、`troops`、`idx`、`troop`、`kind`、`info`、`soldiers`。 |
| `war.autoOfficerStrength` | 该武将贡献的分值。提供 `officer`、`officerId`、是否主将 `commander` 和小队列表 `troops`。 |
| `war.autoStrength` | 这一方的总分。修改后的攻守分值决定基础胜率和战斗天数。 |

三个回调都有 `war`、`side`（`att` 或 `def`）、`faction`、`ids`、`officers`、`units` 和 `enemy`。后两项是本方和对方的 `{officer, troops}` 数组。每队可查 `troop` 完整键、`info` 兵种资料、`kind` 基底、`idx` 队号和 `soldiers` 人数。

个人分值由武力除以 10、等效兵力除以 100 和主将经验加分组成。为保留原版的取整方式，个人回调只把改动的差额加进全军总分。原版仍按全军武力、兵力分别汇总后向下取整。自动战不会逐队模拟白兵行动，白兵战的射程和攻击回调不在这里重复计算。

```js
mod.modify('war.autoTroopStrength', (n, { troop }) =>
  troop === mod.id + '/scout' ? n * 1.1 : n);
mod.traits.register({
  id:'leader', name:mod.t('leader'),
  when:({ officerId, commander }) => commander && officerId === 38,
  modifiers:{ 'war.autoOfficerStrength': n => n + 2 }
});
```

## 电脑白兵将令

`ai.battleOrders` 是规则钩子。回调收到 `battle`、`side`（`a` 或 `d`）、`officer`、`officerId`、`round`、`units` 和 `previous`。本方在场小队和主将都在 `units` 中。`previous` 初值为原版将令，按 `inf`、`arc`、`cav`、`gen` 分组。保留其他模组的选择时返回 `{ ...previous, arc:'wait' }`。可用的将令是 `advance`、`retreat`、`wait`、`surround` 和 `rnd`。

电脑逐队检查弓兵的实际射程。只有射程发生变化的小队才按实际射程和遮挡情况估算火矢目标。自定义弓兵沿用原版射程，或 `unit.attackRange` 对当前小队没有生效时，保留原版的判断和随机数顺序。


### 兵种自带效果与电脑施计

`abilities` 填效果键或带 id 的选项对象。短名优先找本模组的效果，也可以用跨模组完整键或原版 fire、morale、xbow。每个实际小队在正式部署时获得自己的效果，默认整场常驻。指定 duration 即可限时。来源默认用该兵种的完整键。预览阵形不授予效果，也不消耗计策点。

```js
const key = mod.troops.register({
  id:'test', base:'arc', name:mod.t('test'),
  abilities:['fire', {id:'xbow', duration:2}],
});
```

在 `ai.battleTactic` 规则回调中读取 battle、side、round、officer、units 和 enemies。返回能支付费用的战术键让电脑优先使用，返回 null 表示本次不主动施计，返回 undefined 沿用之前的选择。额外强弩会改变电脑估算火矢时的射程。

## 随玩法发布兵种动作图

在兵种注册参数中写 `spriteSheet:'sprites/heavy'`。路径从该玩法的 `mod.json` 所在目录起算。整包和单独打包玩法都会带上这个目录。可参考[重步兵](../../mods/wojiukankan/gameplay/elite-troops/sprites/heavy/index.json)和[骑射兵](../../mods/wojiukankan/gameplay/elite-troops/sprites/horsebow/index.json)。

- `attacker.png` 和 `defender.png` 分别是青、红两套侧面动作图，朝右绘制，游戏按移动方向翻转。
- `attacker-turn.png` 和 `defender-turn.png` 收录正面和背面动作，帧名分别以 `front_` 和 `back_` 开头。可以省略这两张图和清单的 `turn` 字段。
- `index.json` 的 `side` 和 `turn` 分别说明两类序列图。每张图为透明背景、等宽单行，按 `frames` 顺序从左到右排列。`cell` 是单帧宽高，`anchor` 是脚底中心距单帧左边的像素数，`figH` 是用于缩放的人物参考高度。
- `clips` 里的动作由多段 [帧名, 毫秒数, 可选事件] 组成。近战 `attack` 标记一次 `hit`，远射 `volley` 标记一次 `loose`。正背面动作名加 `front:` 或 `back:` 前缀。

白兵战按编成和阵形预览加载、缓存对应配色。没有可用侧面图时，沿用已有外观或基础兵种造型。
