const campaigns=new Set(['356','318','284','260','230','heroes'].map(s=>'zhanguo-'+s));
const minor=new Set(['zg_zhou','zg_lu','zg_song','zg_zhongshan','zg_yue','zg_ba','zg_shu','zg_wei_minor']);

export function zhanguo({game}) {
  const {scenario,map}=game.content ?? {};
  return campaigns.has(scenario) && (map?.id ?? map)==='china-zhanguo';
}

export function faction({game,G,faction,live,officerId,state}) {
  return faction ?? live?.faction ?? state.get('army')?.[officerId] ?? G.factionOf(game,officerId);
}

export function nation(ctx,owner=faction(ctx)) {
  return ctx.G.entityKey('factions',owner);
}

export function small(ctx,owner,key,anySize=false) {
  return minor.has(key) && (anySize || ctx.G.citiesOf(ctx.game,owner).length<=3);
}

// Both armies leave their cities during a campaign. Keep IDs and affiliations
// only, including changes from battlefield defections and suspended games.
export function registerArmy(mod) {
  mod.on('war.start',ctx=>{
    if (!zhanguo(ctx)) return;
    const {war,state}=ctx, army={};
    for (const id of war.att.ids) army[id]=war.attacker;
    for (const id of war.def.ids) army[id]=war.defender;
    state.set('army',army);
  });
  mod.on('officer.factionChanged',ctx=>{
    if (!zhanguo(ctx)) return;
    const {state,officerId,faction}=ctx, army=state.get('army');
    if (army?.[officerId]!=null) state.set('army',{...army,[officerId]:faction});
  });
  mod.on('war.end',ctx=>{ if (zhanguo(ctx)) ctx.state.set('army',null); });
  mod.providers.register('zhanguo.faction',ctx=>{
    if (zhanguo(ctx)) return faction(ctx);
  });
}
