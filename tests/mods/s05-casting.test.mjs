import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Field, FOREST, RIVER } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { castRun } from '../../engine/core/game/batch.js';
import { realChance } from '../../engine/core/random/origrng.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(()=>{assert.deepEqual(mods.errors,[]); mods.dispose();});

async function setup(register) {
  await mods.install({id:'probe'},{register});
  const g = G.newGame(1,1,7);
  mods.start(g,false);
  const ids = g.cities[1].officers.slice(0,1);
  const war = setupWar(g,{from:1,to:2,ids,commander:ids[0],gold:10,rice:200});
  war.def.rice=500;
  const f = new Field(g,war,'att'), u = f.side('att')[0], t = f.side('def')[0];
  f.units = [u,t];
  Object.assign(u,{x:5,y:5});
  Object.assign(t,{x:6,y:5});
  Object.assign(f.O(u.id),{int:90,level:3,soldiers:1000});
  Object.assign(f.O(t.id),{int:70,level:3,soldiers:1000,hp:70});
  f.pool.att = 40;
  f.terr = () => FOREST;
  f.r = ()=>0;
  return {f,u,t};
}

test('real probability and the displayed percentage use one threshold; pure observers preserve the table draw',async()=>{
  let factor = 1, queries=0;
  const {f,u,t}=await setup(m=>{
    m.modify('war.strategyChance',()=>50);
    m.modify('war.strategyProbability',(percent,{threshold,targetOfficerId,unit})=>{
      queries++;
      assert.equal(threshold,50);
      assert.equal(targetOfficerId,t.id);
      assert.equal(unit,u);
      return factor*percent;
    });
  });
  const calls=[];
  f.r=n=>{calls.push(n);return n/2;};
  assert.equal(f.strategyProbability(u,0,t),realChance(50));
  assert.equal(f.odds(u,0,t),55);
  assert.equal(calls.length,0);
  assert.ok(f.cast(u,0,t).hit);
  assert.deepEqual(calls,[256,5]);
  factor=0.5;
  assert.equal(f.odds(u,0,t),28);
  assert.equal(f.cast(u,0,t).hit,false);
  assert.deepEqual(calls,[256,5,65536]);
  assert.equal(queries,5);
  assert.equal(f.odds(u,11,null),100);
});

test('range and chance read the same pre-payment mobility for the preview and actual roll',async()=>{
  const {f,u,t}=await setup(m=>{
    m.modify('war.strategyRange',(n,{field})=>n+Number(field.pool.att>=6));
    m.modify('war.strategyProbability',(percent,{field})=>field.pool.att>=6 && percent>0 ? 100 : 0);
  });
  f.pool.att=6;
  t.x=u.x+6;
  f.r=n=>n-1;
  assert.equal(f.canCast(u,0,t),true);
  assert.equal(f.odds(u,0,t),100);
  assert.equal(f.cast(u,0,t).hit,true);
  assert.equal(f.pool.att,0);
  assert.equal(f.legal(u,0,t),false);
});

test('one paid action and one independent follow-up, both reflected once in the report and stats',async()=>{
  const used=[], counts=[];
  const {f,u,t}=await setup(m=>{
    m.stats.track();
    m.modify('war.strategyChance',()=>50);
    m.modify('war.strategyRepeatChance',(n,{result})=>{counts.push(result.hits.length); return 100;});
    m.on('war.strategyUsed',({repeat,result})=>used.push([repeat,result.hit,result.hits.length]));
  });
  f.pool.att=6;
  const rolls=[0,0,255];
  f.r=()=>rolls.shift();
  const result=f.cast(u,0,t);
  assert.ok(result.hit);
  assert.equal(result.repeat.hit,false);
  assert.equal(result.lines.length,2);
  assert.equal(result.hits.length,1);
  assert.equal(f.pool.att,0);
  assert.deepEqual(used,[[false,true,1],[true,false,0]]);
  assert.deepEqual(counts,[1]);
  assert.equal(rolls.length,0);
  assert.equal(f.g.officerStats[u.id]['strategy.uses'],2);
  assert.equal(f.g.officerStats[u.id]['strategy.hits'],1);
  assert.equal(f.g.officerStats[u.id]['strategy.damage'],1000-f.O(t.id).soldiers);
});

test('a paid batch still counts commands and rechecks the board; a departed target and misses do not trigger',async()=>{
  let checks=0;
  const {f,u,t}=await setup(m=>{
    m.modify('war.strategyRepeatChance',()=>{checks++;return 40;});
  });
  const run=castRun(f,u,0,t,2);
  assert.equal(run.steps.length,2);
  assert.equal(run.steps[0].hits.length,2);
  assert.equal(f.pool.att,28);
  assert.equal(checks,2);
  f.r=n=>n-1;
  assert.equal(f.cast(u,0,t).hit,false);
  f.r=()=>0;
  f.O(t.id).hp=1;
  assert.ok(f.cast(u,1,t).hit);
  assert.equal(t.gone,true);
  assert.equal(checks,2);
});

test('AI extension charges its own price once and an extra hit can apply a separate effect',async()=>{
  const calls=[];
  const {f,u,t}=await setup(m=>{
    m.stats.track();
    m.strategies.register({id:'probe',cost:3,aiCost:9,ai:true,chance:100,cast:({loss,target,repeat,ai})=>{
      calls.push([ai,repeat]);loss(target,10);
    }});
    m.modify('war.strategyRepeatChance',()=>100);
    m.modify('war.strategyEffect',(n,{repeat})=>repeat?n*0.3:n);
  });
  f.pool.att=9;
  const res=f.aiStrategy(u,true).res;
  assert.deepEqual(calls,[[true,false],[true,true]]);
  assert.equal(f.pool.att,0);
  assert.equal(f.O(t.id).soldiers,987);
  assert.equal(f.g.officerStats[u.id]['strategy.damage'],13);
  assert.deepEqual(res.hits.map(h=>h.soldiers),[-10,-3]);
});

test('ambush, daily damage, saved custom effects use the active caster and cap real losses',async()=>{
  const ticks=[];
  const {f,u,t}=await setup(m=>{
    m.stats.track();
    m.strategies.register({id:'test',chance:100,cast:({sustain})=>sustain(1),
      onDay:({loss})=>assert.equal(loss(17),3)});
    m.modify('war.strategyTickDamage',(n,{id,officerId,targetOfficerId})=>{
      ticks.push([id,officerId,targetOfficerId]);
      return id===11?5:id===15?7:n;
    });
  });
  f.ambush={att:{u,x:u.x,y:u.y,days:3}};
  assert.equal(f.ambushCheck(t).damage,5);
  assert.equal(f.O(t.id).soldiers,995);
  t.qimenCaster=u.id; t.qimen=1;
  f.endTurn(); const next=f.endTurn();
  assert.equal(next.qimen[0].loss,7);
  assert.equal(f.O(t.id).soldiers,988);
  assert.ok(f.cast(u,'probe/test',t).hit);
  f.O(t.id).soldiers=3;
  const saved=Field.restore(f.g,f.war,f.snapshot());
  saved.endTurn(); saved.endTurn();
  assert.equal(saved.O(t.id).soldiers,0);
  assert.deepEqual(ticks,[11,15,'probe/test'].map(id=>[id,u.id,t.id]));
  assert.equal(f.g.officerStats[u.id]['strategy.damage'],15);
});

test('ambush is credited on actual damage only, burning an empty store earns nothing',async()=>{
  const {f,u,t}=await setup(m=>m.stats.track());
  const land=()=>f.cast(u,11,null,true);
  assert.equal(land().effective,false);
  const stats=f.g.officerStats[u.id];
  assert.equal(stats['strategy.uses'],1);
  assert.equal(stats['strategy.hits'],undefined);
  f.O(t.id).soldiers=0;
  assert.equal(f.ambushCheck(t).damage,0);
  assert.equal(stats['strategy.hits'],undefined);
  f.O(t.id).soldiers=10;
  assert.equal(land().effective,false);
  assert.equal(f.ambushCheck(t).damage,10);
  assert.equal(stats['strategy.hits'],1);
  assert.equal(stats['strategy.damage'],10);
  f.war.def.rice=1;
  assert.equal(f.cast(u,5,t,true).effective,true);
  assert.equal(f.cast(u,5,t,true).effective,false);
  assert.equal(stats['strategy.hits'],2);
  assert.equal(stats['strategy.uses'],4);
});

test('chain and qimen count a new or extended effect once, even on several targets',async()=>{
  const {f,u,t}=await setup(m=>m.stats.track());
  const other={...t,commander:false,id:f.g.officers.find(o=>o.id!==u.id && o.id!==t.id).id,y:t.y+1};
  f.units.push(other);
  f.terr=()=>RIVER;
  const chain=()=>f.cast(u,10,t,true).effective;
  assert.equal(chain(),true);
  assert.equal(chain(),false);
  other.stop--;
  assert.equal(chain(),true);
  assert.equal(f.g.officerStats[u.id]['strategy.hits'],2);
  f.terr=()=>FOREST;
  const trap=()=>f.cast(u,15,t,true).effective;
  assert.equal(trap(),true);
  assert.equal(trap(),false);
  t.qimen--;
  assert.equal(trap(),true);
  assert.equal(f.g.officerStats[u.id]['strategy.hits'],4);
});
