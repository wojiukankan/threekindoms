# 原版基准 f418989

使用 Node 26.12.1 和 ASSETS.sha256 对应的本地素材。在 hd2d-mvp 目录运行
`node --test $(grep -L startGame tests/*.test.mjs)`。加入新测试前，443 通过，2 跳过，0 失败。
这组测试包括核心、AI、战斗、记录和数据包。浏览器测试另跑，需要 Chrome、Playwright、three 和字体。

`node --test tests/mods/mod-baseline.test.mjs` 比对种子 1、全 AI 十年模拟的事件、势力、城池和武将统计，只忽略耗时。
