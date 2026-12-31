// Use the campaign's entity keys, including when the officer list is reordered.
const owners = {
  flying:'lv_bu', command:'guan_yu', menace:'zhang_fei', courage:'zhao_yun',
  marksman:'huang_zhong', pursuit:'ma_chao', guard:'dian_wei', bulwark:'cao_ren',
  awe:'zhang_liao', raid:'gan_ning', insight:'zhuge_liang', blaze:'zhou_yu',
  phoenix:'pang_tong', foresight:'sima_yi', steward:'xun_yu',
};
const fire = new Set([0,5,7,14]);
const damage = new Set([0,1,3,4,6,7,9,12,13,14]);

function extendFire({id,field,target,previous,officerId,traits}) {
  if (![0,7,14].includes(id) || !traits.has(officerId,'blaze')) return;
  // Keep earlier rules' multipliers on cells already included in the cast.
  const extra = id === 14 ? field.component(target,true) :
    field.side(target.side).filter(v=>id === 0 ? field.adjacent(v,target) : field.dist(v,target) === 1);
  const seen = new Set(previous.map(row=>row.unit ?? row));
  return previous.concat(extra.filter(unit=>!seen.has(unit)).map(unit=>({unit,scale:id === 0 ? 0.5 : 1})));
}

export function register(mod) {
  // A commander and all their squads share one healing budget. Army and unit
  // objects belong to one skirmish, so no counters go into campaign saves.
  const healing = new WeakMap();
  const struck = new WeakSet();
  const special = {
    flying:{ modifiers:{
      'unit.actionCount':(n,{unit})=>unit.kind==='cav' ? Math.max(3,n) : n,
    } },
    command:{ modifiers:{
      'officer.troopCap':n=>n+500,
      'battle.damage':n=>n*115/100,
    } },
    menace:{ on:{'unit.afterAttack':({battle,attacker,damage,trait})=>{
      const side=battle.side[attacker.side];
      const prior=healing.get(side);
      const used=prior?.round===battle.round ? prior.used : 0;
      const amount=Math.min(15-used,Math.floor(damage/5));
      if (amount>0) {
        const gain=battle.recoverHp(attacker.side,amount,trait.key);
        healing.set(side,{round:battle.round,used:used+gain});
      }
    }} },
    marksman:{ modifiers:{
      'battle.damage':(n,{attacker,ranged})=>attacker.kind==='arc' && ranged ? n*120/100 : n,
    } },
    pursuit:{
      modifiers:{'battle.damage':(n,{attacker})=>attacker.kind==='cav' ? n*120/100 : n},
      on:{'unit.killed':({battle,attacker,target,trait})=>{
        if (attacker.kind === 'cav' && target.kind !== 'gen')
          battle.grantAction(attacker,{source:trait.key,ignoreLimits:true,defeated:target});
      }},
    },
    bulwark:{ modifiers:{
      'unit.attackRange':(n,{unit,battle})=>battle.castleDef && unit.side==='d' && unit.kind==='arc' ? n+1 : n,
    } },
    raid:{
      modifiers:{'battle.damage':(n,{attacker})=>
        attacker.kind!=='gen' && !struck.has(attacker) ? n*160/100 : n},
      // The damage formula runs before the hit roll. Misses keep the bonus.
      on:{'unit.afterAttack':({attacker,hit})=>{
        if (hit && attacker.kind!=='gen') struck.add(attacker);
      }},
    },
    insight:{ modifiers:{'war.strategyCost':n=>Math.ceil(n/2)} },
    blaze:{ modifiers:{'war.strategyRange':(n,{id})=>fire.has(id) ? n+3 : n} },
    phoenix:{ modifiers:{'war.strategyRepeatChance':(n,{id})=>damage.has(id) ? n+40 : n} },
    foresight:{ actor:ctx=>ctx.targetOfficerId, modifiers:{'war.strategyProbability':n=>n/2} },
    steward:{ modifiers:{'city.civilGain':n=>n*2} },
  };
  for (const [id,owner] of Object.entries(owners)) {
    mod.traits.register({id,name:mod.t(id),personal:true,...special[id]});
    mod.traits.assign(owner,id);
  }
  mod.rules.register('war.strategyTargets',extendFire);
  mod.rules.register('unit.actionLimits',({previous,traits,officerId,unit})=>{
    if (unit.kind==='gen' && traits.has(officerId,'courage'))
      return {...previous,extraMoves:(previous.extraMoves ?? 0)+2};
    // Mounted archers already have three slots. Free their movement and attack
    // choices within those slots without giving them a fourth one.
    if (unit.kind==='cav' && traits.has(officerId,'flying')) {
      const limits={...previous};
      for (const key of ['maxMoves','maxAttacks','maxMeleeAttacks','maxRangedAttacks'])
        if (limits[key]<3) limits[key]=3;
      return limits;
    }
  });
  mod.modify('battle.damage',(n,{traits,targetOfficerId,target,battle})=>{
    if (traits.has(targetOfficerId,'courage')) n=n*(target.kind==='gen' ? 50 : 80)/100;
    if (battle.castleDef && target.side==='d' && traits.has(targetOfficerId,'bulwark')) n=n*45/100;
    return n;
  });
  mod.rules.register('unit.counterAttack',({traits,officerId,hit})=>{
    if (hit && traits.has(officerId,'guard')) return true;
  });
  mod.rules.register('battle.deployPosition',({battle,unit,officerId,traits,previous})=>{
    if (unit.kind==='gen' || !traits.has(officerId,'raid')) return;
    const dx = unit.side==='a' ? 1 : -1;
    let [x,y] = previous;
    for (let i=0; i<3 && battle.passable(unit,x+dx,y); i++) x+=dx;
    return [x,y];
  });
  mod.on('battle.deployed',({battle,traits})=>{
    for (const side of ['a','d']) {
      const {id}=battle.side[side];
      if (traits.has(id,'marksman')) {
        const source=mod.id+'/marksman';
        battle.addEffect('xbow',{side,source,permanent:true});
        battle.addEffect('fire',{side,source,permanent:true});
      }
      if (traits.has(id,'awe')) battle.addEffect('morale',{side,source:mod.id+'/awe',strength:15,permanent:true});
    }
  });
  mod.ui.officer.tabs(({officerId,traits,ui})=>{
    const held=Object.keys(owners).filter(id=>traits.has(officerId,id));
    if (!held.length) return;
    return {label:held.map(id=>mod.t(id)).join(' · '),render:()=>ui.h('div',{'data-peerless':officerId},
      held.map(id=>ui.h('p',{},mod.t(id+'.effect'))))};
  });
}
