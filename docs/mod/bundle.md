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

每个项目只有一份源码，放在 `mods/<目录名>/` 下。内置项目按 [mods/index.json](../../mods/index.json) 中的目录顺序发现。每个目录的 `bundle.json` 提供项目 ID 和各组件列表。项目 ID 用于安装和更新，玩法 ID 决定设置、依赖和存档键。例如[四项玩法合集](../../mods/gameplay/bundle.json)的项目 ID 是 gameplay，军团自治的玩法 ID 仍为 corps。整包安装、更新与卸载，成长强化、手动白兵、内政经验、军团自治的开关和设置各自保存。

[示例合集](../../mods/examples/bundle.json)演示混合内容的目录结构。关羽火攻在 gameplay 下，十城试局和江南扩城各有一份地图和一份剧本。这两个剧本通过 map 字段绑定地图。「五城决胜」复用十城地图，选用速战规则集。加城样例在 packs 下，单独从标题画面选择。运行 `pack examples` 发布全部示例，运行 `pack sample-10` 只发布十城地图和同名剧本。

[原版项目](../../mods/vanilla/bundle.json)内 `rulesets/vanilla/` 由引擎同步导入，七个秘策在 gameplay 下。这个项目依赖引擎模块，不作为可选 ZIP 发布。普通玩法用相对路径引用组件自己的文件。地图清单中的 maps/<id>/… 属于逻辑路径，目录变更无需修改地图引用和存档。

```sh
node tools/mods/bundle.mjs pack gameplay
node tools/mods/bundle.mjs pack examples
node tools/mods/bundle.mjs combine sample-10 gameplay --id ten-cities --name 十城试局
node tools/mods/bundle.mjs check dist/mods/ten-cities.zip
```

打包工具仅复制清单列出的组件目录，按需加入资源。默认输出到 dist/mods，生成的 ZIP 不提交。解压后总上限 128 MiB。检查工具复用游戏解析器，不执行脚本。见[命令说明](author-tools.md)与[地图和剧本制作](map-scenario-tools.md)。

已发布的 B 系列 Bundle 仍支持 `mods` 列表和 `mods/<id>/mod.json`。新玩法统一使用 `gameplay`。同一清单中同一玩法只登记一次，优先使用 gameplay。更早的不带 bundle.json 的 ZIP 不读取，已存在的本地数据不清理。

## 组合、更新与卸载

- 每个玩法在自己的 mod.json 里[声明存档要求](development.md#10-存档和升级)。存档按组件 ID 查找必需玩法，合并或拆分 ZIP 时请保留原组件 ID。
- 一个剧本使用它指定的地图。地图可以来自另一个已装包。剧本的 dependencies 及其依赖在该局临时启用，recommended 只提供建议。其他玩法在模组管理里跨包混搭，沿用全局排序和依赖规则。
- 整合包 ID 决定更新对象。重新导入同 ID 包会替换整个包，删去新版不再提供的组件。保留仍在使用的玩法开关和设置。点应用前可以返回放弃。
- 组件按类型和 ID 共享，同名地图、剧本、玩法互不覆盖。同类型同 ID 只加载一份，按组件版本字符串自然排序取较高版本（1.10 高于 1.9），相同时取 ID 字典序靠前的包。箭头指向实际提供组件的包。共享玩法开关对所有包生效。独立改版请换组件 ID。
- 卸载后重新从剩余包选取组件，最后一份移除后恢复同 ID 内置项。卸载不删除存档。已有 ZIP 和设置留在原位置，管理器只读 bundle. 前缀的安装记录。没有 bundle.json 的 ZIP 要由作者补齐目录和清单后重新发布。

## 回归与性能

```sh
node --test tests/mods/{zip,bundle}.test.mjs tests/engine/{maps,scenarios}.test.mjs
node --test tests/engine/scenarios-ui.test.mjs tests/mods/{zip,corps}-ui.test.mjs
node tools/mods/bench_bundle.mjs
```

浏览器测试使用 Playwright，覆盖整包更新、跨包组合、共享玩法回退、旧数据保留、剧本读档、编辑器和中断战斗。性能脚本用 tests/fixtures 下的 B 系列十城样本预热 30 次，再测 300 次。一次本地测试（macOS arm64，Node 26.12.1）的结果如下。

| 操作 | 中位数 | P95 |
| --- | ---: | ---: |
| 解析一个 26,522 字节的整合包 | 0.432 ms | 0.869 ms |
| 从 20 个包中选出 4 个共享组件 | 0.104 ms | 0.230 ms |

这些数字仅覆盖内存中的解析和筛选，不含磁盘读取、脚本执行、界面绘制和安卓设备耗时。整合包在启动或管理时处理，游戏回合仍走原有组件和钩子。
