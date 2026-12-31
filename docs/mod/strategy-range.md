# 战争地图计策射程

[玩法开发指南](development.md) · [计策注册](skills.md) · [钩子速查表](hooks.md#combat)

用数值钩子 `war.strategyRange` 调整施计者能选多远的目标。原版和扩展计策共用。距离取横向格数和纵向格数中的较大值，例如横移 3 格、纵移 4 格，距离为 4。

回调的第一个参数是上一个模组调整后的距离。上下文提供 `field`（战场）、`war`（本次战争）、`unit`（施计武将的战场单位）和 `id`（原版数字编号或扩展计策完整键）。可用 `field.O(unit.id)` 取得武将。按优先级依次计算，最终结果向下取整，最低为 0。菜单、地图、确认框和电脑选招都可能重复查询，回调只计算距离，勿写存档、扣费或抽签。

| 计策 | 基础距离和限制 |
| --- | --- |
| 原版普通远程计策 | 5 格。地形、总大将、邻军等条件照旧。 |
| 伪击转杀、落石、连弩 | 1 格。仍要求上下左右相邻，即使增加射程也不能隔格或斜向使用。 |
| 十面埋伏 | 在原地设伏，没有施法目标。查询返回 0，不触发射程回调，也不改变伏兵触发范围。 |
| 自定义计策 | 使用注册的 `range`，省略时为 5。射程内的目标还要符合自定义的 `legal`。 |

## 查询与命中

- `field.strategyRange(unit,id)` 返回射程。查询普通攻击距离用 `war.attackRange`，白兵小队射程用 [`unit.attackRange`](troops.md)。
- `field.legal(unit,id,target)` 判断目标，`field.canCast(unit,id,target)` 还会检查当前行动方、已学会的计策和行动力。批量施计逐次检查。电脑选择目标使用同一射程，仍保留电脑原有的出手条件和费用。
- `field.strategyChance(unit,id,target)` 返回抽签门槛，`field.odds(unit,id,target)` 返回界面显示的实际命中率。普通命中公式超过 5 格后沿用第 5 格的距离修正。笼络保留原忠诚判定。自定义的 `chance` 可以继续调用 `field.hitChance(unit,target)` 计算基础门槛。
- 需要单独调整远距离命中时，用 `war.strategyChance` 配合 `field.dist(unit,target)`。是否可选请用 `legal`，命中门槛只负责选定目标后的抽签。

[回归测试](../../tests/mods/s04-strategy-range.test.mjs)覆盖射程叠加、斜向距离、地形、预览、批量施计、自定义计策和电脑选招。
