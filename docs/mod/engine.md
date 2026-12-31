# 通用引擎接口与回归

## E01 · 原版基准

H12 的 `7d4097d` 是基准。[固定种子测试](../../tests/engine/baseline.test.mjs)分别用原版和 sample-cities 的三档难度，记录开局、每个 AI 回合、事件类型及整局状态（含随机种子、战后人员和钱粮）的摘要。以下命令另测含玩家战场的逐回合差异和双向记录。

```sh
before=$(mktemp -d)
git archive 7d4097d engine mods tools/legacy/game-data.json | tar -x -C "$before"
node --test tests/engine/*.test.mjs
node tools/simulation/pack_parity.mjs --before "$before"
node tools/mods/check_saves.mjs "$before"
```

| 位置 | 原版约定 | 处理原则 |
|---|---|---|
| context、pack、save | 无主编号 7，原版 237 人，扩展人物和分身追加 | 区分无主、空槽和有效实体。原编号不重排 |
| app、turn | 原版 30 城，7 家君主 | 统一按本局城数，选人按开局名单。战争的 30 天和每城人数上限属于规则 |
| opening、turn/ai、economy | 189 起始年、190 进攻门槛、前四个月保护 | 原版沿用日历，其他开局按配置 |
| turn、officers、field | 人才不足 30、评分分母 130、诸葛亮 109 | 分开处理平衡参数和历史人物身份 |
| pack、领地渲染 | 势力 0～15，7 为无主 | 核对编码、配色、外交和界面 |
| records、suspend | 旧键只按地图包区分 | 保留旧键和 H10 剧本来源，新增内容另存 |

## E02～E04 · 编号、装配和势力范围

在 MOD 回调中使用 `ctx.G`，在工具中导入 [game.js](../../engine/core/game/game.js)。

- `G.entity(kind,ref)` 按 key 或数字编号查询资料，类别为 cities、officers、factions 或 equipment。`G.entityId('officers','zhuge_liang')` 和 `G.entityKey('officers',109)` 可双向转换。未找到、无主或空槽返回 undefined。临时分身可以按数字编号查询，不会覆盖原人物的 key。
- `G.playableFactions(opening)` 返回有君主的势力。`G.activeCities(g)` 列出本局有效城池，含无主城。`G.servingOfficers(g,f)` 按城内名单列出在职者，省略势力时遍历全部城池。`G.unified(g,f)` 默认检查玩家，开战、战后和战场中断恢复都按本局城市判断。
- 游戏和编辑器走 `G.loadWithPack()`。Node 从 [read_base.mjs](../../tools/database/read_base.mjs) 导入 `readContent`。两条路径共用 [assembly.js](../../engine/core/entity/assembly.js)。在浏览器里调用 `G.usePack('none')` 可恢复干净的基础资料。运行中切换地图仍需重建渲染场景。
- 装配结果中的 source 独立于游戏数据。工具调用 `G.setData(data,source)` 后可通过 `G.contentSource()` 获取。旧工具的 readOpening、readBase、setData(data) 和旧版导出入口保留。

```js
import { readContent } from './tools/database/read_base.mjs';
import * as G from './engine/core/game/game.js';

const {data,source,errors} = await readContent({pack:'sample-cities'});
if (!errors.length) {
  G.setData(data,source);
  const g=G.newGame(4,1,42);
  console.log(G.activeCities(g).length, G.contentSource());
}
```

## E05～E06 · 开局规则

以下是 H10 注册开局的配置片段。完整剧本仍可从 strategy.json 读取 turn_orders、从 events.json 读取 succession。开局清单支持 houseOrder 和 balance。

```js
mod.scenarios.register({
  id:'test-year', name:'跨年测试', start:{year:184,month:10},
  houseOrder:[4,2,3,1,6,5,0],
  turnOrders:[[4,2,3,1,6,5,0]],
  factions:[{id:1, like:3, alliance:{2:6}, heirs:[9]}],
  balance:{riotGrace:4,attackDelay:[12,6,0],talentFloor:15,aging:false}
});
```

- houseOrder 是选君主时的显示顺序。turnOrders 是开局抽取的轮转表，重复项、无主编号和没有君主的席位不参与新局轮转，遗漏的有效势力补在末尾。H12 原版仍从五张表中抽一张。
- like 指定 0～6 的原版 AI 性格。alliance 的键为对方编号，值为同盟月数，双方同步生效。heirs 按优先级列出继承武将编号，也可按势力在 succession 中统一配置。继承仍需候选人在本势力。单挑宝物、特殊计策和奇门效果按武将 key 识别。
- 月份从 0 开始。riotGrace 和各难度的 attackDelay 以开局后经过的月数计算，针对暴动保护和进攻敌城。原版前四个月免暴动，进攻敌城的默认等待期按难度为 12、6、0 个月。
- talentFloor 是人才不足结局门槛。原版为 30，小名册默认不超过开局可计人数的一半，0 可关闭该结局。talentScore 是统一评分人才项分母，默认 130。books 按直辖城数查表，超过长度取末项，之后仍走 H05 的命令书钩子。
- aging 决定自然死亡默认开关。deathChance 从寿命年开始逐年取值，沿用原版 0～199 抽签。武将开局覆盖可单独写 year、death。规则和时间的差异保存在本局，不修改全局数据库。

## E07 · 大编号与领地

原版 3 位、旧扩展图 4 位。更大的势力表使用 5 或 6 位，高位独立平滑，颜色按实际 ID 取值。编号 7 始终无主，目前最高编号 63，原版可追加 56 家。新增势力仍建议提供旗色和领地色。武将编号保持数字，可超过 255。

## E08 · 存档来源

- `G.recordSource(g)` 读取来源。`G.storageKeys(g)` 返回 root、auto、quick、suspend 和 slot(n)、backup(n)。不传游戏时按当前装配来源查询。
- 旧记录沿用 haou-hd2d-save 与 haou-hd2d-suspend，旧地图包沿用 @包名。H10 的 game.scenario 记录覆盖开局身份，仍用旧的共享槽位，停用脚本后仍能读取。
- 独立剧本通过 `G.setData(data,{scenario,version,map,ruleset,pack})` 指定来源，scenario 是区别于 vanilla-189 的 ID，map 和 ruleset 可提供 {id,version}。新局将来源及各类 key 到 ID 的映射保存到 game.content。存储键包含剧本、地图、规则集的 ID 和主版本，以及地图包 ID。更新小版本共享记录，升级主版本保留旧槽。读档仍须装配对应内容。
- 手动、备份、快速、自动及战场中断共用来源计算。可用 `G.load(1,g)`、`G.loadAuto(g)`、`G.loadQuick(g)` 查询指定局的存储区。编辑器导出保留来源，导入时预览目标区。完整剧本选择、自动定位依赖和跨剧本切换在 S 系列接入。

## E09 · 回归和规模测试

推荐在仓库根目录运行以下命令。浏览器用例依赖项目测试环境中的 Playwright 和 Chrome。最后两条从已构建的 Android 调试包读取资源，通过浏览器逐个请求 APK 内的文件，不使用开发服务器补缺。

```sh
node --test tests/engine/*.test.mjs
node tools/simulation/bench_realm.mjs
node tools/validation/static_check.mjs
node tools/i18n/i18n_lint.mjs
node tools/mods/check_mod.mjs --all
node tools/mods/check_pack.mjs --all
gradle -p platforms/android assembleDebug
apkdir=$(mktemp -d)
unzip -q platforms/android/app/build/outputs/apk/debug/app-debug.apk 'assets/public/*' -d "$apkdir"
node tools/validation/check_mobile_game.mjs "$apkdir/assets/public"
```

### 本轮结果

- 用 E01 的参照版本执行逐回合对照，参数为 `--seeds 24 --months 120`。纯 AI 和含玩家战场共 48 局、32,599 个状态点，差异 0。30 城和 32 城的 42 组手动及自动存档双向对照通过。
- 浏览器覆盖桌面、手机横屏尺寸、2D 与 3D 领地、战场小地图、记录编辑器、快速保存、并发写入、战场中断恢复和 MOD 加载。领地用原版地形叠加模拟势力，最大 40 家。小地图用模拟单位编号 256、518 核对两方标记。
- Android 调试包构建成功。解包后用 844×390 触控浏览器通过原版和 sample-cities 断网开局、保存和读取。旧版可选立绘依赖的历史版本在本地缺失，包内使用现有立绘。未验证安卓真机帧率、内存和加载时间。

### 规模样本

[模拟工具](../../tools/simulation/bench_realm.mjs)在 Node 中使用环形道路和合成名册，每组预热 4 轮，再取 5 轮中位数。记录大小是本局状态序列化后的 UTF-8 字节数。内存是多组共用的 Node 进程在各轮结束时采样的堆使用量最大值，包含先前样本和工具开销。不同规模的 AI 行动和战斗频率会影响耗时。

| 城市 | 势力 | 武将 | 每轮势力回合 | 微秒／回合 | 记录字节 | 进程堆 MiB |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | 3 | 50 | 72 | 12.54 | 11349 | 13.9 |
| 30 | 7 | 237 | 168 | 21.60 | 47585 | 18.6 |
| 50 | 12 | 350 | 288 | 20.82 | 71412 | 20.3 |
| 83 | 26 | 519 | 624 | 19.95 | 108949 | 22.4 |
| 120 | 40 | 1000 | 960 | 28.74 | 202889 | 30.2 |

这些数据用于复测规则执行和存储规模。独立地图美术、相机和实际设备负载留给 MAP 系列测量。
