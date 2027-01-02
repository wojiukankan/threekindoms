import { faction, nation, small, zhanguo } from './states.js';

const specs=[
  ['zg_qin','zg_raider','inf',{attack:1.5,defense:1.25}],
  ['zg_wei','zg_guard','inf',{attack:1.3,defense:2}],
  ['zg_zhao','zg_horse_archer','cav',{actions:3,range:3,maxAttacks:2,maxRangedAttacks:1}],
  ['zg_han','zg_crossbow','arc',{range:5,attack:0.75,actions:1,maxMoves:1,maxAttacks:2,volley:true}],
  ['zg_qi','zg_striker','inf',{actions:2,attack:1.15,defense:1.25}],
  ['zg_chu','zg_longbow','arc',{range:7}],
  ['zg_yan','zg_lancer','cav',{attack:1.3,defense:1.25}],
];

function promote({base,previous,saved},type,kind) {
  if (previous.includes(type)) return;
  const free=(key,i)=>!saved[i] && key===base[i];
  let slot=previous.findIndex((key,i)=>key===kind && free(key,i));
  if (slot<0) slot=previous.findIndex(free);
  if (slot>=0) return previous.map((key,i)=>i===slot ? type : key);
}

function owner(ctx,unit) {
  const side=ctx.battle.side[unit.side];
  return side.faction ?? faction({...ctx,officerId:side.id});
}

function attackingBonus(key,kind,ranged) {
  if (key==='zg_qin' && kind==='inf') return 115;
  if (key==='zg_wei') return 110;
  if (key==='zg_zhao' && kind==='cav' || key==='zg_han' && kind==='arc' && ranged) return 120;
  return 100;
}

export function registerSquads(mod) {
  const types=new Map();
  for (const [key,id,base,spec] of specs)
    types.set(key,mod.troops.register({id,spriteSheet:`sprites/${id}`,name:mod.t(key),base,...spec}));
  const raider=types.get('zg_qin'), longbow=types.get('zg_chu'), lancer=types.get('zg_yan');

  // Keep manual slots (even regular troops). National troops go before
  // King Wuling's extra mounted squad (5) and automatic elite variants (10).
  mod.rules.register('battle.composition',ctx=>{
    if (!zhanguo(ctx)) return;
    const type=types.get(nation(ctx));
    if (type) return promote(ctx,type,ctx.G.troopInfo(type).base);
  });

  mod.rules.register('unit.actionLimits',ctx=>{
    if (ctx.unit.troop===raider && zhanguo(ctx))
      return {...ctx.previous,extraMoves:(ctx.previous.extraMoves ?? 0)+1};
  });

  mod.on('unit.killed',ctx=>{
    const {attacker,target,battle}=ctx;
    if (attacker.troop===raider && target.kind!=='gen' && zhanguo(ctx))
      battle.grantAction(attacker,{source:raider,defeated:target,ignoreLimits:true});
  },{kinds:[raider]});

  const ready=new WeakSet();
  const melee=ctx=>!ctx.ranged && !ctx.counter && !ctx.secondary;
  mod.on('unit.move',ctx=>{ if (zhanguo(ctx)) ready.add(ctx.event.u); },{kinds:[lancer]});
  mod.on('unit.afterAttack',ctx=>{
    if (melee(ctx)) ready.delete(ctx.attacker);
  },{kinds:[lancer]});

  mod.modify('battle.damage',(n,ctx)=>{
    if (!zhanguo(ctx)) return;
    const {battle,attacker,target,ranged}=ctx;
    const key=nation(ctx,owner(ctx,attacker));
    n=n*attackingBonus(key,attacker.kind,ranged)/100;
    if (ranged && target.kind==='inf' && nation(ctx,owner(ctx,target))==='zg_qin') n=n*80/100;
    if (attacker.troop===longbow && ranged) n=n*125/100;
    if (attacker.troop===lancer && melee(ctx) && ready.has(attacker)) n=n*18/10;
    // A defensive army can initiate a skirmish on the campaign map.
    if ((battle.side[target.side].fieldUnit?.side ?? (target.side==='d' ? 'def' : 'att'))==='def') {
      const defending=owner(ctx,target);
      if (small(ctx,defending,nation(ctx,defending))) n=n*85/100;
    }
    return n;
  });

  // Base attack and defense are already in engine strength. Simulate only
  // extra actions, conditional attacks and state-wide bonuses here.
  const extra=new Map([
    [raider,1.2],[types.get('zg_zhao'),1.5],[types.get('zg_han'),2],
    [types.get('zg_qi'),2],[longbow,1.25],[lancer,1.4],
  ]);
  mod.modify('war.autoTroopStrength',(n,ctx)=>{
    if (!zhanguo(ctx)) return;
    const key=nation(ctx);
    let factor=attackingBonus(key,ctx.kind,true)/100*(extra.get(ctx.troop) ?? 1);
    if (ctx.side==='def' && small(ctx,ctx.faction,key)) factor/=0.85;
    return n*Math.sqrt(factor);
  });
  return types;
}
