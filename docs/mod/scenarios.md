# 数据库与剧本

游戏和存档编辑器共用 `engine/core/entity/scenario.js`。当前默认剧本为 `vanilla-189`，沿用原版的开局和胜负规则。安装独立剧本后，「新的征程」先显示剧本预览。通过[玩法 MOD 注册的剧本](hooks.md#scenarios)在难度页面的下拉框中选择。

从[地图、剧本联合制作](map-scenario-tools.md)开始，了解如何创建目录和发布。

## 改哪份文件

下表路径相对于仓库根目录。举例来说，调整一座城的商店要改公共资料，调整这座城开局有多少钱要改剧本。

| 内容 | 公共资料 | 原版剧本 |
| --- | --- | --- |
| 武将 | `database/officers/index.json` 记录编号、名字键、能力、兵种、寿命 | `mods/vanilla/scenarios/vanilla-189/officers.json` 记录忠诚、等级、经验、装备、兵力、登场时间与位置、归属 |
| 城市 | `mods/vanilla/maps/vanilla-30/cities.json` 记录道路、米价、设施和商店 | `mods/vanilla/scenarios/vanilla-189/cities.json` 记录归属、驻军、人口、钱粮、内政数值 |
| 战斗 | `database/equipment/`、`database/troops/`、`database/maps/skirmishes.json` 记录装备、部队组成、阵形和白兵战模板。城址、战场与布阵见 `mods/vanilla/maps/vanilla-30/` | 沿用公共资料 |
| 规则与势力 | `database/rules.json` 记录指令书、移动、灾害、搜索和劝降等数值表 | 剧本内的 `scenario.json` 定义起始年月和君主，`events.json` 定义搜索、投奔和继承次序，`strategy.json` 定义行动顺序、搜索倾向和 AI 参数 |

武将和城市通过数字 `id` 合并。每个原版编号各有一条公共资料和一条开局资料。存档、道路和事件表都引用这些编号，调整排列时保留编号。月份从 0 开始。

## 公元前纪年

开局的 `start.year`、武将的 `birth`、登场 `year` 和寿命 `death` 都用连续整数。公元前 N 年填 `1 - N`，例如公元前 260 年填 `-259`，公元前 1 年填 `0`，次年是公元 1 年。公元后的年份照常填写。生年不详可省略。寿命年是开始接受自然死亡判定的年份。

游戏、钩子和存档保留这个数值，界面显示时用 `G.formatYear(g.year)`，中文返回「公元前260」或「189」。计算月份用 `g.year * 12 + g.month`。月数可能为负，判断有没有记录请用 `value != null`。可以用 `G.cityKnown(g, id)` 查询玩家当前能否看到一座城的情报。

## 加载与存档

游戏先合并公共资料与开局，再加入城址，最后叠加玩家选择的数据包。每次切换数据包都从干净的基础数据开始。玩法 MOD 注册的剧本仅在新开局时覆盖城市、势力和武将数据，基于同一开局的选项共用存档栏位。独立剧本按自己的来源区分存档。开局年月只在新建游戏时使用。读档沿用存档内的年月、归属和武将状态，保留版本 2 的格式和版本 1 的迁移流程。旧档无需补写剧本编号。

## 维护旧工具

`tools/legacy/game-data.json` 和 `mods/vanilla/maps/vanilla-30/base-map.json` 分别供旧工具读取完整数据、游戏读取城址。修改原版资料后，在仓库根目录运行以下命令同步合并导出文件，再核对原版开局、存档和数据包。

```sh
node tools/scenarios/export_scenario.mjs
node --test tests/rules/scenario.test.mjs tests/save/save.test.mjs
node tools/mods/check_pack.mjs --all
```

制作扩展数据包仍按 [数据包说明](../../mods/README.md) 操作。

## 独立剧本

内置项目在 mods/index.json 中排序，项目内按 bundle.json 的 scenarios 列表发现剧本。每个目录保留 scenario.json、cities.json、officers.json、events.json、strategy.json 五份开局文件。清单包括 id、version、name、description、author、start、map、ruleset、cityCount 和 factions。名称和简介可在 labels 指向的 locales/summary.json 中配置 zh-Hans 和 en，清单里的 name、description 对应语言表的键。一个剧本固定绑定一张地图。

`vanilla-189` 默认可见。标有 `sample` 的内置剧本通常隐藏，开发时用 `?scenarios` 查看全部。

## 名册和引用

城市、武将和势力可用本剧本数字编号或 key。城市与武将开局行可以用 key 代替 id。城内 officers、武将 city 和 faction、君主 ruler、搜索、投奔、继承和回合次序在装配时统一换成本地编号。

给 scenario.json 添加 `"addOfficers":[{"key":"guest","like":"guan_yu","war":70}]`，再在 officers.json 加 `{"key":"guest","appear":"search_city","city":"bing_zhou","year":190}`，并在 events.json 对应城市的 search_table 写入 guest。like 复用模板和美术，追加编号不挤占原版人物。initial 表示在任，automatic_faction 表示自动投奔。absent 和漏配的人物保留编号，退出驻军、候选队列和登场流程。

Node 工具可以调用 readOpening(id) 或 readContent({scenario:id})。浏览器按同一清单装配。

## 制作与发布

先用原版剧本创建副本。创建工具会展开 `shared` 引用的武将、事件和策略表。

```sh
node tools/scenarios/create_scenario.mjs my-189 vanilla-189
```

修改 `mods/my-189/scenarios/my-189/` 下的清单、驻军和人物表，再依次检查和打包。

```sh
node tools/scenarios/check_scenario.mjs my-189
node tools/scenarios/build_scenario_zip.mjs my-189 /tmp/my-189.zip
```

`check_scenario.mjs` 按文件报告缺城、重复驻军、十人上限、势力归属、君主、登场年、搜索、投奔、继承、AI 行动顺序、地图资源和依赖问题。将剧本 ID 换成 `--all` 可检查所有已登记剧本。检查工具独立运行，不改变游戏流程。

`build_scenario_zip.mjs` 生成只包含本剧本的整合包。也可[打包剧本、地图和玩法](bundle.md)。

## 预览与选择

存在多个可用剧本时，新的征程先展示开局年代、说明、固定地图、道路和势力驻军。点选只装配预览数据。取消不切换地图，确认后才在对应剧本下选择难度和君主。横屏手机可分别滚动列表和详情。调试可使用 ?scenarios&flat。

## 存档来源

标题和记录编辑器在有其他剧本的记录时显示「剧本存档」。先按存储键找到来源，选定后重新装配该剧本，再读取记录、自动档、快速档或战场中断。跳转和预览均不消费中断记录。不同剧本可各用第 1 格。编辑器导入已安装的其他剧本记录时先切换资料再预览。独立剧本按剧本 ID、版本、地图和规则集区分存档。原版、旧数据包和玩法 MOD 注册的剧本保留原存档键。

## 依赖与本地化

补充武将时，照常在剧本的简体、英文语言表里填写名字。发布时由打包工具生成[简繁转换表](bundle.md#简繁转换)。如需修改特定人名的繁体写法，编辑所属项目的转换表，换包时无需更新引擎。

dependencies 列出剧本必需的玩法 MOD。按已有依赖顺序加载，临时启用范围限当前剧本页，缺失或循环项在预览中列出。recommended 仅作推荐。作者用 author，局部文字用 `"locales":{"zh-Hans":"locales/zh-Hans.json","en":"locales/en.json"}`。文件为扁平键值表，例如 `{"officer.guest":"客将"}`。同一个键优先使用剧本文字，再查地图及基础语言表。

在[我就看看 · 玩法与剧本合集](../../mods/wojiukankan/README.md)中，成长强化（`growth-stats`）和讨伐联盟（`coalition`）启用后对新局和旧档都生效。军团自治（`corps`）和内政经验（`domestic-exp`）加载后仍按本局秘策选择。推荐列表不会自动勾选。

## 安装

从「模组管理 → 导入整合包 ZIP」选择一个或多个整合包，应用后重新加载。地图和剧本只读数据，不执行脚本。已安装的 sample 剧本也会进入选择列表。缺少所绑定的地图时，可先补装地图再开始。卸载不删除游戏记录，重新安装相同来源与兼容主版本后可继续读取。详见 [ZIP 指南](zip.md)。

## 多端与模拟

内置剧本放入 `mods/<项目>/scenarios/<id>/` 并在项目的 bundle.json 里声明。应用、编辑器和模拟使用相同的装配规则。浏览器、桌面端和安卓调试包也能从本地 ZIP 目录发现新剧本。随包构建时保留各剧本的 locales 子目录并参与字体裁剪。ZIP 外加字符使用系统字体回退。原版语言表随基础引擎发布，新剧本的词条保留在剧本目录中。

[十城试局](../../mods/examples/scenarios/sample-10/scenario.json)演示语言文件和势力名称。MOD 的角色图复用原游戏美术时指定 like 或 art 的武将 key。地图共享资源按地图清单引用。命令行读取项目目录中的数据，不读取玩家浏览器中的私人 ZIP 库。

```sh
node tools/simulation/sim_core.mjs --list
node tools/simulation/sim_core.mjs 10 42 --scenario sample-10
node tools/simulation/sim_game.mjs 4 1 10 42 --scenario sample-10
node tools/simulation/sim_field.mjs 12 --scenario sample-10
```

## 复测流程

标题选「模组管理」，导入 sample-10 的剧本 ZIP 并应用。十城地图随游戏内置，使用外部地图时可同时导入。进入「新的征程」选择「十城试局」，确认地图和势力，再选难度与君主。未安装额外剧本时仍直接进入原版难度选择。

```sh
node tools/scenarios/check_scenario.mjs --all
node --test tests/engine/scenarios.test.mjs
node --test tests/engine/scenarios-ui.test.mjs
```

浏览器用例需 Playwright。测试临时生成同 ID 的地图和剧本 ZIP，给刘备增加一座城作为运输起点。验证同主版本更新、军团运金、秘策状态、原版与测试剧本同槽独立、第三天中断战斗、卸载、重新安装和继续战斗。测试局与用户存档隔离。

## CtxPilot · 八剧本合集

[合集清单](../../mods/ctxpilot/bundle.json)登记八个剧本，各自的数据在 `mods/ctxpilot/scenarios/<id>/`。它们共用内置的 `vanilla-30` 地图和 `vanilla` 规则集，显示名称带有「CtxPilot ·」前缀，保留各自的剧本 ID 和存档。以下命令打包并检查整个合集。单独发布时，把 `pack` 后的项目名换成剧本 ID 即可。

```sh
node tools/mods/bundle.mjs pack ctxpilot
node tools/mods/bundle.mjs check dist/mods/ctxpilot.zip
```

### 英雄集结

[英雄集结](../../mods/ctxpilot/scenarios/heroes-gathering/README.md)使用原版地图。四家为曹操、刘备、孙权和吕布，寿命规则只在这个剧本中关闭。预览使用 `?scenarios`，发布使用以下命令。玩家导入生成的 ZIP 后在「新的征程」选择，未导入时保留原有直接开局流程。

```sh
node tools/scenarios/build_opening.mjs heroes-gathering
node tools/scenarios/check_scenario.mjs heroes-gathering
node tools/mods/bundle.mjs pack heroes-gathering
node tools/simulation/check_opening.mjs heroes-gathering --months 120 --seeds 3
```

`build_opening.mjs` 支持「英雄集结」和「关东义兵」，每次只按[来源对照](../../tools/scenarios/sources/README.md)和同名配置刷新指定剧本的目录。自定义版本请修改配置或另存项目。发布包中的剧本目录附 README 和许可原文。

### 190 关东义兵

[关东义兵](../../mods/ctxpilot/scenarios/coalition-190/README.md)是四方开局。曹操、袁绍、孙坚的营地用兖州、冀州和新野作为补给点，都能直达洛阳。三家开局同盟 12 个月。董卓据洛阳、长安、安定、凉州。保留自然寿命和战死判定，孙策为孙坚的首位继承人。

```sh
node tools/scenarios/build_opening.mjs coalition-190
node tools/scenarios/check_scenario.mjs --all
node tools/mods/bundle.mjs pack coalition-190
node tools/simulation/check_opening.mjs heroes-gathering coalition-190 --months 120 --seeds 3
node --test tests/engine/{convert-openings,campaign-releases-ui}.test.mjs
```

上述模拟命令会检查每位可选君主在三个难度下的存读档，再按每个难度 3 个随机种子运行全 AI 对局，每局最多 120 个月。查看输出中的存读档错误、首月结束、空驻军、武将错位和无效目标。孤城统计只看相邻的同势力城市，不计同盟城市。模拟用于检查游戏能否正常推进，长期平衡性还需另行评估。

### 直接维护的六个历史开局

[其余六个剧本](../../tools/scenarios/sources/README.md#直接维护的剧本)直接维护各自目录中的 JSON 文件，无需运行生成器。

- 参考[群雄逐鹿](../../mods/ctxpilot/scenarios/rivals-194/)，先在 `scenario.json` 设定势力和同盟，再按 `cities.json` 中的名单顺序安排太守。君主放在所在城市的首位，`officers.json` 中的驻地和势力要一致。
- 参考[官渡对峙](../../mods/ctxpilot/scenarios/guandu-200/)，把自动投奔和搜索队列按年份从早到晚排列。首位继承人尚未登场时，电脑会选名单中下一位在任者。
- 参考[五丈原对峙](../../mods/ctxpilot/scenarios/wuzhang-234/)，若原版模板寿命早于开局年份，可在 `addOfficers` 中以新 key 建立剧本专用条目。只把新 key 放入驻军或登场队列，并同步调整继承人和语言表。

以 194 年为例，在源码页面加 `?scenario=rivals-194` 可以直接预览。发布前从仓库根目录执行以下命令。

```sh
node tools/scenarios/check_scenario.mjs rivals-194
node tools/simulation/check_opening.mjs rivals-194 --months 120 --seeds 3
node tools/mods/bundle.mjs pack rivals-194
node tools/mods/bundle.mjs check dist/mods/rivals-194.zip
```

## 同一地图的多个时代

[七雄争霸](../../mods/wojiukankan-zhanguo/README.md)的六个开局都引用 `china-zhanguo`。每期独立填写驻军、投奔、搜索和继承表。对照[商鞅变法](../../mods/wojiukankan-zhanguo/scenarios/zhanguo-356/)与[长平之战](../../mods/wojiukankan-zhanguo/scenarios/zhanguo-260/)，同一城市可以在剧本语言表里覆盖 `city.<key>` 的名字，道路和战场引用不变。战国群英荟萃用 `balance.aging: false` 关闭自然老死。

## 开局同盟与出兵

[五国攻秦](../../mods/wojiukankan-zhanguo/scenarios/zhanguo-318/scenario.json)把开局盟期直接写在各势力的 `alliance` 表里，键为对方的本地数字编号，值为月数。引擎在开局时写入双边关系，读档继续倒计时。用 `G.relationship` 检查当前盟约，避免每月刷新期限。[合纵连横](../../mods/wojiukankan-zhanguo/gameplay/zhanguo-leagues/main.js)通过 `ai.policy` 调整选城和集兵，保留先前模组给出的预算和强度判断。
