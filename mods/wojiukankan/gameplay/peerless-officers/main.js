import { registerVanguard } from './vanguard.js';
import { registerStrategists } from './strategists.js';
import { registerRulers } from './rulers.js';

// Use the campaign's entity keys, including when the officer list is reordered.
const owners = {
  flying:'lv_bu', command:'guan_yu', menace:'zhang_fei', courage:'zhao_yun',
  marksman:'huang_zhong', pursuit:'ma_chao', guard:'dian_wei', bulwark:'cao_ren',
  awe:'zhang_liao', raid:'gan_ning', insight:'zhuge_liang', blaze:'zhou_yu',
  phoenix:'pang_tong', foresight:'sima_yi', steward:'xun_yu',
  tiger:'xu_chu', fury:'xiahou_dun', adapt:'zhang_he', frenzy:'wei_yan',
  charge:'sun_ce', pierce:'taishi_ci', chainFire:'lu_xun', lastPlan:'guo_jia',
  venom:'jia_xu', ambition:'cao_cao', benevolence:'liu_bei',
};
const rankS = new Set(['flying','command','menace','courage','marksman','pursuit','insight',
  'blaze','phoenix','foresight','lastPlan','ambition','benevolence']);
const fire = new Set([0,5,7,14]);

function protectedByForesight(field,unit,traits) {
  return field.units.some(v=>!v.gone && v.side===unit.side &&
    field.dist(v,unit)<=2 && traits.has(v.id,'foresight'));
}

function damageScale(field,traits,phoenix,primary,unit) {
  if (unit===primary) return phoenix ? 2 : 1;
  return protectedByForesight(field,unit,traits) ? 0.5 : 1;
}

function extendFire({id,field,target,previous,officerId,traits}) {
  if (![0,7,14].includes(id) || !traits.has(officerId,'blaze')) return;
  // Keep earlier rules' multipliers on cells already included in the cast.
  const extra = id === 14 ? field.component(target,true) :
    field.side(target.side).filter(v=>id === 0 ? field.adjacent(v,target) : field.dist(v,target) === 1);
  const seen = new Set(previous.map(row=>row.unit ?? row));
  const area = previous.concat(extra.filter(unit=>!seen.has(unit)).map(unit=>({unit,scale:1})));
  if (id !== 7) return area;
  // Wildfire boosts the primary, original cross and new diagonals alike.
  if (!seen.has(target)) area.unshift({unit:target,scale:1});
  return area.map(row=>({unit:row.unit ?? row,scale:(row.scale ?? 1)*1.5}));
}

export function register(mod) {
  // Only the soldiers share a healing budget. The commander's own hits
  // still go through recoverHp for the health cap and actual gain.
  const healing = new WeakMap();
  const struck = new WeakSet();
  registerRulers(mod);
  mod.providers.register('peerless-officers.choices', () => Object.keys(owners).map(id => ({
    id, name:mod.t(id), rank:rankS.has(id) ? 'S' : 'A+', effect:mod.t(id+'.effect'),
  })));
  // Keep the grant with this plugin so a saved officer still has it when
  // the setup-only founding plugin is turned off.
  function applyPersonalTraits({game, traits}) {
    for (const id of game.clones ?? []) {
      const key = game.officers[id]?.peerlessTrait;
      if (key && Object.hasOwn(owners, key) && !traits.has(id, key))
        traits.add(id, key, {source:'custom-officer'});
    }
  }
  mod.lifecycle({new:applyPersonalTraits, load:applyPersonalTraits});
  const special = {
    ...registerVanguard(mod),
    ...registerStrategists(mod),
    flying:{ modifiers:{
      'unit.actionCount':(n,{unit})=>unit.kind==='cav' ? Math.max(3,n) : n,
    } },
    command:{ modifiers:{
      'officer.troopCap':n=>n+300,
      'battle.damage':n=>n*105/100,
    } },
    menace:{ modifiers:{'battle.damage':n=>n*115/100}, on:{'unit.afterAttack':({battle,attacker,damage,trait})=>{
      const heal=Math.floor(damage/5);
      if (!heal) return;
      if (attacker.kind==='gen') {
        battle.recoverHp(attacker.side,heal,trait.key);
        return;
      }
      const side=battle.side[attacker.side];
      const prior=healing.get(side);
      const used=prior?.round===battle.round ? prior.used : 0;
      const amount=Math.min(15-used,heal);
      if (amount>0) {
        const gain=battle.recoverHp(attacker.side,amount,trait.key);
        healing.set(side,{round:battle.round,used:used+gain});
      }
    }} },
    marksman:{ modifiers:{
      'battle.damage':(n,{attacker,ranged})=>attacker.kind==='arc' && ranged ? n*110/100 : n,
    } },
    pursuit:{
      modifiers:{'battle.damage':(n,{attacker})=>attacker.kind==='cav' ? n*140/100 : n},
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
        attacker.kind!=='gen' && !struck.has(attacker) ? n*2 : n},
      // The damage formula runs before the hit roll. Misses keep the bonus.
      on:{'unit.afterAttack':({attacker,hit})=>{
        if (hit && attacker.kind!=='gen') struck.add(attacker);
      }},
    },
    insight:{ modifiers:{'war.strategyCost':n=>Math.ceil(n/2)} },
    blaze:{ modifiers:{'war.strategyRange':(n,{id})=>fire.has(id) ? n+3 : n} },
    steward:{ modifiers:{'city.civilGain':n=>n*2} },
  };
  for (const [id,owner] of Object.entries(owners)) {
    mod.traits.register({id,name:mod.t(id),personal:true,...special[id]});
    mod.traits.assign(owner,id);
  }
  mod.rules.register('war.strategyTargets',extendFire);
  // Apply after the area is assembled so preview and resolution use the
  // same multipliers. A single cast still rolls, pays and awards credit once.
  mod.rules.register('war.strategyTargets',({field,traits,officerId,target,previous})=>{
    const phoenix=traits.has(officerId,'phoenix');
    if (!phoenix && previous.length===1 && previous[0]?.unit===target) return;
    const rows=previous.map(row=>{
      const unit=row?.unit ?? row;
      if (!unit) return row;
      const factor=damageScale(field,traits,phoenix,target,unit);
      return factor===1 ? row : {unit,scale:(row.scale ?? 1)*factor};
    });
    // A preceding area rule may have left the mandatory primary implicit.
    if (phoenix && !rows.some(row=>row?.unit===target)) rows.unshift({unit:target,scale:2});
    return rows;
  },{priority:10});
  // Custom strategies choose their own targets and skip strategyTargets.
  mod.modify('war.strategyEffect',(n,{id,key,field,traits,officerId,primaryTarget,target})=>{
    if (typeof id!=='string' || (key!=='soldiers' && key!=='hp')) return;
    return n*damageScale(field,traits,traits.has(officerId,'phoenix'),primaryTarget,target);
  });
  mod.modify('war.strategyProbability',(n,{field,target,traits})=>
    target && protectedByForesight(field,target,traits) ? n/2 : n);
  mod.rules.register('unit.actionLimits',({previous,traits,officerId,unit})=>{
    if (unit.kind==='gen' && traits.has(officerId,'courage'))
      return {...previous,extraMoves:(previous.extraMoves ?? 0)+2};
    // Flying General grants three actions, but keeps the troop’s ranged limit.
    if (unit.kind==='cav' && traits.has(officerId,'flying')) {
      const limits={...previous};
      for (const key of ['maxMoves','maxAttacks','maxMeleeAttacks'])
        if (limits[key]<3) limits[key]=3;
      return limits;
    }
  });
  mod.modify('battle.damage',(n,{traits,targetOfficerId,target,battle,ranged})=>{
    if (traits.has(targetOfficerId,'courage')) n=n*(target.kind==='gen' ? 50 : 80)/100;
    if (!ranged && traits.has(targetOfficerId,'guard')) n=n*85/100;
    if (traits.has(targetOfficerId,'bulwark')) n=n*(battle.castleDef && target.side==='d' ? 50 : 65)/100;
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
      if (traits.has(id,'awe')) battle.addEffect('morale',{side,source:mod.id+'/awe',strength:25,permanent:true});
    }
  });
  mod.ui.officer.tabs(({officerId,traits,ui})=>{
    const held=Object.keys(owners).filter(id=>traits.has(officerId,id));
    if (!held.length) return;
    return {label:held.map(id=>mod.t(id)).join(' · '),render:()=>ui.h('div',{'data-peerless':officerId},
      held.map(id=>ui.h('p',{},ui.h('b',{},rankS.has(id) ? 'S' : 'A+'),' · ',mod.t(id+'.effect'))))};
  });
}
