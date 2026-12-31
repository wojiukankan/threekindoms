# 加城样例

这个地图数据包在原版地图上增加会稽、豫章两座城，合计 32 座。新增三条道路，分别连接会稽与建业、会稽与建安、豫章与江夏。

## 怎么用

- 网页版可以在游戏地址末尾加 `?pack=sample-cities` 直接加载。已有其他查询参数时，改用 `&pack=sample-cities`。
- 想在标题画面选择，可以用 `?packs` 打开网页版，点「数据包」→「加城样例」。
- 如果拿到的是 ZIP，在「模组管理」点「导入整合包 ZIP」，选择 ZIP 并点「应用并重新加载」。回到标题画面后，在「数据包」中选择「加城样例」。

开启新局后可以在地图上找到新增城市。数据包和原版地图分开存档。要读取原版记录，先在标题画面选择「数据包」→「本体」。

## 想照着做一个新地图包

[pack.json](packs/sample-cities/pack.json) 写包名标识和版本，[cities.json](packs/sample-cities/cities.json) 写新增城市，[roads.json](packs/sample-cities/roads.json) 写道路，[locales/zh-Hans.json](packs/sample-cities/locales/zh-Hans.json) 写中文名称。完整格式见[数据包编写说明](../README.md)。
