const cavalry='zhanguo-troops/zg_horse_archer';

export function registerRulers(mod,zhanguo) {
  function ruler({game,faction,officerId,traits},key) {
    // Use the official attached army while the city roster is empty.
    const owner=faction ?? mod.providers.get('zhanguo.faction',game,{officerId})[0];
    return traits.has(game.factions[owner]?.ruler,key);
  }

  mod.modify('faction.bookCount',(n,ctx)=>{
    if (!zhanguo(ctx)) return;
    if (ruler(ctx,'emperor')) return n+2;
    if (ruler(ctx,'surprise') || ruler(ctx,'talent')) return n+1;
  });
  mod.modify('officer.troopCap',(n,ctx)=>{
    if (zhanguo(ctx) && ruler(ctx,'emperor')) return n+100;
  });
  mod.modify('officer.expGain',(n,ctx)=>{
    if (zhanguo(ctx) && ruler(ctx,'surprise')) return Math.floor(n*3/2);
  });

  // National troops go first, elite variants last. Never overwrite an order.
  mod.rules.register('battle.composition',ctx=>{
    if (!zhanguo(ctx) || !ruler(ctx,'mounted')) return;
    const {previous,saved,base}=ctx;
    const free=(key,i)=>!saved[i] && key===base[i];
    let slot=previous.findIndex((key,i)=>key==='cav' && free(key,i));
    if (slot<0) slot=previous.findIndex(free);
    if (slot>=0) return previous.map((key,i)=>i===slot ? cavalry : key);
  },{priority:5});

  mod.on('officer.recruited',ctx=>{
    const {G,game,officer}=ctx;
    if (zhanguo(ctx) && ruler(ctx,'talent') && officer.loyalty<95)
      G.changeLoyalty(game,officer.id,95-officer.loyalty);
  });
  mod.on('mission.success',ctx=>{
    if (!ctx.city || !zhanguo(ctx) || !ruler(ctx,'talent')) return;
    const {G,game,city}=ctx;
    const room=Math.max(0,G.cityCap(game,city,'reserve')-city.reserve);
    city.reserve+=Math.min(300,room);
  },{actions:['hire','lure']});
}
