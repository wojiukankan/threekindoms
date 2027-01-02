# 武将技能和战争计策

## 兼容清单

[兼容性测试](../../tests/engine/skills.test.mjs)覆盖 237 人 × 8 个等级 × 10 个智力边界、16 计的玩家和电脑费用、单挑掉落与抽签次数，以及没有施法者信息的奇门战场记录。

| 位置 | 原有约定 | 扩展时保留的行为 |
| --- | --- | --- |
| 战场 field、电脑 aiStrategy | 21 名军师、四档等级表、普通智力表 | 玩家和 AI 共享解锁表，电脑使用特殊计策另需智力 92 |
| 战场、批量施计、操作面板 | 计策 0～15，十面埋伏无目标 | 原编号、电脑判定和扣费的差异、随机数顺序 |
| field、warcard、warroster、units、probe | qimen 剩余天数，孔明不在时暂停 | 倒戈不影响在场判定。按当天目标剩余兵力的低字节求和后折半发经验 |
| tactical、skirmish | 指定人物掉落优先、君主龙牙刀一次、装备槽偏移 24 | 不多抽签，不替换原版槽位编号 |
| realm、AI、战场角色 | 势力按 like 映射原版战术性格 | 性格属于势力，技能归武将，转投和任命不转移技能 |
| MOD、存档、战场中断 | 注册的数据按来源区分，战场单位以编号恢复 | 存档只放普通数据，脚本由启用的 MOD 提供 |

调整原版计策时，先查[施放射程](strategy-range.md)和[作用目标](strategy-area.md)。前者控制能选哪一格，后者控制选定以后波及哪些部队。

## 注册和分配

在 register(mod) 中调用 `mod.skills.register({id:'heat', name:'火师'})`，再用 `mod.skills.assign('guan_yu','heat')` 分配给人物。可重复分配，不会重复触发。分配使用人物 key，查询可用 key、数字编号或武将对象。

- `mod.skills.has(人物,技能)`、`mod.skills.of(人物)` 查询持有情况和完整键列表。`G.hasSkill(id,'作者ID/heat')` 和 `G.skillsOf(id)` 供游戏或其他回调使用。
- 技能短名先找本 MOD，再查原版。跨 MOD 使用完整键。声明分配随 MOD 加载，停用后消失，不写入旧存档。
- 分配后技能自带的 modifiers 和 on 按 unit.id、executor、officerId、attacker.id 顺序确定持有人。特殊场景用 `actor:ctx=>…` 指定武将。未分配给特定武将的技能按 `when` 判断是否生效。

## 军师档位

[人物分配](../../mods/vanilla/rulesets/vanilla/data/officer-skills.js)与[解锁条件](../../mods/vanilla/rulesets/vanilla/data/strategist-levels.js)用普通数据模块提供，浏览器和 Node 同步读取。原版档位为 advisor、scholar、expert、master。可用 `mod.skills.assign('guan_yu','vanilla/master')` 按等级学习一组计略，或 `mod.skills.assign('guan_yu','qimen')` 单独授予奇门。单独授予立即生效。原版孔明按原等级表解锁。持有技能和当前等级可以使用的计策分别用 G.hasSkill 和 field.strategies 查询。

## 自定义计策

```js
mod.strategies.register({
  id:'burn', name:'火攻', skill:'heat', cost:6, aiCost:8, range:5,
  does:'损失 50 兵', where:'五格内有兵的敌军',
  legal:({field,target})=>field.O(target.id).soldiers>0,
  chance:({field,unit,target})=>field.hitChance(unit,target),
  cast:({loss,target})=>loss(target,50),
});
```

只注册资料、不提供 cast 的条目不进入菜单。省略 skill 时所有武将可用。when 控制是否学会，legal 进一步限定射程内的敌人，两者可能多次求值，勿修改状态或抽签。默认射程 5、费用 6，aiCost 默认等于 cost。chance 是原版抽签阈值或返回阈值的函数，默认使用普通命中公式。原版用数字编号，扩展用完整键。

回调提供 field、unit、officer、target、id 和通用 MOD 上下文。命中后 cast 可调用 loss(目标,兵损)、hp(目标,体力损失)，引擎处理战斗钩子的修正、兵损经验和战败。自定义数值可调用 effect(目标,字段,数量)，不要再对 loss 或 hp 的输入调用 effect。可用 lines.push 追加战报。

## 持续效果

奇门保留 qimen 剩余天数，增加 qimenCaster 武将编号。中断恢复不补算，旧记录缺字段时从原版配置找孔明。当天按施法者分别累计，施法者离场则保持定身、暂停扣兵和计时。

自定义计策可在 cast 里调用 `sustain(3,{amount:5})`。每日结算执行 `onDay:({data,experience})=>experience(data.amount)`，另有 remaining（含当天）、unit（原施法者）、target。每次调用独立计时。data 仅存 JSON 数据，来源 MOD 未加载或施法者离场时暂停。

## 装备与单挑掉落

`mod.equipment.register({id:'blade',base:'qinggang_sword',bonus:{atk:4},drop:{from:'guan_yu',chance:30,maxLevel:2}})`

base 对应数据库已有装备 key。bonus 可对 atk、def、weight 做加法，手动和自动白兵战共用。drop 可指定单挑斩杀对象、百分比、胜者最高等级，省略概率时必掉。同一对象按注册优先级顺序最后一条覆盖。停用后已获得的装备仍在，额外属性消失。[原版配置](../../mods/vanilla/rulesets/vanilla/data/duel-rewards.js)独立保留君主掉落的一次性标记。

## 界面、AI 和特效

菜单、目标选择、确认、连放和再施计通过完整键读取 name、does、where 和实际费用。visual 填[原版计策键](../../mods/vanilla/rulesets/vanilla/data/strategies.js)，例如 fire_arrows。省略或找不到时使用 fire 的动画、场景与音效。

电脑默认不主动选择扩展计策。设置 ai:true 或提供 ai:({field,unit,target})=>布尔值，可在特殊计策阶段优先考虑它。电脑按敌军兵力从高到低检查合法目标，沿用玩家费用判断能否出手，扣除 aiCost。ai.strategyDecision 可以调整候选顺序。

## 跑通示例

[技能示例 · 关羽火攻](../../mods/examples/gameplay/skill-demo/readme.md)已列入内置 MOD 目录，默认关闭。可以直接查看[注册脚本](../../mods/examples/gameplay/skill-demo/main.js)。启用后读取原先的刘备存档，关羽参战即可使用飞焰。只有启用的 MOD 提供脚本，已有战果跟随存档。

本地检查可用以下命令，第二条需要项目测试环境的 Playwright。

```sh
node --test tests/engine/skills.test.mjs tests/battle/qimen.test.mjs
node --test tests/mods/skills-ui.test.mjs
node tools/mods/check_mod.mjs --all
```

## 实际命中率

普通计策先用距离、智力差、等级差和难度计算基础门槛，再限制在 5 到 95 之间。封号等加成让总和达到 128 或更高时，基础门槛仍为 95。笼络另算忠诚条件，十面埋伏布置时不抽签。

原版随机表的门槛和实际百分比不同。`war.strategyChance` 仍调整抽签门槛。其后数值钩子 `war.strategyProbability` 收到由随机表换算的百分比（0 到 100，保留小数）和上下文 `field, war, unit, target, id, threshold`。要按比例改变成功率，在这里调。显示和结算使用同一个函数。

- `field.strategyChance(unit,id,target)` 返回门槛。例如 50 对应约 55.08%。
- `field.strategyProbability(unit,id,target)` 返回单次判定的实际命中百分比。`field.odds(unit,id,target)` 返回本次指令含重试在内至少命中一次的概率，四舍五入给界面显示。目标是否合法仍用 `field.legal`。
- 射程、作用目标和命中率都按本次扣费前的行动力计算。命中后追加或下一次批量施计时，按当时的剩余行动力重新计算。
- 概率不变时仍抽原版随机表，变化后以 65536 档判定，仍只抽一次。十面埋伏在原地设置，不做命中抽签。上述查询不消耗行动力或随机数，请勿在回调中改变状态。

## 首次未命中后免费重试

数值钩子 `war.strategyRetryChance` 决定首次未命中后免费再试一次的概率。初值为 0，返回 0 到 100 的百分数，保留两位小数。回调可读 `field, war, unit, target, id, ai, threshold, probability`。其中 `threshold` 是抽签门槛，`probability` 是单次实际命中百分比。预览和正式施计都在扣费前查询，不要在回调里抽签或修改状态。

```js
// 火计未命中时有一半机会重试，保留前面模组的加成。
mod.modify('war.strategyRetryChance', (n, {id}) => id === 0 ? n + 50 : n);
```

- 单次实际命中率为 40%、重试机会为 50% 时，面板显示 52%，即 40% + 60% × 50% × 40%。`field.odds` 的第四个参数可指定是否由电脑施计，省略时按战场控制方判断。
- 首次未命中且双方仍在场、仍为敌对、战斗未结束时，按重试概率抽签。0 和 100 不抽这一次签。重试使用这条指令扣费前的命中率和作用范围，独立抽一次命中，不再扣行动力。玩家、电脑和自定义计策使用同一规则。未能出手、十面埋伏布置、判定命中但没有实际收益均不重试。
- 两次出手分别通知 `war.strategyUsed`。仅第二次的事件、`war.strategyEffect` 和自定义计策的 `cast` 带 `retry:true`。两次出手的 `repeat` 都为 false。重试和下方的命中后追加不会互相触发，也不会连续触发自己。
- 发生重试时，`field.cast` 的返回值包含 `first`（首次未命中）与 `retry`（重试结果）。整体的 `hit`、`effective` 和 `hits` 取重试结果，`lines` 合并两次战报。连续施计只占一条付费指令，虚兵等计策重试命中就停止连放。[战绩](statistics.md)记录两次出手，至多一次有效命中，伤害只计实扣。

[重试回归测试](../../tests/mods/n02-retry.test.mjs)

## 免费追加施计

数值钩子 `war.strategyRepeatChance` 的初值为 0，单位为百分数。首次命中且双方仍在场、战斗未结束、有目标时才询问一次。参数包括 `field, war, unit, target, id, ai, result`。用 id 或首次 result.hits 选择哪些计策需要追加。0 和 100 不为追加机会抽签，其余按万分之一判定。

1. 先正常结算并发 `war.strategyUsed`，再询问追加概率。追加时按当前战场重新检查能否施放，行动力费用为 0，玩家和电脑都不重复付费。
2. 追加使用同一施计者、计策和主目标，重新判断命中、作用目标和伤害。追加本身不会继续触发追加。
3. 两次尝试分别发 `war.strategyUsed`，各自的 result 只含本次损失。追加的事件、`war.strategyEffect` 和自定义计策的 cast 都带 `repeat:true`。战绩按实际出手次数和实际损兵计算。
4. 调用 `field.cast` 返回的总结果保留首次 hit，将两次的 lines、hits 合并用于战报。发生追加时，另可读 `result.repeat` 取得第二次的结果。批量施计的 steps 仍按付费指令计数。

## 延迟生效的伤害

`war.strategyTickDamage` 在十面埋伏触发、奇门每日结算及自定义持续计策调用下方 loss 时调整损兵量，收到 `field, war, unit, target, id, key`。unit 为原施计者，key 为 soldiers。调整后向下取整，损失不超过现有兵力。战报、经验和战绩使用实际结算结果。即时施法仍走 `war.strategyEffect`，两处不会对同一笔损失重复调整。

`onDay` 可以用 `loss(amount)` 扣兵并取得实扣量。直接改存档兵力的旧脚本仍按原逻辑执行，只有使用 loss 才会经过新数值钩子。一天结束时按实际兵力差记录一次 `war.strategyTick`。中断档仍只保存持续效果的普通数据。

[命中、追加、延迟伤害与读档测试](../../tests/mods/s05-casting.test.mjs)

## 独立剧本中的谋士

`addOfficers` 的 `like` 提供人物模板和美术。高级计策表按武将 key 分配，换了 key 要另行授予。[七雄名将的做法](../../mods/wojiukankan-zhanguo/gameplay/zhanguo-heroes/strategists.js)是给孙膑分配 `vanilla/master`，给吴起、范雎等人分配 `vanilla/expert`。同一个人在不同年代使用相同的 key，就能复用这份配置。
