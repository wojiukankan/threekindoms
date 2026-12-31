# 制作基础规则集

一个剧本在一局中使用一套基础规则。多个玩法 MOD 仍然可以一起使用。只需要增加技能、调整数值或追加事件时，先看[玩法钩子](hooks.md)。

## P01 · 调用入口与原版基准

| 调用方 | 接口举例 | 默认行为 |
| --- | --- | --- |
| 标题页、模拟工具 | newGame、run | 读取剧本开局，按原顺序轮转势力 |
| 玩家、AI、军团 | commandAvailable、commandCost、develop | 共用指令条件和实际结算 |
| 月初和势力回合 | books、income、disaster、riots | 按城数、开局参数和季节结算 |
| 电脑势力 | aiTurn、aiDomestic | 沿用原版策略与随机序列 |
| 战略地图、战场 | setupWar、Field、Tactical、Duel、resolveWar | 出阵、白兵、单挑和战后结算 |
| 君主离场、回合结束 | checkFactions、succession、unified | 选继任者，判定结局 |
| 存档与中断恢复 | storageKeys、loadSnapshot、Field.restore | 按内容来源恢复局面，保留原版槽位 |

[共同测试](../../tests/shared/ruleset-contract.mjs)在 Node 和浏览器分别调用引擎。189 年原版、刘备、难度 1、种子 42 应得到 30 城、237 人、3 本命令书。回归命令为 `node --test tests/engine/ruleset-contract.test.mjs`。同种子结果与 31ef3fb 比较。
