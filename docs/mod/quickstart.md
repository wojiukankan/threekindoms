# 制作第一个模组

先按[从源码运行](../../README.md#从源码运行)准备好开发环境。保持开发服务器运行，另开一个终端，在仓库根目录执行下面的命令。示例用 `my-mod` 作为项目 ID。做自己的版本时，把命令和路径里的 `my-mod` 一起换成自己的 ID。

## 1. 创建一个每月多发一张命令书的玩法

```bash
node tools/mods/create_mod.mjs my-mod "每月多一张命令书"
```

工具会在 `mods/my-mod/` 生成一个按钮示例。把 `mods/my-mod/gameplay/my-mod/main.js` 的内容替换成下面这段代码。

```js
export function register(mod) {
  mod.modify('faction.bookCount', (books, { game, faction }) =>
    faction === game.player ? books + 1 : books
  )
}
```

游戏每月给各势力发命令书时，会把原本的数量传给这个函数。玩家多拿一张，电脑照旧。再把 `locales/strings.json` 里的玩法介绍和项目的 `README.md` 改成实际效果。

| 项目内的文件 | 改什么 |
| --- | --- |
| `bundle.json` | 整合包的 ID、名称、版本，以及包里有哪些玩法、地图和剧本。打包时只收录清单列出的组件。 |
| `README.md` | 写给玩家的安装和使用说明，游戏里点「整包说明」可以看到。 |
| `gameplay/my-mod/mod.json` | 玩法 ID、版本、入口文件、依赖和默认开关。 |
| `gameplay/my-mod/main.js` | 在 `register(mod)` 里注册按钮、事件和规则。可参考[关羽火攻示例](../../mods/examples/gameplay/skill-demo/main.js)。 |
| `gameplay/my-mod/locales/strings.json` | 修改按钮名、玩法介绍、提示语等中英文文字。 |

## 2. 检查并在游戏里试用

```bash
node tools/mods/check_mod.mjs my-mod
node tools/mods/check_mod.mjs --all --index
```

第一条检查清单、脚本语法和依赖。第二条检查全部项目，并把新项目登记进 [mods/index.json](../../mods/index.json)。

刷新本地游戏，在「模组管理」里只开启刚做的「每月多一张命令书」，保留默认基础规则，点「应用并重新加载」。用 189 年剧本选刘备，首月应有 **4 张命令书**。关闭这个玩法后再开同样的新局，应恢复为 3 张。

## 3. 给同一个包加剧本（可选）

如果只做玩法，可以直接打包。想沿用 30 城地图改开局，用下面的命令复制一份 189 年剧本。工具会把新剧本登记到同一个 `bundle.json`。

```bash
node tools/scenarios/create_scenario.mjs my-mod vanilla-189
```

在 `mods/my-mod/scenarios/my-mod/` 里编辑剧本。调动武将时，城里的驻军名单和武将自己的驻地要对得上。

| 文件 | 可以改的内容 |
| --- | --- |
| `locales/summary.json` | 剧本名和简介 |
| `scenario.json` | 开局年月、势力、地图和规则集 |
| `cities.json` | 城池归属、驻军和钱粮 |
| `officers.json` | 武将归属、驻地、兵力和登场时间 |

改好后检查剧本，再更新索引。

```bash
node tools/scenarios/check_scenario.mjs my-mod
node tools/mods/check_mod.mjs --all --index
```

刷新后在「模组管理」里开启新剧本，应用后到「新的征程」查看开局。想自己画地图或只加几座城，可以分别看[地图与剧本制作](map-scenario-tools.md)和[增量数据包示例](../../mods/examples/packs/sample-cities/readme.md)。

## 4. 打包给其他玩家

```bash
node tools/mods/bundle.mjs pack my-mod
node tools/mods/bundle.mjs check dist/mods/my-mod.zip
```

第一条生成 **`dist/mods/my-mod.zip`**，第二条用游戏的导入程序检查 ZIP，列出组件和外部依赖。示例里的 `外部地图 vanilla-30` 由游戏自带。用到其他作者的地图或玩法时，在说明里写清还要安装哪些包。

把生成的 ZIP 按[安装模组](../../README.md#安装模组)里的步骤导入，确认能用后就可以分享这个文件。发布更新时保留整合包和组件的 ID，调高对应的版本号。

已有项目可以直接打包。例如 `node tools/mods/bundle.mjs pack wojiukankan` 会生成包含中国战国和日本战国的玩法与剧本合集，`node tools/mods/bundle.mjs pack corps` 只打包军团自治。

更多示例见[玩法开发指南](development.md)、[钩子速查](hooks.md)、[武将特性](traits.md)、[规则集](rulesets.md)、[整合包格式](bundle.md)和[制作工具](author-tools.md)。
