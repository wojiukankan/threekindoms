import { invading } from './generals.js';

// AI diplomacy names the ruler as the executor and has no envoy picker.
// Treat Su Qin as its envoy only while he is serving this faction.
function negotiates({game,G,traits,executor,source,faction}) {
  if (source!=='ai') return traits.has(executor,'vertical');
  const id=G.entityId('officers','zg_su_qin');
  return game.officers[id]?.status===G.SERVING && G.factionOf(game,id)===faction && traits.has(id,'vertical');
}

const adjacent=({G,war})=>war?.from!=null && G.roads(war.from).includes(war.city);
const damage=(n,{key})=>key==='soldiers' ? n*5/4 : n;

export function ministers(mod,zhanguo) {
  mod.modify('command.cost',(n,ctx)=>{
    if (zhanguo(ctx) && negotiates(ctx)) return Math.ceil(n/2);
  },{actions:['alliance']});
  mod.modify('alliance.duration',(n,ctx)=>{
    if (zhanguo(ctx) && negotiates(ctx)) return n+12;
  });
  mod.modify('war.strategyProbability',(n,ctx)=>{
    const {field,unit,target,traits}=ctx;
    if (target && target.side!==unit.side && zhanguo(ctx) && field.units.some(v=>
      !v.gone && v.side===target.side && field.dist(v,target)<=2 && traits.has(v.id,'jade'))) return n/2;
  });

  mod.modify('city.income',(n,ctx)=>{
    if (!zhanguo(ctx)) return;
    const {governor,kind,traits}=ctx;
    if (traits.has(governor,'reform')) return n*14/10;
    if (kind==='gold' && traits.has(governor,'empire')) return n*135/100;
    if (traits.has(governor,'law')) return n*13/10;
  });
  mod.on('month.start',ctx=>{
    if (!zhanguo(ctx)) return;
    const {game,G,traits}=ctx;
    const id=G.entityId('officers','zg_han_fei');
    if (game.officers[id]?.status!==G.SERVING || !traits.has(id,'law')) return;
    const city=G.officerCity(game,id);
    if (city?.officers[0]!==id) return;
    for (const who of city.officers) {
      const officer=game.officers[who];
      if (officer.status===G.SERVING && officer.loyalty<99) G.changeLoyalty(game,who,4,99);
    }
  });

  return {
    rescue:{modifiers:{
      'war.strategyCost':n=>Math.ceil(n/2),
      'war.strategyEffect':damage,
      'war.strategyTickDamage':damage,
    }},
    reform:{modifiers:{
      'city.civilGain':(n,{action})=>['land','industry','pop'].includes(action) ? n*2 : n,
    }},
    horizontal:{modifiers:{
      'command.successRate':(n,{action,source,game,target})=>{
        const loyalty=game.officers[target]?.loyalty;
        if (action==='lure' && loyalty<=(source==='ai' ? 69 : 75) || action==='sow' || action==='alliance') return n+25;
        return n;
      },
    }},
    nearAttack:{modifiers:{
      'war.strategyCost':n=>Math.ceil(n*3/4),
      'battle.damage':(n,ctx)=>invading(ctx) && adjacent({G:ctx.G,war:ctx.battle.war}) ? n*13/10 : n,
      'war.autoTroopStrength':(n,ctx)=>ctx.side==='att' && adjacent(ctx) ? n*Math.sqrt(1.3) : n,
    }},
    empire:{modifiers:{'city.civilGain':n=>n*18/10}},
  };
}
