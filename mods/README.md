# MOD 项目与数据包

[English](README.en.md)

每个项目使用独立目录，在根目录放 `bundle.json`。玩法放 `gameplay/<id>/`，地图放 `maps/<id>/`，剧本放 `scenarios/<id>/`，数据包放 `packs/<id>/`。原版规则由 [vanilla](vanilla/bundle.json) 的 rulesets 提供。公共模板和美术继续使用仓库根目录的 database 和 assets。

- [玩法制作](../docs/mod/development.md) · [关羽火攻示例](examples/gameplay/skill-demo/readme.md)
- [地图与剧本制作](../docs/mod/map-scenario-tools.md) · [十城试局](examples/scenarios/sample-10/README.md) · [32 城示例](examples/scenarios/sample-32/README.md)
- [单包与合集打包](../docs/mod/author-tools.md) · [游戏内安装](../docs/mod/zip.md)

[示例合集](examples/README.md)把关羽火攻、三个测试剧本、两张地图、速战规则、加城数据包放在同一项目。运行 `node tools/mods/bundle.mjs pack examples` 可打成一个 ZIP。

## 可选剧本

[CtxPilot · 八剧本合集](ctxpilot/README.md)使用原版 30 城地图。打开「模组管理 → 导入整合包 ZIP」，选择 `ctxpilot.zip`，点「应用并重新加载」，再到「新的征程」选择剧本。八个剧本各自存档，从单包换成合集后仍可继续原来的记录。原版 189 年开局始终可用。运行源码时加 `?scenarios` 可以预览全部剧本。

| 剧本 | 势力 | 开局局势 |
| --- | ---: | --- |
| [CtxPilot · 英雄集结](ctxpilot/scenarios/heroes-gathering/README.md) | 4 | 跨年代名将同场，关闭自然死亡 |
| [CtxPilot · 184 黄巾之乱](ctxpilot/scenarios/yellow-turbans-184/README.md) | 3 | 皇甫嵩两线用兵，张角兄弟南下，韩遂从西侧进攻 |
| [CtxPilot · 190 关东义兵](ctxpilot/scenarios/coalition-190/README.md) | 4 | 三家结盟一年，合攻董卓 |
| [CtxPilot · 194 群雄逐鹿](ctxpilot/scenarios/rivals-194/README.md) | 7 | 吕布与曹操隔路对峙，刘备在徐州辅佐陶谦 |
| [CtxPilot · 200 官渡对峙](ctxpilot/scenarios/guandu-200/README.md) | 7 | 刘备、张飞投袁绍，关羽随曹操守许都 |
| [CtxPilot · 208 赤壁前夜](ctxpilot/scenarios/chibi-208/README.md) | 6 | 刘备仅有江夏，孙刘结盟一年，刘表仍守荆州 |
| [CtxPilot · 219 汉中与襄樊](ctxpilot/scenarios/hanzhong-219/README.md) | 3 | 魏延守汉中，关羽与曹仁对峙，孙权可西进荆州 |
| [CtxPilot · 234 五丈原对峙](ctxpilot/scenarios/wuzhang-234/README.md) | 3 | 诸葛亮与司马懿隔关相望，蜀吴合力牵制魏军 |

在仓库根目录运行第一条命令生成 `dist/mods/ctxpilot.zip`。只想发布某个剧本时，用它的 ID 单独打包，例如第二条命令会生成 `dist/mods/rivals-194.zip`。

```sh
node tools/mods/bundle.mjs pack ctxpilot
node tools/mods/bundle.mjs pack rivals-194
```

## 玩法模组

标题画面打开「模组管理」，选择模组后应用并重新加载。原版秘策和新增玩法可以配合一个地图数据包使用。

七项原版玩法默认加载，在「模组管理」中显示作者前缀，例如「tianlin · 武将不老」。开局或在游戏内「系统」菜单切换秘策时，仍会看到原名「武将不老」。君主城秘技只在开局时使用。

[武将不老](vanilla/gameplay/ageless/readme.md)、[武将不战死](vanilla/gameplay/no-war-death/readme.md)、[三顾模式](vanilla/gameplay/three-visits/readme.md)、[电脑好战](vanilla/gameplay/warlike-ai/readme.md)、[敌我武将不能读书](vanilla/gameplay/no-study/readme.md)、[记录免耗命令书](vanilla/gameplay/free-save/readme.md)、[君主城金米9999](vanilla/gameplay/max-ruler-city/readme.md)。

[我就看看 · 玩法与剧本合集](wojiukankan/README.md)的内置版默认只开启地图，九项通用玩法、中国战国和日本战国的两张地图、十一个剧本及配套玩法可以分别启用。点击名称查看开启方法和具体规则。

- [我就看看 · 自建势力](wojiukankan/gameplay/founding/readme.md) · 选择空城，从当年在野武将和自定义武将中选择君主与部下。
- [我就看看 · 成长强化](wojiukankan/gameplay/growth-stats/readme.md) · 加载即生效，升级增加体力，读书增加人德。
- [我就看看 · 手动白兵](wojiukankan/gameplay/manual-tactical/readme.md) · 在白兵战中点格移动、攻击或待机。
- [我就看看 · 内政经验](wojiukankan/gameplay/domestic-exp/readme.md) · 通过内政、搜索和外交获得经验。
- [我就看看 · 军团自治](wojiukankan/gameplay/corps/readme.md) · 划分辖区，委任军团长处理内政、运输和出征。
- [我就看看 · 讨伐联盟](wojiukankan/gameplay/coalition/readme.md) · 一方占城达到三分之一时，与它接壤且没有盟约的电脑势力至少有两家，就会结盟讨伐 36 个月。
- [我就看看 · 无双名将](wojiukankan/gameplay/peerless-officers/readme.md) · 十五位名将各有特性，玩家和电脑均可使用。
- [我就看看 · 精锐兵种](wojiukankan/gameplay/elite-troops/readme.md) · 自动编入重步兵、弩兵和骑射兵，也可逐队设置。
- [我就看看 · 武将封号](wojiukankan/gameplay/officer-titles/readme.md) · 八种可升级的封号，在武将资料中查看战绩进度。

[jicki · 君主列传](jicki/README.md)包含三个独立开关。感谢 jicki 的玩法设计。

- [jicki · 电脑战斗强化](jicki/gameplay/ai-combat/readme.md) · 提升电脑选敌能力，按需设置战斗加成。
- [jicki · 城池总览](jicki/gameplay/city-overview/readme.md) · 在战略地图筛选城市、比较军政数据、查看异常和定位。
- [jicki · 电脑择城优化](jicki/gameplay/ai-targeting/readme.md) · 综合守军、地理和补给判断进攻方向。

另见[玩法 MOD 开发指南](../docs/mod/development.md)、[原版基础规则](vanilla/readme.md)、[加城样例](examples/packs/sample-cities/readme.md)、[ZIP 安装与制作](../docs/mod/zip.md)。

内置项目在 [index.json](index.json) 登记，项目的 bundle.json 列出玩法、地图、剧本和增量数据包。参见[打包工具](../docs/mod/author-tools.md)和[地图与剧本](../docs/mod/map-scenario-tools.md)。每个目录的 mod.json 指定入口和文字表，入口导出 register(mod)。脚本与游戏在同一页面运行，只加载信任的代码。关闭模组会保留已有存档数据。

## 地图数据包

数据包只写 JSON，用来加城、加路、加势力、加武将，或者改原版城和武将的开局状态。不能写脚本，不能改规则公式，不需要跑任何美术流水线。

项目清单的 packs 列出增量数据包 ID，组件文件夹名就是包的 ID。范本见 [`sample-cities/`](examples/packs/sample-cities/)。

```
mods/<项目>/packs/<包名>/
  pack.json            必需
  cities.json          新增城，或改原版城的开局数值
  roads.json           新增道路
  factions.json        新增势力
  officers.json        新增武将，或改原版武将的开局数值
  locales/
    zh-Hans.json       名字：简体中文
    en.json            名字：英文
    ja.json            名字：日文（可选）
```

数据文件里只写**符号**（key）和数值，不写名字；城、武将、势力、治所和包本身的名字都写在 `locales/<语言>.json` 里。这是数据包格式 2（`"game": 2`）。

写完先校验，再登记：

```bash
node tools/mods/check_pack.mjs mods/<项目>/packs/<包名>
node tools/mods/check_pack.mjs --all --index
```

`--index` 会重写 `mods/index.json`，游戏从索引中各项目的清单获取数据包列表。网页版也可以直接打开 `?pack=<包名>`。

包校验不过时，游戏按本体开始，标题画面的「数据包未能载入」只列前 12 处问题。全部问题用上面的 `check_pack.mjs` 查看。

标题画面默认隐藏「数据包」按钮。网页版可在地址后加 `?packs` 显示它。导入本地数据包并重载后，或当前已有数据包生效时，也能看到这个按钮。选择「本体」可以切回原版地图。

桌面版会读「文稿/Three Kingdoms HD-2D/mods/」里的包，但按钮隐藏期间桌面版选不到它们。网页、安卓和桌面版也可导入含 packs 的整合包。

## 符号与名字

包新增的每座城、每名武将、每个势力都要有一个 `key`：小写字母开头，只用小写字母、数字和 `_`，最长 60 个字符，例如 `kuai_ji`、`gou_jian`、`yue`。同一类里 key 不能重复，也不能和原版的重复。

名字写在 `locales/<语言>.json` 里，语言可写 `zh-Hans`、`en`、`ja`：

```json
{
  "pack.name": "加城样例",
  "pack.description": "在原版地图上加会稽、豫章两座郡城和三条路，作为写数据包的范本。",
  "city.kuai_ji": "会稽",
  "seat.kuai_ji": "山阴（绍兴）",
  "officer.gou_jian": "勾践",
  "faction.yue": "越"
}
```

- 能写的只有：`pack.name`、`pack.description`，以及本包新增的 `city.<key>`、`seat.<key>`（新城的治所说明）、`officer.<key>`、`faction.<key>`。不能给原版的城、武将、势力改名；写了不认识的条目，`check_pack.mjs` 会当成笔误报出来。
- `pack.name` 必填，新增的城、武将、势力每个都要有名字，至少在一种语言里写。
- 某种语言没写的名字，依次显示简体、英文的名字，都没有就显示 key 本身。最好简体和英文都写；繁體中文不用另写，游戏把简体名字转换后显示。
- 名字 1–24 个字，治所 `seat.<key>` 200 字以内，`pack.description` 200 字以内，都不能含 `< > & " \` \\`。英文名可以带撇号（例如 `Chang'an`）。

## 引用：写 key 或编号

凡是指向一座城、一名武将、一个势力的地方，写它的 key（`"luo_yang"`、`"guan_yu"`、`"liu_bei"`）或编号都行。原版的 key 见 `database/locales/zh-Hans/` 的 `city.json`、`officer.json` 和 `mods/vanilla/scenarios/vanilla-189/locales/zh-Hans/faction.json`（文件里的 `city.luo_yang` 就是 key `luo_yang`）。原版势力的 key 是开局君主的名字：`dong_zhuo` 0、`yuan_shao` 1、`cao_cao` 2、`sun_ce` 3、`liu_bei` 4、`liu_zhang` 5、`ma_teng` 6。

新城、新武将、新势力按出现的先后编号：城从 30 起，武将从 237 起，势力从 8 起（7 是"无主"，留空）。

原版的城一律写原版的 key（`you_zhou` 幽州、`jing_zhou` 荆州、`xi_ping_guan` 西平关），不管玩家把「☰ 系统 → 地名」设成原版还是考据：那个开关只换显示的名字（幽州显示成北平），包照样按原版的 key 读，两种设置下都能装。新城的 key 可以用考据名的符号（比如再加一座 `shou_chun` 寿春）；这时原版那座城在考据设置下也仍显示原版名（扬州），不会出现两座同名的城。

每条记录和 `pack.json` 都可以加一个 `note`，写给自己看的备注，游戏不读。

## pack.json

```json
{ "id": "my-pack", "version": "1.0.0", "author": "作者", "game": 2 }
```

- `id`：和文件夹名相同，小写字母、数字和 `-`。
- `version`：`主.次` 或 `主.次.修`。存档记下包的版本，**主版本号相同**的存档才能读。只追加内容时升次版本号；删改了城、武将或道路，旧存档会对不上，就升主版本号。
- `author`：作者。
- `game`：数据包格式版本，现在是 `2`。`1` 是旧格式，仍能读，见文末。
- `regions`：可选，用到哪些官方扩展地块（目前只有 `japan`，见下文）。

包名和一句话说明不写在这里，写在 `locales/<语言>.json` 的 `pack.name`、`pack.description`。

## cities.json

```json
{
  "add": [
    { "key": "kuai_ji", "lon": 120.48, "lat": 29.85, "tier": "county", "like": "jian_an",
      "calamity": "flood", "faction": "sun_ce", "gold": 180, "rice": 260 }
  ],
  "edit": [
    { "city": "luo_yang", "gold": 900, "faction": "cao_cao" }
  ]
}
```

新城（`add`）：

| 字段 | 必填 | 说明 |
|---|---|---|
| `key` | 是 | 城的符号；城名写在 `locales/<语言>.json` 的 `city.<key>` |
| `lon`、`lat` | 是 | 治所经纬度。要落在原版沙盘（东经 97.5–125、北纬 20–43）或声明的地块的陆地上，城的整块占地不能压到海、河、湖；和别的城至少隔 0.9 个格（约 1 个纬度）。城下的树和村落会自动让开；压到沙盘上的山脉时 `check_pack.mjs` 会提示，最好挪到平地上 |
| `tier` | 是 | 模型：`capital` 都城、`major` 州治大城、`county` 郡城、`pass` 关隘 |
| `style` | 否 | 城池模型的样式：`han` 汉式（默认）、`japan` 日本战国式、`korea` 朝鲜王朝式。只换外观，占地和规则都按 `tier`；原版城不能改 |
| `like` | 是 | 借用哪座**原版**城的战争地图、布阵和村庄。开战时就在那座城的战场上打 |
| `faction` | 否 | 开局归属；不写就是无主。有归属的城必须有武将，无主的城不能有武将 |
| `calamity` | 否 | `drought` 旱灾城、`flood` 水灾城，不写就两样都不遭 |
| `gold` `rice` `pop` `land` `industry` `disaster` `gov` `reserve` `treasure` | 否 | 开局数值，不写就取 `like` 那座城的 |
| `facilities` `rice_rate` `shop` `field_shop` `ai_shop` | 否 | 设施、米价、商店，不写就取 `like` 的 |
| `search` | 否 | 在这座城搜索能找到的武将，按顺序 |

治所说明写在 `locales/<语言>.json` 的 `seat.<key>`，不写就显示城名。

改原版城（`edit`）：用 `city` 指明哪座，只能改 `faction` 和上面那些开局数值。**不能改经纬度**：原版城的城垫和周围的田是画进沙盘地面的，城一挪，旧的城垫还留在原地。

## roads.json

```json
[["kuai_ji", "jian_ye"], ["kuai_ji", "jian_an"]]
```

道路都是双向的。可以给原版城加路，不能删原版的路。全图所有城必须连成一片。跨海的路会自动画成虚线航路。战略地图平时不画路：点「道路」显示全部道路，选中一座城时显示它通往邻城的路。

## factions.json

```json
[
  { "key": "yue", "ruler": "gou_jian", "like": "sun_ce", "colors": { "flag": "#20a088", "land": "#26b89a" },
    "succession": ["fan_li"], "join": [], "prefer": ["xi_shi"] }
]
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `key` | 是 | 势力的符号；势力名写在 `locales/<语言>.json` 的 `faction.<key>`（游戏里平时显示君主的名字，势力灭亡后才用它） |
| `ruler` | 是 | 君主：开局必须在本势力的某座城里，不能是别的势力的君主 |
| `like` | 是 | 借用哪个原版势力的 AI 性格（进攻与内政的倾向、调兵的门槛），写原版势力的 key 或 0–6 |
| `colors` | 是 | `flag` 旗帜和名牌的颜色，`land` 领地染色的颜色，都写成 `#rrggbb` |
| `troops` | 否 | 白兵里这家士兵的外观，只换样子、不换规则：`soldier`（步兵）可写 `hillman` 山岳蛮兵、`ashigaru` 日本足轻，`cavalry`（骑兵）可写 `elephant` 南蛮战象、`steppe` 匈奴铁骑，例如 `{ "soldier": "ashigaru", "cavalry": "steppe" }`；没写的兵种照原版。武将自己也可以写 `troops`（见 officers.json），写了的兵种以武将的为准。这些外观的图只在开源仓库里，桌面版和安卓版的安装包不带，在那里照原版兵种显示 |
| `succession` | 否 | 君主死后优先继位的人，按顺序 |
| `join` | 否 | 到了登场年份会自动来君主所在城出仕的武将，按顺序 |
| `prefer` | 否 | 偏爱本势力的武将：被本势力搜索到时更容易出仕 |

最多 56 个新势力（编号 8～63，7 仍表示无主）。玩家可以在标题画面选新势力开局。

## officers.json

```json
{
  "add": [
    { "key": "gou_jian", "like": "sun_ce", "city": "kuai_ji", "war": 80, "int": 75, "virtue": 85, "loyalty": 100 },
    { "key": "xi_shi", "like": "lu_xun", "city": "kuai_ji", "appear": "search", "year": 190 },
    { "key": "wu_zixu", "like": "taishi_ci", "appear": "join", "faction": "yue", "year": 191, "army": "water" }
  ],
  "edit": [
    { "officer": "guan_yu", "war": 100 },
    { "officer": "zhang_fei", "city": "jian_an" }
  ]
}
```

新武将（`add`）：

| 字段 | 必填 | 说明 |
|---|---|---|
| `key` | 是 | 武将的符号；名字写在 `locales/<语言>.json` 的 `officer.<key>` |
| `like` | 是 | 借用哪个**原版**武将的整套美术：立绘、半身像、表情、单挑和行军的像素图。同一张脸会出现在两个人身上，这是只写数据的代价 |
| `look` | 否 | 女将外观，只换战场上的样子：`f-spear` 女将·枪、`f-blade` 女将·刀、`f-sword` 女将·剑。白兵立像、单挑动作和战争地图行军都换成这套，立绘、表情和数值仍取 `like` 的。单挑里的出招按外观画的兵器走，最好把 `weapon` 写成同一类（剑 0–7、刀 8–15、枪 16–23），不一致时 `check_pack.mjs` 会提示。这些图只在开源仓库里，桌面版和安卓版的安装包不带，在那里照 `like` 的样子显示 |
| `troops` | 否 | 他带的兵在白兵里的外观，写法同 factions.json 的 `troops`，例如 `{ "cavalry": "elephant" }`。跟着武将走，不管他在哪个势力：写了的兵种用他的，没写的用所在势力的，势力也没写就照原版。同样只换样子、不换规则，安装包里照原版兵种显示 |
| `appear` | 否 | `initial` 开局就在城中（默认）、`search` 到年份后在城里搜索出现、`join` 到年份后自动来势力君主所在城出仕。一座城的搜索、一个势力的自动出仕都是排队的：队首的人登场前，后面的人都等着。新武将进原版城的搜索队、原版势力的出仕队时按 `year` 插队，排在同年和更早登场的人后面；新城、新势力的队按你写的顺序：先是 `search`、`join` 列表里的人，再是其余的人按 officers.json 里的先后 |
| `city` | `initial`、`search` 必填 | 所在城 |
| `faction` | `join` 必填 | 投奔哪个势力 |
| `year` | 否 | 登场年，默认 189；`initial` 只能是 189 |
| `hp` `war` `int` `loyalty` `virtue` `exp` `soldiers` `weapon` `armor` `level` `army` `death` | 否 | 不写就取 `like` 那个武将的。`army` 是兵种：`plain` 平、`mountain` 山、`water` 水；`death` 是寿终的年份 |

改原版武将（`edit`）：用 `officer` 指明是谁，能改数值和 `army`，也能写 `troops` 给他的兵换外观（例如让原版某员南方武将带战象）；`city` 只能挪开局就在城中的武将。不能改登场年份，也不能删武将。

## 官方扩展地块

原版沙盘只画了中国。周边的地形由本体作者做成官方扩展地块，数据包在 `pack.json` 里写 `"regions": ["japan"]` 就能在上面摆城。只有已开放的地块能用，`check_pack.mjs` 会告诉你哪些可用。地块以外的地方不能放城。

| 地块 | 范围 | 包括 |
|---|---|---|
| `japan` | 东经 125–146°，北纬 20–46°；另加原版上方北纬 43–46° 的一条 | 朝鲜半岛、日本全境（含北海道）、满洲东部和沿海；上方一条是蒙古高原南缘、大兴安岭 |

装了 `japan` 的包，桌子向右、向上都加宽，仍是一个矩形。日本的河只有石狩川、利根川、最上川（地图数据里只有这三条），琵琶湖和兴凯湖按原版画湖的办法画成椭圆。

日本的岛窄，城的占地一圈都不能压到海、河、湖，真实坐标的城多半要往内陆挪零点几度，按 `check_pack.mjs` 的提示挪。

## 存档

装了数据包的存档单独存放，和本体的存档互不影响。换了别的包，或者包的主版本号变了，读档界面会说明那份存档为什么读不了。

## 旧格式（game 1）

格式 1 的包在数据文件里直接写简体名字（`"name": "会稽"`、`"city": "洛阳"`、`"army": "平"`），包名和说明写在 `pack.json` 的 `name`、`description`。这样的包仍能装：游戏载入时按简体名字找到原版的符号，再按格式 2 读。

要改成格式 2，用：

```bash
node tools/mods/pack_upgrade.mjs mods/<项目>/packs/<包名>
```

它就地改写数据文件，把名字移到 `locales/zh-Hans.json`。指向原版城、武将、势力的地方换成原版的 key；新东西得到 `my_pack_c0`、`my_pack_o0`、`my_pack_f0` 这样的 key（包名里的 `-` 换成 `_`，城、武将、势力各自从 0 数起；名字恰好是游戏已有符号的名字时用那个符号，比如考据名寿春得到 `shou_chun`）。想要好读的 key 可以自己改（数据文件和 locales 里一起改），再补一份 `locales/en.json`。城、武将、势力的先后顺序不变，编号也不变。
