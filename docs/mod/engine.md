# 通用引擎接口与验证

## 原版约定

| 位置 | 原版约定 | 处理原则 |
|---|---|---|
| context、pack、save | 无主编号 7，原版 237 人，扩展人物和分身追加 | 区分无主、空槽和有效实体。原编号不重排 |
| app、turn | 原版 30 城，7 家君主 | 统一按本局城数，选人按开局名单。战争的 30 天和每城人数上限属于规则 |
| opening、turn/ai、economy | 189 起始年、190 进攻门槛、前四个月保护 | 原版沿用日历，其他开局按配置 |
| turn、officers、field | 人才不足 30、评分分母 130、诸葛亮 109 | 分开处理平衡参数和历史人物身份 |
| pack、领地渲染 | 势力 0～15，7 为无主 | 核对编码、配色、外交和界面 |
| records、suspend | 旧键只按地图包区分 | 保留旧键和脚本剧本的来源，新增内容另存 |

## 编号、装配和势力范围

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

## 开局规则

玩法 MOD 可以用 `mod.scenarios.register` [注册开局](hooks.md#scenarios)。完整剧本仍可从 strategy.json 读取 turn_orders、从 events.json 读取 succession。开局清单支持 houseOrder 和 balance。

```js
mod.scenarios.register({
  id:'test-year', name:'跨年测试', start:{year:184,month:10},
  houseOrder:[4,2,3,1,6,5,0],
  turnOrders:[[4,2,3,1,6,5,0]],
  factions:[{id:1, like:3, alliance:{2:6}, heirs:[9]}],
  balance:{riotGrace:4,attackDelay:[12,6,0],talentFloor:15,aging:false}
});
```

- houseOrder 是选君主时的显示顺序。turnOrders 是开局抽取的轮转表，重复项、无主编号和没有君主的席位不参与新局轮转，遗漏的有效势力补在末尾。原版从五张表中抽一张。
- like 指定 0～6 的原版 AI 性格。alliance 的键为对方编号，值为同盟月数，双方同步生效。heirs 按优先级列出继承武将编号，也可按势力在 succession 中统一配置。继承仍需候选人在本势力。单挑宝物、特殊计策和奇门效果按武将 key 识别。
- 月份从 0 开始。riotGrace 和各难度的 attackDelay 以开局后经过的月数计算，针对暴动保护和进攻敌城。原版前四个月免暴动，进攻敌城的默认等待期按难度为 12、6、0 个月。
- talentFloor 是人才不足结局门槛。原版为 30，小名册默认不超过开局可计人数的一半，0 可关闭该结局。talentScore 是统一评分人才项分母，默认 130。books 按直辖城数查表，超过长度取末项，再通过 `faction.bookCount` 钩子调整。
- aging 决定自然死亡默认开关。deathChance 从寿命年开始逐年取值，沿用原版 0～199 抽签。武将开局覆盖可单独写 year、death。规则和时间的差异保存在本局，不修改全局数据库。

## 大编号与领地

原版 3 位、旧扩展图 4 位。更大的势力表使用 5 或 6 位，高位独立平滑，颜色按实际 ID 取值。编号 7 始终无主，目前最高编号 63，原版可追加 56 家。新增势力仍建议提供旗色和领地色。武将编号保持数字，可超过 255。

## 存档来源

- `G.recordSource(g)` 读取来源。`G.storageKeys(g)` 返回 root、auto、quick、suspend 和 slot(n)、backup(n)。不传游戏时按当前装配来源查询。
- 旧记录沿用 haou-hd2d-save 与 haou-hd2d-suspend，旧地图包沿用 @包名。脚本剧本用 `game.scenario` 记录开局身份，仍用旧的共享槽位，停用脚本后仍能读取。
- 独立剧本通过 `G.setData(data,{scenario,version,map,ruleset,pack})` 指定来源，scenario 是区别于 vanilla-189 的 ID，map 和 ruleset 可提供 {id,version}。新局将来源及各类 key 到 ID 的映射保存到 game.content。存储键包含剧本、地图、规则集的 ID 和主版本，以及地图包 ID。更新小版本共享记录，升级主版本保留旧槽。读档仍须装配对应内容。
- 手动、备份、快速、自动及战场中断共用来源计算。可用 `G.load(1,g)`、`G.loadAuto(g)`、`G.loadQuick(g)` 查询指定局的存储区。编辑器导出保留来源，导入时预览目标区。剧本选择、依赖和跨剧本读档见[数据库与剧本](scenarios.md)。

## 回归和规模测试

在仓库根目录运行以下命令。浏览器测试需要 Playwright 和 Chrome。[固定种子测试](../../tests/engine/baseline.test.mjs)覆盖原版和 sample-cities 的三档难度，对照开局、AI 回合、事件和整局状态。

```sh
node --test tests/engine/*.test.mjs
node tools/simulation/bench_realm.mjs
node tools/mods/bench_content.mjs --browser
node tools/validation/static_check.mjs
node tools/i18n/i18n_lint.mjs
node tools/mods/check_mod.mjs --all
node tools/mods/check_pack.mjs --all
node tools/validation/run_all_tests.mjs --lanes 3
```

- [规模模拟](../../tools/simulation/bench_realm.mjs)使用环形道路和合成名册，对比不同城池、势力和武将数量下的回合耗时、存档大小和进程堆内存。内存统计包含工具本身的开销。
- [内容加载测试](../../tools/mods/bench_content.mjs)检查原版、十城和三十二城的开局数据，加 `--browser` 可测浏览器加载。打包后的资源检查与安卓设备测量见[地图制作](maps.md)。

## 跨版本验证

按[自动对照](development.md#自动对照)导出参照版本。比较两个版本时使用相同的素材、依赖、随机种子和难度。下例用 24 个种子对比最多 120 个月的全电脑对局和玩家参与战场的对局，再检查双向存读档。

```sh
before=$(mktemp -d)
git archive HEAD engine mods tools/legacy/game-data.json | tar -x -C "$before"
node tools/simulation/pack_parity.mjs --before "$before" --seeds 24 --months 120
node tools/mods/check_saves.mjs "$before"
```

将 `HEAD` 换成要对照的提交号即可指定参照版本。只比较规则集或钩子开销时，分别参考[规则集示例](rulesets.md#五城决胜)和[钩子性能测试](development.md#钩子的性能怎么测)。
