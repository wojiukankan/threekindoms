# Three Kingdoms HD-2D（三国 HD-2D）

一款回合制三国战略游戏的 HD-2D 重制：像素角色立在 3D 地形上，加上实时光影、景深与后期。玩法规则和数值参照 1992 年 FC 游戏《三國志II 覇王の大陸》。游戏用浏览器运行（three.js），也能打包成 Electron 桌面版。

> 本项目是非官方、非商业的同人重制，与 Bandai Namco 无关。仓库里没有原版 ROM 或任何原版素材，运行也不需要它们。立绘等美术由 AI 生成，经人工筛选与修改。

## 项目结构

```
./
  index.html          游戏入口
  database/           武将、装备、兵种、白兵战模板和公共规则表
  engine/
    app.js            游戏入口与流程调度
    core/             数据加载、状态查询、存读档和规则调用接口
    mod/              模组加载、规则注册、状态管理和模组界面
    renderer/         地图、白兵、单挑、特效和环境渲染
    ui/               通用组件、面板、布局和样式
    audio/            音频播放
    input/            操作说明、手柄和记录快捷键
    assets/           素材加载、立绘包和解压
    i18n/             显示文字、语言选择、繁体转换和生成的语言表
  mods/               内置 MOD 项目，见 mods/README.md
    vanilla/          原版基础规则、七项秘策、30 城地图与 189 年开局
    wojiukankan/      我就看看 · 八项玩法合集，各自开关
    jicki/            jicki · 君主列传，三个可选玩法
    examples/         关羽火攻、速战规则、两张地图、三个剧本和加城样例
    ctxpilot/         CtxPilot · 八剧本合集（英雄集结和七个历史开局）
  dist/mods/          本地生成的发布 ZIP
  assets/             美术、3D 模型与音效（素材包，见下文）；manifest.json 列出可选资源
    characters/       立绘、表情与旧版画风
    maps/             沙盘与战场地图
    battle/           单挑场景和白兵战素材
    sprites/          武将与部队动画
    scenes/           背景、命令演出与结局
    ui/               标题、图标、按键
    audio/            音效和本地音乐
  tests/              测试（*.test.mjs），公共辅助函数在 shared/
  tools/              开发服务器、无头浏览器、截图与检查、模拟，以及美术切图与烘焙脚本
    editor/           存档编辑器 save-editor.html
    preview/          命令演出预览页 vignettes.html 和截图工具
    legacy/           旧工具使用的合并导出 game-data.json
  platforms/android/  Android 打包工程
  platforms/desktop/  Electron 桌面端与打包脚本
```

[原版基础规则](docs/mod/vanilla.md)随游戏加载，[原版秘策](docs/mod/official.md)按模组设置叠加。游戏和存档编辑器直接读取公共资料和原版剧本，再合并所选数据包。各文件的分工和旧格式导出方法见[数据库与剧本](docs/mod/scenarios.md)。

## MOD 使用与制作

- 游玩和管理模组请看[现有玩法与剧本](mods/README.md)和[安装整合包、恢复存档](docs/mod/zip.md)。
- 制作剧本或地图请看[地图与剧本制作](docs/mod/map-scenario-tools.md)。发布时按[整合包格式](docs/mod/bundle.md)组织文件，用[制作工具](docs/mod/author-tools.md)检查和打包。
- 扩展玩法可从[第一个 MOD](docs/mod/development.md)入手，按需查阅[钩子速查表](docs/mod/hooks.md)、[武将技能与计策](docs/mod/skills.md)、[基础规则集](docs/mod/rulesets.md)和[引擎接口](docs/mod/engine.md)。

## 获取代码与素材

仓库的 git 里只有代码和数据。美术、3D 模型、音效和图标只放在 [Releases](https://github.com/tianlin/threekindoms/releases) 的素材包 `threekindoms-assets-<版本>.zip` 里。

```bash
git clone https://github.com/tianlin/threekindoms.git
cd threekindoms
# 从 Releases 下载素材包，按本分支的目录结构导入
python3 tools/assets/import_pack.py ~/Downloads/threekindoms-assets-0.5.0.zip
shasum -a 256 -c ASSETS.sha256 | grep -v ': OK$'    # 没有输出就说明素材齐全
```

旧版素材包没有独立地图使用的四季无城底图。测试 10 城平面地图时，在项目根目录解压 `map-terrain.zip`，也可以按[地图制作说明](docs/mod/maps.md)本地渲染。原版和原有加城包不需要这四个文件。

素材文件已经写进 `.gitignore`，解压后不会出现在 `git status` 里。根目录的 `ASSETS.sha256` 列出了每个素材文件和它的哈希：
- 导入工具按原版素材包中的校验值寻找文件，按本分支的 `ASSETS.sha256` 放到对应位置。
- 缺少素材时，开发服务器、`tests/tools/lfs-pointer.test.mjs` 和桌面版打包都会提示你先解压素材包。

### 背景音乐（单独下载）

背景音乐不在素材包里，单独放在 Releases 的 `threekindoms-bgm-remix-<版本>.zip`，解压位置同样是仓库根目录。音乐包只在曲目有变化时才发新版，用 Releases 里最新的那个即可：

```bash
mkdir -p assets/audio/remix
unzip -jo ~/Downloads/threekindoms-bgm-remix-0.3.6.zip 'hd2d-mvp/assets/audio/remix/*' -d assets/audio/remix
(cd assets/audio/remix && shasum -a 256 -c SHA256SUMS | grep -v ': OK$')    # 没有输出就说明齐全
```

文件会放到 `assets/audio/remix/`，这个目录也在 `.gitignore` 里。游戏启动时会自动找到并播放这些文件，不用改任何设置；桌面版打包也会把它们带上。

## 运行

需要 Node.js 22 以上和 Python 3。

```bash
npm --prefix platforms/desktop install     # 首次：安装 three.js、字体和 Electron
python3 tools/dev/serve.py 8677      # 启动开发服务器
```

然后用浏览器打开 http://localhost:8677/ 。在网址后面加 `?mute` 可以静音。

背景音乐来自上面的 Remix 音乐包。没解压音乐包时，只有战略、战争、白兵三处有代码实时合成的简易替代音乐，其他场景是静音的。音效使用素材包里的文件。

## 测试

浏览器测试用 Playwright 驱动本机 Chrome 的无头模式，需要先装 Playwright（`npm i -g playwright`）和 Google Chrome。

```bash
node --test tests/tools/artcoverage.test.mjs                  # 单个测试文件
node --test --test-concurrency=1 'tests/**/*.test.mjs'     # 全部测试（较慢，war.test 约 10 分钟）
```

## 语言与本地化（Languages / i18n）

游戏有简体、繁體、English 三种文字，在「☰ 系统 → 文字」里选；网址加 `?lang=en`（或 `?lang=hant`）直接用那种文字打开，方便测试和截图。

- **数据只写符号。** `database/`、各 MOD 的剧本数据 和数据包里没有中文：武将、城、势力、装备都用 `key` 指称（`cao_cao`、`luo_yang`），枚举也写成英文（兵种 `plain` / `mountain` / `water`，村落 `rice_shop` / `weapon_shop` / `hospital`，地形、治所、河流同样）。代码显示名字一律经过 `engine/i18n/i18n.js` 的 `nameOf(命名空间, key)` 或 `engine/core/game/game.js` 的 `name(id)`、`cityName(cid)` 等，不从数据里读名字。
- 通用文字在 `engine/i18n/`，武将与城市名在 `database/`，势力名在 `mods/vanilla/scenarios/vanilla-189/`。原版玩法、各项秘策、桌面端、编辑器和预览页各自维护语言文件。
- **显示文字在 `<模块>/locales/<语言>/<命名空间>.json`**，每个文件是扁平的 `{ "命名空间.符号": "文字" }`：数据的名字（`officer.cao_cao`、`city.luo_yang`、`geo.mount_fuji`……）和界面文字（`t('命名空间.消息', { 占位符 })`，`{name}` 由调用处填入）都在这里。`zh-Hans` 是参照，每一条都要有英文；`ja` 目前只有原版的日文武将名，搜索时也能用。繁體模式在显示时转换简体文字。引擎、公共资料和原版共用 `engine/i18n/zhtable.js`，由 `node tools/i18n/zh_hant_table.mjs` 生成。独立 MOD 的[简繁转换表](docs/mod/bundle.md#简繁转换)随 ZIP 自动生成，新增人名、地名和玩法文案无需修改引擎。
- **改了基础语言表之后跑** `node tools/i18n/i18n_build.mjs`，把各语言打包成 `engine/i18n/locales/<语言>.js`（生成的文件，不要手改）；`--check` 检查打包是否最新、每条是否在自己的命名空间里、英文是否齐全、译文的占位符是否都是简体里有的。
- `node tools/i18n/i18n_lint.mjs [文件或目录…]` 列出注释以外仍写着中文的字符串、页面文字和 CSS，不带参数时查整个仓库应查的部分。`tests/i18n/i18n.test.mjs` 跑这两个工具，并检查数据里用到的每个符号都有简体和英文名字。
- **这些文件缺一不可**（导出开源镜像时都要带上）：各模块的 `locales/` 和 `engine/i18n/GLOSSARY.md`、`engine/i18n/i18n.js`、`engine/i18n/locales/`、`tools/i18n/i18n_build.mjs`、`tools/i18n/i18n_lint.mjs`。在导出的目录里跑一次 `node tools/i18n/i18n_build.mjs --check`，通过就说明源表和打包一致。

English: the game shows Simplified Chinese, Traditional Chinese or English (System → Text; `?lang=en` opens it in English). Data and rules hold only symbols — officer, city, house and equipment keys such as `cao_cao`, and English enum values such as `army: "mountain"` — and the text shown for them is looked up in the display tables, `<module>/locales/<locale>/<namespace>.json` (flat `{ "namespace.symbol": "text" }`, zh-Hans being the reference and every entry needing an English text), through `nameOf()` / `t()` in `engine/i18n/i18n.js`. After editing the tables run `node tools/i18n/i18n_build.mjs` to rebuild the generated bundles in `engine/i18n/locales/` (`--check` validates them); `node tools/i18n/i18n_lint.mjs` lists any Chinese left outside the tables, and `tests/i18n/i18n.test.mjs` runs both.

## 打包安卓版

安装桌面端的 three.js 和字体依赖后，准备 JDK 17、Gradle、Android SDK 35、Build Tools 35、cwebp、ffmpeg 和带 Brotli 支持的 pyftsubset。设置 `JAVA_HOME` 和 `ANDROID_SDK_ROOT`。如果 pyftsubset 不在 PATH 中，可设置 `PYFTSUBSET` 指向可执行文件。

```bash
gradle -p platforms/android assembleDebug
gradle -p platforms/android assembleRelease
```

安卓 Debug 包保留 `mods/examples` 示例合集，Release 包排除该目录和清单中的对应条目。

要用已适配手机的本地原版素材打包，可将 `APK_ORIGINAL_ASSETS` 设为素材目录的绝对路径。目录下的 `characters/classic/` 放 `pack.json` 和带索引的 `portraits`、`faces`、`halfbody`，`audio/original/` 放与素材清单同名的原版音乐、短曲和音效。打包时直接复用这些文件，首次启动默认使用旧版立绘，覆盖安装保留玩家已有的立绘选择。未设置时沿用常规打包流程。

Gradle 会先生成移动端资源。APK 在 `platforms/android/app/build/outputs/apk/` 下。发布包从环境变量 `APK_KEYSTORE`（绝对路径）、`APK_STORE_PASSWORD`、`APK_KEY_ALIAS`、`APK_KEY_PASSWORD` 读取原签名配置。用 `APK_VERSION_CODE` 指定新版本编号。覆盖安装时沿用之前的签名和包名，保留应用数据。

## 打包桌面版

需要 `cwebp`（macOS 上用 `brew install webp` 安装）。

```bash
npm --prefix platforms/desktop run dist:mac    # macOS dmg（arm64 与 x64）
npm --prefix platforms/desktop run dist:win    # Windows x64 zip
npm --prefix platforms/desktop run dist:dir    # 只出 macOS 的 .app 目录，最快
npm --prefix platforms/desktop run build-app -- --debug  # 调试时保留示例合集
npm --prefix platforms/desktop start           # 直接用 Electron 运行游戏（需要先执行一次 build-app）
```

`dist:*` 默认排除 `mods/examples` 示例合集。打包时先运行 `build-app.mjs`，把游戏快照到 `platforms/desktop/app/`，产物放在 `platforms/desktop/release/`。调试示例时，先运行上面的 `build-app -- --debug`，再运行 `start`。

## 许可

- 源代码：MIT，见 [LICENSE](LICENSE)。
- `assets/` 下的美术、3D 模型与生成音频：CC BY-NC 4.0，不可商用，见 [LICENSE-ART](LICENSE-ART)。
- 第三方组件：见 [NOTICE](NOTICE)。

代码注释里提到的 `research/`、`analysis/` 等路径，指向作者没有公开的逆向研究资料。原版数据库和剧本来自这些资料的导出文件。要加城、加势力、加武将或改开局，请写数据包，不要直接改它：

- 在项目 bundle.json 的 packs 中登记包名，在 `mods/<项目>/packs/<包名>/` 放 `pack.json`、需要的 `cities.json`、`roads.json`、`factions.json`、`officers.json`，以及写名字的 `locales/<语言>.json`，写法照 `mods/examples/packs/sample-cities/` 和 `mods/README.md`（[English](mods/README.en.md)）；
- 用 `node tools/mods/check_pack.mjs mods/<项目>` 校验，`node tools/mods/check_pack.mjs --all --index` 把它登记进标题画面的数据包列表；
- 打开 `?pack=<包名>` 载入它；数据包还在试验阶段，标题画面的「数据包」按钮默认隐藏，网址加 `?packs` 才显示。

## 开源项目与剧本鸣谢

- 感谢 [jicki/threekindoms](https://github.com/jicki/threekindoms/tree/b875b18186eee56d106a831fa0baa1f6d9deae9d) 分享「君主列传」的玩法设计。该项目基于 tianlin 的原作，参考版本 [b875b18](https://github.com/jicki/threekindoms/commit/b875b18186eee56d106a831fa0baa1f6d9deae9d) 的提交署名为 zhihuanzhu。[jicki · 君主列传](mods/jicki/README.md)收录电脑战斗强化、城池总览和电脑择城优化。详见[设计参考与许可说明](docs/mod/jicki.md)。

- CtxPilot · [Late-Eastern-Han-Dynasty](https://github.com/CtxPilot/Late-Eastern-Han-Dynasty/tree/8170b22097bb4658960446d0909ca5b9a44cf284/server/src/data)，提交 `8170b22097bb4658960446d0909ca5b9a44cf284`，[MIT 许可](tools/scenarios/sources/ctxpilot/LICENSE)。本项目的[八剧本合集](mods/ctxpilot/README.md)参考了 scenarios.json 中第 1～3、5～9 号开局及 officers.json 与 cities.json 的人名和地名编号。按本项目 30 城地图重新安排驻军、兵力、经济、搜索与继承，未使用该项目的美术或音乐。见[来源和对照说明](tools/scenarios/sources/README.md)。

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
