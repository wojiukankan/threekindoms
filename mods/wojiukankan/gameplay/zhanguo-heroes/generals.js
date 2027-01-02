// A defending army can initiate a skirmish. An invasion bonus follows the
// campaign side, while a castle bonus belongs to the troops on the wall.
export function invading({battle,attacker}) {
  return (battle.side[attacker.side].fieldUnit?.side ?? (attacker.side==='a' ? 'att' : 'def'))==='att';
}

const appliesTo=(kind,n,unit)=>unit.kind===kind ? n : 1;
const strength=factor=>(n,ctx)=>n*Math.sqrt(typeof factor==='function' ? factor(ctx) : factor);

export function generals(mod,zhanguo) {
  const kills=new WeakMap(), struck=new WeakSet();

  mod.rules.register('battle.deployPosition',ctx=>{
    const {battle,unit,officerId,traits,previous}=ctx;
    if (unit.kind==='gen' || !zhanguo(ctx) || !traits.has(officerId,'fireOx')) return;
    const step=unit.side==='a' ? 1 : -1;
    let [x,y]=previous;
    for (let i=0;i<3 && battle.passable(unit,x+step,y);i++) x+=step;
    return [x,y];
  });
  mod.rules.register('unit.counterAttack',ctx=>{
    if (ctx.hit && zhanguo(ctx) && ctx.traits.has(ctx.officerId,'general')) return true;
  },{kinds:['gen','inf']});
  mod.on('battle.deployed',ctx=>{
    if (!zhanguo(ctx)) return;
    const {battle,traits}=ctx;
    for (const side of ['a','d']) if (traits.has(battle.side[side].id,'pillar'))
      battle.addEffect('morale',{side,source:mod.id+'/pillar',strength:25,permanent:true});
  });
  mod.rules.register('unit.actionLimits',ctx=>{
    if (!zhanguo(ctx)) return;
    const {previous,traits,officerId,unit,round}=ctx;
    let limits=previous;
    if (unit.kind==='cav' && traits.has(officerId,'yanmen'))
      limits={...limits,maxAttacks:Math.min(2,limits.maxAttacks ?? 2)};
    if (round<=4 && (unit.kind==='inf' || unit.kind==='cav') && traits.has(officerId,'mafu'))
      limits={...limits,extraMoves:(limits.extraMoves ?? 0)+1};
    if (limits!==previous) return limits;
  });

  // Whole-war auto resolution has no individual hits or wall position.
  // Count guaranteed bonuses once and estimate opening blows and morale.
  return {
    butcher:{
      modifiers:{
        'battle.damage':(n,{battle,attacker})=>n*(140+5*(kills.get(battle.side[attacker.side]) ?? 0))/100,
        'war.autoTroopStrength':strength(1.4),
      },
      on:{'unit.killed':({battle,attacker,target})=>{
        if (target.kind==='gen' || target.side===attacker.side) return;
        const side=battle.side[attacker.side];
        kills.set(side,Math.min(8,(kills.get(side) ?? 0)+1));
      }},
    },
    patience:{modifiers:{
      'officer.troopCap':n=>n+300,
      'unit.defensePower':n=>n*5/4,
      'war.autoTroopStrength':strength(5/4),
    }},
    yanmen:{modifiers:{
      'unit.actionCount':(n,{unit,battle})=>unit.kind==='cav' && battle.round%2===1 ? Math.max(3,n) : n,
      'unit.defensePower':(n,{unit})=>unit.kind==='cav' ? n*10/9 : n,
      'war.autoTroopStrength':strength(ctx=>appliesTo('cav',1.1/0.9,ctx)),
    }},
    fortress:{modifiers:{
      'unit.defensePower':(n,{unit,battle})=>n*100/(battle.castleDef && unit.side==='d' ? 55 : 75),
      'war.autoTroopStrength':strength(100/75),
    }},
    wuSoldiers:{modifiers:{
      'unit.actionCount':(n,{unit})=>unit.kind==='inf' ? Math.max(2,n) : n,
      'battle.damage':(n,{attacker})=>attacker.kind==='inf' ? n*13/10 : n,
      'war.autoTroopStrength':strength(ctx=>appliesTo('inf',1.3*(ctx.info.actions<2 ? 2 : 1),ctx)),
    }},
    conqueror:{modifiers:{
      'battle.damage':(n,{battle,attacker})=>n*(battle.castleDef && attacker.side==='a' ? 160 : 125)/100,
      'war.autoTroopStrength':strength(1.25),
    }},
    fireOx:{
      modifiers:{
        'battle.damage':(n,{attacker})=>attacker.kind!=='gen' && !struck.has(attacker) ? n*2 : n,
        'war.autoTroopStrength':strength(1.3),
      },
      on:{'unit.afterAttack':({attacker,hit})=>{ if (hit) struck.add(attacker); }},
    },
    pillar:{modifiers:{
      'unit.defensePower':(n,{ranged})=>ranged ? n : n*5/4,
      'war.autoTroopStrength':strength(1.4/0.9),
    }},
    mafu:{modifiers:{
      'war.autoTroopStrength':strength(1.02),
    }},
    general:{modifiers:{
      'battle.damage':n=>n*125/100,
      'war.autoTroopStrength':strength(ctx=>1.25*appliesTo('inf',1.25,ctx)),
    }},
    frontier:{modifiers:{
      'officer.troopCap':n=>n+300,
      'battle.damage':(n,{attacker})=>attacker.kind==='cav' ? n*135/100 : n,
      'war.autoTroopStrength':strength(ctx=>appliesTo('cav',1.35,ctx)),
    }},
    breaker:{modifiers:{
      'battle.damage':(n,ctx)=>invading(ctx) ? n*14/10 : n,
      'unit.attackRange':(n,{unit})=>unit.kind==='arc' ? n+1 : n,
      'war.autoTroopStrength':strength(({side})=>side==='att' ? 1.4 : 1),
    }},
  };
}
