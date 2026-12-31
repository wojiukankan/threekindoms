# 整合包制作

游戏导入的 ZIP 使用一个 `bundle.json`。可以只放一种内容，也可以把整套玩法放在一起。清单位于 ZIP 根目录或唯一一层外包装目录。只加载清单列出的组件。

```json
{
  "id": "qunxiong",
  "name": "群雄割据",
  "version": "1.0.0",
  "author": "我就看看",
  "description": "百城地图及全新玩法",
  "scenarios": ["184", "190"],
  "maps": ["china-100"],
  "gameplay": ["traits", "marriage", "technology"]
}
```

| 可选列表 | 对应清单 | 用途 |
| --- | --- | --- |
| scenarios | scenarios/184/scenario.json | 开局和地图绑定 |
| maps | maps/china-100/map.json | 地图数据 |
| rulesets | rulesets/short-war/mod.json | [剧本选用的基础规则](rulesets.md) |
| gameplay | gameplay/traits/mod.json | 可开关的玩法脚本 |
| packs | packs/sample-cities/pack.json | 标题画面选择的增量数据包 |

整合包和各组件都有独立的 id 和 version。ID 用字母或数字开头，最多 64 位，可含短横线和下划线。组件目录名和清单中的 id 一致。资源路径仍相对组件自己的清单。仅打包一个玩法时只需填写 id、version 和 gameplay 列表。

## 源码与发布

在 `bundle.json` 旁边放一份 `README.md`，发布整个项目时会自动打进 ZIP，对应管理页的「整包说明」。组件的说明放在各自清单旁边，例如 `gameplay/traits/readme.md`。ZIP 内的 README 文件名不区分大小写。游戏能显示标题、列表、表格和代码，外部链接和图片只显示文字。

每个项目只有一份源码，放在 `mods/<目录名>/` 下。内置项目按 [mods/index.json](../../mods/index.json) 中的目录顺序发现。每个目录的 `bundle.json` 提供项目 ID 和各组件列表。项目 ID 用于安装和更新，玩法 ID 决定设置、依赖和存档键。例如[我就看看 · 五项玩法合集](../../mods/gameplay/bundle.json)的项目 ID 是 `gameplay`，「我就看看 · 军团自治」的玩法 ID 仍为 `corps`。整包安装、更新与卸载，五个玩法的开关和设置各自保存。

[示例合集](../../mods/examples/bundle.json)演示混合内容的目录结构。关羽火攻在 gameplay 下，十城试局和江南扩城各有一份地图和一份剧本。这两个剧本通过 map 字段绑定地图。「五城决胜」复用十城地图，选用速战规则集。加城样例在 packs 下，单独从标题画面选择。运行 `pack examples` 发布全部示例，运行 `pack sample-10` 只发布十城地图和同名剧本。

[原版项目](../../mods/vanilla/bundle.json)内 `rulesets/vanilla/` 由引擎同步导入，七个秘策在 gameplay 下。这个项目依赖引擎模块，不作为可选 ZIP 发布。普通玩法用相对路径引用组件自己的文件。地图清单中的 maps/<id>/… 属于逻辑路径，目录变更无需修改地图引用和存档。

```sh
node tools/mods/bundle.mjs pack gameplay
node tools/mods/bundle.mjs pack examples
node tools/mods/bundle.mjs combine sample-10 gameplay --id ten-cities --name 十城试局
node tools/mods/bundle.mjs check dist/mods/ten-cities.zip
```

打包工具仅复制清单列出的组件目录，按需加入资源。默认输出到 dist/mods，生成的 ZIP 不提交。解压后总上限 128 MiB。检查工具复用游戏解析器，不执行脚本。见[命令说明](author-tools.md)与[地图和剧本制作](map-scenario-tools.md)。

旧版整合包仍支持 `mods` 列表和 `mods/<id>/mod.json`。新玩法统一使用 `gameplay`。同一清单中同一玩法只登记一次，优先使用 gameplay。更早的不带 bundle.json 的 ZIP 不读取，已存在的本地数据不清理。

## 简繁转换

制作剧本、地图、玩法、规则集或数据包时，照常填写简体中文。运行 `pack` 或 `combine` 就会从要发布的内容中提取用字，在 ZIP 里写入 `locales/zh-Hant.json` 并自动登记路径。打包不改源码，不执行玩法脚本。外部模组无需改动 `engine/i18n/zhtable.js`。

```sh
node tools/mods/bundle.mjs pack ctxpilot-scenarios
node tools/mods/bundle.mjs check dist/mods/ctxpilot-scenarios.zip
```

第一次打包会下载 OpenCC ver.1.2.0 的文本词典，缓存于 `~/.cache/hd2d-opencc/ver.1.2.0/`。之后可离线使用。没有缓存又无法下载时，工具会提示并保留已有转换词条，仍会生成 ZIP。恢复联网后重新打包即可补全自动转换。游戏运行时不下载词典。

### 指定人名和地名的写法

如需指定译法或在源码页面直接预览，先运行 `node tools/mods/bundle.mjs hant ctxpilot-scenarios`，把最后的参数换成自己的项目名。命令会更新**项目根目录**的转换表，并在 `bundle.json` 中登记以下字段。

```json
{
  "i18n": { "zh-Hant": "locales/zh-Hant.json" }
}
```

可以直接编辑 `chars` 中的单字或 `phrases` 中的词组。相同词组在两个剧本里有不同写法时，在 `components` 中为其中一个单独指定。下面的示例让整包使用「張勳」，只在 `rivals-194` 显示「張勛」。

```json
{
  "chars": { "谦": "謙" },
  "phrases": { "张勋": "張勳", "于禁": "于禁" },
  "components": {
    "scenario:rivals-194": { "phrases": { "张勋": "張勛" } }
  }
}
```

- 组件键可以写成 `scenario:剧本ID`、`map:地图ID`、`ruleset:规则集ID`、`pack:数据包ID`、`mod:玩法ID`。使用组件 ID，不用目录名。
- 保留工具写入的 `_generated` 原样。它帮助区分自动词条和人工修改，再次运行 `hant` 时保留手改内容、清除不再使用的自动词条。发布 ZIP 不包含这个辅助字段。
- 同一位置先匹配最长词组，再按单字转换。相同词条先用基础表，再按加载顺序叠加已启用的玩法、规则集、地图、数据包和当前剧本。后者覆盖前者。组件专用写法优先于所属包的通用写法。合并多个项目时，各自的人工词条跟随所属组件。
- 用 `?lang=hant&scenarios` 预览。切换剧本或应用模组设置后，游戏会重新装配转换表。未选剧本的写法只用于它自己的预览。人物志支持用繁体搜索，存档不保存转换表。旧包不带表仍可加载，缺少对应的转换时保留原字。

## 组合、更新与卸载

- 每个玩法在自己的 mod.json 里[声明存档要求](development.md#10-存档和升级)。存档按组件 ID 查找必需玩法，合并或拆分 ZIP 时请保留原组件 ID。
- 一个剧本使用它指定的地图。地图可以来自另一个已装包。剧本的 dependencies 及其依赖在该局临时启用，recommended 只提供建议。其他玩法在模组管理里跨包混搭，沿用全局排序和依赖规则。
- 整合包 ID 决定更新对象。重新导入同 ID 包会替换整个包，删去新版不再提供的组件。保留仍在使用的玩法开关和设置。点应用前可以返回放弃。
- 组件按类型和 ID 共享，同名地图、剧本、玩法互不覆盖。同类型同 ID 只加载一份，按组件版本字符串自然排序取较高版本（1.10 高于 1.9），相同时取 ID 字典序靠前的包。点击「由……提供」可跳到实际提供组件的包。共享项的开关对所有包生效。独立改版请换组件 ID。
- 卸载后重新从剩余包选取组件，最后一份移除后恢复同 ID 内置项。卸载不删除存档。已有 ZIP 和设置留在原位置，管理器只读 bundle. 前缀的安装记录。没有 bundle.json 的 ZIP 要由作者补齐目录和清单后重新发布。

## 回归与性能

```sh
node --test tests/mods/{zip,bundle}.test.mjs tests/engine/{maps,scenarios}.test.mjs
node --test tests/engine/scenarios-ui.test.mjs tests/mods/{zip,corps}-ui.test.mjs
node tools/mods/bench_bundle.mjs
```

浏览器测试使用 Playwright，覆盖整包更新、跨包组合、共享玩法回退、旧数据保留、剧本读档、编辑器和中断战斗。

`bench_bundle.mjs` 使用十城样本，分别测量解析单个 ZIP 和从 20 个包中筛选共享组件的耗时。每项预热 30 次，再测 300 次，输出中位数和 P95。计时只包含内存中的解析和筛选，不含磁盘读取、脚本执行和界面绘制。
