import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Field, FOREST } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { castRun } from '../../engine/core/game/batch.js';
import { realChance } from '../../engine/core/random/origrng.js';
import { mods } from '../../engine/mod/runtime.js';
import { t as tr } from '../../engine/i18n/i18n.js';

G.setData((await readOpening()).data);
afterEach(()=>{ mods.dispose(); assert.deepEqual(mods.errors,[]); });

async function scenario(register) {
  const events = [];
  await mods.install({id:'retry-test'},{register(m) {
    m.stats.track();
    m.on('war.strategyUsed',({ai,repeat,retry,result})=>events.push({ai,repeat,retry,result}));
    register(m);
  }});
  const g = G.newGame(1,1,7);
  mods.start(g,false);
  const id = g.cities[1].officers[0];
  const war = setupWar(g,{from:1,to:2,ids:[id],commander:id,gold:10,rice:1000});
  const f = new Field(g,war,'att'), u=f.side('att')[0], t=f.side('def')[0];
  f.units = [u,t];
  Object.assign(u,{x:3,y:6});
  Object.assign(t,{x:5,y:6});
  Object.assign(f.O(u.id),{int:90,level:1,soldiers:1000,exp:0});
  Object.assign(f.O(t.id),{int:90,level:1,soldiers:1000});
  f.pool.att = 24;
  f.terr = () => FOREST;
  const draws = [];
  function rolls(...values) {
    f.r = n=>{
      draws.push(n);
      const v = values.shift();
      assert.ok(v >= 0 && v < n,'unexpected draw of '+n);
      return v;
    };
  }
  rolls();
  return {g,f,u,t,events,draws,rolls,stats:()=>g.officerStats?.[id]};
}

test('retry uses two actual table rolls, one payment, two attempts and one effective hit',async()=>{
  const {f,u,t,rolls,events,stats,draws} = await scenario(m=>{
    m.modify('war.strategyChance',()=>50);
    m.modify('war.strategyRetryChance',()=>100);
  });
  const p = realChance(50);
  assert.equal(f.strategyProbability(u,0,t),p);
  assert.equal(f.odds(u,0,t),80);
  assert.equal(events.length,0);
  assert.equal(stats(),undefined);
  f.pool.att=6;
  rolls(255,0,0);
  const result=f.cast(u,0,t);
  assert.deepEqual(draws,[256,256,5]);
  assert.equal(f.pool.att,0);
  assert.equal(result.hit,true);
  assert.equal(result.effective,true);
  assert.equal(result.first.hit,false);
  assert.deepEqual(result.hits,result.retry.hits);
  assert.deepEqual(result.lines,[...result.first.lines,tr('warui.recast'),...result.retry.lines]);
  assert.deepEqual(events,[
    {ai:false,repeat:false,retry:false,result:result.first},
    {ai:false,repeat:false,retry:true,result:result.retry},
  ]);
  assert.equal(stats()['strategy.uses'],2);
  assert.equal(stats()['strategy.hits'],1);
  assert.equal(stats()['strategy.damage'],111);
  assert.equal(f.O(t.id).soldiers,889);
  assert.equal(f.O(u.id).exp,55);
});

test('preview applies the retry to the final per-roll probability and keeps the pre-payment range and area',async()=>{
  const quotes = [], ticks=[];
  const {f,u,t,g,draws,rolls}=await scenario(m=>{
    m.modify('war.strategyRange',(n,{field})=>field.pool.att>=6 ? n+1 : n);
    m.modify('war.strategyChance',()=>50);
    m.modify('war.strategyProbability',(n,{field})=>field.pool.att>=6 ? n/2 : 0);
    m.modify('war.strategyRetryChance',(n,{field,threshold,probability,targetOfficerId,officerId,ai})=>{
      quotes.push([field.pool.att,threshold,probability,targetOfficerId,officerId,ai]);
      return n+40;
    });
    m.rules.register('war.strategyTargets',({field})=>field.pool.att>=6 ? field.side('def') : []);
    m.modify('war.strategyEffect',(n,{retry,repeat})=>{ticks.push([retry,repeat]); return n;});
  });
  const other={...t,y:t.y+1,id:f.war.def.ids[1],commander:false};
  f.O(other.id).soldiers=1000;
  f.units.push(other);
  f.pool.att=6;
  t.x = u.x+6;
  const p = realChance(50)/2, seed=g.seed;
  assert.equal(f.odds(u,0,t),Math.round(p+(100-p)*0.4*p/100));
  assert.equal(g.seed,seed);
  rolls(65535,3999,0,0,0);
  const result=f.cast(u,0,t);
  assert.equal(result.retry.hit,true);
  assert.deepEqual(draws,[65536,10000,65536,5,5]);
  assert.deepEqual(quotes,Array(2).fill([6,50,p,t.id,u.id,false]));
  assert.deepEqual(ticks,[[true,false],[true,false]]);
  assert.equal(f.pool.att,0);
  assert.equal(f.legal(u,0,t),false);
  assert.equal(f.O(other.id).soldiers,889);
});

test('a retry hit ends a paid batch immediately, even when it does not extend a hold',async()=>{
  const {f,u,t,rolls,events,stats}=await scenario(m=>m.modify('war.strategyRetryChance',()=>100));
  for (const effective of [true,false]) {
    rolls(255,0);
    const run=castRun(f,u,2,t,3);
    assert.equal(run.steps.length,1);
    assert.equal(run.steps[0].hit,true);
    assert.equal(run.steps[0].effective,effective);
    assert.equal(run.stop.why,'took');
    assert.equal(t.stop,3);
  }
  assert.equal(f.pool.att,16);
  assert.equal(stats()['strategy.hits'],1);
  assert.equal(events.length,4);
});

test('AI reuses the same target and charges its own cost just once for a custom strategy',async()=>{
  const casts=[];
  const {f,u,t,rolls,stats,events}=await scenario(m=>{
    m.strategies.register({id:'slow',cost:3,aiCost:9,chance:30,ai:true,
      cast:({ai,repeat,retry,target,loss})=>{casts.push([ai,repeat,retry,target]);loss(target,100);}});
    m.modify('war.strategyRetryChance',(n,{ai,id})=>ai && id==='retry-test/slow' ? 100 : n);
  });
  f.human='def';
  f.pool.att=9;
  assert.equal(f.odds(u,'retry-test/slow',t),60);
  assert.equal(f.odds(u,'retry-test/slow',t,false),37);
  rolls(255,0);
  const action=f.aiStrategy(u,true);
  assert.equal(action.res.hit,true);
  assert.deepEqual(casts,[[true,false,true,t]]);
  assert.equal(f.pool.att,0);
  assert.equal(stats()['strategy.damage'],100);
  assert.equal(events.length,2);
  assert.ok(events.every(e=>e.ai));
});

test('AI on the normal strategy path has one chance to retry and cannot retry a follow-up',async()=>{
  const {f,u,t,rolls,stats,events}=await scenario(m=>{
    m.modify('war.strategyRetryChance',()=>100);
    m.modify('war.strategyRepeatChance',()=>100);
  });
  f.human='def';
  f.war.def.rice=1000;
  // First hit → failed follow-up. First miss → successful retry. Two misses.
  rolls(0,0,255, 255,0,0, 255,255);
  const cast=()=>{
    const action=f.aiStrategy(u,false);
    assert.equal(action.id,5);
    assert.equal(action.t,t);
    return action.res;
  };
  assert.equal(cast().repeat.hit,false);
  assert.equal(cast().retry.hit,true);
  const last=cast();
  assert.equal(last.hit,false);
  assert.equal(last.retry.hit,false);
  assert.equal(last.lines.length,3);
  assert.deepEqual(events.map(e=>[e.repeat,e.retry]),[
    [false,false],[true,false],[false,false],[false,true],[false,false],[false,true],
  ]);
  assert.equal(stats()['strategy.hits'],2);
  assert.equal(f.pool.att,0);
});

test('rejected commands, ambush setup and invalidated targets never retry',async()=>{
  let queries=0;
  const {f,u,t,rolls,draws,events}=await scenario(m=>{
    m.modify('war.strategyRetryChance',()=>{queries++;return 50;});
    m.on('war.strategyUsed',({result,target})=>{if (!result.hit) target.gone=true;});
  });
  f.pool.att=0;
  assert.equal(f.cast(u,0,t).ok,false);
  assert.equal(events.length,0);
  f.pool.att=24;
  assert.ok(f.cast(u,11,null,true).ok);
  assert.equal(f.odds(u,11,null),100);
  assert.equal(queries,0);
  rolls(255);
  assert.equal(f.cast(u,0,t).retry,undefined);
  assert.deepEqual(draws,[256]);
  assert.equal(queries,1);
});

test('a zero chance observer preserves the random sequence and a failed retry check costs no second roll',async()=>{
  let chance=0;
  const {f,u,t,rolls,draws,events}=await scenario(m=>m.modify('war.strategyRetryChance',()=>chance));
  rolls(255,255,4000);
  assert.equal(f.cast(u,0,t).hit,false);
  chance=40;
  assert.equal(f.cast(u,0,t).retry,undefined);
  assert.deepEqual(draws,[256,256,10000]);
  assert.equal(events.length,2);
  assert.equal(f.pool.att,12);
});
