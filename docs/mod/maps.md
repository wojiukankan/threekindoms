# 地图制作

## 清单

[内置项目索引](../../mods/index.json)列出项目目录。每个项目在 bundle.json 的 maps 列表登记地图 ID。[原版示例](../../mods/vanilla/maps/vanilla-30/map.json) 的 id 和 version 标识地图版本。files 列出城池设施、道路、经纬度、战场及布阵。resources 指定立体沙盘、平面底图、扩展区域和战场美术。地图数据使用 `maps/<id>/…` 逻辑路径，由目录解析器定位项目。美术路径从游戏根目录算起。参见[地图、剧本联合制作](map-scenario-tools.md)。

地图只描述地理和固定设施。君主、势力、钱粮和兵力归剧本，武将模板和白兵战模板共用。默认剧本继续使用原有存档位置。

## 剧本引用

在 `scenario.json` 中填写 `"map": "vanilla-30"` 或带 `id`、`version` 的对象。游戏先读地图索引，再按城市 ID 合并开局资料。若未登记的旧剧本仅用 `map` 作存档标识，仍使用原版地理。旧工具仍可通过 `loadData` 读取 `game-data.json` 和 `base-map.json` 这对文件。

原版地图文件见 [vanilla-30](../../mods/vanilla/maps/vanilla-30/)，公共白兵战模板见 [skirmishes.json](../../database/maps/skirmishes.json)。

## 城市与道路

[十城测试地图](../../mods/examples/maps/sample-10/)和[测试开局](../../mods/examples/scenarios/sample-10/)使用连续的本地 id，从 0 开始。boardId 只用于关联底图。roads.json 按城市 key 列出有序邻居，双向路要在两端都列。原版内嵌的数字道路同样可用。装配后界面、AI、运输、移动和军团都读同一份邻接表。

MOD 可用 `G.roads(id)` 获取邻居，用 `G.routeStep(起点, 终点, 允许经过的城市编号判断函数)` 获取最短路线的第一步。无路时返回 `undefined`。

## 战场

[bindings.json](../../mods/examples/maps/sample-10/bindings.json) 按城市 key 指定 terrain 战场编号。formation、villages、art 分别选择布阵表、村庄和美术，省略时沿用 terrain。entries 按进攻来源城市 key 指向布阵入口，未指定时按来源底图编号，再回退到首个入口。retreat 列出可撤退的邻城 key，默认沿用道路顺序。进攻方自动回师仍优先返回出发城。战场中断只存本地图城市编号。

## 平面图与立体沙盘

开发时可用 `?scenario=sample-10&flat` 查看平面图，去掉 &flat 查看立体沙盘。仅加载已登记或导入的剧本，默认开局不变。测试剧本使用独立存档，不继承标题页上次选择的数据包。

独立地图在 resources.terrain 指定无城池四季底图目录。两种视图均根据 sites 的经纬度、tier 和 style 放置城池，用道路表画水陆道路，领地重新按当前城市计算。扩展地块由地图 boards 或加城数据包提供。镜头沿用底图和附加区域边界。原版及加城数据包仍使用原来的烘焙底图。

### 局部视野、缩放和领地

在使用无城底图的独立地图中，可以给 `map.json` 增加以下字段。省略时沿用原有镜头、比例和领地算法。

```json
{
  "viewport": {"west": 102, "east": 118, "south": 29, "north": 39},
  "cityScale": 0.75,
  "territory": [[102, 29], [118, 29], [116, 39], [102, 39]]
}
```

- `viewport` 按经纬度指定全览和拖动范围。平面图和立体沙盘都使用这个范围。宽高比不同或旋转镜头时，边缘仍可能看见外围地形。它不裁剪资源文件，也不改变道路和出征规则。
- `cityScale` 是全图城池比例。给 `sites.json` 中的单城设置 `"scale": 1.2`，上例中它的实际大小为原尺寸的 90%。城池占地、旗帜锚点、选取范围随之调整。城池风格 `style` 可填 `han`、`japan` 或 `korea`。也能沿用旧版 `cities.json` 的风格字段，同一城以城址配置为准。改原版固定城池的大小前，先换成无城底图。
- `territory` 指定哪些陆地参与领地着色，可填与 `viewport` 同格式的矩形、按顺序排列的经纬度顶点数组，或 `"all"`。多边形自动闭合。省略时沿用 `viewport`，两者都省略时使用全部陆地。
- 扩展地形仍用 `boards` 加载，例如 `["north","japan"]`。设置镜头不会额外加载地形。

无城底图与原图投影相同，四张 WebP 使用项目资源包分发，摘要见 ASSETS.sha256。制作时运行下列命令，再把输出的四张 WebP 放入 assets/maps/sandtable/flat/terrain。保留原版 board.json 作为坐标校准点。

```sh
node tools/assets/maps/bake_strategy_flat.mjs /tmp/map-images --terrain-only --dest /tmp/terrain
```

## 数据包转地图

```sh
node tools/maps/export_map.mjs my-map vanilla-189 sample-cities /tmp/export
```

输出在 /tmp/export/maps/my-map。第一个参数是新地图 id，第二个参数选用底图所属剧本，第三个是加城数据包 ID。省略输出根目录时写入 mods/my-map/maps/my-map 并登记组件，使用新的 id 以免覆盖已有文件。导出只包含地理和城市名称，不包含开局资产和新增人物。地图清单中的 includes 标出已合入的包，加载时不会再加一次。

[32 城示例](../../mods/examples/maps/sample-32/map.json)使用相同的城市和道路。用 `?scenario=sample-32` 测试独立剧本。它定义自己的 `cities.json`，通过 `shared` 引用原版剧本的武将、事件和策略文件。用 `?pack=sample-cities` 则可在原版上加载加城数据包，沿用该数据包的存档。

## 制作、检查和发布

在项目根目录使用 Node。

```sh
node tools/maps/map.mjs create my-map sample-10
node tools/maps/map.mjs check my-map
node tools/maps/map.mjs check --all
node tools/maps/map.mjs pack my-map /tmp/my-map.zip
```

1. create 从模板复制可编辑资料，默认用 sample-10。编辑城市、城址、道路、布阵引用和地名，新增地名可照 sample-32 的 locales.json 写。calamity 可选 drought 或 flood。
2. check 报出重复编号、重复 key、坐标越界、断路、单向路、缺少战场、无效布阵与撤退方向、缺失资源。只在制作工具里检查，游戏加载流程不调用。
3. pack 输出地图整合包。共享模板和已有美术按路径复用。可[在游戏内导入](zip.md)，或将地图与绑定的剧本[一起发布](bundle.md)。

## 构建与离线检查

桌面端与安卓端共用 platforms/desktop/build-app.mjs。maps、scenarios、地图的语言文件及地图美术一并复制，地图地名参与字体裁剪。原版战场和底图只打包一份。旧素材包可继续导入。另有无城底图补充包时，在仓库根目录执行 `unzip -o map-terrain.zip`。

```sh
node platforms/desktop/build-app.mjs --debug --out /tmp/game-desktop
node tools/validation/check_mobile_game.mjs /tmp/game-desktop --desktop
gradle -p platforms/android assembleDebug
apkdir=$(mktemp -d)
unzip -q platforms/android/app/build/outputs/apk/debug/app-debug.apk 'assets/public/*' -d "$apkdir"
node tools/validation/check_mobile_game.mjs "$apkdir/assets/public"
```

检查脚本仅从指定目录读取文件。普通包检查原版开局。桌面端加 `--debug` 或安卓端构建 Debug 包时会带上示例合集，额外检查十城、独立三十二城和原版搭配加城数据包的开局。各开局都会检查存读档、领地渲染和进入战斗。输出的 `bootMs` 表示从页面导航到调试入口就绪的耗时，`fps` 表示浏览器动画帧回调速率。主机浏览器数据不能作为安卓真机基准。

### 在安卓设备上测试

安装调试包并关闭当前测试局。用以下命令启动游戏，进入地图后查看日志。把 `mapScenario` 的值依次换成 `sample-10`、`vanilla-189`、`sample-32`。只有调试包会读取这个参数。

```sh
adb shell am start -W -n cn.bawanghd.game/io.github.wojiukankan.threekindoms.MainActivity --es mapScenario sample-10
adb logcat -s ThreeKingdoms:D
```

`MAP_STATS` 记录城市数、WebView 加载耗时和战略地图前 120 帧的帧率。另开终端在启动、进入地图和开战期间采集内存。对每张地图记录同一机型、画质与系统版本下的最大采样 PSS。

```sh
for i in $(seq 1 60); do
  adb shell dumpsys meminfo cn.bawanghd.game | grep 'TOTAL PSS'
  sleep 1
done
```
