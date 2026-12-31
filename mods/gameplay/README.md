# 四项玩法合集

在标题页打开「模组管理」，分别勾选需要的玩法，点「应用并重新加载」。内置版默认关闭。首次导入合集 ZIP 后默认勾选四项，可在应用前单独取消。

| 组件 | 使用方式 |
| --- | --- |
| [成长强化](gameplay/growth-stats/readme.md) | 加载即生效。升级增加体力上限，成功读书增加人德。 |
| [手动白兵](gameplay/manual-tactical/readme.md) | 进入白兵战后选择「手动」。 |
| [内政经验](gameplay/domestic-exp/readme.md) | 新局勾选同名秘策，内政等行动成功后获得经验。 |
| [军团自治](gameplay/corps/readme.md) | 新局勾选同名秘策，在战略地图打开「军团」委任。 |

项目只有一份 [bundle.json](bundle.json)。四个组件仍使用各自的 ID、设置和存档字段。已安装的同 ID 组件共用开关，更新、卸载以整合包为单位。

从仓库根目录执行 `node tools/mods/bundle.mjs pack gameplay`，生成 `dist/mods/gameplay.zip`。
