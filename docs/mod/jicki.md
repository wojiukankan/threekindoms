# jicki · 君主列传玩法精选

参考 [jicki/threekindoms 的 b875b18 版本](https://github.com/jicki/threekindoms/tree/b875b18186eee56d106a831fa0baa1f6d9deae9d)，原项目为 [tianlin/threekindoms](https://github.com/tianlin/threekindoms)。[jicki 整合包](../../mods/jicki/README.md)包含电脑战斗强化、城池总览和电脑择城优化。三个玩法由我就看看独立实现，可分别开关。武将特性、兵种和封号采用单独设计，放在[我就看看的合集](../../mods/wojiukankan/README.md)里。

下文保留早期的选项和技术评估。实际已开放的接口见[白兵布阵与战斗](combat.md)、[兵种编成](troops.md)和[城市查询与选城评分](civil-queries.md)。

## 第一批建议

| 子项 | 给玩家的选择 | 现有接口与边界 |
| --- | --- | --- |
| [武将特性](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/officer-passives.js) | 赵云适合打头阵，黄忠带弓队远射，关羽在单挑开局占优。普通武将也可按初始能力获得一项专长。 | 用 [个人特性](traits.md) 和 `battle.damage`、`duel.winChance`、`war.strategyChance`。先覆盖双方共用的战斗规则。电脑内政有独立结算，不能只改玩家的开发收益。 |
| [主辅兵种](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/troop-specialties.js) | 主队体现将领特长，辅队补短板。枪挡骑、盾挡箭、锤破盾，升级只晋升部分小队。守城保留较多弓兵。 | 用 [兵种和编成](troops.md) 处理等级、队数、克制和自动战斗。首批复用已有外观。骑射兵可以按骑兵基底加射程，但友军挡箭还需要射线判断接口。 |
| [夹攻](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/field.js#L486-L528) | 先派一员有兵的友将贴近目标，再从三格内发动。多将协作能换来额外杀伤。 | 用 [自定义计策](skills.md) 的 `legal`、`cast` 和 `ai`。用 `war.strategyUsed` 记每位武将每战的实际出手，未命中也占次数，预览不计。先按本项目地形判定。 |
| [地方建言](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/campaign-events.js) | 防灾薄弱的城市请示用钱修工事、补粮，或先搁置。可以设置事件频率和冷却月数。 | 用可等待的 `faction.turnStart` 配合选择框，按本局年月记冷却。已发生灾害、战争的月份跳过。原作在君主继位后触发，本项目现有时点更早。 |

人物与城市按本项目的稳定键匹配，不能把对方的数字编号直接套到原版或 CtxPilot 剧本。将领特性与日后按战绩授予的封号分开，避免同一效果重复发放。兵种模块只填未被玩家明确指定的位置，若要区分默认值和人工选择，需让编成回调能读取已保存的选择。

## 第二批建议

最值得补的一处是[战争地图进入白兵战的位置](../../mods/vanilla/rulesets/vanilla/battle/field.js)。现在 `battle.start` 能读白兵战，`war.skirmishResolved` 能读到战争和双方武将，但后者已经结算。建议正式交战前提供本场战争、战场、交战双方、所属势力及白兵对象。不要在切换阵型预览时消耗一次性效果。战争中断存档只记编号、期限和状态，不存对象引用。

- [天气](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/battle-rules.js)按地区和月份确定，雨雪改变移动、火水计策、弓兵射程和骑兵行动。沿用 `unit.attackRange` 加减射程。例如普通弓兵 4 格，雨天减 1 格，再开强弩加 2 格，最终 5 格。行军预览、电脑选招和结算要使用同一场天气。
- [破阵](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/field.js#L333-L348)命中后给目标挂一次性标记。下一次接战无论攻守均消耗，超过有效期则清除。与天气共用交战前接口。
- [君主被动](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/ruler-passives.js)可先做曹操省粮、袁绍多将出阵加行动力。全军增益要按当前君主与战场阵营计算，避免武将出城后查不到归属，或把战斗加成带进内政。与电脑好战、讨伐联盟同时开启时，建议先不叠加额外钱粮。
- [人物亲疏](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/relationships.js)能让招募更有取舍。先做稳定人物键的关系表，再统一玩家和电脑的录用、诱纳及初始忠诚计算。本项目的 `faction.relationship` 表示势力盟约剩余月数。

## 适合单独立项

| 玩法 | 原因 |
| --- | --- |
| [盟军救援](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/warcore.js#L37-L67) | 对讨伐联盟最有价值。保留现有 36 个月条约，另做盟国出将救城。要处理玩家是否出援、援军归属和控制、俘虏、倒戈、战后归建及中断存档。 |
| [山贼海贼袭城](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/raids.js) | 要支持临时敌将、战后不占城和独立结算，直接走普通攻城会影响城池归属。 |
| [地方铁铺](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/regional-content.js)和专属武器 | 现有装备注册可增强已有装备。独立新品还涉及槽位、商店、电脑采购、战利品及存档编号。 |
| [扩展地图](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/expanded-map.js)和[多层攻城](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/hd2d-mvp/src/core/siege.js) | 城池和道路可以独立做地图包。城门、城墙、寻路、渲染、守军 AI 和读档要一起改，适合另做规则集。 |

## 署名与分发

- 对方的[源码许可](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/LICENSE)为 MIT，版权行是 `Copyright (c) 2026 tianlin`。复制或改编源码时保留原许可全文和已有版权声明，另列 jicki 项目链接、提交号、参考文件和本项目的改动。项目鸣谢不能代替许可。
- [打包工具](../../tools/mods/bundle.mjs)收录组件目录，发布整包时另带根目录 README。建议每个使用上游代码的子项在自己的 README 中保留来源与完整 MIT 文本，再核对整包、单项包和组合包的 ZIP 内容。
- 对方的[素材许可](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/LICENSE-ART)涵盖指定目录的美术、模型与生成音频，使用时遵守 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hans)，包括署名、非商业用途、标注改动及提供许可链接。第三方组件另查 [NOTICE](https://github.com/jicki/threekindoms/blob/b875b18186eee56d106a831fa0baa1f6d9deae9d/NOTICE) 和各自许可。
- 首批仅参考规则，使用本项目已有素材。对方 [README](https://github.com/jicki/threekindoms/tree/b875b18186eee56d106a831fa0baa1f6d9deae9d#readme) 提到的原版与 PS 复刻版音乐、音效不纳入移植范围。
