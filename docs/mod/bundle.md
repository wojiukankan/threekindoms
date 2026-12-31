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
  "mods": ["traits", "marriage", "technology"]
}
```

| 可选列表 | 对应清单 | 用途 |
| --- | --- | --- |
| scenarios | scenarios/184/scenario.json | 开局和地图绑定 |
| maps | maps/china-100/map.json | 地图数据 |
| mods | mods/traits/mod.json | 可开关的玩法脚本 |
| packs | packs/sample-cities/pack.json | 标题画面选择的增量数据包 |

整合包和各组件都有独立的 id 和 version。ID 用字母或数字开头，最多 64 位，可含短横线和下划线。组件目录名和清单中的 id 一致。资源路径仍相对组件自己的清单。仅打包一个玩法时只需填写 id、version 和 mods 列表。

## 打包和检查

在仓库根目录运行以下命令，用[十城示例清单](examples/ten-cities/bundle.json)生成[可导入的 ZIP](examples/ten-cities/ten-cities.zip)。

```sh
node tools/mods/bundle.mjs pack docs/mod/examples/ten-cities/bundle.json docs/mod/examples/ten-cities/ten-cities.zip .
node tools/mods/bundle.mjs check docs/mod/examples/ten-cities/ten-cities.zip
```

最后一个参数是组件所在的根目录，省略时使用清单所在目录。只打包列出的组件目录，包括其子目录中的非隐藏文件。发布前移走无关文件。解压后总上限 128 MiB。检查工具复用游戏解析器，核对清单、目录 ID、脚本入口，列出包外依赖，不执行脚本。玩法逻辑和地图数据还需按[开发指南](development.md)分别测试。

## 组合、更新与卸载

- 一个剧本使用它指定的地图。地图可以来自另一个已装包。剧本的 dependencies 及其依赖在该局临时启用，recommended 只提供建议。其他玩法在模组管理里跨包混搭，沿用全局排序和依赖规则。
- 整合包 ID 决定更新对象。重新导入同 ID 包会替换整个包，删去新版不再提供的组件。保留仍在使用的玩法开关和设置。点应用前可以返回放弃。
- 组件按类型和 ID 共享，同名地图、剧本、玩法互不覆盖。同类型同 ID 只加载一份，按组件版本字符串自然排序取较高版本（1.10 高于 1.9），相同时取 ID 字典序靠前的包。箭头指向实际提供组件的包。共享玩法开关对所有包生效。独立改版请换组件 ID。
- 卸载后重新从剩余包选取组件，最后一份移除后恢复同 ID 内置项。卸载不删除存档。已有 ZIP 和设置留在原位置，管理器只读 bundle. 前缀的安装记录。旧 ZIP 要由作者补齐目录和清单后重新发布。

## 回归与性能

```sh
node --test tests/mods/{zip,bundle}.test.mjs tests/engine/{maps,scenarios}.test.mjs
node --test tests/engine/scenarios-ui.test.mjs tests/mods/{zip,corps}-ui.test.mjs
node tools/mods/bench_bundle.mjs
```

浏览器测试使用 Playwright，覆盖整包更新、跨包组合、共享玩法回退、旧数据保留、剧本读档、编辑器和中断战斗。性能脚本用十城示例预热 30 次，再测 300 次。一次本地测试（macOS arm64，Node 26.12.1）的结果如下。

| 操作 | 中位数 | P95 |
| --- | ---: | ---: |
| 解析一个 26,522 字节的整合包 | 0.432 ms | 0.869 ms |
| 从 20 个包中选出 4 个共享组件 | 0.104 ms | 0.230 ms |

这些数字仅覆盖内存中的解析和筛选，不含磁盘读取、脚本执行、界面绘制和安卓设备耗时。整合包在启动或管理时处理，游戏回合仍走原有组件和钩子。
