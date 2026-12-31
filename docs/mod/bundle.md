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
