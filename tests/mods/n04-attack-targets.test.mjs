import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical, GW, GH } from '../../engine/core/battle/tactical.js';
import { Field } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => { assert.deepEqual(mods.errors,[]); mods.dispose(); });

function lineUp(b) {
  b.map = Array.from({length:GH},()=>Array(GW).fill(0));
  b.deploy();
  const [,a,ally,,first,second,third] = b.units;
  for (const [unit,x,y] of [[a,1,4],[ally,1,6],[first,3,4],[second,5,4],[third,6,4],
    [b.gen('a'),0,0],[b.gen('d'),14,8]]) Object.assign(unit,{x,y});
  b.side.a.F=40;
  b.side.d.F=20;
  b.queue=b.queue.filter(u=>u===a);
  return {b,a,ally,first,second,third};
}

async function board(register=()=>{}) {
  await mods.install({id:'probe'},{register});
  const g=G.newGame(4,1,42);
  mods.start(g,false);
  Object.assign(g.officers[0],{soldiers:200,level:8,war:90,exp:0});
  Object.assign(g.officers[38],{soldiers:300,level:1,war:90});
  return lineUp(new Tactical(g,0,38,2,G.rng(g),{human:'a'}));
}
const extend=({ray,previous})=>previous.concat(ray.slice(1).map(unit=>({unit,scale:0.7})));

test('ray queries respect the first enemy, walls, allies, the board edge and the modified range',async()=>{
  const {b,a,ally,first,second,third}=await board();
  const seed=b.g.seed,queue=b.queue.slice();
  assert.deepEqual(b.attackRay(a,first),[first,second]);
  assert.deepEqual(b.attackRay(a,second),[]);
  assert.deepEqual(b.attackRay(a,[1,0]),[first,second]);
  assert.deepEqual(b.attackRay(a,[1,1]),[]);
  assert.deepEqual(b.attackTargets(a,first),[{unit:first,scale:1}]);
  assert.deepEqual(b.getAvailableTargets(a),[{unit:first,ranged:true}]);
  b.side.a.fx.xbow=2;
  Object.assign(ally,{x:4,y:4});
  assert.deepEqual(b.attackRay(a,first),[first,second,third]);
  b.map[4][4]=1;
  assert.deepEqual(b.attackRay(a,first),[first]);
  b.map[4][4]=4;
  second.out=true;
  assert.deepEqual(b.attackRay(a,first),[first,third]);
  first.x=2;
  assert.deepEqual(b.attackRay(a,[1,0]),[]);
  assert.deepEqual(b.attackTargets(a,first),[{unit:first,scale:1}]);
  first.dead=true;
  assert.deepEqual(b.attackRay(a,[-1,0]),[]);
  assert.deepEqual(b.attackRay(a,[1,0]),[third]);
  assert.equal(b.g.seed,seed);
  assert.deepEqual(b.queue,queue);
});

test('target projection preserves the primary and filters duplicates, invalid scales and off-ray units',async()=>{
  const {b,a,ally,first,second,third}=await board(m=>{
    m.modify('unit.attackRange',n=>n+1);
    m.rules.register('unit.attackTargets',({target,ray,previous,attacker})=>{
      previous[0].scale=0;
      ray.push(ally);
      return [attacker,ally,ray[3],{...second},null,{unit:second,scale:-1},
        {unit:second,scale:NaN},{unit:third,scale:0.25},target,{unit:second,scale:0.5},second];
    });
  });
  const seed=b.g.seed;
  for(let i=0;i<2;i++) assert.deepEqual(b.attackTargets(a,first,true),[
    {unit:first,scale:1},{unit:second,scale:0.5},{unit:third,scale:0.25},
  ]);
  assert.deepEqual(b.attackTargets(a,second,true),[]);
  assert.equal(b.g.seed,seed);
  b.map[4][4]=1;
  assert.deepEqual(b.attackTargets(a,first),[{unit:first,scale:1}]);
  assert.equal(b.step().secondaryHits,undefined);
});

for (const manual of [true,false]) test('one '+(manual?'manual':'AI')+' attack uses one slot and resolves each target through its own defense',async()=>{
  const events=[],scales=[];
  const {b,a,first,second}=await board(m=>{
    m.rules.register('unit.attackTargets',extend);
    m.modify('unit.secondaryDamage',(n,{secondary,scale,primaryTarget,target})=>{
      scales.push([secondary,scale,primaryTarget,target,n]);
      return n+1;
    });
    for(const name of ['unit.beforeAttack','unit.attack','unit.afterAttack']) {
      m.on(name,({secondary,primaryTarget,target,damage})=>events.push([name,secondary,primaryTarget,target,damage]));
    }
    m.on('unit.afterAttack',({battle,attacker,secondary})=>{
      if(secondary) battle.recoverTroops(attacker,3,'probe');
    });
  });
  a.hp=95;
  second.kind=second.troop='cav';
  if(manual) assert.equal(b.step(true).u,a);
  const ev=manual?b.perform({type:'attack',target:first}):b.step();
  // The archer's 95 men deliver 26. Cavalry takes 13 + 6 before scaling.
  assert.equal(ev.dmg,26);
  assert.deepEqual(scales,[[true,0.7,first,second,19*0.7]]);
  const [extra]=ev.secondaryHits;
  assert.equal(extra.secondary,true);
  assert.equal(extra.primaryTarget,first);
  assert.equal(extra.scale,0.7);
  assert.equal(extra.dmg,14);
  assert.deepEqual(extra.recoveries,[{unit:a,gain:3}]);
  assert.equal(ev.recoveries,undefined);
  assert.equal(a.hp,98);
  assert.equal(b.g.officers[0].exp,13+7);
  assert.equal(b.actionState(a).attacks,1);
  assert.equal(b.queue.length,0);
  assert.deepEqual(events,[[first,26],[second,14]].flatMap(([target,damage])=>
    ['unit.beforeAttack','unit.attack','unit.afterAttack'].map(name=>
      [name,target===second,first,target,name==='unit.beforeAttack'?undefined:damage])));
});

test('defense, troop counter and attack power modifiers see the primary and scale on each hit',async()=>{
  const calls=[];
  const {b,first,second}=await board(m=>{
    m.rules.register('unit.attackTargets',extend);
    for(const key of ['unit.attackPower','unit.defensePower','unit.counterBonus']) {
      m.modify(key,(n,{target,primaryTarget,secondary,scale})=>{
        calls.push([key,target,primaryTarget,secondary,scale]);
        return secondary&&key==='unit.defensePower'?2:n;
      });
    }
  });
  const ev=b.step();
  assert.deepEqual(calls,[first,second].flatMap(target=>
    ['unit.attackPower','unit.defensePower','unit.counterBonus'].map(key=>
      [key,target,first,target===second,target===second?0.7:1])));
  assert.deepEqual([ev.dmg,ev.secondaryHits[0].dmg],[28,9]);
});

test('a damage modifier alone does not enable penetration or trigger a ray query',async()=>{
  let calls=0;
  const {b,second}=await board(m=>{
    m.modify('unit.secondaryDamage',n=>{calls++;return n;});
  });
  b.attackRay=()=>{calls++;return [];};
  const ev=b.step();
  assert.deepEqual([calls,ev.dmg,ev.secondaryHits,second.hp],[0,28,undefined,100]);
});

test('unloading a piercing rule leaves fire arrows active and restores single-target attacks',async()=>{
  const {b,a,first,second}=await board(m=>m.rules.register('unit.attackTargets',extend));
  b.side.a.fx.fire=3;
  const ev=b.attack(a,first,true);
  assert.equal(ev.secondaryHits[0].fire,true);
  const hp=second.hp;
  mods.plugins.delete('probe');
  mods.reindex();
  assert.equal(mods.has('unit.attackTargets'),false);
  assert.deepEqual(b.attackTargets(a,first),[{unit:first,scale:1}]);
  const single=b.attack(a,first,true);
  assert.deepEqual([single.fire,single.secondaryHits,second.hp],[true,undefined,hp]);
});

test('a primary miss stops the attack, and a secondary can miss or crit without chaining',async()=>{
  let skip, projections=0;
  const {b,a,first,second}=await board(m=>{
    m.rules.register('unit.attackTargets',ctx=>{projections++;return extend(ctx);});
    m.modify('unit.hitChance',(n,{target})=>target===skip?0:n);
    m.modify('unit.criticalChance',(n,{secondary})=>secondary?100:n);
  });
  const seed=b.g.seed;
  skip=first;
  assert.equal(b.attack(a,first,true).secondaryHits,undefined);
  assert.equal(second.hp,100);
  skip=second;
  assert.equal(b.attack(a,first,true).secondaryHits[0].miss,true);
  assert.equal(second.hp,100);
  skip=null;
  const extra=b.attack(a,first,true).secondaryHits[0];
  assert.equal(extra.critical,true);
  assert.equal(extra.dmg,38);
  assert.equal(extra.secondaryHits,undefined);
  assert.equal(projections,3);
  assert.equal(b.g.seed,seed);
});

test('melee reaches only adjacent enemies and only the surviving primary may counter',async()=>{
  let queries=0,responses=0;
  const {b,a,first,second,third}=await board(m=>{
    m.rules.register('unit.attackTargets',({battle})=>{queries++; return battle.live;});
    m.rules.register('unit.counterAttack',()=>{responses++;return true;});
  });
  first.x=2;
  Object.assign(second,{x:1,y:3});
  second.hp=2;
  const ev=b.attack(a,first,false);
  assert.deepEqual(ev.secondaryHits.map(h=>h.t),[second]);
  assert.equal(ev.secondaryHits[0].dmg,2);
  assert.equal(ev.counter.u,first);
  assert.equal(ev.counter.secondaryHits,undefined);
  assert.equal(b.g.officers[0].exp,12+1);
  assert.deepEqual([queries,responses,third.hp],[1,1,100]);
});

test('general contact stays a duel and cannot become a regular secondary melee hit',async()=>{
  const {b,first}=await board(m=>m.rules.register('unit.attackTargets',({battle})=>battle.live));
  const self=b.gen('a'),enemy=b.gen('d');
  Object.assign(self,{x:3,y:3});
  Object.assign(enemy,{x:4,y:3});
  assert.deepEqual(b.attackTargets(self,first),[{unit:first,scale:1}]);
  assert.deepEqual(b.attackTargets(self,enemy),[]);
  assert.equal(b.strike(self,enemy,false).type,'duel');
});

test('each volley shot can pierce once, without adding another action',async()=>{
  const {b,a,first,second}=await board(m=>{
    m.rules.register('unit.actionLimits',()=>({volley:true,maxAttacks:2}));
    m.rules.register('unit.attackTargets',extend);
  });
  assert.equal(b.step(true).u,a);
  const firstShot=b.perform({type:'attack',target:first}),followUp=b.step(true);
  for(const shot of [firstShot,followUp]) {
    assert.equal(shot.t,first);
    assert.equal(shot.secondaryHits.length,1);
    assert.equal(shot.secondaryHits[0].t,second);
  }
  assert.deepEqual([first.hp,second.hp,b.actionState(a).attacks,b.queue.length],[44,62,2,0]);
});

test('a general captured by penetration stops farther hits, while a finishing squad can still recover',async()=>{
  const kills=[];
  const {b,a,first,third}=await board(m=>{
    m.rules.register('unit.attackTargets',extend);
    m.rules.register('war.lethalFate',()=> 'captured');
    m.on('unit.killed',({target})=>kills.push(target));
    m.on('unit.afterAttack',({battle,attacker,secondary})=>{
      if(secondary) battle.recoverTroops(attacker,2,'probe');
    });
  });
  a.hp=94;
  first.hp=1;
  b.side.a.fx.xbow=2;
  const gen=b.gen('d');
  Object.assign(gen,{x:4,y:4,hp:1});
  b.side.d.hp=1;
  b.side.d.eq.def=0;
  const ev=b.step();
  assert.deepEqual(kills,[first]);
  assert.equal(ev.secondaryHits.length,1);
  assert.equal(ev.secondaryHits[0].spared,'captured');
  assert.equal(a.hp,96);
  assert.equal(third.hp,100);
  assert.equal(b.over.side,'d');
  assert.equal(b.result().d.fate,'captured');
});

test('war settlement records real losses and experience once, including secondary kills',async()=>{
  const kills=[];
  await mods.install({id:'probe'},{register(m){
    m.stats.track();
    m.rules.register('unit.attackTargets',extend);
    m.on('unit.killed',({target,secondary,damage})=>kills.push([target,secondary,damage]));
  }});
  const g=G.newGame(1,1,37), id=g.cities[1].officers[0], guard=g.cities[2].officers[0];
  mods.start(g,false);
  Object.assign(g.officers[id],{level:8,war:90,soldiers:200,exp:0});
  Object.assign(g.officers[guard],{level:1,soldiers:300});
  const war=setupWar(g,{from:1,to:2,ids:[id],commander:id,gold:0,rice:100});
  const f=new Field(g,war,'att');
  f.terr=()=>2;
  const encounter=f.attack(f.side('att')[0],f.side('def')[0]);
  const {b,second}=lineUp(encounter.battle);
  b.side.a.F=240;
  b.step();
  assert.deepEqual(kills,[[b.units[4],false,100],[second,true,100]]);
  assert.equal(g.officers[id].exp,100);
  b.over={why:'time'};
  encounter.settle();
  encounter.settle();
  assert.equal(g.officers[guard].soldiers,100);
  assert.equal(g.officerStats[id]['battle.kills'],200);
  assert.equal(g.officerStats[guard]['battle.losses'],200);
});
