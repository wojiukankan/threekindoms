# 地图制作

## 清单

[内置项目索引](../../mods/index.json)列出项目目录。每个项目在 bundle.json 的 maps 列表登记地图 ID。[原版示例](../../mods/vanilla/maps/vanilla-30/map.json) 的 id 和 version 标识地图版本。files 列出城池设施、道路、经纬度、战场及布阵。resources 指定立体沙盘、平面底图、扩展区域和战场美术。地图数据使用 `maps/<id>/…` 逻辑路径，由目录解析器定位项目。美术路径从游戏根目录算起。参见[地图、剧本联合制作](map-scenario-tools.md)。

地图只描述地理和固定设施。君主、势力、钱粮和兵力归剧本，武将模板和白兵战模板共用。默认剧本继续使用原有存档位置。

## 用一份配置生成地图

[生成工具](../../tools/maps/compile.mjs)读取一个 JSON 源文件，写出独立地图的清单、城市、城址、道路、战场绑定和地名表。输入可以由人或 AI 整理。以下两座城只演示字段。

```json
{
  "id": "trial",
  "version": "1.0.0",
  "cityScale": 0.8,
  "cities": [
    {"key":"a","name":"甲城","lon":112.55,"lat":37.75,"tier":"county","like":2,"roads":["b"]},
    {"key":"b","name":{"zh-Hans":"乙城","en":"B"},"lon":114.35,"lat":36.3,"tier":"major","like":4}
  ]
}
```

在仓库根目录运行。第二个参数是项目根目录，同一个项目能放多张地图。下列命令在临时目录验证。

```sh
node tools/maps/compile.mjs source.json /tmp/trial-project
node tools/mods/bundle.mjs pack /tmp/trial-project /tmp/trial.zip
node tools/mods/bundle.mjs check /tmp/trial.zip
```

- 城市用稳定的 `key` 相互引用。数字编号按输入顺序从 0 分配。发布后尽量只在末尾追加，换序或删城前检查剧本引用和存档兼容性。
- `name` 和治所名 `seat` 可写中文字符串或语言表。层级 `tier` 默认 `county`。支持全图或单城 `style`，也可使用下文的视野和比例设置。
- `like` 选原版城市编号，复用设施、米价和货品。省略时借用同层级首座城。可单独改 `facilities` 的部分开关、`rice_rate`、`shop`、`field_shop`、`ai_shop` 和灾害 `calamity`。单城 `binding` 可以覆盖战场设置。
- `roads` 填邻城 key。自动补回程，显式邻居排在前面，同距离寻路顺序保持不变。地形与美术使用游戏的共享文件。
- 每次生成会重写目标项目 `maps/<id>/` 下的六份地图数据，并把地图加入 `bundle.json`。保留项目其他组件，不改源文件、剧本或内置索引。源文件建议放在地图输出目录外。内置发布见[地图和剧本联合制作](map-scenario-tools.md)。

### 自动校正城址

默认根据实际沙盘高度、河湖、山脉模型和城池占地检查城址。会先保留锁定和可用的城址，再从冲突点向外找落脚点。距离相同的候选点按固定顺序尝试。纠偏使用沙盘单位，经度 1 度对应 0.9，纬度 1 度对应 1。

- 顶层 `maxShift` 默认 1.2，指定最大移动距离。给单城加 `"locked": true` 保留原坐标。顶层 `"placement": "check"` 只检查，不移动任何城。
- 给生成命令追加报告路径，例如 `node tools/maps/compile.mjs source.json /tmp/trial-project /tmp/trial-report.json`。查看 `placement` 中每座问题城的 `from`、`to`、`issues` 和 `remaining`，坐标顺序为经度、纬度。无合适位置时保留原坐标并列出遗留问题。
- 同时指定 `viewport` 和 `territory` 时，候选中心应在两者内部。海峡附近可能隔水选到另一岸，重要港口建议核对报告并锁定。这个工具不改动源文件或游戏存档。

### 自动连路和匹配战场

全部城池都省略 `roads` 时自动连路。任一城写了 `roads` 时，默认只补手写道路的回程。顶层 `"autoRoads": true` 可在手写道路之后补路，填 `false` 则只用手工配置。

工具先按纠偏后的距离连接陆路并补局部回路，再用短的跨海通路连接分开的区域。报告的 `roads` 列出新增连接，`overSea` 根据直线采样估算，游戏中的实际路线可能弯曲。跨海仍是普通邻接，进攻时进入目的城战场。若要保留指定关隘或渡口，核对结果后可把道路表固定下来。

战场按以下顺序确定。

1. 单城 `binding.terrain` 直接指定原版战场编号。也可以单独指定 `formation`、`villages`、`art`、`entries` 和 `retreat`。
2. 单城 `terrain` 填 `plain`、`mountain`、`river`、`forest` 或 `sand`。按对应地形格数从原版 30 个模板中取前五个，优先选进攻入口方位与来路最吻合的模板。
3. 两个字段都省略时优先复用显式 `like` 对应的战场。没有 `like` 时关隘按山地、其他城按平原匹配。

每条来路按邻城相对于目标城的方位，匹配布阵表里攻方相对于守方的方向。手写 `entries` 优先，其他方向自动补全。未指定的撤退顺序沿用道路顺序。报告的 `battles` 列出实际选用的战场、布阵、入口和退路。地形偏好只用于生成，运行时仍用标准地图文件。

### 试玩、截图和电脑模拟

纯地图包可以导入和复用。要进入游戏，需另有绑定这张地图的剧本。已有正式剧本时，可以直接测试包含两者的 ZIP，不用先安装，也不用调整仓库索引。

```sh
node tools/simulation/check_opening.mjs --bundle /tmp/with-scenario.zip --months 24 --seeds 2
```

[开局检查工具](../../tools/simulation/check_opening.mjs) 默认遍历包里的剧本，追加 `--scenario 剧本ID` 可以指定一个。引擎和内置数据从本地仓库读取，ZIP 只提供地图和剧本资料，不执行包内玩法脚本。依赖额外玩法的平衡性仍需在启用这些玩法后验证。

报告的 `map` 和 `cities` 用于核对地图来源和城数。每位君主在三个难度分别做一次存读档，电脑对局按难度和种子运行。检查 `roundTripErrors`、`totals`、每局的 `monthsCompleted`、`end`、`winner` 和 `holdings`。孤城统计只看本势力相邻城。若 `battles` 为零，只能说明回合可以推进，不能据此判断开战和撤退正常。

安装了本地 Codex 技能 `threekindoms-maps` 的开发机还可以在没有正式剧本时直接验收源配置。这个技能独立安装，不随仓库或游戏分发。在仓库根目录运行，截图所需的 Playwright、Chrome、Python 3 和桌面依赖与浏览器测试相同。

```sh
out=$(mktemp -d)
export NODE_PATH="${NODE_PATH:-$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules}"
node "${CODEX_HOME:-$HOME/.codex}/skills/threekindoms-maps/scripts/review.mjs" source.json "$out" --months 24 --seeds 2
```

可用 `--focus 城市key` 选择特写、`--houses 4` 设试局势力数、`--no-shots` 跳过浏览器。输出含纯地图 `map.zip`、试玩专用 `trial.zip`、综合报告 `report.json`，以及平面、立体两种视图的全景和局部截图。试局用原版武将，关闭自然老死和人才不足结局，强弱驻军交错安排以便电脑出征。仅用于验证地图，正式发布时换成自己的开局。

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
- 岛屿狭窄、城址密集时可设置 `"fitMountains": true`。生成工具照常避开海岸、河湖和相邻城池，允许城池占用山体模型的位置。3D 沙盘按城墙距离缩小附近山体，中心落在城内的山体不显示。平面底图、地势高度和战场地形不变。省略时仍由城市避让山体。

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

## 多关隘地图实例

[七雄争霸](../../mods/wojiukankan-zhanguo/maps/china-zhanguo/map.json)把关隘当作城池，用 `tier: "pass"` 标记。以武关为例，从商邑到宛要先占武关。手写道路后，检查 [roads.json](../../mods/wojiukankan-zhanguo/maps/china-zhanguo/roads.json) 中两端没有直接相连，再核对 [bindings.json](../../mods/wojiukankan-zhanguo/maps/china-zhanguo/bindings.json) 的双向布阵入口与撤退顺序。城名、归属与开局驻军可在各剧本中调整。
