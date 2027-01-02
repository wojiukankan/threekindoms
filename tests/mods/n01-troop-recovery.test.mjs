import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Field} from '../../engine/core/battle/field.js';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {mods} from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

async function encounter(register) {
  await mods.install({id:'recovery'},{register});
  const g=G.newGame(1,1,31),id=g.cities[1].officers[0];
  mods.start(g,false);
  g.officers[id].soldiers=1203;
  g.officers[g.cities[2].officers[0]].soldiers=100;
  const w=setupWar(g,{from:1,to:2,ids:[id],commander:id,gold:0,rice:100});
  const f=new Field(g,w,'att'),fight=f.attack(f.side('att')[0],f.side('def')[0]);
  return {g,id,fight,b:fight.battle};
}

test('recovery respects squad shares, preview, membership and survival',async()=>{
  const log=[];
  const {b,id}=await encounter(m=>m.on('unit.troopsRecovered',({unit,officerId,before,gain,source})=>
    log.push([unit.idx,officerId,before,gain,source])));
  b.deploy({preview:true});
  const old=b.units[1];
  old.hp=80;
  assert.equal(b.recoverTroops(old,10),0);
  b.deploy();
  const a=b.units[1],d=b.units[4];
  assert.deepEqual([a.startHp,d.startHp],[121,120]);
  a.hp=d.hp=101;
  for(const u of [old,b.gen('a')]) assert.equal(b.recoverTroops(u,10),0);
  for(const n of [-10,0,0.2,NaN,Infinity]) assert.equal(b.recoverTroops(a,n),0);
  assert.equal(b.recoverTroops(a,6.9,'heal'),6);
  assert.equal(b.recoverTroops(a,99,'rest'),14);
  assert.equal(b.recoverTroops(a,99),0);
  d.out=true;
  assert.equal(b.recoverTroops(d,99),0);
  d.out=false;
  assert.equal(b.recoverTroops(d,99,'rest'),19);
  d.hp=0; d.dead=true;
  assert.equal(b.recoverTroops(d,99),0);
  assert.deepEqual(log,[[1,id,101,6,'heal'],[1,id,107,14,'rest'],[4,id,101,19,'rest']]);
});

test('final-hit recovery is shown with the attack and settled exactly once',async()=>{
  const {g,b,fight,id}=await encounter(m=>{
    m.modify('battle.damage',()=>999);
    m.on('unit.afterAttack',({battle,attacker,damage})=>battle.recoverTroops(attacker,damage/2,'attack'));
  });
  b.deploy();
  const u=b.units[1],target=b.gen('d');
  u.hp-=20;
  b.side.d.hp=target.hp=15;
  const ev=b.attack(u,target,true);
  assert.ok(b.over);
  assert.deepEqual(ev.recoveries,[{unit:u,gain:7}]);
  assert.equal(b.recoverTroops(u,100),0);
  assert.equal(g.officers[id].soldiers,1203);
  fight.settle();fight.settle();
  assert.equal(g.officers[id].soldiers,1190);
  assert.equal(fight.lossA,13);
  assert.equal(b.recoverTroops(u,100),0);
});
