# 我就看看 · 玩法与剧本合集

在标题页打开「模组管理」，分别勾选需要的玩法，点「应用并重新加载」。内置版默认只开启地图，玩法和剧本可按需开启。导入合集 ZIP 后可以单独开关玩法、地图和剧本。

## 通用玩法

| 玩法 | 使用方式 |
| --- | --- |
| [我就看看 · 成长强化](gameplay/growth-stats/readme.md) | 加载即生效。升级增加体力上限，成功读书增加人德。 |
| [我就看看 · 手动白兵](gameplay/manual-tactical/readme.md) | 进入白兵战后选择「手动」。 |
| [我就看看 · 内政经验](gameplay/domestic-exp/readme.md) | 新局勾选「内政经验」秘策，内政等行动成功后获得经验。 |
| [我就看看 · 军团自治](gameplay/corps/readme.md) | 新局勾选「军团自治」秘策，在战略地图打开「军团」委任。 |
| [我就看看 · 讨伐联盟](gameplay/coalition/readme.md) | 加载即生效。电脑结盟讨伐占城达到三分之一的势力，可与「电脑好战」一起使用。 |
| [我就看看 · 无双名将](gameplay/peerless-officers/readme.md) | 26 位名将各有一项特性，在武将资料里点特性名查看效果。 |
| [我就看看 · 精锐兵种](gameplay/elite-troops/readme.md) | 每种原兵种可自动晋升一队。可在武将资料中逐队手选重步兵、弩兵或骑射兵。 |
| [我就看看 · 武将封号](gameplay/officer-titles/readme.md) | 查看八类战绩的封号进度，达标自动获封，最多三级。 |
| [我就看看 · 自建势力](gameplay/founding/readme.md) | 在「新的征程」选择空城，从当年在野武将和自定义武将库中选人。武将库可保存、编辑、删除，下次开局继续使用。 |

## 日本战国 · 天下布武

从源码打包前，下载[日本战国立绘包](https://github.com/wojiukankan/threekindoms/releases/tag/japan-sengoku-art-v1.0.0)，在仓库根目录执行 `python3 tools/assets/import_pack.py ~/Downloads/japan-sengoku-art-1.0.0.zip`。模组 ZIP 和游戏安装包会带上已导入的图片。使用完整安装包的玩家无需另行下载。

在「模组管理」开启日本列岛地图、[战国名将](gameplay/japan-sengoku-heroes/readme.md)和想玩的年代，应用并重新加载，再点「新的征程」。五个剧本分别存档，进入任一剧本都会加载「战国名将」。

### 五个开局

| 剧本 | 可选势力 | 开局在任 | 含后续登场 | 空城 |
| --- | --- | --- | --- | --- |
| [1551 · 尾张之虎](scenarios/japan-sengoku-1551/README.md) | 22 | 117 | 350 | 24 |
| [1560 · 桶狭间](scenarios/japan-sengoku-1560/README.md) | 22 | 150 | 335 | 15 |
| [1570 · 信长包围网](scenarios/japan-sengoku-1570/README.md) | 20 | 160 | 308 | 7 |
| [1582 · 本能寺之变](scenarios/japan-sengoku-1582/README.md) | 20 | 153 | 238 | 9 |
| [1600 · 关原之战](scenarios/japan-sengoku-1600/README.md) | 22 | 127 | 155 | 5 |

- **尾张之虎**　信长从那古野一城起家，和北面的斋藤家有一年盟约，西边的伊势尚无主人。
- **桶狭间**　今川义元、德川家康同驻冈崎。清洲近在眼前，守城的信长有秀吉和柴田胜家相助。
- **信长包围网**　浅井、朝仓、本愿寺和三好结盟两年。织田要兼顾京都、关原、岐阜三处。
- **本能寺之变**　从信长死后开始。明智光秀据京都，秀吉从姬路回师，柴田胜家握有北陆。
- **关原之战**　德川在岐阜，石田在关原。东军十三家和西军八家各自结盟三年，佐竹独立。

### 地图与战争

从鹿儿岛到松前共 68 座城关，116 条双向道路。关原、碓冰和白河是关隘。海峡按普通道路处理，行军、运输、撤退沿用原有规则，过海后在目的城作战。拿下一座名城不会直接结束游戏，胜利目标仍是统一全图。

每名武将的第一支未指定编制的弓兵会自动换成**铁炮兵**，射程 5 格，普通攻击伤害提高 30%。每回合移动或攻击一次。可一起使用手动白兵、精锐兵种和武将封号。手动指定的兵种优先保留。

| 武将 | 特性 | 主要效果 |
| --- | --- | --- |
| 织田信长 | 第六天魔王 | 铁炮射程 6 格，普攻为普通弓兵的 182%。任太守时征金提高 25% |
| 武田信玄 | 风林火山 | 骑兵普攻提高 40%，战争地图每格少耗 1 点行动力，最低 1 点 |
| 上杉谦信 | 军神 | 常驻士气向上，基础战力加 12，普攻再提高 20% |
| 德川家康 | 隐忍 | 所受普攻伤害降低 25%，战后仍在原势力则恢复本部净损兵的 30% |
| 丰臣秀吉 | 天下人 | 开发、赈济提高 50%，防灾翻倍，诱纳判定加 15，任太守时新部下忠诚至少 80 |
| 真田幸村 | 日本第一兵 | 每缺两成兵力，普攻提高 20%，最多提高 80% |

### 历史与玩法

五个年代共用 350 位人物的名册。人物以通行名显示，未出仕的人会按年投奔或等待搜索。城名随年代变化，例如稻叶山后来称岐阜。部分城址、归属、出仕年龄和同盟合并或提前，能力和资源按游戏设计。为避免开局就按史实战死，寿命判定最早从开局十年后开始，战死仍按所选规则处理。不会按年份强制触发桶狭间、本能寺或关原的结果。

350 位武将各有专属立绘、半身像和头像，同一人在各年代沿用同一造型。立绘由 AI 生成，服饰和年龄按游戏形象设计。地形、日式城池、战场和音乐沿用项目资源，铁炮兵戴阵笠、背旗、持火绳枪，开火时可见枪口闪光和烟雾。筑城以修筑防灾设施表现。

历史背景参考[岐阜市历代城主资料](https://www.city.gifu.lg.jp/kankoubunka/kankou/1013051/1005097/1034742/1034737.html)、[爱知县尾张史迹资料](https://www.aichinow.pref.aichi.jp/upload/guidebook_languages/069cd6f9dc36a8b45e7933397d006a7e.pdf)、[岐阜县关原古战场资料](https://www.pref.gifu.lg.jp/page/366371.html)和[大分市府内史料](https://www.city.oita.oita.jp/o204/bunkasports/rekishi/documents/sorinfunainomachi2026.pdf)。

## 中国战国 · 七雄争霸

[七雄争霸玩法与剧本说明](zhanguo.md)涵盖 72 城、369 位人物和六个开局。开启中国战国地图、[七国军制](gameplay/zhanguo-troops/readme.md)、[七雄名将](gameplay/zhanguo-heroes/readme.md)、[合纵连横](gameplay/zhanguo-leagues/readme.md)和想玩的剧本。推荐先玩长平之战。

从源码打包前，下载[中国战国立绘包](https://github.com/wojiukankan/threekindoms/releases/tag/zhanguo-art-v1.0.0)，在仓库根目录执行 `python3 tools/assets/import_pack.py ~/Downloads/zhanguo-art-1.0.0.zip`。使用已含立绘的游戏或模组 ZIP 时无需再导入。

## 打包与更新

项目目录为 `wojiukankan`，[整合包 ID](bundle.json) 沿用 `gameplay`。各组件使用各自的 ID、设置和存档字段。已安装的同 ID 组件共用开关，更新、卸载以整合包为单位。

从仓库根目录执行 `node tools/mods/bundle.mjs pack wojiukankan`，生成 `dist/mods/wojiukankan.zip`。单独发布讨伐联盟用 `node tools/mods/bundle.mjs pack coalition`。
