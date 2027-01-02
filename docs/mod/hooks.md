# MOD 钩子速查表

[回到开发指南](development.md) · [挂载和生命周期](development.md#mount) · [回合](#turns) · [内政和武将](#civil) · [战争](#war) · [数值](#numbers) · [规则](#rules) · [界面](#ui) · [模组间通信](#custom)

[优先级和提供者](#providers) · [指令](#commands) · [武将扩展](#officers) · [经济、征兵和运输](#cities) · [势力和外交](#factions)

[战争与单挑](#combat) · [AI](#ai) · [界面扩展](#ui-extensions) · [数据注册](#registry) · [剧本](#scenarios) · [调试](#debug)

钩子是游戏在特定时机调用模组代码的入口。新增的武将属性、战斗归属、命中和暴击接口见[战斗扩展](combat.md)。生命周期、按钮、控制器和两个模组自定义事件另列。

| 注册方式 | 什么时候用 | 返回值 |
| --- | --- | --- |
| `mod.on(name, ctx => …)` | 某件事发生时执行操作，例如累计功劳 | 事件不使用返回值。下面列出的 4 个回合事件和 `war.defenseControl` 会等待 Promise。 |
| `mod.modify(name, (value, ctx) => …)` | 在原公式中调整数值 | 同步返回有限数字，包括 0。其他返回值保留原数值。 |
| `mod.rules.register(name, ctx => …)` | 决定是否允许、选择对象或提供策略 | 同步返回该规则要求的值。返回 `undefined` 保留 `ctx.previous`，返回 `null` 会替换它。 |
| `mod.rules.toggle(name, fn)` | 写开关类规则时更直观 | 与 `rules.register` 共用同一套处理逻辑。 |

同类同名回调按优先级从小到大执行，默认 0。优先级相同时依次看模组加载顺序和登记顺序。数值和规则会逐个传递结果。例如先加 10 再乘 2，原值 30 会变成 80。普通事件共享武将、城市等对象的引用，直接改对象会影响游戏和后续回调。返回 `false` 不能取消一条事件。

## 回调拿到什么

需要累计参战、单挑、政务和任职记录时，见[战绩统计与结算事件](statistics.md)。

下表是游戏页面里的通用上下文。后文各表只列额外字段。传给 `register(mod)` 的是注册接口，具体动作发生时才会传入 `ctx`。实现见 [Runtime](../../engine/mod/runtime.js) 和[页面入口](../../engine/app.js)。

| 字段 | 含义 |
| --- | --- |
| `game`、`G` | 当前存档对象和[游戏函数](../../engine/core/game/game.js)。如 `G.name(id)`、`G.cityName(id)`、`G.citiesOf(game, faction)`。 |
| `settings`、`secrets` | 本局的模组设置和秘策开关。普通模组只看到自己这部分。 |
| `state.get(key)`、`state.set(key, value)` | 读写本模组的本局数据，保存时写入 `game.mods[mod.id].data`。 |
| `actions.city`、`actions.officer` | 已绑定当前局的[行动接口](../../engine/mod/actions.js)，调用时省略第一个游戏参数。 |
| `random(n)` | 使用本局随机序列。菜单绘制或查询条件可能重复运行，避免在这些位置抽随机数。 |
| `ui`、`log` | 按钮、对话框、提示、选人选城等[界面工具](../../engine/mod/ui/components.js)，以及写入战略日志的函数。 |
| `cityKnown`、`focusCity` | [按城市编号检查侦察状态和定位战略地图](civil-queries.md#城市位置侦察和军团归属)。 |
| `refreshStrategy()` | 在战略地图上刷新城名标签、势力范围和界面。秘策注册时可设 `refresh:'strategy'`，让系统菜单切换开关时自动刷新。 |
| `battle`、`selectDistrict` | 页面提供的战争操作和地图划区工具。白兵事件和控制器里的同名 `battle` 字段会覆盖页面服务，指向当前白兵战。 |

`city`、`officer` 一般是对象，`executor`、`faction`、`id` 一般是编号，编号 0 有效。标题和选君主页面还没有本局，不能依赖 `game`、`actions` 或持久化状态。单独用 Node 创建 Runtime 时，页面提供的服务需要测试代码自己设置。

<a id="turns"></a>

## 回合事件

这 4 个事件由[回合循环](../../mods/vanilla/rulesets/vanilla/turn.js)逐个等待。适合需要先让玩家做选择、再推进游戏的功能。电脑同样会进入势力回合，玩家专属逻辑先判断 `ctx.faction === ctx.game.player`。

| 事件名 | 额外字段 | 触发时机和用途 |
| --- | --- | --- |
| `year.start` | `year, month` | 正月首次结算时，在月初事件前。可做年度事件。 |
| `month.start` | `year, month` | 全局每月一次，在征收、暴动或灾害结算前。可推进倒计时。 |
| `faction.turnStart` | `faction` | 该势力已领命令书，当月公共结算已完成，自动投奔和自然死亡尚未处理。可发放军团行动额度。 |
| `faction.turnEnd` | `faction, io?` | 玩家交回回合时或电脑行动后。可执行待办任务、生成月报。玩家交回回合的路径提供 `io`，电脑路径不传。 |

事件中的 `month` 为 1～12，`game.month` 为 0～11。用 `faction.directCities` 改查表城数，用 `faction.bookCount` 改查表后的命令书数量。在 `turnStart` 改城市归属时，本次发书已经结束。读档恢复到月中也不会重放当月月初事件。

<a id="civil"></a>

## 内政、人才和武将事件

以下是同步通知。主要调用点在[内政指令](../../mods/vanilla/rulesets/vanilla/commands.js)、[外交](../../mods/vanilla/rulesets/vanilla/diplomacy.js)、[电脑行动](../../mods/vanilla/rulesets/vanilla/turn/ai.js)、[武将](../../mods/vanilla/rulesets/vanilla/officers.js)、[经济](../../mods/vanilla/rulesets/vanilla/economy.js)和[人才提示](../../engine/app.js)。

| 事件名 | 额外字段 | 触发时机和用途 |
| --- | --- | --- |
| `city.developed` | `city, executor, action, cost, gain, source, rice?` | 内政结算后。土地、产业、人口、防灾、赈济对应 `land / industry / pop / disaster / gov`。按实际增长奖励时判断 `gain > 0`。 |
| `city.governorChanged` | `city, previous, id` | 任命或电脑调整太守后，后两项为旧、新太守编号。可更新任职记录。 |
| `city.disaster` | `city, kind, mitigation` | 水灾 `flood` 或旱灾 `drought` 处理后。减灾值为 10 时也会通知，此时没有灾害损失。 |
| `mission.success` | `executor, action, source, city?` | 取得物资 `supplies`、招募 `hire`、离间 `sow`、诱纳 `lure`、结盟 `ally` 成功后。离间等路径不提供城市。 |
| `talent.hint` | `city, head, parts` | 绘制可寻访人才的提示时，向 `parts` 追加说明。重绘会重复调用，不在这里发奖励。 |
| `talent.join` | `city, id` | 搜索或雇用的加入流程刚开始，武将还未放入城市。可清除寻访进度。 |
| `officer.recruited` | `officer, city, from?` | 武将已加入城市。也覆盖自动投奔、诱纳和电脑招募等路径。 |
| `officer.studySuccess` | `officer, city, source, result, name?` | 读书成功、智力已增加。可追加人德，或改写玩家看到的 `result.msg`。电脑路径可能只有结果数值。 |
| `officer.levelUp` | `officer, previousStats, maxHp` | 等级和武力已更新，`previousStats` 保存升级前的 `level, war`。可增加体力上限。 |
| `officer.loyaltyChange` | `officer, before, gain` | 经 `changeLoyalty` 调整忠诚后。变化可能为负或为 0，直接给属性赋值不会触发。 |
| `officer.death` | `officer, city?` 或 `officer, war` | 常规死亡处理或战后阵亡结算。城市可能不存在。可记入人物生平。 |
| `faction.rulerCaptured` | `faction, oldRuler` | 君主被俘引发继承处理时。可记录势力失去原君主、改变人才心向。 |

**避免重复结算。** 玩家搜索到直接加入的人才时，先后收到 `talent.join`、`officer.recruited`、`mission.success`。奖励搜索者只监听最后一个并判断 `action === 'hire'`。要给新加入的武将加属性，监听第二个。来源 `source` 常见值有 `player`、`ai`、`corps` 和 `mod`，部分接口还允许调用方指定来源。

<a id="war"></a>

## 战争、白兵和单挑事件

[部队编成](troops.md)介绍编成查询、逐队调整和保存。

[白兵战事件和战术](effects.md)列出了正式部署、回合结束、战术使用和白兵结算的时机。

按小队调整移动、近战和远射次数用 [`unit.actionLimits`](action-limits.md)。同一页介绍 `ai.battleAction`、`battle.actionState` 与 `battle.grantAction`。
[普攻穿透和多目标](attack-targets.md)使用 `battle.attackRay` 查射线、`battle.attackTargets` 预览主副目标、`unit.attackTargets` 指定副目标和倍率、`unit.secondaryDamage` 修改副目标伤害。

调整开局站位用 [`battle.deployPosition`](combat.md#调整开局位置)。[反击与体力恢复](combat.md#反击与白兵体力恢复)介绍 `unit.basePower`、`unit.counterAttack`、`battle.recoverHp` 和 `battle.hpRecovered`。士兵小队用 [`battle.recoverTroops` 和 `unit.troopsRecovered`](combat.md#恢复小队兵力)。

[战争结算](../../mods/vanilla/rulesets/vanilla/battle/warcore.js)处理出征和城池归属，[白兵规则](../../mods/vanilla/rulesets/vanilla/battle/tactical.js)处理单位行动和单挑。自动结算战争不会逐步模拟白兵动作。

| 事件名 | 额外字段 | 触发时机和用途 |
| --- | --- | --- |
| `war.defenseControl` | `city, from, attacker, ids, commander, control` | 电脑进攻玩家时，出征检查通过、守将尚在城内。可等待玩家选择。`city` 是守城对象，`from`、`attacker`、`commander` 分别是出发城、进攻势力、主将的编号，`ids` 是出征武将编号。设 `control.automatic = true` 自动结算。询问时已说明敌情，可设 `control.announced = true` 避免手动接战前重复提示。 |
| `war.start` | `war` | 正式开战，出征队伍和双方军资已划入战斗。可记录参战名单。 |
| `war.skirmishStart` | `field, war, day, attacker, defender, battle` | [交战双方、势力和布阵规则](combat.md#战争地图与白兵布阵)，布阵预览不重复触发。 |
| `war.casualties` | `war, dead, captured` | 自动战斗计算出伤亡、俘虏之后，最终安置之前。可调整阵亡名单和 `captured.byAtt / byDef`。 |
| `city.captured` | `city, previous` | 攻占敌城或直接占领空城。空城的旧归属为 `G.NONE`，不会另外触发开战或战后事件。 |
| `officer.captured` | `officer, war` | 战后结算俘虏名单时，逐人通知。 |
| `war.end` | `war, result, settlement` | 战争结果写回后。可读 `result.winner`、`result.loser` 和 `result.adrift`。后续势力继承或灭亡可能还没结算。 |
| `battle.roundStart` | `battle, round` | 白兵回合开始。可更新回合效果。 |
| `unit.move` | `battle, event` | 单位移动后，`event.u` 是单位，`from` 和 `to` 是坐标数组。 |
| `unit.attack` | `battle, event` | 白兵攻击结算后。读 `event.u, t, dmg, ranged, fire, kill` 统计战绩。改本次伤害用 `battle.damage`。 |
| `duel.start` | `battle, duel, starter` | 单挑开始。可记录发起者。 |
| `duel.end` | `battle, result` | 单挑结束。可记录结果或触发后续事件。 |

<a id="numbers"></a>

## 数值修改点

以下各项都用 `mod.modify`。第一个参数是当前数值，第二个参数是包含表中字段的上下文。

| 名称 | 额外字段 | 可以改什么，在哪一步生效 |
| --- | --- | --- |
| `faction.directCities` | `faction` | [命令书查表](../../mods/vanilla/rulesets/vanilla/opening.js)使用的城数。返回非负整数。返回 4 表示按 4 座城查表，不保证得到 4 本书。 |
| `ai.income` | `city, kind` | 第一轮收入调整。所有城市都会经过，包括空城，限定电脑时要自己判断归属。 |
| `city.income` | `city, kind` | 接收上一步结果，调整金 `gold` 或米 `rice` 的收入。之后向下取整并按库存上限入账。 |
| `city.developmentGain` | `city, source, action` | 开发、防灾、赈济的预计增量，之后再按属性上限截断。电脑独立内政公式没有经过这里。 |
| `officer.stat` | `officer, key` | 调整统一查询的武将属性。适用范围见[武将扩展](#officers)。直接读取存档字段仍得到基础值。 |
| `officer.expGain` | `officer` | 调整 `addExp` 入账前的经验。内部值 50 对应界面 1 点，修改后再判断是否升级。 |
| `unit.actionCount` | `battle, unit` | 白兵单位行动次数，返回结果向下取整。 |
| `battle.damage` | `battle, attacker, target, ranged` | 白兵攻击在攻防、兵种修正后、扣血前的伤害。最后向下取整且不低于 0。 |
| `war.reserveReward` | `side, city, faction, enemyLosses, ownLosses, losses, war, settlement` | [战争实际兵损和预备兵奖励](war-losses.md)。在胜方战城入库一次，战后可读 `result.reserveReward.gain`。 |
| `battle.morale` | `battle, side` | 白兵使用士气效果时增加的数值，传入的是增量。 |

<a id="rules"></a>

## 规则钩子

`mod.rules.register(name, ctx => …)` 的 `ctx.previous` 初始为原版值，后续为前一个回调的结果。只在确实要接管时返回新结果。对象和数组要符合使用方要求，运行时不会自动合并。

| 名称 | 额外字段 | 初始值和返回约定 |
| --- | --- | --- |
| `officer.aging` | `faction` | 默认 `true`。返回 `false` 跳过本次自然死亡检查。 |
| `officer.study` | 无 | 默认 `true`。返回 `false` 禁用读书。此处没有提供具体读书人。 |
| `save.consumesBook` | 无 | 默认 `true`。返回 `false` 让手动记录免耗命令书。 |
| `talent.preferenceLost` | `faction` | 默认 `false`。返回 `true` 让人才不再心向该势力。 |
| `talent.search` | `city, executor` | 默认 `null`。城里有空位时，在随机搜索前可返回 `{ id, msg }`，游戏会让指定武将加入。 |
| `ai.policy` | 无 | 初始为[电脑策略对象](../../mods/vanilla/rulesets/vanilla/turn/ai.js)。例如返回 `{ ...ctx.previous, extraPoints: 10 }`，调整电脑行动预算。 |
| `war.lethalFate` | `id` | 默认 `null`。传回 `'captured'` 可让相关战场致死判定改为被俘。自动战伤亡另看 `war.casualties`。 |
| `war.retreatTargets` | `field, unit, ruler` | [战场自动撤退](../../mods/vanilla/rulesets/vanilla/battle/field.js)时默认 `null`，沿用原候选城。可返回按优先级排列的城市编号数组，优先取第一项。 |
| `war.retreatOrder` | 无 | 初始为已撤退人员的 `{ id, city }` 数组。返回新排序，决定战后谁先安置。 |
| `war.overflowCity` | `id, faction` | 默认 `null`。安置溢出时可以返回备用城市对象，调用方读取它的 `id`。 |
| `war.stranded` | `id, adrift, city, winner, prisoners, place` | 默认 `false`。无处可退时，可调用 `place` 自行安置，处理完成后返回 `true`。否则走原下野流程。 |

战败安置的完整写法见[武将不战死](../../mods/vanilla/gameplay/no-war-death/main.js)。需要保留前一个模组的策略时，可参考[电脑好战](../../mods/vanilla/gameplay/warlike-ai/main.js)。

<a id="ui"></a>

## 界面和操作入口

### 菜单和城市指令

通过 `mod.ui.menu(slot, { id, label, description, visible, onClick })` 注册按钮。`visible(ctx)` 可省略，它在生成按钮前调用，只拿到通用上下文。下表的额外字段在点击处理函数中提供。

| 位置 | 显示区域 | 点击时的额外字段 |
| --- | --- | --- |
| `title`、`setup` | 标题菜单、开局选项区 | 无，此时 `game` 为空 |
| `faction` | 战略地图顶部 | `faction` |
| `officer` | 武将面板 | `officer, live` |
| `war` | 战争地图 | `field, active` |
| `battle` | 白兵战控制区 | `battle` |
| `city`、`army`、`supply`、`town`、`plot` | 城市指令栏的内政、军事、物资、城内、外交计谋分组 | `city, cityId` |

有实际消耗的城市指令用 `mod.commands.register({ id, category, name, description, execute })`，`category` 取最后一行的分组名，默认 `city`。执行函数可以异步返回 `{ ok:true, msg, books:1 }`，由命令界面扣书。取消时可以不返回结果。免费操作返回 `{ ok:true, msg, noBook:true }`。普通菜单的 `onClick` 不自动扣书。

### 秘策、开局秘技和白兵控制

- `mod.secrets.register({ id, name, description, default:false })` 注册开局和系统菜单的开关。回调中读取 `ctx.secrets[id]`。系统菜单切换时可用 `change(game, on)` 处理副作用。见[开局界面](../../engine/mod/ui/setup.js)。
- `mod.register('setup:level', spec)` 注册与难度绑定的一次性选项。`level` 从 0 开始，`apply(game)` 修改新局。可选的 `sequence` 是按键序列，见[君主城秘技](../../mods/vanilla/gameplay/max-ruler-city/main.js)。
- `mod.tactical.registerController(spec)` 加入白兵战控制模式。进入和退出时分别调用 `onEnter`、`onExit`。每次由 `onUnitTurn({ battle, view, kindName, unit, panel, signal, ...ctx })` 给出一个动作，可以等待玩家输入。移动返回 `{ type:'move', x, y }`，攻击返回 `{ type:'attack', target }`，待机返回 `{ type:'wait' }`。按 `signal` 清理输入监听。见[控制器调度](../../engine/mod/ui/controllers.js)与[手动白兵](../../mods/wojiukankan/gameplay/manual-tactical/main.js)。

<a id="custom"></a>

## 模组间通信

读取当前军团成员城市、军团长和方针用 [office.corps](civil-queries.md#城市位置侦察和军团归属)。

`mod.emit(name, game, detail)` 同步发送自定义事件，其他模组用 `mod.on` 接收。建议在名字前加模组 ID，避免撞名。接收者拿到自己的上下文和发送方传入的字段，避免在 `detail` 里覆盖 `state`、`game` 等通用字段。

| 事件 | 谁发送 | 谁使用 |
| --- | --- | --- |
| `corps.success` | [军团自治](../../mods/wojiukankan/gameplay/corps/main.js)在任务成功且军团长仍属己方时传入 `leader` | [内政经验](../../mods/wojiukankan/gameplay/domestic-exp/main.js)按月结算管理经验 |
| `corps.note` | 内政经验在军团获得经验时传入 `text` | 军团自治把文字放入本次月报 |

这两个事件由模组主动发送。只加载接收方时，没有发送方就不会收到通知。若联动是可选的，可以直接订阅。若功能必须依赖另一个模组，在 `mod.json` 的 `dependencies` 里声明对方 ID。

## 现有钩子的边界

先看游戏有没有在需要的位置调用钩子。例如 `city.developed` 在城池数值写回后触发，不能靠返回值撤销这条命令。要改收益可以用 `city.developmentGain`。例如要异步等待玩家确认，不能用同步的 `command.before`，可以在自定义指令的 `execute` 中先等待选择再执行。给 `mod.on` 传入自创名称只会登记监听，不会让游戏自动调用它。

<a id="providers"></a>

## 执行顺序和数据提供者

### 只订阅需要的内容

`mod.on`、`mod.modify` 和 `mod.rules.register` 的最后一个参数支持以下选择条件。省略条件时沿用原来的调用范围。

```js
mod.modify('officer.stat', n => n + 1, {keys:['war'], stable:true});
mod.modify('battle.damage', n => n + 2, {kinds:['arc'], priority:10});
mod.on('city.developed', ({state}) => state.set('last','land'), {actions:['land']});
```

| 选项 | 匹配内容 |
| --- | --- |
| `keys` | 事件的 `key`，例如属性名 `war`、`int`，或战绩事件的 `duel.wins` |
| `kinds` | 优先看 `unit`，再看 `attacker`、`event.u`，匹配基础兵种或扩展兵种完整键。没有小队时看 `kind` |
| `actions` | 事件的 `action`，例如 `land` |

同一数组内任一项命中即可。多个条件需要同时命中，空数组不匹配任何值。条件在创建上下文前判断，未命中的回调不会执行。优先级和普通订阅一起排序。条件只看事件本身提供的字段，不从存档猜测缺少的值。只关心武力时，写 `keys:['war']` 可省去智力和人德查询时的回调。对于同一次选人中结果稳定的属性修改器，可以另外声明 [stable](development.md)。

事件、数值、规则、菜单都可以在最后传入 `{ priority: -10 }`。数字越小越早执行，默认 0。数字相同时按模组加载顺序，再按登记顺序。清单里的优先级决定模组加载顺序，这里的优先级只作用于同一类、同名的回调。旧写法不用改。

```js
mod.modify('city.income', amount => amount + 10, { priority: -10 });
mod.providers.register('example.badges', ({ city }) => city.gov >= 90 ? 'stable' : undefined);
```

在局内回调里用 `mod.providers.get('example.badges', game, { city })` 同步收集各提供者的结果，得到按优先级排序的数组，跳过 `undefined`。提供者用于合并多份数据，规则用于决定一个结果。需要有调用方读取提供者，才会运行。

战略地图刷新时读取 `strategy.districts`。参见[军团自治](../../mods/wojiukankan/gameplay/corps/main.js)，返回由 `{ id, ids, color, name }` 组成的数组，分别给出军团编号（1 到 4）、城市编号列表、固定颜色和军团名称。只标记玩家的城市，未列出的己方城市按直辖处理。城名旁显示编号，开启「势力」时再画辖区分界线。

事件、规则、数值和提供者传入城市对象时，上下文补充 `cityId`、`governor`（太守编号）、`faction`。传入武将对象时补充 `officerId`。已有字段优先。没有监听的钩子不会创建模组上下文，回调列表只在加载模组时排序。

<a id="commands"></a>

## 指令

[指令分发](../../mods/vanilla/rulesets/vanilla/command-hooks.js)按每次实际调用通知。批量执行会逐次触发。取消选择不会触发。上下文提供 `action, source, city` 及对应指令有的 `executor, field, target, to, ids` 等。命令名与界面键一致，例如开发用 `develop` 和 `field: 'land'`，读书用 `school`。

| 钩子 | 类型和用法 |
| --- | --- |
| `command.available` | 规则。默认 true。模组可返回 false 或不可用原因。菜单预览有 `preview:true`，此时可能尚未选择执行人。保留原版条件检查。 |
| `command.before` | 事件。在进入指令函数前通知，返回值不影响执行。 |
| `command.failed` | 事件。不可执行、判定失败、招募被拒、搜索落空等情况，传入 `result`。 |
| `command.after` | 事件。执行结束时传入 `result, success`，失败也会通知。实际开发收益仍看 `city.developed.gain`。 |
| `command.cost` | 数值。按 `resource` 分金、米，修改开发、防灾、施舍、赏金、读书、治疗、购买装备、雇用和结盟的实付消耗。开发的原投入仍用于计算效果。搜索到付费录用时，报价和扣费都会查询 `hire` 费用。回调应保持无副作用，调用 `G.hire` 仍传搜索结果的原价 `price`，避免重复打折。 |
| `command.bookCost` | 数值。玩家指令栏每次的书本消耗，非负整数，0 为免费。批量按次数累计，军团和电脑自行管理行动预算。 |
| `command.successRate` | 数值。修改同盟报价、诱纳、离间和招募的判定阈值。招募用 `action: "hire"`，`target` 是候选人编号。玩家和军团只在搜索遇到有心向的武将时判定，原值为 87.5 或 18.75。未改动时保留原版抽签。电脑按每名候选人的原判定值查询，执行人是太守。直接加入、自动投奔和付费雇用没有这次判定。 |
| `command.effect` | 数值。修改开发、防灾、施舍、赏赐、读书、治疗、离间的增量。开发类之后还会经过 `city.developmentGain`。玩家、军团和电脑读书都传 `school`。连续读书的费用预估也会用每次的最低收益查询，回调中请勿改动存档或抽签。 |

指令事件覆盖 [commands.js](../../mods/vanilla/rulesets/vanilla/commands.js) 的开发、防灾、赏赐、施舍、读书、治疗、征兵、调动、运输、任命、买卖、买装备、搜索和雇用，以及 [diplomacy.js](../../mods/vanilla/rulesets/vanilla/diplomacy.js) 的外交指令。搜索后付费是 `hire`，同盟付款是 `payAlliance`，均不会重复扣书。出征、侦察、记录等界面流程不经过这些指令函数。原版电脑独立行动也不模拟点击指令。查询类回调在预览和结算时可能多次执行，请保持无副作用。

<a id="officers"></a>

## 武将

[战绩](statistics.md)、[特性与封号](traits.md)使用同一个武将编号。在回调中通过 `ctx.stats`、`ctx.traits` 和 `ctx.titles` 查询本局数据。带兵上限、换装、命中、暴击和掉落见[战斗扩展](combat.md)。

| 名称 | 类型 | 时机与字段 |
| --- | --- | --- |
| `officer.created` | 事件 | 新局生成武将、生成特殊复制武将时。传入 `officer, source`。开局阶段还没准备模组存档，需要持久化时放到 `new`。 |
| `officer.beforeDeath` | 规则 | 自然死亡、战场、自动战斗致死判定时收到 `officer, id, source`。返回 false 可免于病逝，战场改为被俘。 |
| `officer.beforeDeath` | 事件 | 用 `mod.on` 监听实际写入死亡状态之前的通知。只观察，不靠事件返回值改变结果。 |
| `officer.injured`、`officer.healed` | 事件 | 体力扣减写回或治疗后，传入 `officer, before, loss` 或 `gain`、来源。白兵战按结算结果报告。 |
| `officer.beforeRecruit` | 事件 | 搜索、投奔、诱纳加入前，传入 `officer, city, source`。 |
| `officer.defected` | 事件 | 诱纳或战场倒戈后，`previous` 是旧势力，`faction` 是新势力。 |
| `officer.moved` | 事件 | 调动完成，收到 `officer, from, to, city, source`，起点和终点为城市编号。 |
| `officer.appointed` | 事件 | 太守更换后，收到新太守 `officer`、原太守编号 `previous` 和 `city`。 |
| `officer.equipped` | 事件 | 更换装备后，`officer, item, source`，item 是装备编号。 |
| `officer.maxHp` | 数值 | 调整查询得到的体力上限，原值在 `base`。不要在回调里再次调用 maxHp。 |
| `officer.loyaltyGain` | 数值 | 改变 `changeLoyalty` 的有符号增量，之后按上下限截断。 |
| `officer.levelUpGain` | 数值 | 升级加武力前，收到 `officer, previousStats, key`，返回本次增量。 |

`officer.stat` 已接入开发费用与效果、搜索、外交、继承、自动战力、战场计略、白兵与单挑的主要属性计算。用 `G.officerStat(game, id, 'int')` 读取加成后的智力。武将资料、名单和战场面板显示加成后的武力、智力、人德，可以超过 100。资料中的括号表示已计入的属性变化。读书和升级按基础值判断能否成长，临时加成不回写存档基础属性，成长强化也按基础体力上限结算。

<a id="cities"></a>

## 城市、征兵和运输

[统一内政收益与单城征收预览](civil-queries.md)覆盖电脑、玩家及军团的结算流程。

| 钩子 | 类型和用法 |
| --- | --- |
| `city.turnStart`、`city.turnEnd` | 同步事件。每座城每月各一次，包括空城，收到 `city, year, month`。月初在全局月初事件后、收支结算前，月末在最后一个势力行动后、日期推进前。 |
| `city.populationGain` | 数值。开发人口的增长量，内部单位为百人。包括电脑内政，结算时受人口上限限制。 |
| `city.goldGain`、`city.riceGain` | 数值。调整定期收入、搜索和市场交易的入账数值。用 `action` 区分 `income, search, buy_rice, sell_rice, sell_treasure`。运输、战利品和直接写入库存不会触发。 |
| `city.conscriptCost`、`city.conscriptGain` | 数值。每批原为 20 金、100 人。费用在通用指令费用之后计算，征兵界面、军团和电脑按批次换算。返回 0 人时无兵可征。 |
| `city.transportLoss` | 数值。每段运输返回损失的数量，默认 0，最多扣本段运量。传入 `city, destination, from, to, resource, amount, source`。出发城扣全额，军团中转按实收数继续运送。 |
| `city.disasterChance` | 数值。原候选城市的旱灾、水灾概率，单位为百分数，原值为 100/6。按 `kind` 区分。 |
| `city.disasterDamage` | 数值。减灾后每项实际损失，`key` 为 pop、land、industry、rice 或 soldiers，损兵时另有武将 `id`。不影响防灾设施本身的磨损。 |
| `city.riotChance` | 数值。原版保护期、冷却期以外的暴动概率，单位为百分数。只调整发生概率，破坏程度仍取原统治度档位。 |
| `city.statCap` | 数值。按 `key` 设置开发、收益、征兵与运输入库上限。可调 land、industry、pop、disaster、gov、gold、rice、treasure、reserve。不会主动重写存档，开局秘技、战后结算和编辑器不受此限制。 |

例如让一次运输损耗一成，先判断资源种类，再按本段运量计算损失。这里返回的是损失数量。

```js
mod.modify('city.transportLoss', (loss, { resource, amount }) =>
  resource === 'rice' ? loss + Math.floor(amount / 10) : loss);
```

<a id="factions"></a>

## 势力、命令书和外交

| 名称 | 类型 | 时机和用法 |
| --- | --- | --- |
| `faction.created` | 事件 | 开局建立有效势力时收到 `faction, house, ruler`。不会在读档时重新触发。 |
| `faction.destroyed` | 事件 | 势力解散、城市清理完毕后，传入 `faction, oldRuler`。 |
| `faction.rulerChanged` | 事件 | 继承完成后，传入 `faction, oldRuler, ruler, city, quit`。quit 是离开的武将编号列表。 |
| `faction.bookCount` | 数值 | 按直辖城数查表后，修改势力本回合的命令书总数。提供 `faction, count`，count 是用于查表的城数。也影响电脑行动预算。调整不会给旧档重发命令书。 |
| `faction.relationship` | 数值 | 按 `faction, target` 查询当前有效同盟月数。大于 0 时视为友军，用于出征判断、电脑目标、军团和势力栏。按方向查询，想让两边都停战需覆盖两个方向。外交菜单仍以实际条约为准。 |
| `diplomacy.before` | 事件或规则 | 外交尝试前先发事件，再查同名规则。用 `mod.on` 观察，用 `mod.rules.register` 返回 false 或原因文字可让该次尝试不执行。默认允许。 |
| `diplomacy.after` | 事件 | 每次尝试结束后提供 `result, success`，成功与否都可以记录。 |
| `alliance.duration` | 数值 | 修改期限，单位为月。玩家付款时查询，电脑提出同盟时查询一次，实际签约沿用该期限。对方可能拒绝，请勿在此发放结盟奖励。玩家原值 12，电脑主动签约原值 10。回调收到 `faction, target, source, executor`。玩家的执行人是付款时传入的使者，电脑是君主。双方写入同一个值。 |
| `alliance.created` | 事件 | 双方条约写入后收到 `faction, target, duration, source, executor`。由模组直接设立的同盟可以没有执行人。只在期限大于 0 时通知。 |
| `alliance.broken` | 事件 | 主动解除已有条约后收到 `faction, target, remaining`。remaining 是解除前还剩几个月。 |
| `alliance.expired` | 事件 | 换月扣减期限后，每对到期势力只通知一次，`faction` 为较小编号，`target` 为较大编号。 |

结盟报价走 `command.cost` 的 `alliance` 动作。`resource` 为 `gold` 或 `rice`。玩家用 `G.allianceOffer` 获得已修正的 `quote`，调用 `G.payAlliance` 时直接传这个数和同一名使者，不会重复打折。电脑按原版实际转移的低字节金额询价。报价不变时保留原版的全额库存检查，报价变化后按新金额检查库存、显示和支付。

外交的 `action` 包括 `alliance`（提议）、`payAlliance`（玩家付款）、`breakAlliance`（解约）、`lure`（诱纳）、`sow`（离间）。前 3 种的 `target` 是势力编号，后 2 种是武将编号。提议成功只代表对方报了价。统计正式结盟次数时只订阅 `alliance.created`，避免把提议和付款算两次。

例如只给玩家额外一本命令书，同时把玩家主动缔结的同盟改为 18 个月。把下列代码放在 `register(mod)` 内。

```js
mod.modify('faction.bookCount', (books, { game, faction }) =>
  faction === game.player ? books + 1 : books);
mod.modify('alliance.duration', (months, { source }) =>
  source === 'player' ? 18 : months);
```

<a id="combat"></a>

## 战争地图与单挑

- `war.beforeStart` 规则在玩家、军团或电脑准备出征时收到 from、to、ids、commander、gold、rice 和 source，返回 false 可放弃本次出征。AI 之前的调兵筹粮仍保留。
- [实际命中与追加施计](skills.md#实际命中率)用 `war.strategyProbability` 调整单次命中百分比、`war.strategyRetryChance` 调整未命中时免费重试的概率、`war.strategyRepeatChance` 调整命中时免费追加的概率。`war.strategyTickDamage` 调整延迟损兵。
- [计策作用目标](strategy-area.md)用规则 `war.strategyTargets` 返回受影响的敌军及各自伤害倍率。
- [计策射程](strategy-range.md)用 `war.strategyRange` 调整，选敌、电脑、命中预览和结算共用。
- `war.dayStart` 和 `war.dayEnd` 事件提供 field、war、day。第一天部署完触发开始，守方结束行动换日时触发结束。读战场中断档不会重复发。
- [战争地图持续状态](war-effects.md)通过 `mod.warEffects.register` 注册单位或整军效果。用 `field.addWarEffect` 施加或刷新，`war.effectApplied`、`war.effectExpired` 通知变化。
- 数值 `war.foodCost` 按 side 调整每日耗粮，`war.moveCost` 按 unit、x、y、terrain 调整移动消耗，`war.attackRange` 调整普通攻击的横纵格数之和。
- `war.strategyCost` 调整行动力（最低 1，ai=true 为电脑实扣），`war.strategyChance` 改命中门槛，`war.strategyEffect` 改兵力、体力、军粮损失或持续时间（key 为 soldiers、hp、rice、stop、qimen）。提供 unit、计策 id，命中和效果另有 target。效果回调中 `primaryTarget` 是施计时选中的主目标，`target` 是当前结算的单位。
- 自动战斗用 `war.autoResolve` 规则调整攻方是否获胜，默认值为原判定，`war.captureChance` 数值调整败方幸存武将被俘几率。
- 单挑按每招结算。数值 `duel.winChance` 改逐招命中门槛，`duel.damage` 改命中后的伤害，提供 duel、side、cmd。原版查表抽签的门槛不等于百分比。

<a id="ai"></a>

## 电脑决策

[内政收益、城市收入预览与电脑选城](civil-queries.md)说明 `city.civilGain`、`G.previewCityIncome` 和 `ai.targetScore` 的原始分数与首选路线。

- [部队编成、补给和自动战斗](troops.md)包含 `ai.battleOrders`、`ai.battleTactic`、`war.foodCost`、`war.autoTroopStrength`、`war.autoOfficerStrength` 和 `war.autoStrength`。玩家指挥、电脑指挥和整场自动结算的区别见[联调指南](compatibility.md)。

- 事件 `ai.turnStart`、`ai.turnEnd` 传入 faction。中断档接着结算内政时只补结束事件，带 resumed。
- 数值 `ai.commandScore` 在 ai.policy 之后依次调整 attack、other、domestic 三个权重，全为零则只处理内政。`ai.targetScore` 给邻接敌城打分（city 为出发城，target 为目标编号），`ai.officerScore` 调整出征武将排序。高分优先。
- 规则 `ai.attackDecision`、`ai.defenseDecision`、`ai.recruitDecision` 分别决定是否执行进攻分支、调防增援、搜索录用。`ai.diplomacyDecision` 在 other 分支决定走外交还是调防。`ai.strategyDecision` 收到 field、unit、special 和 previous，可返回重新排列或删减的计策编号列表，保留 'rnd' 表示随机选招。扩展计策使用完整字符串键，原版继续使用数字编号。

<a id="ui-extensions"></a>

## 界面扩展

要让玩家在模组管理页调参数，先看[参数类型、分组和预设](settings.md)。下列接口在游戏界面重绘时调用。可以返回文字、DOM 节点、`{label,value}`、`{label,render(close)}` 或这些内容组成的数组。没有要显示的内容时可以不返回。涉及扣费、加成或写入存档的操作放到点击回调或对应事件里。

| 注册入口 | 显示位置 | 附加参数 |
| --- | --- | --- |
| `mod.ui.officer.badges(fn)` | 武将详情的势力、等级标签旁 | `officer, officerId, live`，平时 live 为空，战时可读 live.side 和当前兵力 |
| `mod.ui.officer.composition(fn)` | 武将资料的编成区域 | [原版编成、当前编成与保存方法](troops.md) |
| `mod.ui.battle.actions(fn)` | 白兵操作栏，手动控制模式也显示 | `battle, side, officer, officerId, round, paused, auto`，side 为玩家一方 a 或 d |
| `mod.ui.battle.results(fn)` | 白兵结算的返回按钮上方 | `battle, side, officer, officerId, round, result`，result 是本次白兵结算 |
| `mod.ui.war.results(fn)` | 大地图战争的双方战损表下方 | `war, side, win, result, settlement, before, start`。side 为 att 或 def，result 和 settlement 同 war.end，before 是双方结算前的武将编号列表，start 按编号记录开战兵数 |

自动结算没有打开战报时，界面回调不会执行。要在两条路径上记录战绩，用[战绩统计](statistics.md)和结算事件。武将卡对相同兵种、效果、来源、强度、层数和剩余时间的多个小队只显示一枚标记，每队的实际效果仍独立结算。

```js
export function register(mod) {
  mod.ui.battle.actions(({ui, battle, side}) => ui.h('button', {
    class:'tq-btn',
    onclick:() => ui.toast(String(battle.side[side].tp)),
  }, '查计策点'));
  mod.ui.battle.results(({side, result}) => ({
    label:'我方损兵', value:side === 'a' ? result.lossA : result.lossD,
  }));
}
```

在 register 中调用 `mod.ui.officer.fields(fn)`、`mod.ui.city.fields(fn)`，返回 {label,value} 或 DOM 节点。`mod.ui.officer.tabs`、`mod.ui.city.tabs`、`mod.ui.faction.tabs` 返回 {label,render(close)}，点击后在独立面板展示 render 返回的节点。城市详情沿用侦察限制。也可用 `mod.ui.slot('city.fields', fn, {priority:10})`。

`mod.ui.officer.art(fn)` 可以按武将的 `key` 覆盖立绘。选君主页也会调用，`game` 为 `null`，请用 `source.scenario` 和 `source.map` 判断剧本与地图。回调还收到 `officerId`、`kind` 和 `mood`。按优先级从小到大取第一个非空 URL 字符串，未覆盖的图片沿用当前立绘包。图片不写入存档，战斗造型仍由 `artOf` 决定。

| kind | 用途 | mood |
| --- | --- | --- |
| `portrait` | 武将资料的主立绘 | `null` |
| `halfbody` | 选君主、战斗大图和结局的半身像 | `null` |
| `face` | 名册、对白等处的头像 | `calm`、`angry`、`joy`、`grief` |

下面的例子共用一张头像。若准备了四张表情图，可在 `kind === 'face'` 时用 `mood` 拼接文件名。ZIP 动态路径用 `mod.asset` 从当前玩法目录取图，内置版相对脚本地址解析。

```js
export function register(mod) {
  const folders = {portrait:'portraits', halfbody:'halfbody', face:'faces'};
  mod.ui.officer.art(({source, key, kind}) => {
    if (source.scenario !== 'japan-sengoku-1560' || key !== 'sg_oda_nobunaga') return;
    const path = `art/${folders[kind]}/${key}.webp`;
    return mod.asset ? mod.asset(path) : new URL(path, import.meta.url).href;
  });
}
```

`mod.ui.map.markers` 返回 [{cityId,label}]，`mod.ui.map.overlays` 返回不拦截点击的地图覆盖节点。`mod.ui.hud.widgets` 在顶栏显示节点。`mod.ui.settings` 给管理页增加节点，收到 draft 设置草稿。`mod.ui.scenarioSelect` 给开局页增加节点。界面重绘时会再次调用，避免在里面发奖励。标题页的 game 可以为空。

`mod.ui.notifications(({text})=>…)` 订阅 `ui.notifications` 日志事件，避免在此回调里再次写日志。

<a id="registry"></a>

## 数据注册

`mod.traits`、`titles`、`effects`、`skills`、`strategies`、`items`、`equipment`、`troops`、`buildings`、`technologies`、`events`、`officers`、`factions`、`scenarios` 都支持 register、get、list。登记时返回 `模组ID/条目ID`，同一类别在本 MOD 内的 id 应唯一。加载完再调用 get('farm')、get('other/farm') 或 list() 查询。只把键和游戏进度存入 state。条目本身不会写进存档。

```js
mod.traits.register({
  id:'farm', name:'屯田',
  when:({executor,action}) => executor===38 && action==='land',
  modifiers:{ 'city.developmentGain':n=>Math.floor(n*1.3) },
  on:{ 'city.developed':({state})=>state.set('used',true) }
});
```

武将个人特性可以用 [traits.assign 和局内特性接口](traits.md) 分配。when 决定该条目的 modifiers 和 on 是否生效。已分配的技能还会检查持有人。历史事件可挂到 month.start。技能分配、提供 cast 的战争计策、装备加成和掉落见[技能开发指南](skills.md)。剧本有内置选择入口。[扩展兵种](troops.md)要指定基底并加入编成才会参战。单独注册名称不会自动增加装备栏、兵种动画、武将编号或势力席位。新增地图实体仍可使用数据包。

<a id="scenarios"></a>

## 剧本注册与切换

以下接口用于在当前地图和剧本上调整开局。需要绑定独立地图、追加武将或使用独立存档时，见[独立剧本制作](scenarios.md)。

```js
mod.scenarios.register({
  id:'harvest', name:'丰年试局', start:{year:189,month:0},
  cities:[{id:1,rice:2000}], officers:[{id:8,war:87}]
});
```

启用后在“新的征程”选择剧本，再选君主。没注册剧本时保持原界面。开局以当前地图包为底，start.month 从 0 开始，cities、officers、factions 按现有 id 覆盖开局字段。调整名单时请同步修改相关城市的 officers 数组和势力 ruler，武将只放进一座城。选君主时会预览变化。剧本只覆盖开局，不替换地图、历史事件表和武将姓名库。

游戏用 game.scenario 保存条目键，原版没有此字段。可在其他定义的 when 中按键判断。读取旧档不重放开局。使用同一地图包的剧本共用存档槽，卸载剧本后仍可读已有局面，专属回调随 MOD 停用。

<a id="debug"></a>

## 调试面板

在游戏网址末尾加 `?modDebug=1`（有其他参数时用 `&modDebug=1`），打开系统菜单里的“MOD 调试”。查看加载顺序、各组回调的优先级和执行顺序、累计调用次数和毫秒数、最近一次数值变化、异常记录及当前 game.mods。面板打开时取快照，关闭再打开刷新。原版秘策的顶层存档字段不属于 game.mods。

耗时统计覆盖事件、规则、数值和提供者的同步执行部分，包含嵌套调用，不包含异步等待或 UI 按钮点击。统计在重新建立索引时清零，不进入存档。移除网址参数重载后不安装计时器。
