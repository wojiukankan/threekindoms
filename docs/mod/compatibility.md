# 跨模组联调与回归测试

[开发指南](development.md) · [钩子速查表](hooks.md)

## 同一场仗，在什么地方接入

| 场景 | 推荐入口 | 容易出错的地方 |
| --- | --- | --- |
| 城内分兵和电脑补兵 | [`G.troopCap`](combat.md) | 部队已经超过新上限时不直接删兵 |
| 远征和电脑出兵 | [`G.warFoodCost`、`G.marchFoodCost`](troops.md) | 一次查询每日消耗，一次估算出征携带量。查询不扣粮 |
| 切换阵形 | [`battle.composition`](troops.md) | 预览会查很多次，回调只返回编成，不抽随机数、不发奖励 |
| 手动、委任或电脑打白兵战 | [`battle.deployed`、`battle.roundEnd`、`battle.end`](effects.md) | 一次正式部署只挂一次效果。临时效果跟随本场战斗 |
| 战争地图结算一场白兵 | [`war.skirmishResolved`](statistics.md) | 系统在这里记录双方损兵和战绩，避免在白兵结果页再次计数 |
| 直接计算整场战争胜负 | [`war.autoTroopStrength`、`war.autoOfficerStrength`、`war.autoStrength`](troops.md) | 没有白兵回合，不推测每位武将的击杀、单挑或施计次数 |
| 两种战争都需要的结算 | [`war.end`](hooks.md#war) | 结果已写回，势力继承或灭亡可能还没处理完 |
| 跨模组发放和展示 | [战绩](statistics.md) → [封号和特性](traits.md) → [界面](hooks.md#ui-extensions) | 统计按实际结算更新，界面只读取。检查具体的统计键，一次结算可能改动多项 |

白兵两方用 `a` 和 `d`，战争地图用 `att` 和 `def`。白兵进攻者可能是战争的守方。按人记账用 `officerId`、`targetOfficerId` 或事件里明确的武将编号，武将 0 也有效。

## 验证两个模组能否一起用

[联调测试](../../tests/mods/e11-compat.test.mjs)在测试进程里临时注册两个模组。一个订阅战绩并定义封号，另一个定义封号附带的特性和扩展兵种。它们不会出现在游戏的模组列表里。

1. 先开一份没装这两个模组的存档，再启用并读档。没有过去的统计值，查询返回 0。
2. 保存编成，预览阵形，再正式开战。核对小队的强弩只在正式部署后生效。
3. 同一场白兵战结算两次，胜场只增加一次。检查封号、关联特性和带兵上限。
4. 分别写入普通存档、快速存档、自动存档和战争中断档。关闭两个可选模组再读，检查编成和上限回到原版，保存的数据仍在。
5. 关闭期间再存一次，然后反过来加载两个模组。检查战绩、封号、特性和编成仍能恢复。这里没有声明强制依赖。强制依赖沿用[存档要求](development.md)。

在仓库根目录运行。下面两条命令不需要浏览器。

```sh
node --test tests/mods/e11-compat.test.mjs
node --test tests/mods/{mod-baseline,vanilla,coalition-ai,warlike_ai,corps}.test.mjs
```

手动验证时再检查桌面和手机上的按钮，切换委任，确认回到手动后只有一套操作入口。参数用[管理页](settings.md)先改再返回、改后应用各测一次，最后读旧进度核对局内设置。

## 和旧版本逐场对比

把基准版本的代码解到临时目录，不用切换当前分支。`306f095` 是本轮接口扩展前的版本。换其他版本时，两边应使用相同的剧本数据和原版规则。

```sh
base=$(mktemp -d)
git archive 306f095 engine mods database tools/database tools/mods tools/legacy/game-data.json | tar -x -C "$base"
node tools/mods/compare_battle.mjs "$base" --bench
node tools/mods/bench_hooks.mjs official "$base"
```

[白兵对照工具](../../tools/mods/compare_battle.mjs)用 1000 到 1719 共 720 个种子覆盖 6 种地形，逐场核对战果、两位武将、随机调用顺序与取值、最终种子。出现差异时会打印前五个种子和差异字段。省略 `--bench` 只对比结果。计时排除开局和随机数记录，交替测试两个版本，预热 3 轮后取 7 轮中位数。

本次在开发机上对比 `306f095`，720 场全部一致。每场白兵战的中位耗时从 167.15 微秒到 144.40 微秒。按[默认官方模组测电脑回合](development.md)，两版每轮都走了 6060 个势力回合，每回合从 11.04 微秒到 10.92 微秒。数字只反映这次 Node 测试，受机器负载影响，不包含界面和渲染。
