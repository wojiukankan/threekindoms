# 战争地图持续状态

[战争钩子](hooks.md) · [施计与延迟伤害](skills.md) · [白兵战效果](effects.md)

用 `mod.warEffects.register` 定义可施加给地图单位或战争一方的状态，返回 `模组ID/短名`。状态名和剩余天数显示在武将战场小卡，己方出战名单显示标记。原版计策和自定义计策都可以添加状态。白兵战的小队效果仍用 `mod.effects`。

## 给单位增加持续效果

```js
const wound = mod.warEffects.register({
  id:'wound', name:mod.t('wound'), days:2,
  onDay({ target, field, loss, experience }) {
    const amount = Math.floor(field.O(target.id).soldiers / 20);
    const actual = loss(amount);
    experience(Math.floor(actual / 2));
  },
});
mod.on('war.strategyUsed', ({field,unit,target,id,result}) => {
  if (id === 1 && target && result.effective)
    field.addWarEffect(wound,{target,caster:unit});
});
```

- `field.addWarEffect(id,{target,caster,days,data})` 返回状态记录。target 传地图单位、武将编号或一方的 `'att'`、`'def'`，caster 可传施计单位或编号。days 默认取定义中的天数，data 可放可序列化数据。同一目标的同名状态再次施加会刷新天数，以新来源、数据替换旧记录。
- `field.getWarEffect(id,target)` 读取精确匹配的状态。没有时返回 undefined。`field.removeWarEffect(id,target)` 清除它，返回是否成功。`field.warEffectBadges(unit)` 返回单位和所属一方的可见状态，每条含 id、name、days。
- `war.effectApplied` 事件提供 refreshed 标记。`war.effectExpired` 事件的 reason 为 expired、removed 或 gone。两者和 onDay 都提供 field、war、day、id、effect、unit（来源）、target（单位目标）、side、data、remaining。针对整军时 target 为空，用 side 区分。
- 换日先恢复行动力，再进入下一天。粮草结算后，已有的状态执行 onDay，再扣一天。当天新加或刷新的状态从下次换日起计算。单位退出后不再扣兵，来源离场不影响已施加的状态。单个武将倒戈时，其身上的单位状态跟随本人，整军状态仍属于原来一方。
- onDay 的 `loss(n)` 只对单位目标扣兵，经 `war.strategyTickDamage` 修正后返回实扣人数。引擎为同一状态本次损失发送一条 `war.strategyTick`，记入施计者的计策伤害，显示扣兵战报。按需用 `experience(n)` 发经验。整军状态可通过数值钩子生效。
- 中断存档只记录普通数据。读取时不补算过去天数。定义缺失时保留记录、暂停作用和计时。状态仅在本场战争内有效。

## 修改一方的行动力恢复

```js
const fatigue = mod.warEffects.register({
  id:'fatigue', name:mod.t('fatigue'), days:2,
  modifiers:{
    'war.actionGain': (gain, {warEffect}) => gain * warEffect.data.factor,
  },
});
// 在实际施加状态的回调内使用
field.addWarEffect(fatigue,{target:'def',caster:unit,data:{factor:0.9}});
```

状态的 modifiers 和 on 默认查回调的 side，若无则查 unit。用 `actor:ctx=>ctx.target` 指定其他对象。回调的 warEffect 为当前记录，可读取 days、data 等。行动力预览会重复查询，不应在数值回调中修改状态或抽签。

[逻辑回归](../../tests/mods/n03-war-effects.test.mjs)
