# CtxPilot · 八剧本合集

在标题画面打开「模组管理」，选「CtxPilot · 八剧本合集」，开启想玩的剧本，点「应用并重新加载」。再到「新的征程」选剧本。内置版无需下载 ZIP。只有安装外部版本时，才需要先用「导入整合包 ZIP」选择 `ctxpilot.zip` 或单个剧本包。

八个剧本共用原版 30 城地图和原版规则。每次开局选择一个剧本，各自使用独立存档。可以搭配军团自治、内政经验、成长强化等玩法。原版 189 年开局由游戏提供。

| 剧本 | 势力 | 开局选择 |
| --- | ---: | --- |
| [CtxPilot · 英雄集结](scenarios/heroes-gathering/README.md) | 4 | 跨年代名将同场，武将不会自然死亡 |
| [CtxPilot · 184 黄巾之乱](scenarios/yellow-turbans-184/README.md) | 3 | 皇甫嵩、张角与韩遂分争中原和西北 |
| [CtxPilot · 190 关东义兵](scenarios/coalition-190/README.md) | 4 | 曹操、袁绍和孙坚结盟围攻洛阳 |
| [CtxPilot · 194 群雄逐鹿](scenarios/rivals-194/README.md) | 7 | 在吕布、曹操的争夺中经营一方 |
| [CtxPilot · 200 官渡对峙](scenarios/guandu-200/README.md) | 7 | 刘备、张飞与关羽分处袁曹两军 |
| [CtxPilot · 208 赤壁前夜](scenarios/chibi-208/README.md) | 6 | 刘备孤守江夏，与孙权有一年盟约 |
| [CtxPilot · 219 汉中与襄樊](scenarios/hanzhong-219/README.md) | 3 | 魏延守汉中，关羽北攻曹仁 |
| [CtxPilot · 234 五丈原对峙](scenarios/wuzhang-234/README.md) | 3 | 蜀吴结盟，诸葛亮与司马懿对峙 |

## 更新与发布

项目目录为 `ctxpilot`，整合包 ID 沿用 `ctxpilot-scenarios`。导入新版会更新同 ID 的旧合集。旧单包和合集可同时保留，同一剧本只显示一次。剧本 ID 和主版本不变，原存档可以继续使用。

从仓库根目录运行 `node tools/mods/bundle.mjs pack ctxpilot` 生成合集。只需一个剧本时，改用其组件 ID，例如 `node tools/mods/bundle.mjs pack rivals-194`。输出目录为 `dist/mods/`。

## 来源

开局资料参考 CtxPilot 的 [Late-Eastern-Han-Dynasty](https://github.com/CtxPilot/Late-Eastern-Han-Dynasty/tree/8170b22097bb4658960446d0909ca5b9a44cf284/server/src/data)。本项目根据原版地图和玩法调整人物部署、兵力、经济与继承。每个剧本目录均附改编说明和 MIT 许可原文。
