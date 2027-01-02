# 三国 HD-2D · 霸王的大陆（MOD 版）

这是一款免费的回合制三国策略游戏，支持浏览器、Windows、macOS 和 Android。

**HD-2D 重制版的原作者是 [tianlin](https://github.com/tianlin)。** 感谢他开源 [Three Kingdoms HD-2D](https://github.com/tianlin/threekindoms)。重制版参照 1992 年 NAMCO 的 FC 游戏《三国志II 霸王的大陆》，用像素角色和 3D 地形重现了战略沙盘、白兵战和武将单挑。

「我就看看」从 tianlin 的 [v0.5.0](https://github.com/tianlin/threekindoms/tree/v0.5.0) Fork 了这个项目，在[本仓库的 `mod` 分支](https://github.com/wojiukankan/threekindoms/tree/mod)继续开发。我们加入了手动白兵、军团自治等玩法，增加了模组管理和 Android 打包支持。**八个扩展剧本均改编自 [CtxPilot 的《Late-Eastern-Han-Dynasty》](https://github.com/CtxPilot/Late-Eastern-Han-Dynasty)。**

[我们改了什么](#我们改了什么) · [剧本来源与改编](#剧本来源与改编) · [安装模组](#安装模组) · [制作模组](#制作模组) · [从源码运行](#从源码运行) · [开发与打包](#开发与打包) · [鸣谢](#开源项目与剧本鸣谢)

## 我们改了什么

我们把基础规则、地图、剧本和玩法拆开，让玩家可以自由搭配不同作者的模组。原版 30 城地图、189 年「群雄并起」和[基础规则](mods/vanilla/readme.md)随游戏加载。「武将不老」「三顾模式」「电脑好战」等[原版秘策](docs/mod/official.md)仍可选用。下面两组玩法和八个扩展剧本都已内置，默认关闭，可以[按需开启](#安装模组)。

### 我就看看 · 八项玩法

| 玩法 | 开启后怎么玩 |
| --- | --- |
| [手动白兵](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/manual-tactical/readme.md) | 进入白兵战后点「手动」。点黄格移动，点红色目标攻击，或选「待机」。随时可以切回「将令」或「自动」。 |
| [精锐兵种](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/elite-troops/readme.md) | 重步兵在前排挡伤害，弩兵可以原地连射两次，骑射兵可以射完再走。布阵时自动编入，也能在武将资料的「兵种编成」里逐队调整。 |
| [无双名将](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/peerless-officers/readme.md) | 26 位名将各有一项特性，敌我双方都能用。吕布的骑兵每回合能行动三次，郭嘉用计失手后能免费再试一次。点武将资料里的特性名查看详情。 |
| [武将封号](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/officer-titles/readme.md) | 打胜仗、赢单挑、招揽人才、治理城池都能挣封号。共八种，每种三级，一人可以同时获得多个封号。 |
| [成长强化](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/growth-stats/readme.md) | 武力较低的武将升级时能提高体力上限，读书成功还能增加人德。两项上限可在模组管理里调整。 |
| [内政经验](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/domestic-exp/readme.md) | 文官也能靠开发、防灾、招人和外交升级。行动有实际收获才给经验，电脑也适用。 |
| [军团自治](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/corps/readme.md) | 有两座城后，点「军团 → 新建军团」，把后方交给军团长。最多委任四个军团，各自领命令书，能管内政、运粮、调将和出征。 |
| [讨伐联盟](https://github.com/wojiukankan/threekindoms/blob/mod/mods/wojiukankan/gameplay/coalition/readme.md) | 一方占到全图三分之一的城时，若至少有两家电脑势力与它接壤且未与它结盟，这些邻国会结盟讨伐 36 个月。玩家和电脑都可能成为目标。 |

**试试把「无双名将」和「武将封号」一起打开。** 关羽靠「军神」把带兵上限从 1,000 提到 1,300，参战获胜 10 场拿到三级「常胜将军」后能带 1,600 人。多出来的兵要自己分给他。

### jicki · 君主列传

我们参考 [jicki 的设计](https://github.com/wojiukankan/threekindoms/blob/mod/docs/mod/jicki.md)，用本项目的模组接口重新实现了[三个独立玩法](https://github.com/wojiukankan/threekindoms/blob/mod/mods/jicki/README.md)。

- **城池总览**让你在一张表里比较各城的兵力、钱粮、太守和预估收入，点城名就能回到地图定位。
- **电脑择城优化**让电脑在出兵前比较守军、补给和侧翼威胁，选择进攻路线。
- **电脑战斗强化**让电脑优先对付残兵，利用兵种克制。可以单独关掉数值加成，保留选敌优化。

## 剧本来源与改编

**「CtxPilot · 八剧本合集」使用了 CtxPilot 开源的八套剧本数据。** 原项目为 [Late-Eastern-Han-Dynasty](https://github.com/CtxPilot/Late-Eastern-Han-Dynasty)，我们使用的是 [`8170b22` 版本的开局资料](https://github.com/CtxPilot/Late-Eastern-Han-Dynasty/tree/8170b22097bb4658960446d0909ca5b9a44cf284/server/src/data)。下表的原 ID 对应这份资料里的 `scenarios.json`。

- **取自 CtxPilot 的内容**包括开局年月、参战势力、城池归属、武将归属和驻地。我们用 `officers.json` 和 `cities.json` 核对人名、地名与编号。
- **我们做的改编**包括把据点合并到本作的 30 城地图上，调整驻军，重新设置兵力、钱粮、同盟、人才登场和继承顺序。比如「赤壁前夜」把西陵、夏口合为江夏，把襄阳、江陵合为荆州。
- 武将能力值、游戏脚本、美术和音频均未从该项目导入。每个剧本目录和发布包都附有 CtxPilot 的 [MIT 许可原文](tools/scenarios/sources/ctxpilot/LICENSE)。具体改动见[资料来源与编号对照](tools/scenarios/sources/README.md)。

| 剧本 | 原 ID | 开局看点 |
| --- | ---: | --- |
| [184 黄巾之乱](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/yellow-turbans-184/README.md) | 3 | 皇甫嵩两线用兵，张角兄弟南下，韩遂从西侧进攻。 |
| [190 关东义兵](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/coalition-190/README.md) | 2 | 曹操、袁绍和孙坚结盟一年，三路都能直攻董卓把守的洛阳。 |
| [194 群雄逐鹿](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/rivals-194/README.md) | 5 | 吕布和曹操隔路对峙，刘备在徐州辅佐陶谦。 |
| [200 官渡对峙](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/guandu-200/README.md) | 6 | 刘备、张飞投奔袁绍，关羽却在替曹操守许都。 |
| [208 赤壁前夜](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/chibi-208/README.md) | 7 | 刘备只剩江夏一城，与孙权的盟约还有一年。 |
| [219 汉中与襄樊](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/hanzhong-219/README.md) | 8 | 魏延守汉中，关羽与曹仁对峙，孙权有机会西进荆州。 |
| [234 五丈原对峙](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/wuzhang-234/README.md) | 9 | 诸葛亮和司马懿隔关相望，蜀吴结盟牵制魏军。 |
| [英雄集结](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/scenarios/heroes-gathering/README.md) | 1 | 不同年代的名将同场，分属曹操、刘备、孙权、吕布四家，关闭自然死亡。 |

## 安装模组

### 开启游戏自带的模组

「我就看看 · 八项玩法合集」「jicki · 君主列传」「CtxPilot · 八剧本合集」都可以直接开启，**不用下载 ZIP**。

1. 在标题画面点「模组管理」，从左侧选一个合集。
2. 打开想玩的单项，或用「整包开关」全部开启。点「说明」看用法，有参数的玩法可以在这里调整。
3. 点「应用并重新加载」。直接点「返回」会放弃本次修改。

比如想在赤壁用周瑜的「火神」，就分别打开「我就看看」里的「无双名将」和「CtxPilot」里的「208 赤壁前夜」。重载后点「新的征程」，选「208 赤壁前夜」和孙权，在周瑜的武将资料里点「火神」查看效果。

### 安装别人分享的 ZIP

1. 下载作者打包好的模组 ZIP，保留压缩包原样。网页版、桌面版和安卓版都能从游戏里导入。
2. 在标题画面点「模组管理 → 导入整合包 ZIP」，选择一个或多个文件。模组脚本能读写游戏数据，请只导入可信来源的包。
3. 在左侧找到刚导入的包，检查各项开关。如果提示缺少依赖，把对应的包也导入并开启。
4. 点「应用并重新加载」。根据模组内容，到下面对应的位置使用。

| 装了什么 | 重载后去哪里用 |
| --- | --- |
| 玩法 | 多数开启后直接生效。「军团自治」和「内政经验」还要在新局勾选同名秘策。「手动白兵」要进入白兵战后点「手动」。 |
| 剧本 | 点「新的征程」选择剧本。只有原版开局时会直接进入难度选择。 |
| 地图、规则集 | 由剧本指定。开启配套地图和规则集后，在「新的征程」选择使用它们的剧本。 |
| 增量数据包 | 在标题画面点「数据包」，选中对应的包，再用原版剧本开局。 |

### 更新、卸载和排查问题

- **更新**时直接导入新版 ZIP。只要整合包 ID 相同，新包就会替换整个旧包。
- **卸载**时在「模组管理」里找到已导入的包，点「卸载整合包」，再点「应用并重新加载」。内置模组可以直接关闭。
- **导入失败**时，先检查 `bundle.json` 是否在 ZIP 最外层，或打开一层文件夹就能看到。整个游戏仓库的源码 ZIP 和只含 `mod.json` 的旧包都不能直接导入。详见[整合包安装说明](docs/mod/zip.md)。

## 制作模组

先按[从源码运行](#从源码运行)准备好开发环境。保持开发服务器运行，另开一个终端，在仓库根目录执行下面的命令。示例用 `my-mod` 作为项目 ID。做自己的版本时，把命令和路径里的 `my-mod` 一起换成自己的 ID。

### 1. 创建一个每月多发一张命令书的玩法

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
| `gameplay/my-mod/main.js` | 在 `register(mod)` 里注册按钮、事件和规则。可参考[关羽火攻示例](mods/examples/gameplay/skill-demo/main.js)。 |
| `gameplay/my-mod/locales/strings.json` | 修改按钮名、玩法介绍、提示语等中英文文字。 |

### 2. 检查并在游戏里试用

```bash
node tools/mods/check_mod.mjs my-mod
node tools/mods/check_mod.mjs --all --index
```

第一条检查清单、脚本语法和依赖。第二条检查全部项目，并把新项目登记进 [mods/index.json](mods/index.json)。

刷新本地游戏，在「模组管理」里只开启刚做的「每月多一张命令书」，保留默认基础规则，点「应用并重新加载」。用 189 年剧本选刘备，首月应有 **4 张命令书**。关闭这个玩法后再开同样的新局，应恢复为 3 张。

### 3. 给同一个包加剧本（可选）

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

刷新后在「模组管理」里开启新剧本，应用后到「新的征程」查看开局。想自己画地图或只加几座城，可以分别看[地图与剧本制作](docs/mod/map-scenario-tools.md)和[增量数据包示例](mods/examples/packs/sample-cities/readme.md)。

### 4. 打包给其他玩家

```bash
node tools/mods/bundle.mjs pack my-mod
node tools/mods/bundle.mjs check dist/mods/my-mod.zip
```

第一条生成 **`dist/mods/my-mod.zip`**，第二条用游戏的导入程序检查 ZIP，列出组件和外部依赖。示例里的 `外部地图 vanilla-30` 由游戏自带。用到其他作者的地图或玩法时，在说明里写清还要安装哪些包。

把生成的 ZIP 按[安装模组](#安装模组)里的步骤导入，确认能用后就可以分享这个文件。发布更新时保留整合包和组件的 ID，调高对应的版本号。

已有项目可以直接打包。例如 `node tools/mods/bundle.mjs pack wojiukankan` 会生成八项玩法合集，`node tools/mods/bundle.mjs pack corps` 只打包军团自治。

更多示例见[玩法开发指南](docs/mod/development.md)、[钩子速查](docs/mod/hooks.md)、[武将特性](https://github.com/wojiukankan/threekindoms/blob/mod/docs/mod/traits.md)、[规则集](docs/mod/rulesets.md)、[整合包格式](docs/mod/bundle.md)和[制作工具](docs/mod/author-tools.md)。

## 从源码运行

准备好 Git、Node.js 22 或更高版本和 Python 3。先从 [tianlin 的 v0.5.0 发布页](https://github.com/tianlin/threekindoms/releases/tag/v0.5.0) 下载素材包 `threekindoms-assets-0.5.0.zip`。下面假设文件保存在 `~/Downloads/`。

```bash
git clone --branch mod https://github.com/wojiukankan/threekindoms.git
cd threekindoms
npm --prefix platforms/desktop install
python3 tools/assets/import_pack.py ~/Downloads/threekindoms-assets-0.5.0.zip
python3 tools/dev/serve.py 8677
```

打开 [http://localhost:8677/](http://localhost:8677/)。开发服务器会把首页转到静音模式，可以在「系统」里打开声音。调试时可用 [英文](http://localhost:8677/?lang=en)、[繁體中文](http://localhost:8677/?lang=hant) 或[预览剧本](http://localhost:8677/?scenarios)。

<details>
<summary>素材校验、可选地图和背景音乐</summary>

美术、模型、音效和图标单独发布。这个分支调整了目录结构，导入脚本会按 [ASSETS.sha256](ASSETS.sha256) 找到对应文件并放到新位置。可以在仓库根目录运行以下命令校验。

```bash
shasum -a 256 -c ASSETS.sha256 | grep -v ': OK$'
```

v0.5.0 素材包缺少 `assets/maps/sandtable/flat/terrain/` 下的四张无城底图。只缺这四张时，原版地图和八个额外剧本都能玩。测试十城平面地图时，在仓库根目录解压 `map-terrain.zip`，或按[地图制作说明](docs/mod/maps.md)本地渲染。

背景音乐另放在[上游发布页](https://github.com/tianlin/threekindoms/releases)的 `threekindoms-bgm-remix-<版本>.zip` 中。没有音乐包也能运行，战略、战争和白兵战会使用简易合成音乐。已有 0.3.6 音乐包时，可以这样导入。

```bash
mkdir -p assets/audio/remix
unzip -jo ~/Downloads/threekindoms-bgm-remix-0.3.6.zip 'hd2d-mvp/assets/audio/remix/*' -d assets/audio/remix
(cd assets/audio/remix && shasum -a 256 -c SHA256SUMS | grep -v ': OK$')
```

</details>

## 开发与打包

<details>
<summary>项目目录、语言文件和测试</summary>

| 目录 | 内容 |
| --- | --- |
| [engine/](engine/) | [游戏入口](engine/app.js)、存读档、模组管理、渲染、界面、输入和声音 |
| [database/](database/) | 公共武将、装备、兵种、白兵战模板和规则表 |
| [mods/](mods/) | 基础游戏、各组玩法、地图、剧本和[开发示例](mods/examples/README.md) |
| [assets/](assets/) | 美术、模型、音频和[资源清单](assets/manifest.json) |
| [tools/](tools/) | 开发服务器、[存档编辑器](tools/editor/save-editor.html)、[演出预览](tools/preview/vignettes.html)、模拟与校验工具 |
| [tests/](tests/) | 按功能划分的测试和公共辅助代码 |
| [platforms/](platforms/) | Electron 桌面版和 Android 工程 |

数据和规则使用 `cao_cao`、`luo_yang` 这样的标识，显示文字放在各模块的 `locales/` 下。基础文字以 `zh-Hans` 为准，配套提供英文，繁体由简体转换。修改源表后重新生成 [engine/i18n/locales/](engine/i18n/locales/) 下的语言文件。独立模组的[简繁转换表](docs/mod/bundle.md#简繁转换)在打包时生成。

```bash
node tools/i18n/i18n_build.mjs
node tools/i18n/i18n_build.mjs --check
node tools/i18n/i18n_lint.mjs
```

单独检查鸣谢可运行第一条命令。完整测试还需要齐全的素材、Google Chrome 和 Playwright（`npm install -g playwright`）。如果 Node.js 找不到全局安装的 Playwright，可将 `NODE_PATH` 设为 `npm root -g` 的输出路径。

```bash
node --test tests/tools/doccheck.test.mjs
node --test --test-concurrency=1 'tests/**/*.test.mjs'
```

</details>

<details>
<summary>打包 Windows 和 macOS 桌面版</summary>

完成源码运行的准备工作后，再安装 `cwebp`（macOS 可用 `brew install webp`）。按目标平台选择一条命令，产物在 `platforms/desktop/release/`。

```bash
npm --prefix platforms/desktop run dist:win    # Windows x64 ZIP
npm --prefix platforms/desktop run dist:mac    # macOS arm64 和 x64 DMG
npm --prefix platforms/desktop run dist:dir    # macOS .app 目录
```

发布包默认排除 `mods/examples/`。在 Electron 中调试示例时，先生成包含示例的游戏文件，再启动桌面版。

```bash
npm --prefix platforms/desktop run build-app -- --debug
npm --prefix platforms/desktop start
```

</details>

<details>
<summary>打包 Android APK</summary>

安卓端和桌面端共用游戏代码、模组和资源打包脚本。先装好桌面端依赖并导入素材，再准备 JDK 17、Gradle、Android SDK 35、Build Tools 35、`cwebp`、`ffmpeg` 和支持 Brotli 的 `pyftsubset`。设置 `JAVA_HOME` 和 `ANDROID_SDK_ROOT`。如果 `pyftsubset` 不在 PATH 中，可用 `PYFTSUBSET` 指定路径。

```bash
gradle -p platforms/android assembleDebug
gradle -p platforms/android assembleRelease
```

APK 输出到 `platforms/android/app/build/outputs/apk/`。Debug 包保留示例，Release 包排除示例。发布签名从 `APK_KEYSTORE`（绝对路径）、`APK_STORE_PASSWORD`、`APK_KEY_ALIAS`、`APK_KEY_PASSWORD` 读取。覆盖安装时沿用原签名和包名，通过 `APK_VERSION_CODE` 指定新版本号。

可用 `APK_ORIGINAL_ASSETS` 指向已适配手机的本地素材目录（绝对路径）。`characters/classic/` 下放 `pack.json` 和带索引的 `portraits/`、`faces/`、`halfbody/`，`audio/original/` 下放与素材清单同名的本地音频。使用这套素材打包后，首次启动默认用旧版立绘，覆盖安装保留已有选择。

</details>

## 许可与素材来源

本项目是非官方、非商业的同人重制，与 Bandai Namco 无关。仓库不包含 FC 原版 ROM 或原版游戏素材，运行时也不需要它们。重制版立绘等美术由 AI 生成，经人工筛选和修改。

- 源代码采用 [MIT 许可](LICENSE)，保留原作者 `Copyright (c) 2026 tianlin` 声明。
- `assets/` 下的美术、3D 模型与生成音频采用 [CC BY-NC 4.0 许可](LICENSE-ART)，使用时须署名，不可商用。
- 第三方组件及其许可见 [NOTICE](NOTICE)。代码注释里的 `research/`、`analysis/` 指向原作者未公开的研究资料。

## 开源项目与剧本鸣谢

- 感谢 [jicki/threekindoms](https://github.com/jicki/threekindoms/tree/b875b18186eee56d106a831fa0baa1f6d9deae9d) 分享「君主列传」的玩法设计。该项目基于 tianlin 的原作，参考版本 [b875b18](https://github.com/jicki/threekindoms/commit/b875b18186eee56d106a831fa0baa1f6d9deae9d) 的提交署名为 zhihuanzhu。[jicki · 君主列传](https://github.com/wojiukankan/threekindoms/blob/mod/mods/jicki/README.md)收录电脑战斗强化、城池总览和电脑择城优化。详见[设计参考与许可说明](https://github.com/wojiukankan/threekindoms/blob/mod/docs/mod/jicki.md)。

- CtxPilot · [Late-Eastern-Han-Dynasty](https://github.com/CtxPilot/Late-Eastern-Han-Dynasty/tree/8170b22097bb4658960446d0909ca5b9a44cf284/server/src/data)，提交 `8170b22097bb4658960446d0909ca5b9a44cf284`，[MIT 许可](tools/scenarios/sources/ctxpilot/LICENSE)。本项目的[八剧本合集](https://github.com/wojiukankan/threekindoms/blob/mod/mods/ctxpilot/README.md)参考了 scenarios.json 中第 1～3、5～9 号开局及 officers.json 与 cities.json 的人名和地名编号。按本项目 30 城地图重新安排驻军、兵力、经济、搜索与继承，未使用该项目的美术或音乐。见[来源和对照说明](tools/scenarios/sources/README.md)。

## 特别鸣谢

感谢以下玩家为游戏提供反馈和建议。游戏片尾也使用这份名单。

<details>
<summary>展开鸣谢名单</summary>

<!-- credits:start -->
```text
bili36324759284@bilibili
X八零零@bilibili
鼻里脾里@bilibili
angelgomes@bilibili
bili_72087593377@bilibili
吴帅无帥@bilibili
兲下人@bilibili
伊鲁卡多@bilibili
逍遥仍在@bilibili
短发乾隆8@bilibili
起点七星龙王兼书法家@bilibili
小非菜@bilibili
猎天使的恶魔@bilibili
allantu@bilibili
风火大力神@bilibili
刀刀丶君@bilibili
冷如楓@bilibili
andyfigo@bilibili
kkk_t@bilibili
lgsking@bilibili
无双小灰灰@bilibili
郊游薯条@bilibili
兔小宝_1030@bilibili
Summer的夏日茶@bilibili
cice@小红书
momo@小红书
CR7@小红书
知行合一@小红书
远山@小红书
那小嘴@小红书
ByronTse@小红书
Hallo_Deutsch@小红书
白猫@小红书
水星记丶@小红书
沙漠之喵@小红书
Deepsheep@小红书
尘光里的三金@小红书
德华小酸奶@小红书
霸王大陆爱好者@devblog
Owen@devblog
希洛-唯@devblog
已试玩中@devblog
熊猫压水花@devblog
FYXR@devblog
Hans@devblog
反三国@devblog
书悦学英语@小红书
晚风和远方丶@bilibili
张幻灵@bilibili
张沐镕@bilibili
熊猫@devblog
PepperLoveSalt@devblog
kevin@devblog
仔仔周@devblog
angelgomes@devblog
Chen丶YZzzz@bilibili
金小新@小红书
虚名如浮云@小红书
雪里红大黄鱼@小红书
猫污染@devblog
smdqj@devblog
暴力倾向@devblog
jason at depot heights@小红书
路人_张三@bilibili
向天开跑@bilibili
RK@devblog
我和我追逐的梦27@bilibili
初窥不知人间苦@小红书
不留遗憾丶頑張れ@bilibili
terry@devblog
WeaselHuang@bilibili
我还在线@bilibili
冷如枫@devblog
Single Sakura@devblog
划过星空@devblog
Angurvadel@bilibili
思念漂泊凛冬@bilibili
会吹管的松鼠@bilibili
冷如枫@bilibili
宙斯之刃@bilibili
MrYue66@bilibili
佛砸米兰@qq
素月墨羽小尘尘@bilibili
西风@devblog
Wrz0903@bilibili
好心的王er狗@bilibili
o0無名0o@bilibili
变玩boy-DR天意@bilibili
羽之@devblog
阿拉神丁@qq
羊羊羊@devblog
伊夏ISYA@devblog
幸福安康@devblog
黑色风车@devblog
Vibe Game Make@devblog
123@devblog
fanxibaby@devblog
大佬会不会看到@devblog
天使之翼723@devblog
试着提交留言@devblog
冰@devblog
一光年的距离@devblog
kofwinner@devblog
捕风的喵@devblog
我嘞果豆@bilibili
霸王之王@devblog
远逝的夏日@devblog
golovo@GitHub
真真@devblog
大宝剑@devblog
82游戏电影圈的TONY老师@devblog
bili_20035525053@bilibili
杀猪的猪@devblog
欧克图@bilibili
Kim-JUBA@devblog
路边@devblog
冬火@devblog
五饼@devblog
poacherg@bilibili
ra1995@bilibili
暮成雪@devblog
CarlCarlXie@bilibili
含辛@devblog
万鹏程@devblog
梦回小霸王@devblog
bili_93713272032@bilibili
```
<!-- credits:end -->

</details>
