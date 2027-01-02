import { faction, nation, registerArmy, small, zhanguo } from './states.js';
import { registerSquads } from './squads.js';

function domestic(mod) {
  mod.modify('city.income',(n,ctx)=>{
    if (!zhanguo(ctx)) return;
    const key=nation(ctx);
    if (key==='zg_qin' && ctx.kind==='rice') return n*125/100;
    if (key==='zg_qi' && ctx.kind==='gold') return n*13/10;
    if (key==='zg_chu') return n*115/100;
    if (small(ctx,ctx.faction,key)) return n*13/10;
  });
  mod.modify('city.conscriptCost',(n,ctx)=>{
    if (zhanguo(ctx) && nation(ctx)==='zg_qin') return n*4/5;
  });
  mod.modify('officer.troopCap',(n,ctx)=>{
    if (zhanguo(ctx) && nation(ctx)==='zg_chu') return n+100;
  });
  mod.modify('command.effect',(n,ctx)=>{
    if (zhanguo(ctx) && nation(ctx)==='zg_qi') return n*3/2;
  },{actions:['school']});
  mod.modify('command.successRate',(n,ctx)=>{
    if (!zhanguo(ctx) || nation(ctx)!=='zg_yan') return;
    // Player lure has no valid row over 75. AI requires loyalty below 70.
    const {action,source,game,target}=ctx;
    if (action==='hire' || game.officers[target]?.loyalty<=(source==='ai' ? 69 : 75)) return n+15;
  },{actions:['hire','lure']});
  mod.on('officer.recruited',ctx=>{
    const {game,G,officer}=ctx;
    if (zhanguo(ctx) && nation(ctx)==='zg_yan' && officer.loyalty<85)
      G.changeLoyalty(game,officer.id,85-officer.loyalty);
  });
}

export function register(mod) {
  registerArmy(mod);
  const types=registerSquads(mod);
  domestic(mod);
  function panel(ctx) {
    if (!zhanguo(ctx)) return;
    const {game,G,officer,ui:{h},live}=ctx;
    const owner=faction(ctx), key=nation(ctx,owner);
    const troop=types.get(key);
    if (!troop && !small(ctx,owner,key,true)) return;
    const title=troop ? mod.t(key) : mod.t('minor');
    return {label:mod.t('panel'),render:()=>{
      const count=officer && troop ? G.troopComposition(game,officer,{
        faction:owner,soldiers:live?.soldiers,side:live?.side,
      }).filter(value=>value===troop).length : null;
      return h('div',{'data-zhanguo-troops':key},
        h('b',{},title),
        h('p',{},mod.t(troop ? key+'.effect' : 'minor.effect')),
        troop ? h('p',{},mod.t('auto')) : h('p',{},mod.t(small(ctx,owner,key) ? 'active' : 'inactive')),
        count!=null && h('p',{},mod.t('count',{n:count})));
    }};
  }
  mod.ui.city.tabs(panel);
  mod.ui.officer.tabs(panel);
}
