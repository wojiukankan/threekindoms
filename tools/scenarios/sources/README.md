# 开局资料来源

每个来源用单独目录记录项目、作者、固定提交、许可证、所用文件路径及摘要、外部编号与本地 key。新增来源时先核对文件范围，保留许可证，再把使用说明写进项目 README、剧本说明和分发包。

[CtxPilot 来源记录](ctxpilot/source.json)和[MIT 许可](ctxpilot/LICENSE)对应开局数据目录中的三个 JSON。仅提取开局年月、人物和城市编号、归属及驻地关系。人物数值、经济、UI、脚本、图像和音频不从上游导入。转换命令完全离线，参数为该版本 scenarios.json 和可选对照表。没有对照表时输出精简输入；有对照表时列出归并冲突和未映射编号，方便人工核对。

署名模板为「作者 · [项目名](固定提交链接) · 文件和使用范围 · 许可文件 · 本地改编说明」。每个发布包都附带许可原文。未采用的内容只记录调研结果。

## 首批两份开局

在仓库根目录执行。selected.json 只保留生成所需的开局字段，避免发布整个上游数据库。mapping.json 包含 30 名武将、30 个地点对照，overrides 只在指定开局生效。对照表的 like 使用本地头像，guests.json 中的数值是本项目玩法设定。

```sh
node tools/scenarios/convert_openings.mjs /path/to/scenarios.json | diff - tools/scenarios/sources/ctxpilot/selected.json
node tools/scenarios/convert_openings.mjs /path/to/scenarios.json tools/scenarios/sources/ctxpilot/mapping.json
```

| 姓名 | 本地 key | 借用外观 |
| --- | --- | --- |
| 高顺 | gao_shun | 张郃 |
| 公孙瓒 | gongsun_zan | 马腾 |
| 臧霸 | zang_ba | 文聘 |
| 孙坚 | sun_jian | 黄盖 |

原版 237 人保持不变。关东义兵只需高顺和孙坚。其他批次的重名和异名已记录，尚未加入本期名册。张宝（184）预留 zhang_bao_yellow，张苞（264）对应原版 zhang_bao。刘表（167、285）、袁术（181、284）、张鲁（175、289）在上游各有两个编号，后续按来源场景对应到 liu_biao、yuan_shu、zhang_lu。括号内是外部武将编号。
