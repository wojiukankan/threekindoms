# 内政收益、城市收入预览与电脑选城

[开发指南](development.md) · [城市钩子](hooks.md#cities) · [电脑决策](hooks.md#ai)

## 调整一条内政指令的收益

`mod.modify('city.civilGain', (gain, ctx) => …)` 覆盖玩家、军团、电脑和行动接口执行的开发、防灾与赈济。回调收到本次预计增长量，返回修改后的数量。系统向下取整、最低取 0，再按城市上限结算。没有订阅时保留原公式。费用不足等没有执行的指令不会触发。

| 参数 | 含义 |
| --- | --- |
| `action` | 土地 `land`、产业 `industry`、人口 `pop`、防灾 `disaster`、赈济 `gov`。人口以百人为单位，3 表示 300 人。 |
| `source` | 玩家 `player`、军团 `corps`、电脑 `ai` 或调用方传入的来源，例如 `mod`。 |
| `executor`、`officerId`、`officer` | 前两项是执行武将的编号，后一项是武将对象。玩家和军团开发、防灾时用所选武将。赈济和电脑内政用城中第一名武将。 |
| `city`、`cityId`、`governor`、`faction` | 城市对象、城市编号、太守编号、所属势力编号。 |

玩家和军团先走已有的 `command.effect` 与 `city.developmentGain`。电脑仍按自己的内政公式计算。开发人口时各方先经过 `city.populationGain`。随后各方都经过一次 `city.civilGain`。同一项加成只选一个入口。开发附带的统治度奖励沿用原有判定，只有直接赈济时 `action` 才是 `gov`。

需要按实际增长量记账时监听 `city.developed`，其中的 `gain` 已扣除超出上限的部分。

## 查询一座城的预计征收

`G.previewCityIncome(game, city, kind)` 接受城市对象或编号，`kind` 为金 `gold` 或米 `rice`。按当前局面计算一次征收，不推演下个月的人口、灾害或其他变化。查询不会结算其他城市、写入库存或推进时间。

```js
const quote = G.previewCityIncome(game, city.id, 'gold');
const collected = quote.amount; // 原征收清单上的数值
const credited = quote.gain;    // 仓库实际可增加的数量
```

返回值还包含现有库存 `before`、预计库存 `after` 和上限 `cap`。例如城里有 296 金，预计征收 25 金，上限 300 金，`amount` 为 25，`gain` 为 4，`after` 为 300。

预览与正式征收依次调用 `ai.income`、`city.income`、`city.goldGain` 或 `city.riceGain`、`city.statCap`。这些回调在本次查询时收到 `preview: true`，在正式征收时收到 `preview: false`。每次重绘都可能重新查询，请只计算数值，不修改游戏对象、不抽随机数、不发放奖励。自定义规则集如需替换整套征收算法，可同步覆盖 `income` 和 `previewCityIncome`。

## 在已有目标分上调整选城偏好

`mod.modify('ai.targetScore', (score, ctx) => …)` 对每条可选的出发城和目标城路线计算一次分数。`city` 是出发城，`target` 是目标编号。`preferred` 为真表示当前电脑策略通过 `pickTarget` 首选这条路线。同一目标从其他城市出发不算首选。策略没有给出首选时该字段为假。

`baseScore` 是进入所有评分回调前的起始分。原版规则集给首选路线 100 分，其他路线取目标守将人数的负值。`score` 是前序回调修正后的分数。若要替换起始分并保留前序模组的加减分，可以使用 `score - ctx.baseScore + 新起始分`。此时尚未确定实际出征名单，筹粮和出征判断仍在选城之后执行。

[接口测试](../../tests/mods/s06-civil.test.mjs)
