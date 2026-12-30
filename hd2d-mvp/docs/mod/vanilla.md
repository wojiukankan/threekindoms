# 原版基础规则

`mods/vanilla/` 提供原版玩法。游戏、存档编辑器和 Node 模拟工具通过 `engine/core/rules.js` 使用同一套规则。这里用静态导入，第一次调用开局、行动或战斗函数时就能得到结果。

`mod.json` 描述这套基础规则，`main.js` 汇总对外接口。原版是默认基础规则，不占用可选插件列表的位置。模组管理界面仍只控制可选插件。关闭所有秘策后，游戏按原版规则运行。

## 要改哪一处

以下文件都在 `mods/vanilla/` 下。

| 玩法 | 文件 |
| --- | --- |
| 建立新局、分配指令书 | `opening.js` |
| 收入、灾害、暴动 | `economy.js` |
| 登场、投奔、生死、继承人、经验和升级 | `officers.js` |
| 回合顺序、继位、灭亡、统一与评分 | `turn.js` |
| 内政、军备、移动、装备、搜索和招募 | `commands.js` |
| 同盟、诱纳和离间 | `diplomacy.js` |
| 连续执行指令 | `batch.js` |
| 电脑决策、原版漏洞模式 | `turn/ai.js`、`turn/ahuinan.js` |
| 出征、战后结算、战场行动与计略 | `battle/warcore.js`、`battle/field.js` |
| 白兵战、单挑 | `battle/tactical.js`、`battle/skirmish.js` |
| 原版随机数表和概率换算 | `random.js` |

## 规则、剧本和秘策怎样配合

以一名武将为例，[数据库与剧本](scenarios.md)提供能力、登场时间和归属。`officers.js` 判断本回合能否登场、是否寿终。启用不老秘策时，原版规则通过 `officer.aging` 取得插件的判断。关闭秘策后，仍用同一套登场和寿命代码。

- 改开局资料时，维护 `database/` 和 `scenarios/vanilla-189/`。扩展地图和武将也可使用[数据包](../../mods/README.md)。
- 开发可选玩法时，沿用 [MOD 接口](official.md)。界面、工具和插件仍可从 `engine/core/game/game.js` 等旧路径导入函数。
- 修改基础规则时，从 `engine/core/game/context.js` 读取当前数据和通用查询。规则之间直接导入具体模块，避免绕回引擎统一入口形成循环依赖。
- 存档读写和版本迁移在 `engine/core/save/records.js`。基础规则不写入插件开关、额外存档字段或新的存档键。版本 1 的旧记录仍按原流程升级到版本 2。

## 验证

从仓库根目录运行以下命令，检查旧入口、秘策开关、存档和十年模拟。

```sh
node hd2d-mvp/tools/validation/static_check.mjs
node --test hd2d-mvp/tests/mods/vanilla.test.mjs hd2d-mvp/tests/mods/official.test.mjs hd2d-mvp/tests/save/save.test.mjs hd2d-mvp/tests/mods/mod-baseline.test.mjs
```

要和 R21 逐回合比较，可以将当时的文件导到临时目录，不用切换当前分支。

```sh
before=$(mktemp -d)
git archive 1ce0f2a hd2d-mvp/engine hd2d-mvp/data hd2d-mvp/mods | tar -x -C "$before"
node hd2d-mvp/tools/simulation/pack_parity.mjs --before "$before/hd2d-mvp"
```
