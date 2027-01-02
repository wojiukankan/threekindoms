# 制作包含地图和剧本的 MOD

在仓库根目录执行以下命令。地图和剧本使用同一个项目名时，两个创建工具会在同一份 `bundle.json` 中分别登记组件，保留已有的玩法、名称和其他元数据。

```sh
node tools/maps/map.mjs create my-world sample-10
node tools/scenarios/create_scenario.mjs my-world sample-10
```

生成的目录如下。

```text
mods/my-world/
├── bundle.json
├── maps/my-world/map.json
└── scenarios/my-world/scenario.json
```

新剧本继承模板的地图绑定。打开 `mods/my-world/scenarios/my-world/scenario.json`，把 `map` 改为 `"my-world"`，按需要修改驻军、君主、登场和事件配置。只准备发布剧本时，可跳过地图创建并保留原有绑定。地图与剧本的城市编号、道路与驻军需相互对应。

地图清单里的 `maps/my-world/cities.json` 是组件引用。复制模板时，地图制作工具会将城市、道路等可修改的数据复制到新项目。战场、布阵和美术沿用模板的共享路径。剧本制作工具会把 `shared` 引用的武将、事件和策略展开到新剧本目录。

## 检查与内置

```sh
node tools/maps/map.mjs check my-world
node tools/scenarios/check_scenario.mjs my-world
node tools/mods/check_mod.mjs --all --index
```

前两条命令可以检查刚创建的同名项目。最后一条更新内置索引。游戏重载后可在「新的征程」选择剧本。手工调整 MOD 目录或组件 ID 后，先更新索引再做全量检查。

## 发布

```sh
node tools/mods/bundle.mjs pack mods/my-world
node tools/mods/bundle.mjs check dist/mods/my-world.zip
```

需要单独发布一个组件时，可以用以下命令。默认分别输出到 `dist/mods/map-my-world.zip` 和 `dist/mods/scenario-my-world.zip`。

```sh
node tools/maps/map.mjs pack my-world
node tools/scenarios/build_scenario_zip.mjs my-world
```

同一张地图可以由多个剧本共用。制作多个开局时，可以在同一项目的 `scenarios/` 下放入多个剧本目录，再把它们的 ID 加进 `bundle.json` 的 `scenarios` 列表。

参见[地图说明](maps.md)、[剧本说明](scenarios.md)和[整合包格式](bundle.md)。

## 多剧本联调实例

[七雄争霸](../../mods/wojiukankan-zhanguo/README.md)在一张地图上提供六个开局。发布前可复查各国开局、正反两向的布阵和退路、存档命名、合纵盟期，以及手机读档后的军制和人物说明。

```sh
node tools/mods/bundle.mjs pack wojiukankan-zhanguo
node tools/mods/bundle.mjs check dist/mods/wojiukankan-zhanguo.zip
node --test tests/rules/bce.test.mjs tests/mods/zhanguo-*.test.mjs
node tools/simulation/check_opening.mjs --bundle dist/mods/wojiukankan-zhanguo.zip --months 120 --seeds 3
```

最后一条只验证地图和剧本数据，不运行 ZIP 中的玩法脚本。评估带军制和特性的战斗时，还要在本地测试里注册可信的玩法模块。[合纵连横测试](../../tests/mods/zhanguo-leagues.test.mjs)用相同开局对照原版、电脑好战和讨伐联盟。前线僵持时，先看出发城能调走几将、目标城有几将，再看物资和盟约。给每座城都多发钱粮不能解决缺将问题。

修改 `balance.attackDelay` 时，记得在剧本语言表中写明 `setup.level_1_note`，这样选难度时能看到实际延迟，避免沿用原版的公元 190 年。
