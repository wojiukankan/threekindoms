import { portraits } from './art/roster.js';

const illustrated=new Set(portraits);
const folders={portrait:'portraits',halfbody:'halfbody',face:'faces'};

const owners = {
  demon:'sg_oda_nobunaga', banner:'sg_takeda_shingen', god:'sg_uesugi_kenshin',
  patience:'sg_tokugawa_ieyasu', unifier:'sg_toyotomi_hideyoshi', bravest:'sg_sanada_yukimura',
};

const sengoku=({game})=>isSengoku(game.content);
function isSengoku(source) {
  const {scenario,map}=source ?? {};
  return scenario?.startsWith('japan-sengoku-') && (map?.id ?? map)==='japan-sengoku';
}

// Use the current troop cap, so a battered unit keeps its bonus in the next
// skirmish. Retreated squads count as survivors, as in the battle report.
function bravestPercent(soldiers,{G,game,officerId}) {
  const cap=G.troopCap(game,officerId);
  if (!cap) return 100;
  const steps=Math.floor(Math.max(0,cap-soldiers)*5/cap);
  return 100+20*Math.min(4,steps);
}

function registerRecovery(mod) {
  // Campaign state survives a suspension. The war's total losses include
  // everyone, so store only Ieyasu's opening force and original allegiance.
  mod.on('war.start',ctx=>{
    if (!sengoku(ctx)) return;
    const {war,game,state,traits}=ctx;
    for (const side of ['att','def']) {
      const id=war[side].ids.find(id=>traits.has(id,'patience'));
      if (id==null) continue;
      const faction=side==='att' ? war.attacker : war.defender;
      state.set('deployed',{id,faction,soldiers:game.officers[id].soldiers});
      return;
    }
  });
  const recovered=new WeakMap();
  mod.on('war.end',ctx=>{
    if (!sengoku(ctx)) return;
    const {game,G,state,war,traits}=ctx;
    const start=state.get('deployed');
    if (!start) return;
    state.set('deployed',null);
    const {id,soldiers,faction}=start, officer=game.officers[id], city=G.officerCity(game,id);
    if (officer.status!==G.SERVING || city?.faction!==faction || !traits.has(id,'patience')) return;
    const before=officer.soldiers;
    const gain=Math.min(Math.floor((soldiers-before)*3/10),G.troopCap(game,id)-before);
    if (gain>0) {
      officer.soldiers+=gain;
      mod.emit('officer.troopsChanged',game,{officer,city,before,delta:gain,source:'mod'});
      recovered.set(war,gain);
    }
  });
  mod.ui.war.results(({war})=>{
    const n=recovered.get(war);
    if (n) return {label:mod.t('recovered',{n})};
  });
}

export function register(mod) {
  mod.ui.officer.art?.(({source,key,kind})=>{
    if (!isSengoku(source) || !illustrated.has(key) || !folders[kind]) return;
    const file=`art/${folders[kind]}/${key}.webp`;
    return mod.asset ? mod.asset(file) : new URL(file,import.meta.url).href;
  });
  const gun=mod.troops.register({
    id:'teppo', name:mod.t('teppo'), base:'arc', range:5, attack:1.3, actions:1,
    spriteSheet:'sprites/teppo', projectile:'bullet',
  });
  // Run before Elite Troops (priority 10). Never overwrite an explicit order,
  // even if it names the original bow instead of a promoted troop.
  mod.rules.register('battle.composition',ctx=>{
    const {base,previous,saved}=ctx;
    if (!sengoku(ctx) || previous.includes(gun)) return;
    const slot=previous.findIndex((key,i)=>key==='arc' && base[i]==='arc' && !saved[i]);
    if (slot>=0) return previous.map((key,i)=>i===slot ? gun : key);
  });

  // Auto resolution has no ranges or morale turns. It already accounts for
  // the gun's own attack. Apply the extra multipliers only to matching squads.
  const effects={
    demon:{
      'unit.attackRange':(n,{unit})=>unit.troop===gun ? n+1 : n,
      'battle.damage':(n,{attacker})=>attacker.troop===gun ? n*14/10 : n,
      'war.autoTroopStrength':(n,{troop})=>troop===gun ? n*Math.sqrt(1.4) : n,
    },
    banner:{
      'battle.damage':(n,{attacker})=>attacker.kind==='cav' ? n*14/10 : n,
      'war.moveCost':n=>Math.max(1,n-1),
      'war.autoTroopStrength':(n,{kind})=>kind==='cav' ? n*Math.sqrt(1.4) : n,
    },
    god:{
      'battle.damage':n=>n*12/10,
      'war.autoTroopStrength':n=>n*Math.sqrt(1.4),
    },
    patience:{
      'unit.defensePower':n=>n*4/3,
      'war.autoTroopStrength':n=>n*Math.sqrt(4/3),
    },
    unifier:{
      'city.civilGain':(n,{action})=>action==='disaster' ? n*2 : n*3/2,
      'command.successRate':(n,{action,game,target,source})=>{
        if (action==='lure' && game.officers[target]?.loyalty<=(source==='ai' ? 69 : 75)) return n+15;
        return n;
      },
    },
    bravest:{
      'battle.damage':(n,ctx)=>n*bravestPercent(ctx.battle.troops(ctx.attacker.side),ctx)/100,
      'war.autoTroopStrength':(n,ctx)=>n*Math.sqrt(bravestPercent(ctx.officer.soldiers,ctx)/100),
    },
  };
  for (const [id,owner] of Object.entries(owners)) {
    mod.traits.register({id,name:mod.t(id),personal:true,when:sengoku,modifiers:effects[id]});
    mod.traits.assign(owner,id);
  }

  mod.modify('city.income',(n,ctx)=>{
    if (ctx.kind==='gold' && sengoku(ctx) && ctx.traits.has(ctx.governor,'demon')) return n*5/4;
  });
  mod.on('officer.recruited',ctx=>{
    const {game,G,traits,officer,governor}=ctx;
    if (sengoku(ctx) && traits.has(governor,'unifier') && officer.loyalty<80)
      G.changeLoyalty(game,officer.id,80-officer.loyalty);
  });
  mod.on('battle.deployed',ctx=>{
    if (!sengoku(ctx)) return;
    const {battle,traits}=ctx;
    for (const side of ['a','d']) if (traits.has(battle.side[side].id,'god'))
      battle.addEffect('morale',{side,source:mod.id+'/god',strength:12,permanent:true});
  });
  registerRecovery(mod);

  mod.ui.officer.tabs(ctx=>{
    if (!sengoku(ctx)) return;
    const {game,G,traits,officer,officerId,ui,live}=ctx;
    const ability=Object.keys(owners).find(key=>traits.has(officerId,key));
    const equipped=G.troopComposition(game,officer,{soldiers:live?.soldiers,side:live?.side}).includes(gun);
    if (!ability && !equipped) return;
    return {label:mod.t(ability ?? 'teppo'),render:()=>ui.h('div',{'data-sengoku':officerId},
      ability && ui.h('p',{},mod.t(ability+'.effect')),
      (equipped || ability==='demon') && ui.h('p',{},ui.h('b',{},mod.t('teppo')),' · ',mod.t('teppo.effect')))};
  });
}
