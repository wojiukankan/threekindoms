# 武将战绩统计

[开发指南](development.md) · [战斗接口](combat.md)

在注册时调用 `mod.stats.track()` 开始统计。注册自定义计数或监听 `officer.statChanged` 也会启用统计。多个模组共用一套账，只记一次。没有使用者时不写数据。旧档从开启后开始记，不补算以前的事。关闭后保留已经写进存档的数字。

```js
export function register(mod) {
  const key = mod.stats.register('count');
  mod.on('officer.levelUp', ({ stats, officerId }) => stats.add(officerId, key, 1));
}
```

回调中用 `stats.get(id,'duel.wins')` 查一项，用 `stats.listOf(id)` 取得所有已记录项目的副本。未记录的数字为 0。自定义键自动加模组 ID 前缀，本模组可用短名，其他模组通过完整键读取。只有注册方给自己的项目调用 `stats.add(id,key,数量)`，省略数量默认加 1。数字实际变化后，`officer.statChanged` 提供 officer、officerId、key、before、value、delta。请勿在事件里无条件增加同一项。

| 统计键 | 计数口径 |
| --- | --- |
| war.battles、war.victories、war.defeats | 战争结算后按双方出战名册计算，进攻空城不算战争 |
| war.sieges、war.conquests、war.defenses、war.defended | 攻城、攻下、守城、守住的参战次数 |
| war.captured、war.prisoners | 本人被俘次数、由该方主将带队俘获的人数。后者不表示亲手生擒 |
| battle.battles、battle.wins | 在战争地图打完白兵战后记一次。结束时有明确退场或失败方才计胜利 |
| battle.kills、battle.losses | 本次白兵战对方和己方的实际损兵数，不含主将体力 |
| duel.started、duel.battles、duel.wins、duel.kills、duel.streak | 主动发起、参战、胜、斩杀、当前连胜。实际被俘不算斩杀 |
| strategy.uses、strategy.hits、strategy.damage | 战争地图实际施计次数、命中次数和扣掉的兵数。埋伏伤害在触发时入账，奇门和扩展计略持续扣兵时由 `war.strategyTick` 按施法者 officerId 和实扣 damage 入账 |
| civil.land、civil.industry、civil.pop、civil.disaster、civil.gov、civil.study | 对应项目有收益的次数与成功读书次数 |
| mission.hire、mission.lure、mission.sow、mission.ally、mission.supplies | 执行人的成功招募、诱纳、离间、结盟、搜物次数 |
| office.governor、office.corps | 每月初任职一次。军团模组通过 `mod.providers.register('office.corpsLeaders',fn)` 返回在任编号数组，同一人只计一次 |

`war.skirmishResolved` 给出 field、war、attacker、defender、result，双方兵力已写回。读预览或重复读白兵结果不会计数。整场自动判胜不捏造白兵或单挑数据。

`war.strategyUsed` 提供 field、war、unit、id、target、ai、result，未成功出手不触发，出手未命中仍通知。`war.ambushHit` 提供 unit、target、damage 和对应战场。
