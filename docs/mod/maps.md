# 地图制作

## MAP01 · 清单

[maps/index.json](../../maps/index.json) 按目录名列出地图。[原版示例](../../maps/vanilla-30/map.json) 的 id 和 version 标识地图版本。files 列出城池设施、道路、经纬度、战场及布阵。resources 指定立体沙盘、平面底图、扩展区域和战场美术。路径从游戏根目录算起。

地图只描述地理和固定设施。君主、势力、钱粮和兵力归剧本，武将模板和白兵战模板共用。默认剧本继续使用原有存档位置。

## MAP02 · 剧本引用

在 scenario.json 填 `"map": "vanilla-30"` 或带 id、version 的对象。场景装配先读地图索引，再按城市 id 合并开局资料。以前只把 map 用作存档标识的未登记剧本继续使用原版地理。旧双文件导入和默认存档键保持不变。

原先 database/cities 和 database/maps 中的地图专属文件已移到 maps/vanilla-30。公共白兵战模板仍在 database/maps/skirmishes.json。
