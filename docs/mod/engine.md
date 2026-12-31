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
