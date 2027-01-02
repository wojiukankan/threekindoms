export function registerStrategists(mod) {
  const burning = mod.warEffects.register({
    id:'burning', name:mod.t('burning'), days:2,
    onDay({field,target,loss}) {
      loss(Math.floor(field.O(target.id).soldiers / 10));
    },
  });
  const weakened = mod.warEffects.register({
    id:'weakened', name:mod.t('weakened'), days:2,
    modifiers:{'war.actionGain':gain=>gain*80/100},
  });

  mod.modify('city.income',(amount,{traits,governor})=>
    traits.has(governor,'steward') ? amount*120/100 : amount);

  return {
    chainFire:{on:{
      'war.strategyUsed':({field,unit,target,id,result})=>{
        if (id===0 && result.hit) field.addWarEffect(burning,{target,caster:unit});
      },
    }},
    lastPlan:{modifiers:{
      'war.strategyRetryChance':()=>100,
      'war.strategyRepeatChance':(chance,{target,result})=>{
        // Rockfall can hit both HP and troops. Count targets, not damage entries.
        const hits=result.hits;
        return hits.some(h=>h.soldiers!=null || h.hp!=null) && hits.every(h=>h.u===target) ? 100 : chance;
      },
    }},
    venom:{on:{
      'war.strategyUsed':({field,unit,result})=>{
        // 倒戈 has already changed the target's side by this point.
        if (result.effective)
          field.addWarEffect(weakened,{target:unit.side==='att' ? 'def' : 'att',caster:unit});
      },
      'war.ambushHit':({field,unit,target,damage})=>{
        if (damage>0) field.addWarEffect(weakened,{target:target.side,caster:unit});
      },
    }},
  };
}
