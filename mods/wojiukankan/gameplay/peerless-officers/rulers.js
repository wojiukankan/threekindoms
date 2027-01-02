function rulerHas({game,traits,faction},key) {
  return traits.has(game.factions[faction]?.ruler,key);
}

export function registerRulers(mod) {
  // Check the original winning roster, not the post-war garrison (which may
  // contain prisoners and omit officers reassigned to another city).
  const conversions=new WeakSet();
  mod.modify('war.reserveReward',(amount,ctx)=>{
    const {war,side,traits,enemyLosses}=ctx;
    const present=war[side].ids.some(id=>traits.has(id,'ambition'));
    if (!present && !rulerHas(ctx,'ambition')) return;
    const recruits=Math.floor(enemyLosses*(present ? 30 : 15)/100);
    if (recruits) conversions.add(war);
    return amount+recruits;
  });
  mod.ui.war.results(({war,settlement})=>{
    const n=settlement.reserveReward?.gain;
    if (n && conversions.has(war)) return {label:mod.t('reserveGain',{n})};
  });

  // Corps allocate their own books independently of the ruler's allowance.
  mod.modify('faction.bookCount',(n,ctx)=>rulerHas(ctx,'benevolence') ? n+1 : n);
  mod.modify('command.successRate',(rate,ctx)=>{
    const {game,source,target}=ctx;
    if (game.officers[target]?.loyalty <= (source==='ai' ? 69 : 75) && rulerHas(ctx,'benevolence'))
      return rate+12;
  },{actions:['lure']});
  mod.on('officer.recruited',ctx=>{
    const {game,G,officer}=ctx;
    if (officer.loyalty<80 && rulerHas(ctx,'benevolence'))
      G.changeLoyalty(game,officer.id,80-officer.loyalty);
  });
  mod.on('month.start',({game,G,traits})=>{
    for (const city of game.cities) {
      const present=city.officers.some(id=>game.officers[id].status===G.SERVING && traits.has(id,'benevolence'));
      if (!present) continue;
      // Apply once per city, even if several officers have the same trait.
      for (const who of city.officers) {
        const officer=game.officers[who];
        if (officer.status===G.SERVING && officer.loyalty<99) G.changeLoyalty(game,who,3,99);
      }
    }
  });
}
