# MOD 制作工具

在仓库根目录运行下列命令。每个项目放在 `mods/<目录名>/`。项目的 `bundle.json` 列出组件，发布用的 `id` 可以与目录名不同。改目录不需要改发布 ID、组件 ID 或存档字段。

## 创建玩法并在本地测试

```sh
node tools/mods/create_mod.mjs my-mod "我的玩法"
node tools/mods/check_mod.mjs my-mod
node tools/mods/check_mod.mjs --all --index
```

第一条命令生成项目说明、整合包清单和 `gameplay/my-mod/`，内含 `mod.json`、入口脚本与语言表。已有同名地图或剧本项目时再创建玩法，原有清单字段和组件都会保留。检查命令会检查清单、脚本语法、引用、依赖、设置和文字，不执行作者脚本。

`--all` 扫描源目录中的项目。加 `--index` 才会写入 `mods/index.json`，保留已有项目次序，新项目按目录名排序追加。刷新游戏，在「模组管理」勾选玩法并应用。示例按钮会记录本局点击次数。

## 检查其他组件

```sh
node tools/mods/check_pack.mjs mods/examples/packs/sample-cities
node tools/mods/check_pack.mjs --all
node tools/maps/map.mjs check --all
node tools/scenarios/check_scenario.mjs --all
```

数据包检查也可以直接传入 `mods/<目录名>/packs/<数据包 ID>`。格式 1 的数据包可用 `node tools/mods/pack_upgrade.mjs mods/<目录名>/packs/<数据包 ID>` 原地改为格式 2。地图与剧本制作见[地图指南](maps.md)和[剧本指南](scenarios.md)。

## 发布单包和合集

`pack` 和 `combine` 自动生成简繁转换表。想在源码中预览或调整专名时，运行 `node tools/mods/bundle.mjs hant my-mod`。详见[简繁转换](bundle.md#简繁转换)。

```sh
node tools/mods/bundle.mjs pack my-mod
node tools/mods/bundle.mjs pack wojiukankan
node tools/mods/bundle.mjs pack examples
node tools/mods/bundle.mjs combine sample-10 wojiukankan --id ten-cities --name "十城试局" --version 1.0.0
node tools/mods/bundle.mjs check dist/mods/ten-cities.zip
```

- `pack` 接受项目名、目录或清单路径。运行 `pack wojiukankan` 生成包含十二个玩法、两张地图和十一个剧本的 `dist/mods/wojiukankan.zip`。
- 项目目录改名后也可按整合包 ID 打包。`wojiukankan` 和 `ctxpilot` 的原 ID 分别为 `gameplay` 和 `ctxpilot-scenarios`。两种名称打出的 ZIP 文件名不同，清单中的 ID 相同，安装时会更新同一个整合包。
- `pack` 和 `combine` 也保留原来的组件名用法。比如 `pack corps` 只打包「我就看看 · 军团自治」，生成 `dist/mods/corps.zip`。同名时优先使用项目。
- `pack examples` 包含「五城决胜」和[速战规则集](rulesets.md)，一次发布[所有示例](../../mods/examples/README.md)。只需要十城地图和剧本时用 `pack sample-10`。上面的 `combine sample-10 wojiukankan` 将十城和「我就看看」整包合并，不带其他示例。
- `combine` 可以同时选择多个项目。组件重复时沿用游戏的版本选择规则。默认版本是 1.0.0，未指定 `--id` 时优先取合法的输出文件名（去掉 .zip），否则使用 gameplay。默认路径是 `dist/mods/<合集 ID>.zip`。更新已发布的合集时沿用原来的 ID。
- 只打包组件目录里的非隐藏文件。发布前检查是否夹带无关文件。依赖的其他项目需要显式列入合集，或由玩家另外安装。`check` 复用游戏解析器，列出组件及包外依赖。
- 原版项目 vanilla 含引擎同步引用的基础规则和秘策，随游戏发布。第三方可独立发布玩法、地图、剧本与数据包。生成的 ZIP 不参加源码索引，按需重新打包即可。

把生成的 ZIP 放进「模组管理 → 导入整合包 ZIP」进行验证。有关跨包组合、更新和卸载，见[整合包规范](bundle.md)。
