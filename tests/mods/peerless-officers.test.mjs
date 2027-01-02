import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical, GW, GH} from '../../engine/core/battle/tactical.js';
import {Field,FOREST,MOUNT} from '../../engine/core/battle/field.js';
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

test('peerless: Lu Bu grants three actions but horse archers can only shoot once, under manual and AI control',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start();
  for (const troop of ['cav',horsebow]) for (const manual of [true,false]) {
    const b=duelField(g,'lv_bu','liu_bei');
    const u=squad(b,'a',troop),d=squad(b,'d','arc');
    assert.deepEqual(actions(b,u),[3,3,3]);
    assert.deepEqual(actions(b,b.gen('a')),[2,2,2]);
    assert.deepEqual(actions(b,squad(b,'a','arc')),[1,1,1]);
    assert.deepEqual(actions(b,squad(b,'d','cav')),[2,2,2]);
    const rider=squad(b,'d',horsebow);
    assert.deepEqual(actions(b,rider),[2,2,2]);
    assert.equal(b.actionState(rider).rangedLeft,1);
    // Keep only this squad's naturally queued actions. No extra turns are injected.
    b.queue=b.queue.filter(v=>v===u);
    const adjacent={...d,x:5,y:3,idx:11};
    b.units=[b.gen('a'),b.gen('d'),u,d,adjacent];
    b.side.d.tp=0;
    Object.assign(b.gen('a'),{x:1,y:1});
    Object.assign(u,{x:5,y:4});
    Object.assign(d,{x:8,y:4});
    b.side.a.F=30;
    for (let n=3;n>0;n--) {
      assert.equal(b.actionState(u).actionsLeft,n);
      if (manual) assert.equal(b.step(true).u,u);
      const shot=troop===horsebow && n===3;
      const target=shot ? d : adjacent;
      if (troop===horsebow) assert.equal(b.actionState(u).rangedLeft,shot ? 1 : 0);
      const ev=manual ? b.perform({type:'attack',target}) : b.step();
      assert.equal(ev.t,target);
      assert.equal(ev.ranged,shot);
      assert.equal(ev.dmg,shot ? 18 : 30);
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

test('peerless: Guan Yu adds 300 men and 5% damage to his own attacks and each troop kind',async()=>{
  const g=await start(), b=duelField(g,'guan_yu','liu_bei');
  assert.equal(G.troopCap(g,who('guan_yu')),1300);
  assert.equal(G.troopCap(g,who('zhang_fei')),1000);
  assert.equal(mods.entries('definition:traits').length,26);
  b.side.a.F=80;
  b.side.a.eq.atk=0;
  for (const [troop,base] of [['gen',40],['cav',80],['arc',56]]) {
    const target=b.units.find(u=>u.side==='d' && u.kind==='arc' && u.hp===100);
    assert.equal(b.attack(squad(b,'a',troop),target,troop==='arc').dmg,Math.floor(base*105/100));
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

test('peerless: Zhang Fei heals per hit and only squads share the 15 HP allowance per round',async()=>{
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
  assert.equal(b.side.a.hp,56); // +1 from the general and +15 from all squads.
  const blow=b.attack(b.gen('a'),squad(b,'d','cav'),false);
  const recovered=Math.floor(blow.dmg/5);
  assert.ok(recovered>0);
  assert.equal(b.side.a.hp,56+recovered);
  b.side.d.tp=0;
  b.endRound();
  b.attack(cav,b.units.find(u=>u.side==='d' && u.hp===100),false);
  assert.equal(b.side.a.hp,71+recovered);
});

test('peerless: Zhang Fei can personally heal more than 15 in one hit but never exceed maximum HP',async()=>{
  const g=await start(), b=duelField(g,'zhang_fei','liu_bei');
  b.gen('a').hp=b.side.a.hp=65;
  b.side.a.F=100;
  b.side.a.eq.atk=20;
  const targets=b.units.filter(u=>u.side==='d' && u.kind==='arc');
  assert.equal(b.attack(b.gen('a'),targets[0],false).dmg,96);
  assert.equal(b.side.a.hp,84);
  b.attack(b.gen('a'),targets[1],false);
  assert.equal(b.side.a.hp,G.maxHp(b.side.a.o));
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
  const melee=b.attack(a,d,false);
  assert.equal(melee.counter.isCounter,true);
  assert.equal(melee.dmg,15); // 30 × 60% bow melee × 85% protection.
  a.hp=100;
  const shot=b.attack(a,d,true);
  assert.equal(shot.counter,undefined);
  assert.equal(shot.dmg,21);
});

test('peerless: Ma Chao boosts both cavalry variants and chains mounted shots on distinct kills',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start(), b=duelField(g,'ma_chao','liu_bei');
  const archer=squad(b,'a',horsebow), cav=squad(b,'a','cav'), arc=squad(b,'a','arc');
  const target=squad(b,'d','arc');
  b.side.a.F=40;
  assert.equal(b.attack(arc,target,true).dmg,28);
  assert.equal(b.attack(cav,target,false).dmg,56);
  assert.equal(b.attack(archer,squad(b,'d',crossbow),true).dmg,33);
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
  assert.equal(b.actionState(archer).rangedLeft,1);
  b.perform({type:'wait'});
  // The second ordinary turn remains. Only the kill awards permit more shots.
  assert.equal(b.step(true).u,archer);
  assert.equal(b.actionState(archer).ignoreLimits,false);
  assert.equal(b.actionState(archer).rangedLeft,0);
  assert.equal(b.actionState(archer).meleeLeft,1);
  assert.equal(b.perform({type:'move',x:6,y:4}).type,'move');
  assert.equal(b.queue.length,0);
});

test('peerless: Huang Zhong empowers bow and crossbow shots, stacking range, and Zhang Liao grants 25 morale',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start(), b=duelField(g,'huang_zhong','zhang_liao');
  b.side.a.F=50;
  b.r=()=>0; // Remove only the random part of fire-arrow damage.
  for (const [troop,range,shot,melee] of [['arc',6,38,30],[crossbow,5,25,19]]) {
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
  assert.equal(b.getEffectStrength('morale',b.gen('d')),25);
  assert.equal(b.getEffectStrength('morale',squad(b,'d','cav')),25);
  b.side.d.F=20;
  assert.equal(b.attack(squad(b,'d','cav'),squad(b,'a','arc'),false).dmg,45);
});

test('peerless: Cao Ren protects his army more inside the castle, Gan Ning advances the troops but not the general',async()=>{
  await mods.install({id:'elite-troops'},elite);
  const g=await start();
  for (const terrain of [2,5]) {
    const c=duelField(g,'gan_ning','cao_ren',terrain);
    const plain=duelField(g,'liu_bei','cao_ren',terrain);
    for (const target of [plain.gen('d'),squad(plain,'d','arc')]) {
      assert.equal(mods.modify('battle.damage',g,100,{battle:plain,attacker:plain.gen('a'),target}),terrain===5?50:65);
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
  assert.equal(mods.modify('battle.damage',g,100,{battle:attack,attacker:attack.gen('d'),target:attack.gen('a')}),65);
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
  assert.equal(b.attack(first,target,false).dmg,40);
  assert.equal(b.attack(second,target,false).dmg,40);
  assert.equal(b.attack(b.gen('a'),target,false).dmg,10);
  target.hp=100;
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
test('peerless: Zhou Yu keeps eight range and stacks his fire damage with Sima Yi’s splash protection',async()=>{
  const g=await start(), {field:f,u,t,others:[near,diag,far]}=war(g);
  for (const id of [0,5,7,14]) assert.equal(f.strategyRange(u,id),8);
  assert.equal(f.strategyRange(u,3),5);
  assert.equal(f.canCast(u,0,t),true);
  Object.assign(diag,{x:12,y:7});
  Object.assign(far,{x:13,y:8});
  assert.deepEqual(f.strategyTargets(u,0,t),[{unit:t,scale:1},{unit:near,scale:0.5}]);
  assert.deepEqual(f.strategyTargets(u,7,t),[{unit:t,scale:1.5},{unit:near,scale:0.75},{unit:diag,scale:0.75}]);
  assert.deepEqual(f.strategyTargets(u,14,t).map(r=>r.unit),[t,near,diag,far]);
  assert.deepEqual(f.cast(u,0,t).hits.map(h=>h.soldiers),[-175,-87]);
  assert.equal(f.pool.att,44);
  assert.deepEqual(f.cast(u,7,t).hits.map(h=>h.soldiers),[-262,-131,-131]);
  assert.deepEqual(f.cast(u,14,t).hits.map(h=>h.soldiers),[-285,-142,-142,-142]);
  f.chest('def').rice=1000;
  assert.deepEqual(f.cast(u,5,t).hits,[{u:t,rice:-119}]);
});

test('peerless: Zhou Yu deals full Fire damage on the cross and 150% Wildfire damage on all nine cells',async()=>{
  const g=await start(), {field:f,u,t}=war(g);
  const foes=g.officers.filter(o=>o.id!==u.id && o.id!==who('sima_yi')).slice(0,9).map((o,i)=>{
    o.soldiers=1000;
    return {...t,id:o.id,x:t.x+i%3-1,y:t.y+Math.floor(i/3)-1,commander:i===4};
  });
  f.units=[u,...foes];
  const center=foes[4];
  assert.deepEqual(f.strategyTargets(u,0,center).map(r=>r.scale),Array(5).fill(1));
  assert.deepEqual(f.cast(u,0,center).hits.map(h=>h.soldiers),Array(5).fill(-175));
  assert.deepEqual(f.strategyTargets(u,7,center).map(r=>r.scale),Array(9).fill(1.5));
  assert.deepEqual(f.cast(u,7,center).hits.map(h=>h.soldiers),Array(9).fill(-262));
  assert.equal(f.pool.att,36);
});

test('peerless: Sima Yi shields an allied primary at diagonal distance two, never across sides or after departure',async()=>{
  const g=await start(), {field:f,u,t,others:[near]}=war(g);
  Object.assign(u,{x:7,y:6});
  Object.assign(near,{x:13,y:8});
  const chance=target=>f.strategyProbability(u,0,target,50);
  const self=chance(t),ally=chance(near);
  assert.ok(self>0);
  assert.equal(ally,self);
  near.x++;
  assert.equal(chance(near),2*ally);
  near.x--;
  t.gone=true;
  assert.equal(chance(near),2*ally);
  t.gone=false;
  t.side=u.side;
  assert.equal(chance(near),2*ally);
  t.side=near.side;
  // The protected primary still takes the normal hit if the cast lands.
  f.r=n=>n===65536?65535:0;
  assert.equal(f.cast(u,0,near).hit,false);
  f.r=()=>0;
  assert.equal(f.cast(u,0,near).hits[0].soldiers,-175);
});

test('peerless: Sima Yi as a secondary also halves damage and preserves a previous area multiplier',async()=>{
  await mods.install({id:'area'},{register(m){
    m.rules.register('war.strategyTargets',({field,previous})=>[
      ...previous,{unit:field.side('def')[0],scale:0.4},
    ]);
  }});
  const g=await start(), {field:f,u,t,others:[near]}=war(g);
  u.x=7;
  const rows=f.strategyTargets(u,0,near);
  assert.deepEqual(rows.filter(row=>row.unit===t),[{unit:t,scale:0.2}]);
  const result=f.cast(u,0,near);
  assert.deepEqual(result.hits.filter(h=>h.u===t),[{u:t,soldiers:-35}]);
});

test('peerless: Pang Tong doubles only primary damage in one cast, with one cost, roll, event and statistic',async()=>{
  const used=[];
  await mods.install({id:'probe'},{register(m){
    m.stats.track();
    m.on('war.strategyUsed',({result})=>used.push(result));
  }});
  const g=await start(), {field:f,u,t,others:[near]}=war(g);
  Object.assign(u,{id:who('pang_tong'),x:9});
  Object.assign(f.O(u.id),{int:90,war:60,level:8});
  // A native neighbouring target in Sima Yi's aura retains half damage.
  const rolls=[];
  f.r=n=>{rolls.push(n);return 0;};
  assert.deepEqual(f.strategyTargets(u,7,t),[{unit:t,scale:2},{unit:near,scale:0.5}]);
  const result=f.cast(u,7,t);
  assert.equal(result.repeat,undefined);
  assert.deepEqual(used,[result]);
  assert.deepEqual(rolls,[65536,5,5]);
  assert.equal(f.pool.att,42);
  assert.deepEqual(result.hits,[{u:t,soldiers:-362},{u:near,soldiers:-90}]);
  assert.equal(f.O(t.id).soldiers,638);
  const stats=g.officerStats[u.id];
  assert.deepEqual([stats['strategy.uses'],stats['strategy.hits'],stats['strategy.damage']],[1,1,452]);
  f.r=n=>n-1;
  const miss=f.cast(u,0,t);
  assert.equal(miss.hit,false);
  assert.deepEqual(miss.hits,[]);
  assert.equal(f.O(t.id).soldiers,638);
  assert.equal(stats['strategy.hits'],1);
  assert.equal(stats['strategy.uses'],2);
});

test('peerless: custom instant damage follows primary and splash rules without doubling a second time',async()=>{
  await mods.install({id:'probe'},{register(m){
    m.strategies.register({id:'volley',chance:100,cast:({field,target,loss,hp})=>{
      loss(target,20);
      hp(target,6);
      const [,ally]=field.side(target.side);
      loss(ally,20);
      hp(ally,6);
    }});
  }});
  const g=await start(), {field:f,u,t,others:[near]}=war(g);
  Object.assign(u,{id:who('pang_tong'),x:9});
  const r=f.cast(u,'probe/volley',t);
  assert.deepEqual(r.hits,[
    {u:t,soldiers:-40},{u:t,hp:-12},{u:near,soldiers:-10},{u:near,hp:-3},
  ]);
});

test('peerless: rockfall doubles both direct losses, halves allied splash and leaves distant targets alone',async()=>{
  await mods.install({id:'area'},{register(m){
    m.rules.register('war.strategyTargets',({id,field,target})=>id===9 ? field.side(target.side) : undefined);
  }});
  const g=await start(), {field:f,u,t,others:[near,diag,far]}=war(g);
  Object.assign(u,{id:who('pang_tong'),x:t.x-1});
  Object.assign(f.O(u.id),{int:90,war:60,level:8});
  Object.assign(diag,{x:t.x+2,y:t.y+2});
  f.terr=x=>x===u.x?MOUNT:FOREST;
  assert.deepEqual(f.strategyTargets(u,9,t).map(row=>row.scale),[2,0.5,0.5,1]);
  const r=f.cast(u,9,t);
  assert.equal(r.repeat,undefined);
  assert.deepEqual(r.hits,[
    {u:t,hp:-22},{u:t,soldiers:-168},
    {u:near,hp:-5},{u:near,soldiers:-42},
    {u:diag,hp:-5},{u:diag,soldiers:-42},
    {u:far,hp:-11},{u:far,soldiers:-84},
  ]);
  f.O(t.id).hp=3;
  const fatal=f.cast(u,9,t);
  assert.deepEqual(fatal.hits.filter(h=>h.u===t),[{u:t,hp:-3}]);
  assert.equal(t.gone,true);
});

test('peerless: Zhuge Liang pays half, Pang Tong leaves decoy duration alone and Xun Yu doubles civil gains',async()=>{
  const g=await start(), {field:f,u,t}=war(g);
  t.x=6;
  u.id=who('zhuge_liang');
  assert.equal(f.strategyCost(u,0),3);
  assert.equal(f.strategyCost(u,1),3);
  assert.equal(f.strategyCost(u,14,true),13);
  u.id=who('pang_tong');
  assert.equal(mods.modify('war.strategyRepeatChance',g,0,{field:f,unit:u,id:0}),0);
  assert.equal(f.cast(u,2,t).hit,true);
  assert.equal(t.stop,3);
  assert.equal(f.pool.att,46);
  for (const source of ['player','corps','ai']) {
    assert.equal(mods.modify('city.civilGain',g,7,{source,action:'land',executor:who('xun_yu')}),14);
  }
});

const strategyHit=(g,id,enemy)=>mods.emit('war.strategyUsed',g,{
  unit:{id},id:0,result:{ok:true,hit:true,effective:true,hits:[{u:{id:enemy},soldiers:-10}]},
});

test('titles: one effective cast counts once for advisor, even with several targets or zero troops',async()=>{
  await mods.install({id:'officer-titles'},titles);
  const g=await start(), {field:f,u,t,others:[near]}=war(g);
  const held=mods.context(mods.plugins.get('officer-titles'),g).titles;
  for (let i=0;i<4;i++) assert.equal(f.cast(u,0,t).hits.length,2);
  f.O(t.id).soldiers=f.O(near.id).soldiers=0;
  assert.equal(f.cast(u,0,t).effective,false);
  assert.equal(g.officerStats[u.id]['strategy.hits'],4);
  assert.equal(held.getLevel(u.id,'advisor'),0);
  f.O(near.id).soldiers=1;
  assert.equal(f.cast(u,0,t).effective,true);
  assert.equal(g.officerStats[u.id]['strategy.hits'],5);
  assert.equal(held.getLevel(u.id,'advisor'),1);
});

test('titles: all eight award from real events, upgrade, combine with traits and survive being disabled',async()=>{
  await mods.install({id:'officer-titles'},titles);
  const g=await start(), id=who('guan_yu'), enemy=who('lv_bu'), city=g.cities[1];
  const api=()=>mods.context(mods.plugins.get('officer-titles'),g).titles;
  const grantWar=()=>mods.emit('war.end',g,{war:{att:{ids:[enemy]},def:{ids:[id]}},settlement:{loser:'att'}});
  for(let i=0;i<2;i++) grantWar();
  assert.equal(G.troopCap(g,id),1400);
  for(let i=0;i<2;i++) mods.emit('duel.end',g,{battle:{side:{a:{id},d:{id:enemy}}},result:{winner:id}});
  assert.equal(G.officerStat(g,id,'war'),g.officers[id].war+2);
  mods.emit('war.skirmishResolved',g,{attacker:{id},defender:{id:enemy},result:{lossD:1000}});
  for(let i=0;i<5;i++) strategyHit(g,id,enemy);
  for(let i=0;i<10;i++){
    mods.emit('city.developed',g,{executor:id,action:i%2?'land':'industry',gain:1});
  }
  for(const action of ['hire','lure']) mods.emit('mission.success',g,{executor:id,action});
  const own=G.officerCity(g,id);
  own.officers=[id,...own.officers.filter(x=>x!==id)];
  for(let i=0;i<6;i++){g.month++;await mods.sequence('month.start',g,{});}
  assert.equal(api().listOf(id).length,8);
  const b=duelField(g,'lv_bu','guan_yu',5);
  const hit=(a,d)=>mods.modify('battle.damage',g,100,{battle:b,attacker:b.gen(a),target:b.gen(d)});
  assert.equal(hit('a','d'),92);
  assert.ok(Math.abs(hit('d','a')-110.25)<1e-9); // Guan Yu and the vanguard title stack.
  assert.equal(mods.modify('city.income',g,100,{city:own,kind:'rice'}),105);
  assert.equal(mods.modify('city.civilGain',g,100,{city,executor:id}),110);
  assert.equal(G.officerStat(g,id,'int'),g.officers[id].int+2);
  assert.equal(G.officerStat(g,id,'virtue'),g.officers[id].virtue+2);
  for(let i=0;i<8;i++) grantWar();
  assert.equal(api().getLevel(id,'leader'),3);
  assert.equal(G.troopCap(g,id),1600);
  assert.equal(hit('a','d'),76);
  const copy=structuredClone(g);
  mods.dispose();
  mods.start(copy,true);
  assert.equal(G.troopCap(copy,id),1000);
  await mods.install({id:'officer-titles'},titles);
  mods.start(copy,true);
  assert.equal(G.troopCap(copy,id),1300);
  assert.equal(mods.context(mods.plugins.get('officer-titles'),copy).titles.listOf(id).length,8);
});

test('titles: old recorded achievements are recognized, unrecorded officers get no inferred awards',async()=>{
  const g=G.newGame(4,1,3);
  const id=who('liu_bei');
  g.officerStats={[id]:{'war.victories':11,'duel.wins':1,'civil.land':3,'civil.pop':7}};
  await mods.install({id:'officer-titles'},titles);
  mods.start(g,true);
  const {titles:held}=mods.context(mods.plugins.get('officer-titles'),g);
  assert.equal(held.getLevel(id,'leader'),3);
  assert.equal(held.getLevel(id,'minister'),1);
  assert.equal(held.getLevel(id,'champion'),1);
  assert.equal(held.listOf(who('lv_bu')).length,0);
  assert.equal(G.troopCap(g,id),1300);
});

test('titles: high difficulty AI Zhuge Liang keeps the capped fire chance when advisor takes the sum through 128',async()=>{
  await mods.install({id:'officer-titles'},titles);
  const g=await start(), {field:f,u,t}=war(g);
  g.level=2;
  f.human='def';
  Object.assign(u,{id:who('zhuge_liang'),x:t.x-1});
  t.id=who('wang_shuang');
  f.O(u.id).level=8;
  const held=mods.context(mods.plugins.get('officer-titles'),g).titles;
  for (let level=0;level<=3;level++) {
    if (level) held.grant(u.id,'advisor',level);
    assert.equal(G.officerStat(g,u.id,'int'),99+2*level);
    assert.equal(f.hitChance(u,t),95);
    assert.equal(f.odds(u,0,t),95);
    assert.equal(f.strategyProbability(u,0,t),95.3125);
  }
});

test('titles: 30 consecutive successful decoys only credit the first actual extension',async()=>{
  await mods.install({id:'officer-titles'},titles);
  const g=await start(), {field:f,u,t}=war(g);
  Object.assign(u,{id:who('zhuge_liang'),x:9});
  f.pool.att=60;
  for (let i=0;i<30;i++) {
    const res=f.cast(u,2,t);
    assert.equal(res.hit,true);
    assert.equal(res.effective,i===0);
  }
  assert.equal(f.pool.att,0);
  assert.equal(t.stop,3);
  assert.equal(g.officerStats[u.id]['strategy.uses'],30);
  assert.equal(g.officerStats[u.id]['strategy.hits'],1);
  assert.equal(mods.context(mods.plugins.get('officer-titles'),g).titles.getLevel(u.id,'advisor'),0);
  t.stop--;
  f.pool.att=2;
  assert.ok(f.cast(u,2,t).effective);
  assert.equal(g.officerStats[u.id]['strategy.hits'],2);
});

test('peerless: ten enemies in a diagonal chain give Zhou Yu 1470 experience for 2940 soldiers',async()=>{
  const g=await start(), {field:f,u,t}=war(g);
  Object.assign(f.O(u.id),{level:6,int:98,exp:7500});
  const enemies=g.officers.filter(o=>o.id!==u.id && o.id!==who('sima_yi')).slice(0,10).map((o,i)=>{
    o.soldiers=1000;
    return {...t,id:o.id,x:5+i,y:5+i,commander:i===0};
  });
  f.units=[u,...enemies];
  const result=f.cast(u,14,enemies[0]);
  assert.deepEqual(result.hits.map(h=>h.soldiers),Array(10).fill(-294));
  assert.equal(f.O(u.id).exp,7500+1470);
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
  const hit=actor=>strategyHit(copy,actor,actor===id?foe:id);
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
