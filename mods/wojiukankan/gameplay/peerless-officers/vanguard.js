function fury(damage,{battle,attacker}) {
  const {side}=attacker, start=battle.side[side].start;
  if (!start) return damage;
  // Retreated soldiers survive. Only net losses, including any recovery, count.
  const lost=start-battle.troops(side);
  const tiers=Math.min(7,Math.floor(Math.max(0,lost)*10/start));
  return damage*(10+tiers)/10;
}

export function registerVanguard(mod) {
  mod.rules.register('unit.actionLimits',({unit,officerId,traits,previous})=>{
    // extraMoves keeps the ordinary bow's single attack. Leave volleys alone.
    if (unit.troop==='arc' && traits.has(officerId,'adapt'))
      return {...previous,extraMoves:(previous.extraMoves ?? 0)+1};
  },{kinds:['arc']});
  mod.rules.register('unit.attackTargets',({ranged,ray,previous,officerId,traits})=>{
    if (!ranged || !ray[1] || !traits.has(officerId,'pierce')) return;
    // Add only the second enemy. Other rules may already cover this ray.
    const unit=ray[1];
    const rows=Array.isArray(previous)?previous:[];
    const prior=rows.find(row=>(row?.unit ?? row)===unit);
    if (!prior) return [...rows,{unit,scale:1}];
    if (prior.scale<1) return rows.map(row=>row===prior?{unit,scale:1}:row);
  },{kinds:['arc']});

  // Each charge belongs to one deployed unit and can survive a round change.
  const ready=new WeakSet();
  const activeMelee=({ranged,counter,secondary})=>!ranged && !counter && !secondary;
  return {
    tiger:{modifiers:{
      'battle.damage':(n,{attacker,ranged})=>attacker.kind==='gen' && !ranged ? n*220/100 : n,
      // The defense hook belongs to the target. Dividing by 2.5 leaves 40%.
      'unit.defensePower':(n,{unit,ranged})=>unit.kind==='gen' && !ranged ? n*2.5 : n,
    }},
    fury:{modifiers:{'battle.damage':fury}},
    adapt:{modifiers:{
      'unit.actionCount':(n,{unit})=>unit.kind==='inf' ? Math.max(2,n) : n,
    }},
    frenzy:{on:{
      'unit.afterAttack':({battle,attacker,damage,trait})=>{
        if (attacker.kind!=='gen' && damage>0)
          battle.recoverTroops(attacker,damage*3/10,trait.key);
      },
    }},
    charge:{
      modifiers:{'battle.damage':(n,ctx)=>activeMelee(ctx) && ready.has(ctx.attacker) ? n*2 : n},
      on:{
        'unit.move':({event:{u}})=>{ if (u.kind==='gen' || u.kind==='cav') ready.add(u); },
        'unit.afterAttack':ctx=>{ if (activeMelee(ctx)) ready.delete(ctx.attacker); },
      },
    },
    pierce:{modifiers:{
      'unit.attackRange':(n,{unit})=>unit.kind==='arc' ? n+2 : n,
    }},
  };
}
