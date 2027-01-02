// Goals are cumulative, never per rank. Only use records maintained by the game.
const percent = (n,gain)=>n*(100+gain)/100;
const lureBonus = 3, hireDiscount = 15;
const titles = [
  {id:'leader', keys:['war.victories'], goals:[2,5,10], gain:100,
    hook:'officer.troopCap', apply:(n,gain)=>n+gain},
  {id:'champion', keys:['duel.wins'], goals:[1,3,6], gain:2, stat:'war'},
  {id:'vanguard', keys:['battle.kills'], goals:[1000,3000,8000], gain:5,
    hook:'battle.damage', apply:percent},
  {id:'defender', keys:['war.defended'], goals:[1,3,5], gain:8,
    actor:ctx=>ctx.targetOfficerId, hook:'battle.damage',
    apply:(n,gain,{battle,target})=>battle.castleDef && target.side==='d' ? percent(n,-gain) : n},
  {id:'advisor', keys:['strategy.hits'], goals:[5,15,40], gain:2, stat:'int'},
  {id:'minister', keys:['civil.land','civil.industry','civil.pop','civil.disaster','civil.gov'],
    goals:[10,25,60], gain:10, hook:'city.civilGain', apply:percent},
  {id:'envoy', keys:['mission.hire','mission.lure'], goals:[1,3,6], gain:2, stat:'virtue'},
  {id:'governor', keys:['office.governor'], goals:[6,24,48], gain:5,
    actor:ctx=>ctx.governor, hook:'city.income', apply:percent},
];

function total({stats,officerId},item) {
  return item.keys.reduce((sum,key)=>sum+stats.get(officerId,key),0);
}

function progress(ctx,t) {
  const {officerId,ui:{h}}=ctx;
  const rows=titles.map(item=>{
    const {id,goals,gain}=item, count=total(ctx,item);
    const rank=ctx.titles.getLevel(officerId,id);
    const goal=goals[rank], shown=rank || 1;
    return h('section',{'data-title':id,style:{padding:'8px 0',borderBottom:'1px solid #b89b633d'}},
      h('div',{style:{display:'flex',justifyContent:'space-between',gap:'1em'}},
        h('b',{},t(id)),h('span',{class:rank?'tagc':'hint'},rank?t('rank',{n:rank}):t('locked'))),
      h('div',{style:{margin:'4px 0'}},t(id+'.count')+' '+count+(goal?' / '+goal:' · '+t('full'))),
      h('div',{style:{height:'4px',background:'#95784142',marginBottom:'5px'}},
        h('div',{style:{height:'100%',background:'#ce9e47',width:(goal?Math.min(100,count*100/goal):100)+'%'}})),
      h('small',{},t(id+'.gain',{n:gain*shown,lure:lureBonus*shown,discount:hireDiscount*shown})));
  });
  return h('div',{'data-officer-titles':officerId,style:{width:'min(620px,75vw)'}},
    h('p',{class:'hint'},t('hint')),
    h('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(235px,100%),1fr))',
      gap:'2px 22px',overflowY:'auto',maxHeight:'50vh',paddingRight:'6px'}},rows));
}

export function register(mod) {
  const byStat=new Map();
  mod.stats.track();
  for (const item of titles) {
    const {id,stat,goals,gain,actor,hook,apply}=item;
    for (const key of item.keys) byStat.set(key,id);
    mod.titles.register({
      id, name:mod.t(id), maxLevel:goals.length, display:false, events:[],
      condition(ctx) {
        const count=total(ctx,item);
        return goals.filter(n=>count>=n).length;
      },
      ...(stat ? {bonus:{[stat]:gain}} : {
        actor,modifiers:{[hook]:(n,ctx)=>apply(n,gain*ctx.title.level,ctx)},
      }),
    },stat ? {keys:[stat]} : undefined);
  }
  // Command selectors are separate from the virtue stat's key filter.
  mod.modify('command.successRate',(rate,{game,executor,target,source,titles})=>{
    // The player has no lure table row above 75. AI only considers targets below 70.
    if (game.officers[target]?.loyalty <= (source==='ai' ? 69 : 75))
      return rate + lureBonus*titles.getLevel(executor,'envoy');
  },{actions:['lure']});
  mod.modify('command.cost',(price,{executor,titles})=>{
    const rank=titles.getLevel(executor,'envoy');
    if (rank) return percent(price,-hireDiscount*rank);
  },{actions:['hire']});
  // Revisit only the corresponding title. Other MODs own their own checks.
  mod.on('officer.statChanged',({officerId,key,titles})=>{
    titles.check(officerId,byStat.get(key));
  },{keys:[...byStat.keys()]});

  mod.lifecycle({load:({game,titles})=>{
    for (const [id,stats] of Object.entries(game.officerStats ?? {})) {
      const candidates=new Set(Object.keys(stats).map(key=>byStat.get(key)).filter(Boolean));
      for (const key of candidates) titles.check(Number(id),key);
    }
  }});
  // Deployed officers leave the city roster until settlement. Keep only
  // their IDs so title announcements also work after a battle suspension.
  mod.on('war.start',({game,war,state})=>{
    const army=game.player===war.attacker ? war.att : game.player===war.defender ? war.def : null;
    if (army) state.set('deployed',army.ids.slice());
  });
  mod.on('officer.factionChanged',({game,officerId,state,faction,source})=>{
    const army=state.get('deployed');
    if (source!=='battle' || !army) return;
    const next=army.filter(id=>id!==officerId);
    if (faction===game.player) next.push(officerId);
    state.set('deployed',next);
  });
  mod.on('war.end',({state})=>{
    if (state.get('deployed')) state.set('deployed',null);
  });
  mod.on('officer.titleChanged',({game,officerId,key,level,G,log,state})=>{
    if (!log || !level || !key.startsWith(mod.id+'/')) return;
    const faction=G.factionOf(game,officerId);
    if (faction!==game.player && !(faction===G.NONE && state.get('deployed')?.includes(officerId))) return;
    log(mod.t('award',{who:G.name(officerId),title:mod.t(key.slice(mod.id.length+1)),rank:level}));
  });
  mod.ui.officer.badges(({titles:held,officerId})=>{
    let best,rank=0;
    for (const {id} of titles) {
      const n=held.getLevel(officerId,id);
      if (n>rank) { best=id; rank=n; }
    }
    if (best) return {label:mod.t(best),value:mod.t('rank',{n:rank})};
  });
  mod.ui.officer.tabs(ctx=>{
    const n=titles.filter(({id})=>ctx.titles.has(ctx.officerId,id)).length;
    return {label:mod.t('tab',{n}),render:()=>progress(ctx,mod.t)};
  });
}
