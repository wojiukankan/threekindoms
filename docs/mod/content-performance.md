# C 系列内容重构基准

基线 c7a112b。使用固定种子 42，按顺序记录组件、城数、武将数、装配数据和新局 JSON 的 SHA-256、新局字节数。浏览器使用桌面 Chromium 平面地图、独立上下文，预热一次后测七次，到调试接口可用为止。

型式和复测命令见 tools/mods/bench_content.mjs、bench_bundle.mjs 和 bench_hooks.mjs。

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
