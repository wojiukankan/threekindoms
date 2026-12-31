import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical } from '../../engine/core/battle/tactical.js';
import { Field } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => { assert.deepEqual(mods.errors,[]); mods.dispose(); });
async function board(register) {
  await mods.install({id:'responses'},{register});
  const g=G.newGame(4,1,7);
  mods.start(g,false);
  for (const id of [0,38]) Object.assign(g.officers[id],{soldiers:100,level:1,hp:50});
  const b=new Tactical(g,0,38,2,G.rng(g),{human:'a'});
  b.deploy();
  const a=b.units[1], d=b.units[3];
  Object.assign(a,{x:4,y:4}); Object.assign(d,{x:5,y:4});
  b.side.a.F=b.side.d.F=20;
  return {g,b,a,d};
}

test('counter uses the surviving squad, spends no turn, and cannot counter itself',async()=>{
  const hits=[], asks=[];
  const {b,a,d}=await board(m=>{
    m.rules.register('unit.counterAttack',ctx=>{asks.push(ctx); return true;});
    m.on('unit.attack',({officerId,targetOfficerId,counter,damage})=>hits.push([officerId,targetOfficerId,counter,damage]));
    m.modify('unit.basePower',(n,{counter})=>counter ? n+10 : n);
  });
  const queue=b.queue.slice();
  const ev=b.attack(a,d,false);
  assert.deepEqual(hits,[[0,38,false,20],[38,0,true,25]]);
  assert.equal(asks.length,1);
  assert.equal(asks[0].unit,d);
  assert.equal(asks[0].target,a);
  assert.equal(asks[0].officerId,38);
  assert.equal(asks[0].targetOfficerId,0);
  assert.equal(ev.counter.isCounter,true);
  assert.equal(ev.counter.dmg,25);
  assert.equal(b.actionState(d).attacks,0);
  assert.deepEqual(b.queue,queue);
});

test('dead targets and ranged attacks do not ask for counters; lethal response reports one kill and can earn a turn',async()=>{
  let asks=0, kills=0;
  const {b,a,d}=await board(m=>{
    m.rules.register('unit.counterAttack',()=>{asks++;return true;});
    m.on('unit.killed',({battle,attacker,target,counter})=>{
      kills++;
      if(counter) battle.grantAction(attacker,{defeated:target,ignoreLimits:true});
    });
  });
  b.attack(a,d,true);
  assert.equal(asks,0);
  a.hp=1;
  const e=b.attack(a,d,false);
  assert.equal(e.counter.kill,true);
  assert.equal(b.queue[0],d);
  assert.equal(b.step().u,d);
  assert.equal(kills,1);
  assert.equal(asks,1);
  const foe=b.gen('a');
  Object.assign(foe,{x:4,y:4});
  d.hp=1;
  assert.equal(b.attack(foe,d,false).kill,true);
  assert.equal(asks,1);
  assert.equal(kills,2);
});

test('response kills a general through the usual capture policy, preserving combat result',async()=>{
  const {b,d}=await board(m=>{
    m.rules.register('unit.counterAttack',()=>true);
    m.rules.register('war.lethalFate',()=> 'captured');
    m.modify('battle.damage',(n,{counter})=>counter?999:1);
  });
  const gen=b.gen('a');
  Object.assign(gen,{x:4,y:4});
  const ev=b.attack(gen,d,false);
  assert.equal(ev.counter.spared,'captured');
  assert.equal(ev.counter.kill,false);
  assert.equal(b.over.side,'a');
  assert.equal(b.result().a.fate,'captured');
});

test('recovery uses effective max HP, skips previews, updates the unit and survives repeated settlement',async()=>{
  const events=[];
  await mods.install({id:'restore'},{register(m){
    m.modify('officer.maxHp',n=>n+2);
    m.on('battle.hpRecovered',({officerId,gain,before,source})=>events.push([officerId,gain,before,source]));
  }});
  const g=G.newGame(1,1,3), id=g.cities[1].officers[0];
  mods.start(g,false);
  Object.assign(g.officers[id],{hp:29,maxHp:40});
  const w=setupWar(g,{from:1,to:2,ids:[id],commander:id,gold:0,rice:100});
  const f=new Field(g,w,'att'), encounter=f.attack(f.side('att')[0],f.side('def')[0]), b=encounter.battle;
  b.deploy({preview:true});
  assert.equal(b.recoverHp('a',100),0);
  b.deploy();
  assert.equal(b.recoverHp('a',100,'probe'),13);
  assert.equal(b.recoverHp('a',10),0);
  assert.deepEqual([b.gen('a').hp,b.side.a.hp,g.officers[id].hp],[42,42,29]);
  b.over={why:'time'};
  encounter.settle(); encounter.settle();
  assert.equal(g.officers[id].hp,42);
  assert.deepEqual(events,[[id,13,29,'probe']]);
});
