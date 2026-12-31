# 地图制作

## MAP01 · 清单

[maps/index.json](../../maps/index.json) 按目录名列出地图。[原版示例](../../maps/vanilla-30/map.json) 的 id 和 version 标识地图版本。files 列出城池设施、道路、经纬度、战场及布阵。resources 指定立体沙盘、平面底图、扩展区域和战场美术。路径从游戏根目录算起。

地图只描述地理和固定设施。君主、势力、钱粮和兵力归剧本，武将模板和白兵战模板共用。默认剧本继续使用原有存档位置。

## MAP02 · 剧本引用

在 scenario.json 填 `"map": "vanilla-30"` 或带 id、version 的对象。场景装配先读地图索引，再按城市 id 合并开局资料。以前只把 map 用作存档标识的未登记剧本继续使用原版地理。旧双文件导入和默认存档键保持不变。

原先 database/cities 和 database/maps 中的地图专属文件已移到 maps/vanilla-30。公共白兵战模板仍在 database/maps/skirmishes.json。

## MAP03 · 城市图

[十城测试地图](../../maps/sample-10/)和[测试开局](../../scenarios/sample-10/)使用连续的本地 id，从 0 开始。boardId 只用于关联底图。roads.json 按城市 key 列出有序邻居，双向路要在两端都列。原版内嵌的数字道路同样可用。装配后界面、AI、运输、移动和军团都读同一份邻接表。

MOD 可用 G.roads(id) 获取邻居，G.routeStep(起点,终点,允许经过的城市编号判断函数) 获取最短路线的第一步。无路时返回 undefined。

## MAP04 · 战场

[bindings.json](../../maps/sample-10/bindings.json) 按城市 key 指定 terrain 战场编号。formation、villages、art 分别选择布阵表、村庄和美术，省略时沿用 terrain。entries 按进攻来源城市 key 指向布阵入口，未指定时按来源底图编号，再回退到首个入口。retreat 列出可撤退的邻城 key，默认沿用道路顺序。进攻方自动回师仍优先返回出发城。战场中断只存本地图城市编号。

## MAP05 · 双视图

开发时可用 `?scenario=sample-10&flat` 查看平面图，去掉 &flat 查看立体沙盘。仅加载 scenarios/index.json 已登记的剧本，默认开局不变。测试剧本使用独立存档，不继承标题页上次选择的数据包。

独立地图在 resources.terrain 指定无城池四季底图目录。两种视图均根据 sites 的经纬度、tier 和 style 放置城池，用道路表画水陆道路，领地重新按当前城市计算。扩展地块由地图 boards 或旧包提供。镜头沿用底图和附加区域边界。原版及旧包仍使用原来的烘焙底图。

无城底图与原图投影相同，四张 WebP 使用项目资源包分发，摘要见 ASSETS.sha256。制作时运行下列命令，再把输出的四张 WebP 放入 assets/maps/sandtable/flat/terrain。保留原版 board.json 作为坐标校准点。

```sh
node tools/assets/maps/bake_strategy_flat.mjs /tmp/map-images --terrain-only --dest /tmp/terrain
```

## MAP06 · 数据包转地图

```sh
node tools/maps/export_map.mjs my-map vanilla-189 sample-cities /tmp/export
```

输出在 /tmp/export/maps/my-map。第一个参数是新地图 id，第二个参数选用底图所属剧本，第三个是旧包。省略输出根目录时写入当前项目，使用新的 id 以免覆盖已有文件。导出只包含地理和城市名称，不包含开局资产和新增人物。地图清单中的 includes 标出已合入的包，加载时不会再加一次。

[32 城示例](../../maps/sample-32/map.json)使用相同的城路。测试入口为 ?scenario=sample-32。它的独立剧本定义 cities.json，shared 指向原版剧本的武将、事件和策略文件。旧包仍可用 ?pack=sample-cities 打开，沿用旧包存档。

## MAP07 · 制作、检查和发布

在项目根目录使用 Node 和系统 zip 工具。

```sh
node tools/maps/map.mjs create my-map sample-10
node tools/maps/map.mjs check my-map
node tools/maps/map.mjs check --all
node tools/maps/map.mjs pack my-map /tmp/my-map.zip
```

1. create 从模板复制可编辑资料，默认用 sample-10。编辑城市、城址、道路、布阵引用和地名，新增地名可照 sample-32 的 locales.json 写。calamity 可选 drought 或 flood。
2. check 报出重复编号、重复 key、坐标越界、断路、单向路、缺少战场、无效布阵与撤退方向、缺失资源。只在制作工具里检查，游戏加载流程不调用。
3. pack 输出地图目录 ZIP。共享模板和已有美术按路径复用。接收方解压到游戏源码根目录，把 id 加入 maps/index.json，绑定剧本并登记到 scenarios/index.json，重新构建。此 ZIP 用于地图作者交换，游戏内玩法 MOD 导入器不处理独立地图。
