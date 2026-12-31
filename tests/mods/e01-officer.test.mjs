import test from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Tactical } from '../../engine/core/battle/tactical.js';
import { Field } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
async function game(t,register) {
  t.after(()=>mods.dispose());
  await mods.install({id:'probe'},{register});
  const g=G.newGame(4,1,7);
  mods.start(g,false);
  return g;
}

test('troop cap covers draft need, partial batches and fielded men without rewriting base stats',async t=>{
  const changes=[];
  const g=await game(t,m=>{
    m.modify('officer.troopCap',(n,{officerId})=>officerId===0?1250:n);
    m.on('officer.troopsChanged',({delta})=>changes.push(delta));
  });
  const c=g.cities[0],o=g.officers[0];
  Object.assign(c,{officers:[0,1],reserve:500});
  o.soldiers=1100;
  assert.equal(G.officerStat(g,0,'troopCap'),1250);
  assert.equal(G.conscriptNeed(g,c).cap,2250);
  for(let i=0;i<3;i++) G.assignTroops(g,c.id,0,1);
  assert.deepEqual([o.soldiers,c.reserve,changes],[1250,350,[100,50]]);
  const b=new Tactical(g,0,1,2,G.rng(g));
  b.deploy();
  assert.equal(b.troops('a'),1250);
  assert.equal(b.units.filter(u=>u.kind!=='gen' && u.side==='a').length,10);
  G.assignTroops(g,c.id,0,-1);
  assert.equal(o.soldiers+c.reserve,1600);
  assert.deepEqual(mods.errors,[]);
});

test('squad hooks identify both officers, actual damage and criticals, not simulated hits',async t=>{
  const log=[];
  let chance=0;
  const g=await game(t,m=>{
    m.modify('unit.hitChance',()=>chance);
    m.modify('unit.criticalChance',()=>100);
    m.modify('battle.damage',()=>8);
    m.modify('battle.tacticPoints',(n,{officerId})=>officerId===0?19:n);
    for(const k of ['unit.beforeAttack','unit.afterAttack','unit.killed'])
      m.on(k,({officerId,targetOfficerId,damage})=>log.push([k,officerId,targetOfficerId,damage]));
  });
  const b=new Tactical(g,0,1,2,G.rng(g));
  assert.equal(b.side.a.tp,19);
  const u={kind:'inf',side:'a',hp:100}, target={kind:'inf',side:'d',hp:11};
  const seed=g.seed;
  assert.equal(b.attack(u,target,false).miss,true);
  assert.equal(target.hp,11);
  chance=100;
  assert.equal(b.attack(u,target,false).critical,true);
  assert.equal(g.seed,seed);
  assert.deepEqual(log.map(e=>e[0]),['unit.beforeAttack','unit.afterAttack','unit.beforeAttack','unit.afterAttack','unit.killed']);
  assert.deepEqual(log.at(-1),['unit.killed',0,1,11]);
  assert.deepEqual(mods.errors,[]);
});

test('mobility forecast and settlement agree, gear change exposes both items',async t=>{
  const events=[];
  const g=await game(t,m=>{
    m.modify('war.actionCap',()=>7);
    m.modify('war.actionGain',()=>6);
    m.on('officer.unequipped',({item,replacement})=>events.push([item,replacement]));
  });
  const [from,to]=g.cities.filter(c=>c.officers.length),id=from.officers[0];
  g.officers[id].weapon=2;
  G.unequip(g,id,'weapon');
  assert.deepEqual(events,[[2,0]]);
  const field=new Field(g,setupWar(g,{from:from.id,to:to.id,ids:[id],commander:id,gold:0,rice:100}),'att');
  field.turn='def';
  assert.equal(field.pool.att,6);
  assert.equal(field.poolWhenNext('att'),7);
  field.recover();
  assert.equal(field.pool.att,7);
  assert.deepEqual(mods.errors,[]);
});
