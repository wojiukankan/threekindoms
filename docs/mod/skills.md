# 武将技能和战争计策

## E10 · 兼容清单

以 6656dd6 为对照。[固定测试](../../tests/engine/skills.test.mjs)覆盖 237 人 × 8 个等级 × 10 个智力边界、16 计的玩家和电脑费用、单挑掉落与抽签次数，以及没有施法者信息的奇门战场记录。

| 位置 | 原有约定 | 扩展时保留的行为 |
| --- | --- | --- |
| 战场 field、电脑 aiStrategy | 21 名军师、四档等级表、普通智力表 | 玩家和 AI 共享解锁表，电脑使用特殊计策另需智力 92 |
| 战场、批量施计、操作面板 | 计策 0～15，十面埋伏无目标 | 原编号、电脑判定和扣费的差异、随机数顺序 |
| field、warcard、warroster、units、probe | qimen 剩余天数，孔明不在时暂停 | 倒戈不影响在场判定。按当天目标剩余兵力的低字节求和后折半发经验 |
| tactical、skirmish | 指定人物掉落优先、君主龙牙刀一次、装备槽偏移 24 | 不多抽签，不替换原版槽位编号 |
| realm、AI、战场角色 | 势力按 like 映射原版战术性格 | 性格属于势力，技能归武将，转投和任命不转移技能 |
| MOD、存档、战场中断 | H09 定义按来源区分，战场单位以编号恢复 | 存档只放普通数据，脚本由启用的 MOD 提供 |

## E11 · 注册和分配

在 register(mod) 中调用 `mod.skills.register({id:'heat', name:'火师'})`，再用 `mod.skills.assign('guan_yu','heat')` 分配给人物。可重复分配，不会重复触发。分配使用人物 key，查询可用 key、数字编号或武将对象。

- `mod.skills.has(人物,技能)`、`mod.skills.of(人物)` 查询持有情况和完整键列表。`G.hasSkill(id,'作者ID/heat')` 和 `G.skillsOf(id)` 供游戏或其他回调使用。
- 技能短名先找本 MOD，再查原版。跨 MOD 使用完整键。声明分配随 MOD 加载，停用后消失，不写入旧存档。
- 分配后技能自带的 modifiers 和 on 按 unit.id、executor、officerId、attacker.id 顺序确定持有人。特殊场景用 `actor:ctx=>…` 指定武将。未分配的 H09 条目继续按原有 when 工作。

## E12 · 军师档位

[人物分配](../../mods/vanilla/rulesets/vanilla/data/officer-skills.js)与[解锁条件](../../mods/vanilla/rulesets/vanilla/data/strategist-levels.js)用普通数据模块提供，浏览器和 Node 同步读取。原版档位为 advisor、scholar、expert、master。可用 `mod.skills.assign('guan_yu','vanilla/master')` 按等级学习一组计略，或 `mod.skills.assign('guan_yu','qimen')` 单独授予奇门。单独授予立即生效。原版孔明按原等级表解锁。持有技能和当前等级可以使用的计策分别用 G.hasSkill 和 field.strategies 查询。

## E13 · 自定义计策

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

回调提供 field、unit、officer、target、id 和通用 MOD 上下文。命中后 cast 可调用 loss(目标,兵损)、hp(目标,体力损失)，引擎处理 H06 修正、兵损经验和战败。自定义数值可调用 effect(目标,字段,数量)，不要再对 loss 或 hp 的输入调用 effect。可用 lines.push 追加战报。

## E14 · 持续效果

奇门保留 qimen 剩余天数，增加 qimenCaster 武将编号。中断恢复不补算，旧记录缺字段时从原版配置找孔明。当天按施法者分别累计，施法者离场则保持定身、暂停扣兵和计时。

自定义计策可在 cast 里调用 `sustain(3,{amount:5})`。每日结算执行 `onDay:({data,experience})=>experience(data.amount)`，另有 remaining（含当天）、unit（原施法者）、target。每次调用独立计时。data 仅存 JSON 数据，来源 MOD 未加载或施法者离场时暂停。

## E15 · 装备与单挑掉落

`mod.equipment.register({id:'blade',base:'qinggang_sword',bonus:{atk:4},drop:{from:'guan_yu',chance:30,maxLevel:2}})`

base 对应数据库已有装备 key。bonus 可对 atk、def、weight 做加法，手动和自动白兵战共用。drop 可指定单挑斩杀对象、百分比、胜者最高等级，省略概率时必掉。同一对象按注册优先级顺序最后一条覆盖。停用后已获得的装备仍在，额外属性消失。[原版配置](../../mods/vanilla/rulesets/vanilla/data/duel-rewards.js)独立保留君主掉落的一次性标记。

## E16 · 界面、AI 和特效

菜单、目标选择、确认、连放和再施计通过完整键读取 name、does、where 和实际费用。visual 填[原版计策键](../../mods/vanilla/rulesets/vanilla/data/strategies.js)，例如 fire_arrows。省略或找不到时使用 fire 的动画、场景与音效。

电脑默认不主动选择扩展计策。设置 ai:true 或提供 ai:({field,unit,target})=>布尔值，可在特殊计策阶段优先考虑它。电脑按敌军兵力从高到低检查合法目标，沿用玩家费用判断能否出手，扣除 aiCost。ai.strategyDecision 可以调整候选顺序。

## E17 · 跑通示例

[技能示例 · 关羽火攻](../../mods/examples/gameplay/skill-demo/readme.md)已列入内置 MOD 目录，默认关闭。可以直接查看[注册脚本](../../mods/examples/gameplay/skill-demo/main.js)。启用后读取原先的刘备存档，关羽参战即可使用飞焰。只有启用的 MOD 提供脚本，已有战果跟随存档。

本地检查可用以下命令，第二条需要项目测试环境的 Playwright。

```sh
node --test tests/engine/skills.test.mjs tests/battle/qimen.test.mjs
node --test tests/mods/skills-ui.test.mjs
node tools/mods/check_mod.mjs --all
```

对照版本为 6656dd6。除 E10 基准外，测试还记录全部 237 名武将、每人 8 级、智力 91 与 92 时电脑依次尝试的特殊计策，共 3,792 组。该对照无需外部研究资料。
