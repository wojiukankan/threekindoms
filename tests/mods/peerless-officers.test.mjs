import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical, GW, GH} from '../../engine/core/battle/tactical.js';
import {Field,FOREST} from '../../engine/core/battle/field.js';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {mods} from '../../engine/mod/runtime.js';
import * as heroes from '../../mods/wojiukankan/gameplay/peerless-officers/main.js';
import * as elite from '../../mods/wojiukankan/gameplay/elite-troops/main.js';
import * as titles from '../../mods/wojiukankan/gameplay/officer-titles/main.js';

G.setData((await readOpening()).data);
mods.services.G=G;
const who=key=>G.entityId('officers',key);
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});
async function start() {
  await mods.install({id:'peerless-officers'},heroes);
  const g=G.newGame(4,1,37);
  mods.start(g,false);
  return g;
}
function duelField(g,left,right,terrain=2) {
  const a=who(left),d=who(right);
  for(const id of [a,d]) Object.assign(g.officers[id],{level:8,war:97,soldiers:1000,hp:40});
  const b=new Tactical(g,a,d,terrain,G.rng(g),{human:'a'});
  b.map=Array.from({length:GH},()=>Array(GW).fill(0));
  b.deploy();
  return b;
}

const squad=(b,side,troop)=>b.units.find(u=>u.side===side && u.troop===troop);
const horsebow='elite-troops/horsebow',crossbow='elite-troops/crossbow';
const actions=(b,u)=>{
  const {actionsLeft,movesLeft,attacksLeft}=b.actionState(u);
  return [actionsLeft,movesLeft,attacksLeft];
};

test('peerless: Lu Bu grants cavalry and horse archers three free choices under manual and AI control',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start();
  for (const troop of ['cav',horsebow]) for (const manual of [true,false]) {
    const b=duelField(g,'lv_bu','liu_bei');
    const u=squad(b,'a',troop),d=squad(b,'d','arc');
    assert.deepEqual(actions(b,u),[3,3,3]);
    assert.deepEqual(actions(b,b.gen('a')),[2,2,2]);
    assert.deepEqual(actions(b,squad(b,'a','arc')),[1,1,1]);
    assert.deepEqual(actions(b,squad(b,'d','cav')),[2,2,2]);
    assert.deepEqual(actions(b,squad(b,'d',horsebow)),[3,2,1]);
    // Keep only this squad's naturally queued actions. No extra turns are injected.
    b.queue=b.queue.filter(v=>v===u);
    b.units=[b.gen('a'),b.gen('d'),u,d];
    b.side.d.tp=0;
    Object.assign(b.gen('a'),{x:1,y:1});
    Object.assign(u,{x:5,y:4});
    Object.assign(d,{x:troop===horsebow ? 8 : 6,y:4});
    b.side.a.F=30;
    for (let n=3;n>0;n--) {
      assert.equal(b.actionState(u).actionsLeft,n);
      if (manual) assert.equal(b.step(true).u,u);
      const ev=manual ? b.perform({type:'attack',target:d}) : b.step();
      assert.equal(ev.t,d);
      assert.equal(ev.ranged,troop===horsebow);
      assert.equal(ev.dmg,troop===horsebow ? 18 : 30);
    }
    assert.equal(b.actionState(u).attacks,3);
    assert.equal(b.step(manual).type,'round');
    // The next round can be spent entirely on movement instead.
    b.queue=b.queue.filter(v=>v===u);
    for (const x of [4,3,2]) {
      assert.equal(b.step(true).u,u);
      assert.equal(b.perform({type:'move',x,y:4}).type,'move');
    }
    assert.equal(b.actionState(u).moves,3);
    assert.equal(b.queue.length,0);
  }
});

test('peerless: Guan Yu adds 500 men and 15% damage to his own attacks and each troop kind',async()=>{
  const g=await start(), b=duelField(g,'guan_yu','liu_bei');
  assert.equal(G.troopCap(g,who('guan_yu')),1500);
  assert.equal(G.troopCap(g,who('zhang_fei')),1000);
  assert.equal(mods.entries('definition:traits').length,15);
  b.side.a.F=80;
  b.side.a.eq.atk=0;
  for (const [troop,base] of [['gen',40],['cav',80],['arc',56]]) {
    const target=b.units.find(u=>u.side==='d' && u.kind==='arc' && u.hp===100);
    assert.equal(b.attack(squad(b,'a',troop),target,troop==='arc').dmg,Math.floor(base*115/100));
  }
});

test('peerless: Zhao Yun alone gets two extra moves, his soldiers retain their limits and take less damage',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start(), b=duelField(g,'liu_bei','zhao_yun');
  assert.deepEqual(actions(b,b.gen('d')),[4,4,2]);
  for (const troop of ['arc','cav',crossbow,horsebow]) {
    assert.deepEqual(actions(b,squad(b,'d',troop)),actions(b,squad(b,'a',troop)));
  }
  b.side.a.F=60;
  b.side.d.eq.def=0;
  const cav=squad(b,'a','cav');
  assert.equal(b.attack(cav,b.gen('d'),false).dmg,15);
  assert.equal(b.attack(cav,squad(b,'d','arc'),false).dmg,48);
});

test('peerless: Zhang Fei heals from actual losses per hit and shares one 15 HP allowance per round',async()=>{
  const g=await start(), b=duelField(g,'zhang_fei','liu_bei');
  b.side.a.F=100;
  const targets=b.units.filter(u=>u.side==='d' && u.kind==='arc');
  for (const [i,attacker] of [b.gen('a'),squad(b,'a','arc')].entries()) {
    targets[i].hp=9;
    assert.equal(b.attack(attacker,targets[i],i===1).dmg,9);
    assert.equal(b.side.a.hp,41+i);
  }
  const cav=squad(b,'a','cav');
  b.attack(cav,targets[2],false);
  b.attack(cav,targets[3],false);
  assert.equal(b.side.a.hp,55);
  b.side.d.tp=0;
  b.endRound();
  b.attack(cav,squad(b,'d','cav'),false);
  assert.equal(b.side.a.hp,70);
});

test('peerless: only HP actually restored spends Zhang Fei’s allowance',async()=>{
  const g=await start(), b=duelField(g,'zhang_fei','liu_bei');
  const max=G.maxHp(b.side.a.o);
  b.gen('a').hp=b.side.a.hp=max-2;
  b.side.a.F=100;
  const targets=b.units.filter(u=>u.side==='d' && u.kind==='arc');
  const cav=squad(b,'a','cav');
  b.attack(cav,targets[0],false);
  assert.equal(b.side.a.hp,max);
  b.gen('a').hp=b.side.a.hp=40;
  b.attack(cav,targets[1],false);
  assert.equal(b.side.a.hp,53);
});

test('peerless: Dian Wei counters a landed melee blow but neither a miss nor a shot',async()=>{
  let accuracy=0;
  await mods.install({id:'accuracy'},{register:m=>m.modify('unit.hitChance',()=>accuracy)});
  const g=await start(), b=duelField(g,'liu_bei','dian_wei');
  const a=squad(b,'a','arc'),d=squad(b,'d','arc');
  Object.assign(a,{x:5,y:4});
  Object.assign(d,{x:6,y:4});
  b.side.a.F=30;
  assert.equal(b.attack(a,d,false).counter,undefined);
  accuracy=100;
  assert.equal(b.attack(a,d,false).counter.isCounter,true);
  assert.equal(b.attack(a,d,true).counter,undefined);
});

test('peerless: Ma Chao boosts both cavalry variants and chains mounted shots on distinct kills',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start(), b=duelField(g,'ma_chao','liu_bei');
  const archer=squad(b,'a',horsebow), cav=squad(b,'a','cav'), arc=squad(b,'a','arc');
  const target=squad(b,'d','arc');
  b.side.a.F=40;
  assert.equal(b.attack(arc,target,true).dmg,28);
  assert.equal(b.attack(cav,target,false).dmg,48);
  assert.equal(b.attack(archer,squad(b,'d',crossbow),true).dmg,28);
  const foes=b.units.filter(u=>u.side==='d' && u.kind==='cav').slice(0,4);
  b.units=[b.gen('a'),b.gen('d'),archer,...foes];
  Object.assign(archer,{x:7,y:4});
  [[7,1],[7,7],[4,4],[10,4]].forEach(([x,y],i)=>Object.assign(foes[i],{x,y,hp:1}));
  b.queue=b.queue.filter(u=>u===archer);
  for (const [i,foe] of foes.entries()) {
    assert.equal(b.step(true).u,archer);
    assert.equal(b.actionState(archer).ignoreLimits,i>0);
    assert.equal(b.perform({type:'attack',target:foe}).kill,true);
  }
  assert.equal(b.step(true).u,archer);
  assert.equal(b.actionState(archer).ignoreLimits,true);
  b.perform({type:'wait'});
  assert.equal(b.actionState(archer).attacksLeft,0);
});

test('peerless: Huang Zhong empowers bow and crossbow shots, stacking range, and Zhang Liao grants 15 morale',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start(), b=duelField(g,'huang_zhong','zhang_liao');
  b.side.a.F=50;
  b.r=()=>0; // Remove only the random part of fire-arrow damage.
  for (const [troop,range,shot,melee] of [['arc',6,42,30],[crossbow,5,27,19]]) {
    const u=squad(b,'a',troop), target=squad(b,'d','arc');
    assert.equal(b.attackRange(u),range);
    b.side.a.fx.xbow=2;
    assert.equal(b.attackRange(u),range+2);
    b.side.a.fx.xbow=0;
    assert.equal(b.getEffectStrength('fire',u),1);
    target.hp=100;
    const ev=b.attack(u,target,true);
    assert.equal(ev.fire,true);
    assert.equal(ev.dmg,shot);
    assert.equal(b.attack(u,target,false).dmg,melee);
  }
  assert.equal(b.getEffectStrength('morale',b.gen('d')),15);
  assert.equal(b.getEffectStrength('morale',squad(b,'d','cav')),15);
  b.side.d.F=20;
  assert.equal(b.attack(squad(b,'d','cav'),squad(b,'a','arc'),false).dmg,35);
});

test('peerless: Cao Ren only protects the castle defense, Gan Ning advances the troops but not the general',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start();
  for (const terrain of [2,5]) {
    const c=duelField(g,'gan_ning','cao_ren',terrain);
    const plain=duelField(g,'liu_bei','cao_ren',terrain);
    for (const target of [plain.gen('d'),squad(plain,'d','arc')]) {
      assert.equal(mods.modify('battle.damage',g,100,{battle:plain,attacker:plain.gen('a'),target}),terrain===5?45:100);
    }
    assert.equal(plain.attackRange(squad(plain,'d','arc')),terrain===5?5:4);
    assert.equal(plain.attackRange(squad(plain,'d',crossbow)),terrain===5?4:3);
    assert.equal(plain.attackRange(squad(plain,'d','cav')),1);
    assert.ok(c.units.some((v,i)=>v.side==='a' && v.x>plain.units[i].x));
    assert.equal(c.gen('a').x,plain.gen('a').x);
    assert.equal(new Set(c.units.map(v=>v.x+','+v.y)).size,c.units.length);
  }
  const attack=duelField(g,'cao_ren','liu_bei',5);
  assert.equal(attack.attackRange(squad(attack,'a','arc')),4);
  assert.equal(mods.modify('battle.damage',g,100,{battle:attack,attacker:attack.gen('d'),target:attack.gen('a')}),100);
});

test('peerless: Gan Ning grants each squad one first hit even in round five, never to the general',async()=>{
  let accuracy=0;
  await mods.install({id:'accuracy'},{register:m=>m.modify('unit.hitChance',()=>accuracy)});
  const g=await start(), b=duelField(g,'gan_ning','liu_bei');
  b.side.d.tp=0;
  for(let i=0;i<4;i++) b.endRound();
  assert.equal(b.round,5);
  b.side.a.F=20;
  b.side.a.eq.atk=0;
  const [first,second]=b.units.filter(u=>u.side==='a' && u.kind==='cav');
  const target=squad(b,'d','arc');
  assert.equal(b.attack(first,target,false).miss,true);
  accuracy=100;
  assert.equal(b.attack(first,target,false).dmg,32);
  assert.equal(b.attack(second,target,false).dmg,32);
  assert.equal(b.attack(b.gen('a'),target,false).dmg,10);
  b.endRound();
  assert.equal(b.attack(first,target,false).dmg,20);
});

function war(g) {
  const field=new Field(g,setupWar(g,{from:1,to:2,ids:[g.cities[1].officers[0]],
    commander:g.cities[1].officers[0],gold:100,rice:1000}),'att');
  const u=field.side('att')[0], t=field.side('def')[0];
  const others=['cao_ren','guo_jia','dian_wei'].map((name,i)=>({...t,id:who(name),commander:false,x:12+i,y:6+i}));
  Object.assign(u,{id:who('zhou_yu'),x:3,y:6});
  Object.assign(t,{id:who('sima_yi'),x:11,y:6});
  field.units=[u,t,...others];
  for(const v of field.units) Object.assign(field.O(v.id),{int:v===u?95:65,level:7,soldiers:1000});
  field.terr=()=>FOREST;
  field.pool.att=50;
  field.r=()=>0;
  return {field,u,t,others};
}
test('peerless: Zhou Yu reaches eight, projects a cross, a square or a diagonal chain, and Sima Yi halves odds',async()=>{
  const g=await start(), {field:f,u,t,others:[near,diag,far]}=war(g);
  assert.equal(f.strategyRange(u,0),8);
  assert.equal(f.strategyRange(u,5),8);
  assert.equal(f.strategyRange(u,3),5);
  assert.equal(f.canCast(u,0,t),true);
  Object.assign(diag,{x:12,y:7});
  Object.assign(far,{x:13,y:8});
  assert.deepEqual(f.strategyTargets(u,0,t),[{unit:t,scale:1},{unit:near,scale:0.5}]);
  assert.deepEqual(f.strategyTargets(u,7,t).map(r=>r.unit),[t,near,diag]);
  assert.deepEqual(f.strategyTargets(u,14,t).map(r=>r.unit),[t,near,diag,far]);
  const p=f.strategyProbability(u,0,t);
  const save=t.id;
  t.id=near.id;
  assert.ok(p>0);
  assert.equal(f.strategyProbability(u,0,t),p*2);
  t.id=save;
  const r=f.cast(u,0,t);
  assert.equal(r.hits.length,2);
  assert.equal(r.hits[1].soldiers,-Math.floor(-r.hits[0].soldiers/2));
  assert.equal(f.pool.att,44);
});
test('peerless: Zhuge Liang pays half, Pang Tong repeats damage only and Xun Yu doubles civil gains',async()=>{
  const g=await start(), {field:f,u,t}=war(g);
  t.x=6;
  u.id=who('zhuge_liang');
  assert.equal(f.strategyCost(u,0),3);
  assert.equal(f.strategyCost(u,1),3);
  assert.equal(f.strategyCost(u,14,true),13);
  u.id=who('pang_tong');
  assert.equal(mods.modify('war.strategyRepeatChance',g,0,{field:f,unit:u,id:0}),40);
  assert.equal(mods.modify('war.strategyRepeatChance',g,0,{field:f,unit:u,id:2}),0);
  assert.equal(f.cast(u,0,t).hits.length,2);
  assert.equal(f.pool.att,44);
  for (const source of ['player','corps','ai']) {
    assert.equal(mods.modify('city.civilGain',g,7,{source,action:'land',executor:who('xun_yu')}),14);
  }
});

test('titles: all eight award from real events, upgrade, combine with traits and survive being disabled',async()=>{
  await mods.install({id:'officer-titles'},titles);
  const g=await start(), id=who('guan_yu'), enemy=who('lv_bu'), city=g.cities[1];
  const api=()=>mods.context(mods.plugins.get('officer-titles'),g).titles;
  const grantWar=()=>mods.emit('war.end',g,{war:{att:{ids:[enemy]},def:{ids:[id]}},settlement:{loser:'att'}});
  for(let i=0;i<3;i++) grantWar();
  assert.equal(G.troopCap(g,id),1550);
  for(let i=0;i<2;i++) mods.emit('duel.end',g,{battle:{side:{a:{id},d:{id:enemy}}},result:{winner:id}});
  assert.equal(G.officerStat(g,id,'war'),g.officers[id].war+2);
  mods.emit('war.skirmishResolved',g,{attacker:{id},defender:{id:enemy},result:{lossD:1000}});
  for(let i=0;i<5;i++){
    mods.emit('war.strategyUsed',g,{unit:{id},result:{hit:true,hits:[]}});
    mods.emit('city.developed',g,{executor:id,action:i%2?'land':'industry',gain:1});
  }
  for(const action of ['hire','lure']) mods.emit('mission.success',g,{executor:id,action});
  const own=G.officerCity(g,id);
  own.officers=[id,...own.officers.filter(x=>x!==id)];
  for(let i=0;i<6;i++){g.month++;await mods.sequence('month.start',g,{});}
  assert.equal(api().listOf(id).length,8);
  const b=duelField(g,'lv_bu','guan_yu',5);
  const hit=(a,d)=>mods.modify('battle.damage',g,100,{battle:b,attacker:b.gen(a),target:b.gen(d)});
  assert.equal(hit('a','d'),95);
  assert.ok(Math.abs(hit('d','a')-120.75)<1e-9); // Guan Yu and the vanguard title stack.
  assert.equal(mods.modify('city.income',g,100,{city:own,kind:'rice'}),105);
  assert.equal(mods.modify('city.civilGain',g,100,{city,executor:id}),110);
  assert.equal(G.officerStat(g,id,'int'),g.officers[id].int+2);
  assert.equal(G.officerStat(g,id,'virtue'),g.officers[id].virtue+2);
  for(let i=0;i<25;i++) grantWar();
  assert.equal(api().getLevel(id,'leader'),3);
  assert.equal(G.troopCap(g,id),1650);
  const copy=structuredClone(g);
  mods.dispose();
  mods.start(copy,true);
  assert.equal(G.troopCap(copy,id),1000);
  await mods.install({id:'officer-titles'},titles);
  mods.start(copy,true);
  assert.equal(G.troopCap(copy,id),1150);
  assert.equal(mods.context(mods.plugins.get('officer-titles'),copy).titles.listOf(id).length,8);
});

test('titles: old recorded achievements are recognized, unrecorded officers get no inferred awards',async()=>{
  const g=G.newGame(4,1,3);
  const id=who('liu_bei');
  g.officerStats={[id]:{'war.victories':11,'duel.wins':1,'civil.land':3,'civil.pop':2}};
  await mods.install({id:'officer-titles'},titles);
  mods.start(g,true);
  const {titles:held}=mods.context(mods.plugins.get('officer-titles'),g);
  assert.equal(held.getLevel(id,'leader'),2);
  assert.equal(held.getLevel(id,'minister'),1);
  assert.equal(held.getLevel(id,'champion'),0);
  assert.equal(held.listOf(who('lv_bu')).length,0);
  assert.equal(G.troopCap(g,id),1100);
});

test('the finishing hit heals only the attacker, using actual HP lost, before the result is final',async()=>{
  const g=await start(), b=duelField(g,'zhang_fei','liu_bei');
  const target=b.gen('d');
  b.side.d.hp=target.hp=20;
  b.side.a.F=100;
  const ev=b.attack(b.units[1],target,false);
  assert.equal(ev.dmg,20);
  assert.equal(b.over.side,'d');
  assert.equal(b.side.a.hp,44);
  assert.equal(b.recoverHp('a',10),0);
  assert.equal(b.result().a.hp,44);
  assert.equal(b.recoverHp('a',10),0);
});

test('a deployed officer can earn a title after suspension and changing sides changes whose log receives it',async t=>{
  const messages=[];
  const previous=mods.services.log;
  mods.services.log=row=>messages.push(row);
  t.after(()=>{mods.services.log=previous;});
  await mods.install({id:'officer-titles',labels:{award:'{who} {title} {rank}'}},titles);
  const game=G.newGame(4,1,42);
  mods.start(game,false);
  const id=who('guan_yu'), from=G.officerCity(game,id);
  const to=game.cities.find(c=>c.officers.length>1 && c.faction!==game.player);
  const [other,foe]=to.officers;
  const war=setupWar(game,{from:from.id,to:to.id,ids:[id],commander:id,gold:1,rice:20});
  const copy=structuredClone(game);
  mods.start(copy,true);
  assert.equal(G.factionOf(copy,id),G.NONE);
  const hit=id=>mods.emit('war.strategyUsed',copy,{unit:{id},result:{hit:true,hits:[]}});
  for (let i=0;i<5;i++) { hit(id); hit(foe); }
  assert.deepEqual(messages,[G.name(id)+' advisor 1']);
  const flip=(id,faction)=>mods.emit('officer.defected',copy,{officer:copy.officers[id],faction,war,source:'battle'});
  flip(id,war.defender);
  flip(other,war.attacker);
  for(let i=0;i<10;i++) { hit(id); hit(other); }
  assert.deepEqual(messages,[G.name(id)+' advisor 1',G.name(other)+' advisor 1']);
  mods.emit('war.end',copy,{war,result:{},settlement:{loser:'att'}});
  assert.equal(copy.mods['officer-titles'].data.deployed,null);
});
