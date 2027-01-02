import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical} from '../../engine/core/battle/tactical.js';
import {mods} from '../../engine/mod/runtime.js';
import {tn} from '../../engine/i18n/i18n.js';

G.setData((await readOpening()).data);
afterEach(()=>mods.dispose());
async function effect(spec = {}) {
  let key;
  await mods.install({id:'fixture'},{register(m){
    key=m.effects.register({id:'focus',name:'Focus',...spec});
  }});
  return key;
}

function board() {
  const g=G.newGame(4,1,1);
  for (const id of [38,51]) Object.assign(g.officers[id],{level:8,war:95,soldiers:1000,hp:100});
  const b=new Tactical(g,38,51,2,G.rng(g),{human:'a'});
  b.deploy();
  const A=b.side.a, D=b.side.d;
  A.F=40; A.tp=40; D.tp=0;
  const [arc,second]=b.units.filter(u=>u.side==='a' && u.kind==='arc');
  const target=b.units.find(u=>u.side==='d' && u.kind==='arc');
  return {b,A,D,arc,second,target};
}

test('E06: a registered effect runs only for affected squads, from the first queue to expiry',async()=>{
  const seen=[];
  const key=await effect({
    badge:'F',description:'One extra turn',duration:1,
    modifiers:{'unit.actionCount':(n,{effectStacks})=>n+effectStacks},
    on:{'unit.attack':({event,effectStrength})=>seen.push([event.u.side,effectStrength])},
  });
  assert.equal(key,'fixture/focus');
  await mods.install({id:'grant'},{register(m){
    m.on('battle.deployed',({battle})=>battle.addEffect(key,{side:'a',kind:'arc',strength:2}));
  }});
  const {b,arc,target}=board();
  assert.equal(b.queue.filter(u=>u===arc).length,2);
  assert.equal(b.queue.filter(u=>u===target).length,1);
  assert.equal(b.effects('a')[0].char,'F');
  assert.equal(b.effects('d').length,0);
  b.attack(arc,target,true); b.attack(target,arc,true);
  assert.deepEqual(seen,[['a',2]]);
  b.endRound();
  assert.equal(b.queue.filter(u=>u===arc).length,1);
  assert.equal(b.hasEffect(key),false);
  assert.deepEqual(mods.errors,[]);
});

test('E06: global, side, kind, individual squad and general targets compose and remove by source',async()=>{
  const key=await effect();
  const {b,A,arc,second,target}=board();
  b.addEffect(key,{source:'weather'});
  b.addEffect(key,{source:'army',side:A});
  b.addEffect(key,{source:'ranged',kind:'arc'});
  b.addEffect(key,{source:'elite',unit:arc});
  b.addEffect(key,{source:'hero',side:'d',kind:'gen'});
  assert.equal(b.getEffectStacks(key,arc),4);
  assert.equal(b.getEffectStacks(key,second),3);
  assert.equal(b.getEffectStacks(key,b.gen('a')),2);
  assert.equal(b.getEffectStacks(key,b.gen('d')),2);
  assert.equal(b.getEffectStacks(key,target),2);
  assert.equal(b.hasEffect(key,{unit:target,source:'army'}),false);
  assert.equal(b.removeEffect(key,{unit:arc}),1);
  assert.equal(b.getEffectStacks(key,arc),3);
  assert.equal(b.removeEffect(key,{source:'weather'}),1);
  assert.equal(b.getEffectStacks(key,arc),2);
  assert.equal(b.removeEffect(key),3);
  assert.equal(b.hasEffect(key),false);
});

test('E06: refresh, extension, capped stacks, independent timers, strongest and permanent effects',async()=>{
  const key=await effect();
  const {b}=board();
  const grant=(stacking,duration,strength=1)=>b.addEffect(key,{source:stacking,stacking,duration,strength,maxStacks:2});
  for (const policy of ['refresh','extend','stack','independent','max','permanent']) grant(policy,2,3);
  b.endRound();
  for (const policy of ['refresh','extend','stack','independent','max','permanent']) grant(policy,3,2);
  grant('stack',2);
  const rows=()=>b.effects('a').map(e=>[e.source,e.n,e.stacks,e.strength]);
  assert.deepEqual(rows(),[
    ['refresh',3,1,2],['extend',4,1,3],['stack',3,2,5],['independent',1,1,3],
    ['max',1,1,3],['permanent',Infinity,1,2],['independent',3,1,2],
  ]);
  grant('max',2,5);
  assert.equal(b.getEffectStrength(key,{source:'max'}),5);
  b.endRound();
  assert.equal(b.getEffectStacks(key,{source:'independent'}),1);
  b.endRound(); b.endRound(); b.endRound();
  assert.deepEqual(rows(),[['permanent',Infinity,1,2]]);
  assert.equal(board().b.hasEffect(key),false);
});

test('E06: cooldown belongs to the source and target, outlives removal, and expires exactly once',async()=>{
  const key=await effect({cooldown:2,duration:5});
  const {b,arc,second}=board();
  const args={unit:arc,source:'one'};
  b.addEffect(key,args);
  assert.equal(b.removeEffect(key,args),1);
  assert.equal(b.addEffect(key,args),undefined);
  assert.ok(b.addEffect(key,{...args,unit:second}));
  assert.ok(b.addEffect(key,{...args,source:'two'}));
  assert.equal(b.getEffectCooldown(key,args),2);
  b.endRound();
  assert.equal(b.getEffectCooldown(key,args),1);
  b.endRound();
  assert.equal(b.getEffectCooldown(key,args),0);
  assert.ok(b.addEffect(key,args));
});

test('E06: crossbows extend both command modes, and a passive effect never locks out a tactic',()=>{
  const {b,arc,second,target}=board();
  b.units=[b.gen('a'),b.gen('d'),arc,target];
  Object.assign(arc,{x:3,y:5}); Object.assign(target,{x:10,y:5});
  b.map=Array.from({length:10},()=>Array(16).fill(0));
  b.addEffect('xbow',{unit:arc,source:'equipment',strength:1,permanent:true});
  assert.equal(b.xbowBonus(arc),1);
  assert.deepEqual(b.getAvailableTargets(arc),[]);
  assert.equal(b.tactic('a','xbow').ok,true);
  assert.equal(b.getEffectStacks('xbow',arc),2);
  assert.equal(b.xbowBonus(arc),3);
  assert.equal(b.xbowBonus(second),2);
  assert.equal(b.pickTarget(arc,'advance').unit,target);
  assert.equal(b.getAvailableTargets(arc)[0].unit,target);
  assert.equal(b.canTactic('a','morale'),false);
  assert.equal(b.canTactic('a','blast'),true);
  b.endRound(); b.endRound(); b.endRound();
  assert.equal(b.xbowBonus(arc),1);
  assert.equal(b.xbowBonus(second),0);
  assert.equal(b.canTactic('a','morale'),true);
});

test('crossbows show the bonus and the actual duration with a range penalty or advantage',async()=>{
  await mods.install({id:'range'},{register(m){
    m.modify('battle.tacticDuration',(n,{id})=>id==='xbow'?2:n);
    m.modify('unit.attackRange',(n,{unit})=>n+(unit.side==='a'?-1:1),{kinds:['arc']});
  }});
  const {b,arc,target}=board();
  b.side.d.tp=40;
  for (const [unit,range] of [[arc,3],[target,5]]) {
    assert.equal(b.attackRange(unit),range);
    assert.equal(tn('tactical.tip_xbow',b.tacticDuration(unit.side,'xbow')),'弓兵射程+2格（2回合）');
    assert.ok(b.tactic(unit.side,'xbow').ok);
    assert.equal(b.attackRange(unit),range+2);
  }
});

test('E06: fire stacks increase one roll on a ranged shot only, without changing base counters',()=>{
  const {b,A,arc,target}=board();
  const rolls=[];
  b.r=n=>{ rolls.push(n); return 4; };
  b.addEffect('fire',{side:'a',source:'innate',permanent:true});
  assert.equal(b.attack(arc,target,true).dmg,32);
  target.hp=100;
  assert.equal(b.attack(arc,target,false).fire,false);
  target.hp=100;
  assert.equal(b.tactic('a','fire').ok,true);
  assert.equal(b.attack(arc,target,true).dmg,36);
  assert.deepEqual(rolls,[10,10]);
  assert.equal(A.fx.fire,3);
  assert.equal(b.effects('a').length,2);
  b.removeEffect('fire',{side:'a',source:'innate'});
  assert.equal(b.getEffectStacks('fire','a'),1);
  assert.equal(A.fx.fire,3);
  assert.equal(b.effects('a').length,1);
});

test('E06: morale and custom defensive modifiers respect their targets and expire independently',async()=>{
  const key=await effect({
    actor:ctx=>ctx.target,
    modifiers:{'battle.damage':(n,{effectStrength})=>n-effectStrength},
  });
  const {b,A,arc,target}=board();
  b.r=()=>0;
  b.addEffect('morale',{side:'a',strength:10,permanent:true,source:'innate'});
  b.addEffect(key,{unit:target,strength:2,duration:1});
  assert.equal(b.tactic('a','morale').ok,true);
  assert.equal(A.F,45);
  assert.equal(b.getEffectStrength('morale',arc),15);
  assert.equal(b.attack(arc,target,true).dmg,36); // floor(55 × 70%) − 2
  b.endRound();
  assert.equal(b.attack(arc,target,true).dmg,38);
  assert.equal(b.removeEffect('morale',{source:'tactic'}),1);
  assert.equal(A.F,40);
  target.hp=100;
  assert.equal(b.attack(arc,target,true).dmg,35);
  assert.equal(b.removeEffect('morale',{source:'innate'}),1);
  assert.equal(b.attack(arc,target,true).dmg,28);
});
