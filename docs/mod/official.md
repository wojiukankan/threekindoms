# 原版秘策接口

- [原版基础规则](vanilla.md)管理回合和结算，引擎管理存读档、输入和界面。规则以基础值调用同步扩展接口，没加载插件时直接使用基础值。
- `mods/vanilla/gameplay` 下的每个子目录是一项独立玩法。「模组管理」中七项原版玩法的显示名带有作者前缀，例如「tianlin · 武将不老」。秘策名称和存档字段保持不变。模组管理决定加载哪些插件，秘策开关决定本局是否生效。剧本和地图数据包不负责加载脚本。
- 保留原版顶层字段作为唯一存档来源。缺字段等于关闭。关闭插件时保留旧记录，再次加载插件可继续。普通插件仍用 mods 下的独立存档。
- 原版开局偏好沿用 hd2d-setup-options。隐藏秘技只在开局执行一次，不记住按键或选中状态。
- 规则替换按依赖和管理界面顺序执行。回调接收上一个结果，返回 undefined 表示沿用。查询规则不额外抽随机数。

## 运行方式

浏览器从 mods/index.json 找到 vanilla，再按 bundle.json 的 gameplay 清单加载秘策。偏好按目录短名保存，移动目录时保留短名。
单独用 Node 执行原版规则模拟时，在入口导入 tools/mods/load_official.mjs。只导入 engine/core 时只运行基础规则。
例如在 tests/ 下的脚本中使用 `import '../tools/mods/load_official.mjs'`。

| 模组 | 旧存档字段 | 主要接口 |
|---|---|---|
| ageless | ageless | officer.aging |
| no-war-death | noWarDeath、preferLost | war.lethalFate、war.casualties、war.stranded、talent.preferenceLost |
| three-visits | sangu、visits | talent.search、talent.join、talent.hint |
| warlike-ai | warlike、warlikeFought | ai.policy、ai.income、war.end |
| no-study | noStudy | officer.study |
| free-save | freeSave | save.consumesBook |
| max-ruler-city | cheat、开局城市数值 | setup:level |

## 验证秘策

运行 `node --test tests/mods/official.test.mjs tests/mods/official-ui.test.mjs` 检查秘策和界面。后者需要浏览器测试环境。

用 `node tools/simulation/sim_warlike.mjs stats 1` 的输出与 [AI 参考数据](../../tests/fixtures/official-ai-baseline.txt)对比，检查三个难度、七位君主在好战开关下的攻防行为。用 `node --test tests/mods/mod-baseline.test.mjs` 对照固定种子的十年模拟结果。
