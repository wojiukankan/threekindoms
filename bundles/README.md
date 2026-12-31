# 玩法整合包

下载 [四项玩法合集](gameplay.zip)，或选择下表的单包。在标题画面进入「模组管理 → 导入整合包 ZIP」，选中文件，点「应用并重新加载」。合集不改地图和剧本。每项玩法可以单独关闭。

| 单包 | 用法 |
| --- | --- |
| [成长强化](mod-growth-stats.zip) | 加载后即生效。升级提高体力上限，成功读书增加人德。 |
| [手动白兵](mod-manual-tactical.zip) | 进入白兵战后点「手动」，选择移动或攻击目标。 |
| [军团自治](mod-corps.zip) | 新局勾选同名秘策，在战略地图打开「军团」分配辖区。 |
| [内政经验](mod-domestic-exp.zip) | 新局勾选同名秘策，成功完成内政行动获得经验。 |

[关羽火攻](mod-skill-demo.zip) 是独立技能示例，可与上面任意包搭配。关羽在战场上可用「计略 → 飞焰」。

军团自治和内政经验也可在游戏内的系统菜单调整。首次读入尚未记录这两个玩法的存档时会默认开启。合集与单包共有的玩法只加载一次，开关共享。卸载合集后，另外安装的单包继续生效。

## 重新打包

各子目录保留发布清单，源代码统一维护在 [mods](../mods)。修改玩法后同步更新对应版本，在仓库根目录执行以下命令。

```sh
for manifest in bundles/*/bundle.json; do
  node tools/mods/bundle.mjs pack "$manifest" "${manifest%/bundle.json}.zip" .
done
```

[Bundle 格式和检查工具](../docs/mod/bundle.md)
