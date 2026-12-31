# 制作基础规则集

一个剧本在一局中使用一套基础规则。多个玩法 MOD 仍然可以一起使用。只需要增加技能、调整数值或追加事件时，先看[玩法钩子](hooks.md)。

## P01 · 调用入口与原版基准

| 调用方 | 接口举例 | 默认行为 |
| --- | --- | --- |
| 标题页、模拟工具 | newGame、run | 读取剧本开局，按原顺序轮转势力 |
| 玩家、AI、军团 | commandAvailable、commandCost、develop | 共用指令条件和实际结算 |
| 月初和势力回合 | books、income、disaster、riots | 按城数、开局参数和季节结算 |
| 电脑势力 | aiTurn、aiDomestic | 沿用原版策略与随机序列 |
| 战略地图、战场 | setupWar、Field、Tactical、Duel、resolveWar | 出阵、白兵、单挑和战后结算 |
| 君主离场、回合结束 | checkFactions、succession、unified | 选继任者，判定结局 |
| 存档与中断恢复 | storageKeys、loadSnapshot、Field.restore | 按内容来源恢复局面，保留原版槽位 |

[共同测试](../../tests/shared/ruleset-contract.mjs)在 Node 和浏览器分别调用引擎。189 年原版、刘备、难度 1、种子 42 应得到 30 城、237 人、3 本命令书。回归命令为 `node --test tests/engine/ruleset-contract.test.mjs`。同种子结果与 31ef3fb 比较。

## P02 · 清单、选择与能力

在项目的 bundle.json 写入 `"rulesets": ["my-rules"]`，在剧本 scenario.json 写入 `"ruleset": "my-rules"`。同一 ZIP 可以同时声明地图、剧本、规则集和玩法。也可以在另一包提供所需规则集。内置与 ZIP 使用相同的目录结构。项目清单只列出可用内容，由剧本选择其中一套，缺省使用 vanilla。预览或导入不会运行未选中的规则代码。

`rulesets/my-rules/mod.json` 示例

```json
{
  "id": "my-rules", "name": "自定义规则", "type": "ruleset",
  "version": "1.0.0", "apiVersion": 1, "entry": "main.js",
  "capabilities": ["faction.orders", "city.management", "war.expedition"]
}
```

入口模块具名导出 `rules` 对象。普通函数接收原版函数 base，再接收原有参数。调用一次 base 可以沿用原结算，省略调用则自行实现。未声明的接口沿用原版。使用相对路径导入包内模块。内置 vanilla 随引擎同步提供，自制规则集请使用自己的 ID。规则集脚本与玩法脚本权限相同，只导入信任的文件。

普通玩法可以参考[关羽火攻](../../mods/examples/gameplay/skill-demo/mod.json)，在自己的 mod.json 写入 `"requires": {"capabilities":["faction.orders"]}`。模组管理、剧本预览和 `node tools/mods/check_mod.mjs --all` 提示缺项，旧玩法继续按原有开关和依赖加载。能力名称是双方约定，作者应列出实际支持的能力，参考[原版清单](../../mods/vanilla/rulesets/vanilla/mod.json)。

Node 工具从 [engine/core/ruleset.js](../../engine/core/ruleset.js) 导入注册与选择函数。先调用 `registerRuleset(meta,rules,state)`，再用 `selectRuleset(id)` 选择。切换前先结束上一局，按剧本重新设置数据。浏览器切换剧本会重新加载页面。

## P03 · 开局、回合和结局

- `newGame(base, player, level, seed, scenarioKey)` 返回开局。异步的 `run` 和 `rotate` 分别负责整局和回合轮转。
- `books(base, game, faction, count)` 的 count 已包含直辖城修正。调用 `base(game,faction,count)` 可查原表，返回值继续接受玩法的 faction.bookCount 修正。界面和实际发放共用这个数值。
- `income`、`disaster`、`riots` 负责月初结算。调用原版函数会直接修改本局城市并返回结果列表。
- `autoJoin`、`naturalDeaths`、`heirCandidates`、`autoHeir`、`crown`、`destroyFaction`、`succession` 和 `checkFactions` 管理人物和势力更替。
- `unified(base,game,faction)` 判断胜利。未传 faction 时使用 game.player。计分可替换 unificationParts、unificationScore、evaluator，人才结局可替换 talentCount。见[最小测试](../../tests/mods/p03-turn.test.mjs)。

## P04 · 指令预览、费用与执行

规则集可以覆盖 `commandAvailable(base, g, detail)`、`commandBookCost`、`commandCost`、`commandEffect`、`commandSuccessRate`。先算规则集的值，再走同名用途的 MOD 钩子。界面预览带 `detail.preview`，预览和费用计算应保持无副作用，不消耗随机数。修改开发和防灾的随机价格时，同时调整 `devCostRange` 和 `disasterCostRange`。

```js
export const rules = {
  commandCost(base, g, amount, action, ...rest) {
    const price = base(g, amount, action, ...rest);
    return action === 'school' ? Math.floor(price / 2) : price;
  },
};
```

示例会同时改变书馆的批量预估和实际扣费。玩家、军团和 MOD 共用 `develop`、`study`、`conscript` 等动作。电脑好战征兵也走同一套 `draftRate` 和 `conscript`。原版 AI 独有的内政公式仍按 AI 规则计算。批量动作（如 `studyRun`、`sowRun`）逐次调用已选规则集的单次动作。覆盖动作时用 `base(...args)` 调用原实现，可保留其内部资源结算、随机顺序和事件。直接再调同名公开接口会递归。

## P05 · 按势力替换 AI

规则集使用 `ai.strategy` 能力。下面的覆写只给势力 4 增加 5 点行动预算，其他势力沿用原方案。规则集在 `ai.policy` 玩法钩子之前给出基础策略。好战 AI 等玩法仍可调整它。

```js
aiPolicy(base, game, faction) {
  const policy = base(game, faction);
  return faction === 4 ? { ...policy, extraPoints: policy.extraPoints + 5 } : policy;
}
```

默认策略由各势力共用。调整时返回副本，别在原对象上改。下表省略所有覆写的首个参数 `base`。

| 入口 | 作用 |
| --- | --- |
| `aiProfile(g, data, f)` | 选择原版势力模板编号 0～6，影响调度、征调和内政倾向。 |
| `aiWeights(g, f)` | 返回出征、其他、内政三项权重，再交给策略和 `ai.commandScore`。权重全为零时转入内政。 |
| `aiTurn(g, f, io)` | 替换完整 AI 回合，可异步。引擎在外层派发 `ai.turnStart` 和 `ai.turnEnd`，无需手工补发。 |
| `housekeeping(g, f, r, spend)` | 回合准备。原版在权重计算前后各执行一次，第二次需有剩余预算。 |
| `aiAttack(g, f, r, io, spend, gate)` | 出征分支，可异步。已有 `ai.attackDecision` 钩子先执行。`gate` 是已抽出的空城判定值。 |
| `aiDomestic(g, f, pts, r)` | 内政循环。恢复被中断的防守战时也会调用，只有剩余点数，随机函数可省略。 |
| `aiDomesticAction(g, f, city, r, spend)` | 单城内政。成功后用 `spend(点数)` 扣减预算，返回值表示是否还有余额。 |

还可分别覆写 `equipPick`、`equip`、`informant` 和原版漏洞模式的 `phantomWar`。保留原版结算时调用一次 `base` 即可。若完全替换某分支，原分支内部的钩子也会随之跳过。使用传入的随机函数 `r(n)`，避免额外抽数改变后续结果。

## P06 · 战争规则

出阵和空城占领可覆写 `canMarch`、`setupWar`、`occupyEmpty`。自动战由 `autoBattle` 调用 `fight` 计算战果，再交给 `resolveWar` 写回城市和武将。玩家战场也走 `resolveWar`。其余入口包括 `retreatCity`、`retreatOptions`、`loserQueue`、`winnerQueue`、`skirmish`、`duelLoot`。普通函数第一个参数为原实现，调用一次即可保留该流程的原版随机数与 MOD 钩子。仅修改战后结算时，直接覆写 `resolveWar`，避免在自动战外层重复结算。

战场 `Field`、白兵 `Tactical`、单挑 `Duel` 以工厂函数返回子类。下面的示例把战场计略的消耗提高一点。

```js
Field: Base => class extends Base {
  strategyCost(...args) { return super.strategyCost(...args) + 1; }
}
```

战场中断恢复时调用子类的静态 `restore(g, war, snap)`，跳过构造布阵。自定义状态要在 `snapshot()` 中随原快照保存，并在 `super.restore(g, war, snap)` 返回的实例上恢复。玩家、AI 和军团共用这套战斗规则，军团由玩家接管时同样使用当前的 `Field`。

## P07 · 存档绑定与数据升级

规则集随剧本选定。普通存档、快速存档、自动续玩和战斗中断都沿用这套规则。非原版规则集在 `game.ruleState` 中记录 id、发布版本 version、数据版本 schema 和 data。原版保留既有存档结构。没有规则信息的旧档默认使用 vanilla。剧本的规则集 ID 也参与独立档位的命名，发布升级时请保持 ID 不变。

可在入口文件中额外导出 state。只改平衡数值时可以沿用原数据版本。需要改字段时递增 version，并提供同步的 migrate。返回可写入 JSON 的数据。

```js
export const state = {
  version: 2,
  create: () => ({score: 0}),
  migrate(data, from, to) {
    if (from === 1 && to === 2) return {score: data.points};
    throw Error('Unsupported state schema');
  }
};
```

迁移只处理规则集私有数据的副本，普通玩法仍使用 game.mods。只看档位或打开编辑器不会触发迁移。规则集丢失、入口加载失败或无法迁移时，恢复提供原 ID 的兼容版本并重新加载，原档保留。Node 调用方可在开始游玩前调用 `restoreRules(game)`，成功时返回 null，失败时返回含 ID 和原因的对象。

## P08 · 五城决胜

[示例合集](../../mods/examples/README.md)同时提供地图、剧本、规则集、玩法与数据包。查看[剧本清单](../../mods/examples/scenarios/five-cities/scenario.json)和[速战脚本](../../mods/examples/rulesets/short-war/main.js)。十城试局与五城决胜共用同一张地图。速战只替换两个决定，每个势力在原额度上多拿两本命令书，玩家占领五城即可获胜。其他接口沿用原版。

```sh
node tools/mods/bundle.mjs pack examples
node tools/mods/bundle.mjs check dist/mods/examples.zip
node tools/mods/bench_rulesets.mjs
```

在标题页导入 examples.zip，应用后从「新的征程」选择「五城决胜」。直接运行源码可使用 `?scenarios`，也可用 `?scenario=five-cities` 选定剧本。规则集跟随剧本，无需单独勾选。把它移动到其他 ZIP 时保留组件 ID，补装后原档依然可用。

只想发布速战示例时，运行 `node tools/mods/bundle.mjs combine five-cities sample-10 short-war --id short-demo --name 五城决胜`。这样会同时带上地图、共享的十城剧本资料和规则集。只打包 five-cities 时工具会列出需要另行提供的内容。

[回归测试](../../tests/mods/p08-short-war.test.mjs)覆盖内置、ZIP、缺少规则集、跨包恢复和普通玩法数据。性能数据和复测步骤见[测试报告](ruleset-performance.md)。
