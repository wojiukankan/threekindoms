# 给玩法 MOD 加参数

[玩法 MOD 开发指南](development.md) · [整合包](bundle.md)

在玩法自己的 `mod.json` 里写 `settings`，管理页会自动生成控件。内置项目和导入的 ZIP 用同一套写法。已有的数字参数不必改，也不用自己画面板。

## 一个例子

把下面两个字段放在 `mod.json` 的最外层。提示音、难度、概率和倍率都是示例参数。要让参数影响玩法，还要在自己的事件或规则里读取它们。

```json
{
  "settings": {
    "cap": { "name":"上限", "default":10, "min":1, "max":20 },
    "sound": {
      "type":"boolean", "name":"提示音", "group":"基本设置",
      "description":"战斗结束后播放提示音", "default":true
    },
    "mode": {
      "type":"enum", "name":"难度", "group":"基本设置", "default":"normal",
      "options":[{"value":"normal","name":"普通"},{"value":"hard","name":"困难"}]
    },
    "rate": { "type":"percent", "name":"概率", "group":"奖励", "default":30 },
    "amount": { "type":"range", "name":"倍率", "group":"奖励", "default":2, "min":0, "max":10, "step":0.5 }
  },
  "presets": [
    { "id":"bonus", "name":"高奖励", "settings":{ "rate":80, "amount":3.5 } }
  ]
}
```

| `type` | 管理页 | 回调里的值 |
| --- | --- | --- |
| `number` 或省略 | 数字框和加减按钮 | 数字，可设 `min`、`max`、`step`。 |
| `boolean` | 开关 | 布尔值 `true` 或 `false`。 |
| `enum` | 下拉菜单 | 选中项的 `value`，保留原类型。也可直接写 `"options":["normal","hard"]`。 |
| `percent` | 带百分号的数字框 | 默认范围 0 到 100。30 表示 30%，计算比例时除以 100。 |
| `range` | 滑块和当前值 | 默认范围 0 到 100。`step` 控制每一步的大小，默认 1。 |

`name` 是参数名，`description` 是显示在控件下方的简短说明。相同 `group` 的参数放在一起，不分组时省略。示例直接写了文字。已有 `labels` 语言表的项目可以把参数名、说明、组名、选项名和预设名换成表内的文字键。`enum` 的 `value` 和配置键保持原样，只翻译显示文字。

## 在游戏里读取

```js
export function register(mod) {
  mod.modify('city.income', (value, {settings}) =>
    Math.floor(value * (1 + settings.rate / 100)));
}
```

在这个例子里，选「高奖励」后，`ctx.settings.rate` 是 80，`ctx.settings.amount` 是 3.5。预设只改自己列出的参数，不动其他字段。点「恢复默认」重置这一项玩法的全部参数。点「返回」放弃本次修改，点「应用并重新加载」才保存设置。

新局使用管理页保存的值。已有存档继续用本局参数，后续版本新增的参数从 `default` 补齐。可以把同一玩法的两份存档分别设成不同的难度，两份进度互不影响。
