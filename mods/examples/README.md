# MOD 示例合集

从仓库根目录运行 `node tools/mods/bundle.mjs pack examples` 生成 `dist/mods/examples.zip`。在标题画面的「模组管理」导入，点「应用并重新加载」。

| 示例 | 在哪里试 | 源码 |
| --- | --- | --- |
| 关羽火攻 | 在模组管理里单独开关。让关羽参战，选择「计略 → 飞焰」。 | [技能与计策](gameplay/skill-demo/readme.md) |
| 十城试局 | 选「新的征程 → 十城试局」，在小地图测试行军与战斗。 | [地图](maps/sample-10/map.json) · [剧本](scenarios/sample-10/README.md) |
| 五城决胜 | 选「新的征程 → 五城决胜」，每回合多两本命令书，占领五城获胜。 | [速战规则](rulesets/short-war/main.js) · [剧本](scenarios/five-cities/README.md) |
| 江南扩城 | 选「新的征程 → 江南扩城」，查看会稽、豫章和三条新道路。 | [地图](maps/sample-32/map.json) · [剧本](scenarios/sample-32/README.md) |
| 加城样例 | 选「数据包 → 加城样例」，使用原版开局，查看增量添加的两座城。 | [数据包](packs/sample-cities/readme.md) |

「江南扩城」与「加城样例」展示两种加城做法。体验独立剧本时把数据包切回「本体」。安装合集不会自动选中加城数据包。

直接运行源码时，网址加 `?scenarios&packs` 可以显示三个测试剧本和数据包菜单。组件在 [bundle.json](bundle.json) 中登记。只发布十城地图和剧本可运行 `node tools/mods/bundle.mjs pack sample-10`。
