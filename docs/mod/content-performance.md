# C01～C16 性能与兼容性报告

基线为 `c7a112b`，迁移后的运行代码为 `2d6fa3c`。本报告在加入新剧本前采集。环境为 Apple M4、macOS arm64、Node 26.12.1 和本地 Chromium。

## 主要变化

| 测量项 | 迁移前 | 迁移后 | 变化 |
| --- | ---: | ---: | ---: |
| 浏览器启动至调试接口可用 | 334.7 ms | 337.2 ms | +2.5 ms |
| 内容 JSON 请求 | 37 | 44 | +7 |
| 启动时 JS 已用堆 | 14.535 MiB | 14.660 MiB | +0.125 MiB |
| Node 装配原版开局 | 0.82 ms | 0.83 ms | +0.01 ms |
| 每势力 AI 回合，默认秘策 | 10.49 µs | 10.75 µs | +0.26 µs |
| AI 对战，单场战场模拟 | 0.79 ms | 0.79 ms | 持平 |
| 解析 B 系列十城 ZIP | 0.404 ms | 0.404 ms | 持平 |
| 20 个包筛选 4 个共享组件 | 0.099 ms | 0.100 ms | +0.001 ms |

启动时增加了项目清单请求。一次读取后复用同一份目录，按需装配地图和剧本，回合中不重复扫描。局域网以外的高延迟环境未测试。JS 堆是调试接口可用时的快照，不能代表峰值或手机进程内存。

三轮分别按旧→新、新→旧、旧→新执行，表中时间取三轮中位数的中位数。浏览器每轮预热一次、7 个独立上下文，强制平面地图和固定种子。旧版各轮为 334.7、332.7、336.0 ms，新版为 335.9、342.8、337.2 ms。堆取各版本全部 21 次快照中位数。Node 装配与战场各测 101 次，战场不含开局、加载和渲染；121 个种子含预热的战果摘要完全一致。AI 每轮预热 45 次，交替测 15 次，每次 6,060 回合，三轮配对差值中位数分别为 +1.1%、+1.7%、+2.6%。ZIP 测试固定使用同一个 26,522 字节的旧版样本。

## 兼容性和回归

- 三套开局的数据和固定种子新档逐字节一致。原版、加城包各 7 君主 × 3 难度，42 组跨版本手动与自动存档互读通过。48 局 AI 及玩家战场对照共 32,599 个回合，差异 0。
- 隐藏同名内置玩法，导入旧提交的 6 个 ZIP，重载后注册 5 个不同玩法。新包和旧包的组件 ID、版本与顺序一致。独立剧本的编辑器读档、战斗中断、卸载重装及共享组件回退均通过。
- 189 个文件按最终复测汇总为 1,364 项，1,355 通过、4 跳过、5 失败。首次运行时两个用例直接访问旧路径，改用内容目录后 80 个规则文件重跑，552 通过、2 跳过。白兵、触屏和编辑器单独复跑通过。命令书动画在四倍速下会被低频轮询错过，保留可见性和数值断言改为逐帧观察，hudlayout 的 11 项全部通过。
- 失败项已用旧提交复现。ending 的 3 项结局备用音频出现非有限数值，cmdmenu 的 1 项免令保存缺少禁用提示，sysmenu 的 1 项小窗系统按钮被战场边缘标记遮挡。没有为目录迁移改变这些行为。跳过项是缺少研究资料和缺少旧版美术在线下载地址各 2 项。

## 平台离线检查

直接读取桌面构建目录和调试 APK 解压后的 assets/public，在 Chromium 禁用其他网络来源，验证开局、存读档、进入战斗。每组各跑一次，120 多帧采样。未连接安卓真机，表中的帧率为主机浏览器测量。

| 开局 | 桌面资源启动 / FPS | APK 资源启动 / FPS |
| --- | ---: | ---: |
| 原版 189 | 543 ms / 60 | 635 ms / 60 |
| 十城试局 | 416 ms / 60 | 409 ms / 60 |
| 32 城剧本 | 466 ms / 60 | 372 ms / 59 |
| 原版加城包 | 722 ms / 60 | 1,079 ms / 60 |

APK 构建提示本地缺少旧版头像来源提交，未内置该可选资源。dist/mods 的发布 ZIP 不进入客户端构建。

## 复测

在迁移完成的版本执行。浏览器测试使用项目既有的 Playwright 环境，基线临时目录需能访问同一份美术和桌面依赖。

```sh
base=$(mktemp -d)
git archive c7a112b index.html engine tools tests database mods bundles maps scenarios docs/mod | tar -x -C "$base"
mkdir -p "$base/platforms/desktop"
ln -s "$PWD/assets" "$base/assets"
ln -s "$PWD/platforms/desktop/node_modules" "$base/platforms/desktop/node_modules"
cp tools/mods/bench_content.mjs "$base/tools/mods/"
node "$base/tools/mods/bench_content.mjs" --browser
node tools/mods/bench_content.mjs --browser
node "$base/tools/mods/bench_bundle.mjs"
node tools/mods/bench_bundle.mjs
node tools/mods/bench_hooks.mjs official "$base"
node tools/mods/check_saves.mjs "$base"
node tools/simulation/pack_parity.mjs --before "$base" --seeds 24 --months 120
node tools/validation/run_all_tests.mjs --lanes 3
```

## C01 初测原始记录

基线 c7a112b。使用固定种子 42，按顺序记录组件、城数、武将数、装配数据和新局 JSON 的 SHA-256、新局字节数。浏览器使用桌面 Chromium 平面地图、独立上下文，预热一次后测七次，到调试接口可用为止。

初测和复测使用 tools/mods/bench_content.mjs、bench_bundle.mjs 和 bench_hooks.mjs。

```text
plugins ageless,no-war-death,three-visits,warlike-ai,no-study,free-save,max-ruler-city,growth-stats,manual-tactical,domestic-exp,corps,skill-demo
vanilla-189 30 237 f5039b8218f1eaa749f4ad9a815a2f59f21cdeba544117550511401a4c541435 a43577c60223aa3a0508757f176a18c998d00f555684ea4c8e8b52afddcef7be 41578
sample-10 10 237 8eabadda2102228e563802b5a241549de75a97be6a691cab07a4e2ed2670bd4d 486f91f447fae5237575e631e95e0b514ce9db2366a06dfa75c1de76d0cd80ad 38357
sample-32 32 237 db874ea22b41b87005f8ad3d9fc37ee2354b6ce2648119ad5d5855af243c1fc3 e53c1117ed727ffbe0a992f8487cdf1705ad3795f48ddc21c91644d6cdbfb901 41880
assemble median 0.85 ms
browser-ready median 346.00 ms 342,344,345,346,346,354,360
content JSON requests 37,37,37,37,37,37,37 heap bytes 15228941,15241369,15260457,15243777,15259033,15217793,15211829
v26.12.1 darwin arm64 26522 bytes
unpack one bundle median 0.416 ms, p95 0.524 ms
resolve 20 bundles with 4 shared components median 0.101 ms, p95 0.115 ms
. official 6060 66.23 ms 10.93 µs/turn 68,65,66,65,66,67,71,70,66,66,65,65,65,66,67
```

## S12 补测

加入英雄集结、190 关东义兵后，内置目录从 9 个项目增至 11 个。使用相同的启动脚本，每轮预热一次、7 个独立上下文，三轮中位数为 370.5、357.6、362.0 ms。内容 JSON 请求由 C16 的 44 次增至 50 次，新增两份项目清单、两份剧本清单和两份简介。当前首页发现阶段读取这些摘要，剧本城市与名册在选定后装配。该轮与 C16 分时进行，不能把全部耗时变化归因于请求数。

两套开局的 [ZIP 体验与十年模拟](scenarios.md#s12--190-关东义兵)单独验证，未重复整套 189 个文件的回归。原版、十城、32 城的固定种子数据与战果校验值仍与 C01 相同。
