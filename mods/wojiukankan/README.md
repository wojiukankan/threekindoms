# 我就看看 · 八项玩法合集

在标题页打开「模组管理」，分别勾选需要的玩法，点「应用并重新加载」。内置版默认关闭。首次导入合集 ZIP 后默认勾选八项，可在应用前单独取消。

| 组件 | 使用方式 |
| --- | --- |
| [我就看看 · 成长强化](gameplay/growth-stats/readme.md) | 加载即生效。升级增加体力上限，成功读书增加人德。 |
| [我就看看 · 手动白兵](gameplay/manual-tactical/readme.md) | 进入白兵战后选择「手动」。 |
| [我就看看 · 内政经验](gameplay/domestic-exp/readme.md) | 新局勾选「内政经验」秘策，内政等行动成功后获得经验。 |
| [我就看看 · 军团自治](gameplay/corps/readme.md) | 新局勾选「军团自治」秘策，在战略地图打开「军团」委任。 |
| [我就看看 · 讨伐联盟](gameplay/coalition/readme.md) | 加载即生效。电脑结盟讨伐占城达到三分之一的势力，可与「电脑好战」一起使用。 |
| [我就看看 · 无双名将](gameplay/peerless-officers/readme.md) | 26 位名将各有一项特性，在武将资料里点特性名查看效果。 |
| [我就看看 · 精锐兵种](gameplay/elite-troops/readme.md) | 每种原兵种可自动晋升一队。可在武将资料中逐队手选重步兵、弩兵或骑射兵。 |
| [我就看看 · 武将封号](gameplay/officer-titles/readme.md) | 查看八类战绩的封号进度，达标自动获封，最多三级。 |

项目目录为 `wojiukankan`，[整合包 ID](bundle.json) 沿用 `gameplay`。八个组件使用各自的 ID、设置和存档字段。已安装的同 ID 组件共用开关，更新、卸载以整合包为单位。

从仓库根目录执行 `node tools/mods/bundle.mjs pack wojiukankan`，生成 `dist/mods/wojiukankan.zip`。单独发布讨伐联盟用 `node tools/mods/bundle.mjs pack coalition`。
