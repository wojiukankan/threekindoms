# 玩法 MOD 开发指南

[独立剧本制作](scenarios.md)介绍开局名册、依赖、语言表、存档和制作工具。发布时使用 [Bundle 整合包](bundle.md)，见 [ZIP 导入](zip.md)。

[地图制作](maps.md)介绍独立地图、道路、战场和旧数据包的用法。批量制图可从[精简配置](maps.md#用一份配置生成地图)开始，自动校正城址、连路、匹配布阵，再做[试玩和电脑模拟](maps.md#试玩截图和电脑模拟)。

[武将技能和战争计策](skills.md)包含原版兼容清单、注册接口和示例。

引擎开发和剧本作者可查阅[实体查询、开局配置与存档来源](engine.md)。

第一次写 MOD，先跑通下面的按钮示例。想改某条玩法，可以从[钩子速查表](hooks.md)查到事件名、参数、返回值和调用位置。

| 想做什么 | 从哪里开始 |
| --- | --- |
| 查一整条结算流程、验证读档和原版兼容性 | [跨模组联调与回归测试](compatibility.md) |
| 给玩法加开关、选项、滑块或参数预设 | [管理页参数](settings.md) |
| 加武将标签、白兵按钮和战报内容 | [界面扩展](hooks.md#ui-extensions) |
| 分配特性、按战绩授予和升级封号 | [武将特性与封号](traits.md) |
| 查询武将战绩、增加自定义统计项 | [战绩统计](statistics.md) |
| 调整武将编成、兵种和每回合行动 | [兵种接口](troops.md) · [行动次数与追加行动](action-limits.md) |
| 调整白兵战、计策消耗、常驻与叠加效果 | [白兵事件和战术](effects.md) |
| 修改带兵上限、行动力、命中与暴击 | [武将和战斗接口](combat.md) |
| 让小队回复兵力、让一次攻击命中多个目标 | [小队兵力恢复](combat.md#恢复小队兵力) · [普攻穿透与多目标](attack-targets.md) · [白兵特性示例](../../mods/wojiukankan/gameplay/peerless-officers/vanguard.js) |
| 计策未命中后重试，持续扣兵或改变全军行动力恢复量 | [计策重试](skills.md#首次未命中后免费重试) · [战场持续状态](war-effects.md) · [谋士特性示例](../../mods/wojiukankan/gameplay/peerless-officers/strategists.js) |
| 按实际战损发放预备兵、显示战报 | [战争兵损与战后奖励](war-losses.md) · [君主特性示例](../../mods/wojiukankan/gameplay/peerless-officers/rulers.js) |
| 给武将分配技能、扩展战场计策和单挑掉落 | [技能接口](skills.md)和[可运行示例](../../mods/examples/gameplay/skill-demo/main.js) |
| 做历史事件、每月发放物资 | [年月和回合事件](hooks.md#turns)，用 `state` 记录是否已触发 |
| 做武将成长、特性、招募奖励 | [内政、人才和武将事件](hooks.md#civil)，按来源和实际收益筛选 |
| 改收入、经验倍率、伤害或行动次数 | [数值修改](hooks.md#numbers)，在公式结算前返回新值 |
| 改战死、撤退、读书、搜索或电脑策略 | [规则钩子](hooks.md#rules)，读取并按需替换上一条规则的结果 |
| 加战略按钮、城市指令、开局秘策或白兵控制 | [界面和操作入口](hooks.md#ui) |
| 改行动费用、效果和成功率 | [指令钩子](hooks.md#commands)，按行动和来源筛选 |
| 让不同城市有不同上限、运输有损耗 | [城市经济](hooks.md#cities)，区分预计增量和实际入账 |
| 改每月命令书、停战期限、外交结果 | [势力与外交](hooks.md#factions)，查询剩余条约和签约通知分开处理 |
| 控制多个 MOD 的先后顺序、收集其他 MOD 的数据 | [优先级和提供者](hooks.md#providers) |
| 改行军耗粮、计策效果和单挑伤害 | [战争与单挑](hooks.md#combat) |
| 改 AI 调防、选将和出兵目标 | [AI 决策](hooks.md#ai) · [收入预览、内政收益与选城](civil-queries.md) |
| 增加武将属性、城市面板和地图标记 | [界面扩展](hooks.md#ui-extensions) |
| 定义特性、物品、建筑或历史事件 | [数据注册](hooks.md#registry) |
| 开局时换一套君主、兵力和物资 | [剧本注册](hooks.md#scenarios)和[数据库说明](scenarios.md) |
| 追踪叠加效果、耗时、错误和存档数据 | [开发者调试面板](hooks.md#debug) |
| 查为什么列表里没出现、读档后没生效 | [挂载流程和排查方法](#mount) |

## 1. 跑通第一个模组

在仓库根目录运行。把 `my-mod` 换成自己的英文 ID，第二个参数是显示名，可省略。

```sh
node tools/mods/create_mod.mjs my-mod "我的模组"
node tools/mods/check_mod.mjs my-mod
node tools/mods/check_mod.mjs --all --index
```

打开游戏标题画面，进入「模组管理」，启用「我的模组」，点「应用并重新加载」。开局或读档后，在战略地图顶部点「我的模组」。点两次后存档，读档再点一次，应显示本局已打开 3 次。新开一局会从 1 开始。

- 创建工具在 `mods/my-mod/` 生成项目，可在已有地图或剧本项目中添加同名玩法。不会自动改索引。
- 单项检查可以传玩法 ID 或组件路径，例如 `node tools/mods/check_mod.mjs vanilla/gameplay/ageless`。命令会检查清单、入口导出、可解析的相对导入、脚本语法、语言表、参数默认值和依赖，不执行模组代码。界面和游戏效果仍需在游戏里验证。
- `--all` 只检查。加上 `--index` 后，检查通过才更新 [mods/index.json](../../mods/index.json)。保留已有顺序，追加新项，移除已删除的路径。索引只含项目目录名。游戏运行时不会自动调用这些工具。

## 2. 目录和清单

[示例合集](../../mods/examples/README.md)演示如何把[规则集](rulesets.md)、技能、地图、剧本和增量数据包放进同一项目。查看[清单](../../mods/examples/bundle.json)和各组件目录，使用 `node tools/mods/bundle.mjs pack examples` 打包。

[我就看看 · 玩法与剧本合集](../../mods/wojiukankan/README.md)是多玩法项目示例。`mods/wojiukankan/bundle.json` 的 gameplay 数组列出十三个玩法组件。目录名为 `wojiukankan`，下面的 `gameplay/` 存放玩法组件。项目 ID 仍为 `gameplay`，旧整合包可以直接更新。每个组件保留自己的 mod.json、入口和语言表。添加新玩法只需追加组件目录和清单项，不必在总入口手动注册。运行 `node tools/mods/bundle.mjs pack wojiukankan` 即可发布。

[创建、检查和发布命令](author-tools.md) · [地图与剧本](map-scenario-tools.md)

一个 MOD 对应一个 `mods/<项目>/` 目录。根清单 `bundle.json` 列出组件 ID，说明文件放在项目根目录。每个玩法在 `gameplay/<玩法 ID>/` 下独立维护以下文件。

| 文件 | 用途 |
| --- | --- |
| `mod.json` | `id` 与目录名一致，`apiVersion` 为 1，`version` 是版本号，`entry` 指向入口。 |
| `main.js` | 导出 `register(mod)`，在这里注册菜单、事件和规则。 |
| `locales/strings.json` | 用 `zh-Hans`、`en` 分组。清单的 `labels` 指向此文件。用 `mod.t('count',{n:3})` 替换文本中的 `{n}`。 |

`enabledByDefault` 只决定内置模组首次出现在管理器时的状态。需要其他模组时，把对方 ID 放进 `dependencies` 数组。用户也需要加载这些依赖。要分发给其他人，见 [ZIP 安装与制作](zip.md)。地图数据包用 [check_pack.mjs](../../tools/mods/check_pack.mjs) 检查。

<a id="mount"></a>

## 3. 游戏怎么挂载 MOD

**模组管理决定这一页加载哪些代码，存档提供这一局的数据。** 同一个 MOD 只需要注册一次。每次开局或读档，游戏都会把当前这局的数据交给它。

```text
内置目录 → mods/index.json → bundle.json → 各组件清单 ┐
                                                ├→ 按 ID 合并 → 启用状态、依赖、顺序
本地 ZIP → 读取 bundle.json → 各组件清单和语言表 ┘                    ↓
                                                        导入入口并等待 register(mod)
                                                                      ↓
                                            注册事件、规则、菜单等，等待游戏调用
                                                                      ↓
                       开局或读档 → 准备本局数据和设置 → new 或 load → ready
```

### 从文件到入口函数

1. **发现内置模组。** [内容目录](../../engine/mod/catalog.js)读取 `mods/index.json` 和每个项目的 `bundle.json`，按索引顺序汇总组件。[加载器](../../engine/mod/loader.js)读取玩法的 mod.json 和语言表。偏好、存档和依赖使用玩法 ID。
2. **读取本地 ZIP。** [模组管理](../../engine/mod/ui/manager.js)里导入后，点「应用并重新加载」才会保存并刷新页面。网页和安卓从 IndexedDB 读取，桌面版通过桌面接口读取。脚本包由 [archive.js](../../engine/mod/archive.js) 在内存里解析，相对导入转成浏览器可加载的 Blob 地址。ZIP 不需要写入仓库索引。脚本和游戏共享页面权限，只安装可信来源。
3. **按 ID 合并。** [overlay](../../engine/mod/library.js) 让本地 ZIP 覆盖同 ID 的内置项，两份代码不会同时注册。调试仓库里的代码时，先检查是否装了同名 ZIP。地图包 `pack.json` 走数据合并流程。[原版基础规则](vanilla.md)由 `engine/core/rules.js` 静态导入。这两者都不经过下面的插件注册流程。
4. **选出要加载的模组。** [plan](../../engine/mod/order.js) 优先采用玩家保存的开关和排序。没有偏好时用 `enabledByDefault` 和 `priority`，默认优先级为 100，数值小的靠前。整合包新装玩法默认勾选。更新保留开关和排序。依赖要先加载，不会自动开启。缺依赖、循环依赖或依赖加载失败时，对应模组会在管理界面显示问题。
5. **导入并注册。** [loadPlugins](../../engine/mod/loader.js) 先清理旧运行时，再按顺序导入入口模块，逐个等待 [Runtime.install](../../engine/mod/runtime.js) 调用的 `register(mod)` 完成。这里登记回调，不要在模块顶层读取本局存档。某个入口导入或注册失败时，运行时记录模组 ID 和错误，继续处理其他独立模组。

### 从注册到执行

用「我就看看 · 成长强化」追踪一次读书操作。这里有两个不同的对象，`mod` 是入口收到的注册接口，`mods` 是游戏持有的运行时。普通模组只需要前者。

1. [成长强化入口](../../mods/wojiukankan/gameplay/growth-stats/main.js) 调用 `mod.on('officer.studySuccess', fn)`。运行时把函数登记在这个 MOD 的 `on:officer.studySuccess` 下。此时还没有人读书。
2. 玩家进书馆读书。[study](../../mods/vanilla/rulesets/vanilla/commands.js) 检查书馆、智力和钱，成功后扣钱、加智力，再调用 `mods.emit('officer.studySuccess', g, detail)`。读书失败会提前返回。
3. 运行时找出订阅该事件的已加载模组，按该钩子的优先级顺序为每个模组建立上下文，把该局的 `game`、该模组自己的 `settings` 和 `state`，以及本次读书的 `officer`、`result` 等一起传给回调。
4. 成长强化修改武将的人德和结果提示。内政经验也可以监听同一事件，给同一武将加经验。两个模组共享这次操作的武将对象，各自的存档数据分开保存。

菜单也用同一套登记方式。例如 `mod.ui.menu('faction', spec)` 登记到 `menu:faction`。战略地图重绘时，[按钮组件](../../engine/mod/ui/components.js)取出这些条目，生成按钮，点击后调用 `spec.onClick(ctx)`。注册一个新名字不会自动产生触发它的游戏代码。

### 一局游戏内的生命周期

用 `mod.lifecycle({ ... })` 一次登记需要的函数。除 `migrate` 外，下面的回调都接收 `ctx`。生命周期通知不会等待异步操作。

| 回调 | 调用时机与用途 |
| --- | --- |
| `migrate(data, oldVersion)` | 旧记录版本与清单版本不同时，在读档回调前运行。同步返回迁移后的模组数据，详见第 10 节。 |
| `new(ctx)` | 新游戏数据和模组设置就绪后，用于初始化本局计数、任务等。 |
| `load(ctx)` | 读取记录或继续中断战斗时，恢复已有状态。与 `new` 二选一。 |
| `ready(ctx)` | 战略界面初始化完成，进入开局消息或恢复战斗之前。需要游戏画面的操作放这里。 |
| `save(ctx)` | 手动存档、自动存档、中断战斗等写入前。可能多次触发，避免在这里发奖励。 |
| `exit(ctx)` | 返回标题或切换到另一局之前，清理本局的监听器和临时数据。 |
| `dispose(ctx)` | 运行时主动清空插件表时调用，此时没有本局对象。浏览器关闭或刷新时不保证触发。 |

[prepare](../../engine/mod/state.js) 在 `new` 或 `load` 前为普通模组建立 `game.mods[id]`。首次使用时读取管理器设置，已有存档沿用自己的设置，缺少的设置项用清单默认值补上。原版秘策的 `storage: "record"` 直接读写旧存档顶层字段，不创建普通模组的数据区。

**加载即生效**的玩法直接注册回调，例如成长强化。**每局可选**的玩法还要注册秘策，并在回调里自己判断 `ctx.secrets`。普通模组在旧档里第一次建立整个模组记录时，秘策默认开启。已有记录的开关会保留。已有记录后新增的秘策按其声明的默认值初始化。

### 排查挂载问题

| 现象 | 先检查 |
| --- | --- |
| 管理器找不到模组 | 内置目录是否写入索引，ZIP 是否选了应用并重新加载，清单和语言表能否读取。 |
| 列表中已勾选，回调没有执行 | 看管理器底部和控制台的 `[mod]` 提示，检查依赖、入口的具名导出 `register` 和事件拼写。 |
| 修改源码后效果没变 | 同 ID 的 ZIP 是否覆盖了内置项，页面是否重载，当前存档是否仍使用旧设置。 |
| 开新局有用，读旧档没用 | 初始化是否只写在 `new`，旧数据是否需要迁移，回调是否检查了本局秘策。 |
| 一次招募给了两份奖励 | 同一动作可能产生多条通知。按[事件先后顺序](hooks.md#civil)只选一个结算点。 |

## 4. 怎么选钩子

完整清单见[钩子速查表](hooks.md)。下表以开发土地为例，区分改变结果、观察结果和新增操作。

| 目标 | 接口 | 怎么用 |
| --- | --- | --- |
| 开发多得两点土地 | `mod.modify` | 修改 `city.developmentGain`，之后游戏仍会按城市上限截断。 |
| 每次真正增加土地后记一次功 | `mod.on` | 监听 `city.developed`，判断 `action === 'land' && gain > 0`。 |
| 给玩家加一个查看功劳的按钮 | `mod.ui.menu` | 在 `faction` 位置读取本局 `state`，打开对话框。 |
| 改电脑挑选内政行动的方式 | `mod.rules.register` | 在 `ai.policy` 里保留已有策略，只替换相关决策函数。 |

下面是可直接替换模板 `main.js` 的示例。它只统计玩家亲自开发土地的有效次数，不改变玩法。按钮名和提示文字沿用模板语言表，把 `count` 的中文改成「本局成功开发土地 {n} 次」。

```js
export function register(mod) {
  mod.on('city.developed', ({ action, gain, source, state }) => {
    if (source !== 'player' || action !== 'land' || gain <= 0) return;
    state.set('landCount', (state.get('landCount') ?? 0) + 1);
  });

  mod.ui.menu('faction', {
    id: 'land-count',
    label: mod.t('name'),
    onClick({ state, ui }) {
      return ui.dialog({
        title: mod.t('name'),
        text: mod.t('count', { n: state.get('landCount') ?? 0 }),
        choices: [mod.t('ok')],
      });
    },
  });
}
```

验证时先点按钮看初始值，再手动开发一次土地。数值确实增长时计数应加 1。开发产业、电脑开发、军团自动执行都不会增加计数。存档并重读，计数应保留。

## 5. 游戏数据

局内上下文的 `ctx.game` 是本局，`ctx.G` 提供查询和原版操作。例如 `ctx.G.citiesOf(ctx.game, ctx.game.player)` 返回玩家城市。需要随机数时使用 `ctx.random(n)`，沿用本局随机序列。

[动作接口](../../engine/mod/actions.js)提供 `ctx.actions.city.develop`、`prevent`、`recruit` 和 `ctx.actions.officer.addExp` 等。经验接口使用内部值，50 对应界面 1 点。动作接口本身不扣玩家命令书。

## 6. 数值修改

把下面代码放进模板的 `register(mod)`，让所有势力的城市金收入增加一成。多个模组会按加载顺序接收上一个模组返回的数值。

```js
mod.modify('city.income', (amount, { kind }) =>
  kind === 'gold' ? Math.floor(amount * 1.1) : amount);
```

其他可修改项包括 `officer.expGain`、`officer.stat`、`city.developmentGain`、`faction.directCities`。返回 `undefined` 时沿用原值。

## 7. 界面扩展

模板使用 `mod.ui.menu('faction', spec)` 在战略地图上加按钮。其他位置有 `title`、`setup`、`officer`、`war`。标题和开局菜单还没有本局数据。可用 `ui.dialog`、`ui.choice`、`ui.panel` 做交互。

开局页底部还支持 `mod.ui.menu('setup.actions', spec)`。在按钮的 `onClick(ctx)` 里调用 `ctx.opening()` 获取当前选中的剧本数据，调用 `ctx.launch(playerId, configure)` 按当前难度和选项开局。原版规则在创建城池、武将、势力后，发出创建事件前，同步调用 `configure(game, order)`。请只修改本局数据，保留原剧本和行动顺序数组。可以参考[自建势力](../../mods/wojiukankan/gameplay/founding/main.js)。

新增城市命令用 `mod.commands.register({ id, name, description, execute })`。执行函数收到 `city` 和 `cityId`，返回 `{ ok:true, msg }` 时由命令界面扣一本命令书。免费操作可返回 `noBook:true`。

## 8. 战斗扩展

`battle.damage`、`battle.morale` 和 `unit.actionCount` 是数值修改项。需要让玩家选择动作时，参考[手动白兵](../../mods/wojiukankan/gameplay/manual-tactical/main.js)的 `mod.tactical.registerController`。在 `onUnitTurn` 返回移动、攻击或待机动作，并在收到取消信号时清掉选格和监听器。

## 9. 电脑策略

用 `mod.rules.register('ai.policy', ctx => ...)` 调整策略。只修改需要的字段，保留 `ctx.previous` 中其他规则。参考[电脑好战](../../mods/vanilla/gameplay/warlike-ai/main.js)。区分玩家和电脑时优先看事件的 `source` 或 `faction`，避免一次操作重复结算。

## 10. 存档和升级

玩法的 `mod.json` 可以声明 `savePolicy`。同一个整合包里的每个玩法单独声明。

| 值 | 管理页标记 | 适用情况 |
| --- | --- | --- |
| `optional` 或省略 | 可中途开关 | 关掉后可以读档，已有数据继续保留。「我就看看 · 玩法与剧本合集」和关羽火攻都属于这一类。 |
| `setup` | 仅开局生效 | 只改变开局条件，如君主城金米。作者需在开局回调中实现，读档时不重发奖励。 |
| `required` | 存档必需 | 玩法写入后续回合必须解释的数据。若缺少该玩法或它依赖的玩法，玩家要先恢复模组再继续。 |

例如，新增兵制需要另一个兵种组件支持时，在兵制的 mod.json 中加入 `"savePolicy": "required", "dependencies": ["troops"]`。两项都会记入本局的 `game.requiredMods`，包括组件 ID 和显示名。剧本声明的 `dependencies` 及其依赖会在该剧本内自动启用，标为「本剧本必需」。单纯的 `recommended` 不会锁定存档。

开始游戏和载入记录时，[存档逻辑](../../engine/mod/state.js)会保留已有的必需清单，补上新启用的必需玩法。后续手动、快速、自动存档和中断战斗都沿用这份清单。读档前按实际加载成功的组件 ID 检查，同 ID 组件可以来自别的整合包。旧档没有清单时，仅检查剧本明确要求的玩法，曾经写过数据的可选玩法可以继续停用。中途开关需要在标题页应用设置并重新加载，已产生的游戏结果保留。

用 `ctx.state.get(key)`、`ctx.state.set(key,value)` 保存本局数据，数据写入 `game.mods[模组ID].data`。只存能写进 JSON 的内容，引用武将和城市时存编号。设置从 `ctx.settings` 读取。停用模组会保留已有数据。

修改数据结构时更新清单版本，注册 `mod.lifecycle({ migrate(data, oldVersion) { return data; } })`，将返回值换成迁移后的数据。迁移函数接收旧数据副本和旧版本号。发布升级时保持 ID 不变。

## 11. 可运行示例

- [成长强化](../../mods/wojiukankan/gameplay/growth-stats/main.js)展示加载后直接生效、按设置限制成长。
- [内政经验](../../mods/wojiukankan/gameplay/domestic-exp/main.js)展示多事件结算与每月去重。
- [军团自治](../../mods/wojiukankan/gameplay/corps/main.js)展示菜单、跨月任务、命令书和模组间通信。

修改后至少验证一次新开局、读旧档、保存再读、关闭模组。运行 `node --test tests/mods/mod-tools.test.mjs` 可以单独测试工具流程。

## 钩子的性能怎么测

同一局同一模组的 `ctx.actions`、`ctx.state`、`ctx.stats`、`ctx.traits`、`ctx.titles` 和 `ctx.random` 可以重复使用。请通过 `state.get/set` 读写数据，不要改写接口方法。每次回调都会收到独立的事件对象和最新的设置。读档、重开或重新加载模组后，使用新回调里的接口。调用 `ctx.random(n)` 仍会推进本局的随机序列。

电脑在一次选太守、选装备购买者、调将或选择外交武将的过程中，可以复用刚比较过的分数。没有属性修改器时自动生效。如果你的属性回调在同一轮选人期间返回值稳定，且没有写入、计数或随机操作，可以主动声明 `mod.modify('officer.stat', fn, {stable:true})`。所有属性修改器都声明稳定时才复用分数。旧写法仍按原顺序重复查询。分数只在本次选人时有效，下一次选人会重新计算。

白兵战可以用[原版对照工具](compatibility.md)按相同种子逐场比较战果、武将、随机数和执行时间。下面的工具测量大地图上的电脑回合。

游戏会在模组加载时整理事件和数值修改器的调用顺序。`officer.stat`、`city.turnStart`、`unit.actionCount`、`unit.attackRange`、`battle.damage` 和 `command.effect` 由调用处直接提供已知的武将或城市信息。参数和优先级沿用原接口。同一事件中每个模组都拿到自己的上下文，数值修改器依次接收上一个修改器的结果。没有订阅时跳过相应的城市遍历或直接返回原始属性。武将特性和封号的索引见[个人特性](traits.md#多个特性和封号一起使用)。

写 MOD 时尤其要注意 `officer.stat`。只调整一部分属性时使用[精准订阅](hooks.md#只订阅需要的内容)，例如 `{keys:['war']}`。一次 AI 决策可能反复读取同一个属性。可以在月初或任命时算好加成，属性回调只按武将编号查表。涉及读档和中途启用时也要重建缓存。不要在属性查询里遍历所有武将、写存档或抽随机数。

在仓库根目录运行 [bench_hooks.mjs](../../tools/mods/bench_hooks.mjs)。第一组比较当前工作区和上次提交的官方 MOD，第二组测量额外订阅钩子的开销。要换对照版本，把 `HEAD` 换成对应的提交号。

```sh
base=$(mktemp -d)
git archive HEAD engine mods tools/legacy/game-data.json | tar -x -C "$base"
node tools/mods/bench_hooks.mjs official "$base"
node tools/mods/bench_hooks.mjs compare
node tools/mods/bench_hooks.mjs compare-stats
node tools/mods/bench_hooks.mjs compare-keys
```

`compare`、`compare-stats`、`compare-keys` 在同一份代码中交替挂载和移除测试 MOD，分别测四个空回调、启用武将统计和仅订阅武力。切换过程不计时。其余模式的参数依次是当前模式、对照目录、对照模式。省略对照模式时两边使用相同模式。省略目录只测当前版本。两份代码要在不同目录，避免共用模块状态。

- `empty` 只用原版规则。
- `official` 加载官方 MOD，保留默认开关。
- `listening` 在官方 MOD 基础上给 `city.turnStart`、`officer.stat`、`command.effect`、`command.after` 各加一个不改变结果的回调。只有实际触发的回调才计入开销。

每轮用固定种子跑 12 局全电脑对战，交替运行两份代码，预热 45 轮后记录 15 轮。先核对双方回合数，再看每个势力回合耗时和逐轮配对差值的中位数。建议重复启动几次，观察不同进程之间的波动。这里没有渲染、玩家操作或手机 WebView，不能用来推算安卓帧率。

### 对比五种负载

```sh
base=$(mktemp -d)
git archive 473962e engine mods tools/legacy/game-data.json | tar -x -C "$base"
node tools/mods/bench_hooks.mjs matrix "$base"
```

`matrix` 用相同负载对比优化前的 `473962e` 和当前代码。每组预热 12 轮，计时 11 轮，取中位数。加 `--quick` 可以快速核对结果，样本不足以评估性能。计时前单独核对局面摘要、总回合数和实际武力调用次数。

| 组名 | 测量内容 |
| --- | --- |
| `official` | 只加载默认的官方模组 |
| `listening` | 注册四项空回调。全电脑模拟中只有属性查询和城市月初两项实际触发，两个玩家指令回调需用指令测试单独验证 |
| `stats` | 在默认模组上增加共享战绩统计，输出各局有战绩的武将人数之和 |
| `keys` | 两版都只处理武力。旧版在回调里判断属性名，新版先按 `keys:['war']` 选择。输出为武力查询次数与进入回调的总次数 |
| `traits` | 注册 100 个个人特性，每名武将持有 3 个。逐人验证武力增加 3，再测连续读取 16 遍的耗时，不含首次建立索引的成本 |

查看同一版本挂载 MOD 的额外耗时用 `compare` 系列。查看相同负载优化前后的变化用 `matrix`。两组测试独立预热，机器负载和运行时优化都会带来波动。

## 改完 MOD 怎么验收

下例把剧本、特性和界面串起来。把代码放进一个 MOD 的入口。只对所选剧本生效，改动限于开局粮食和指定城市每次开发土地的收益。界面读取同一个局内条件，选择原版开局看不到这个标记。

```js
export function register(mod) {
  const key = mod.scenarios.register({
    id:'harvest', name:'丰年试局',
    cities:[{id:1, rice:2000}]
  });
  const active = ({game}) => game?.scenario === key;
  mod.traits.register({
    id:'farm', name:'屯田',
    when:ctx => active(ctx) && ctx.cityId === 1 && ctx.action === 'land',
    modifiers:{ 'city.developmentGain':n => Math.floor(n*1.3) }
  });
  mod.ui.city.fields(ctx => active(ctx) && ctx.cityId === 1
    ? {label:'屯田',value:'+30%'} : null);
}
```

1. 开原版新局，确认原有选项、城市和君主不变。重新开局切换剧本，核对君主卡片和实际入局数据。
2. 选择有权限查看的城池，在调试面板看同一数值经过各 MOD 的顺序。开发接近上限的土地时，最终入账还受上限影响。
3. 保存并读档，确认奖励没有重复结算。停用 MOD 后再读档，已写入的钱粮仍在，临时倍率和标记应消失。恢复启用后，检查已有进度。
4. 战争类 MOD 还要对照面板预计值和实际扣费，保存战场中断档再恢复，确认当天的开始事件没有重复执行。

### 自动对照

在仓库根目录运行以下命令，将工作区与 `HEAD` 或指定的提交对照。存档工具只操作内存里的测试数据，不读取玩家浏览器。

```sh
before=$(mktemp -d)
git archive HEAD engine mods tools/legacy/game-data.json | tar -x -C "$before"
node tools/simulation/pack_parity.mjs --before "$before"
node tools/mods/check_saves.mjs "$before"
node --test tests/mods/extensions.test.mjs
node --test tests/mods/extensions-ui.test.mjs
```

[逐回合对照](../../tools/simulation/pack_parity.mjs)比较固定种子的整局状态。[存档对照](../../tools/mods/check_saves.mjs)覆盖原版和 sample-cities 两套地图，各跑七位君主和三个难度，双向检查手动存档和自动存档。最后一项是浏览器测试，需要项目测试环境中的 Playwright 和 Chrome。

整套基础规则的接口、开发步骤和回归方法见[规则集开发](rulesets.md)。
