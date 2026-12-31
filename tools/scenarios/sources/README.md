# 开局资料来源

每个来源用单独目录记录项目、作者、固定提交、许可证、所用文件路径及摘要、外部编号与本地 key。新增来源时先核对文件范围，保留许可证，再把使用说明写进项目 README、剧本说明和分发包。

[CtxPilot 来源记录](ctxpilot/source.json)和[MIT 许可](ctxpilot/LICENSE)对应开局数据目录中的三个 JSON。仅提取开局年月、人物和城市编号、归属及驻地关系。人物数值、经济、UI、脚本、图像和音频不从上游导入。转换命令完全离线，参数为该版本 scenarios.json 和可选对照表。没有对照表时输出精简输入；有对照表时列出归并冲突和未映射编号，方便人工核对。

在[项目鸣谢](../../../README.md#开源项目与剧本鸣谢)和对应的剧本说明中注明作者、项目地址、固定提交、使用的文件、许可和本地改编内容。分别核对代码、数据、美术和音频的授权范围，发布包附带适用的许可原文。

本项目参考 CtxPilot 的开局资料改编了[CtxPilot · 八剧本合集](../../../mods/ctxpilot-scenarios/README.md)。各剧本的数据、说明和许可都保存在 `mods/ctxpilot-scenarios/scenarios/<id>/`。

## 英雄集结与关东义兵

`scenarios.json` 中第 1、2 号开局分别对应[英雄集结](../../../mods/ctxpilot-scenarios/scenarios/heroes-gathering/README.md)和[关东义兵](../../../mods/ctxpilot-scenarios/scenarios/coalition-190/README.md)。可用[剧本生成器](../../../docs/mod/scenarios.md#英雄集结)按 ID 单独刷新。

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

原版 237 人保持不变。关东义兵只需高顺和孙坚。核对人物时注意区分重名和异名。张宝（184）使用 `zhang_bao_yellow`，张苞（264）对应原版 `zhang_bao`。刘表（167、285）、袁术（181、284）、张鲁（175、289）在上游各有两个编号，按来源场景分别对应到 liu_biao、yuan_shu、zhang_lu。括号内是外部武将编号。

## 直接维护的剧本

下列六个剧本使用同一份 CtxPilot 资料。表中编号对应 `scenarios.json` 的 `id`。直接编辑各剧本目录中的 JSON 文件，无需运行上面的转换工具。以 `scenario.json` 的 `addOfficers` 和 `art` 为准查看补充武将和借用的外观。剧本目录中的 `LICENSE` 随 ZIP 分发。

| 编号 | 剧本 | 据点和人员调整 |
| ---: | --- | --- |
| 3 | [黄巾之乱](../../../mods/ctxpilot-scenarios/scenarios/yellow-turbans-184/README.md) | 瘿陶等地合为冀州。补齐张宝、张梁、朱儁等将领，三方各有继承人。 |
| 5 | [群雄逐鹿](../../../mods/ctxpilot-scenarios/scenarios/rivals-194/README.md) | 濮阳、昌邑分置兖州、豫州，避免曹操与吕布占用同一座城。 |
| 6 | [官渡对峙](../../../mods/ctxpilot-scenarios/scenarios/guandu-200/README.md) | 许都借豫州，曹军分守兖州、洛阳和徐州。 |
| 7 | [赤壁前夜](../../../mods/ctxpilot-scenarios/scenarios/chibi-208/README.md) | 西陵借江夏，襄阳与江陵合为荆州。 |
| 8 | [汉中与襄樊](../../../mods/ctxpilot-scenarios/scenarios/hanzhong-219/README.md) | 宛、襄阳与樊城合为新野，于禁改在 221 年归队。 |
| 9 | [五丈原对峙](../../../mods/ctxpilot-scenarios/scenarios/wuzhang-234/README.md) | 五丈原与槐里归入汉中至长安一线。曹叡、黄权、陈震和薛综使用本剧本的寿命，原条目缺席。 |
