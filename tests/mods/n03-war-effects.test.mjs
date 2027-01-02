import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { Field } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

async function start(register=()=>{}) {
  const events=[];
  let burn,slow;
  await mods.install({id:'conditions'},{register(m){
    m.stats.track();
    burn=m.warEffects.register({id:'burn',days:2,name:'Fire',onDay:({loss,data,experience})=>{
      experience(loss(data.n)/2);
    }});
    slow=m.warEffects.register({id:'slow',days:2,name:'Slow',modifiers:{
      'war.actionGain':(n,{warEffect})=>n*warEffect.data.rate,
    }});
    m.on('war.effectApplied',({id,refreshed})=>events.push([id,refreshed]));
    m.on('war.effectExpired',({id,reason})=>events.push([id,reason]));
    register(m);
  }});
  const g=G.newGame(1,1,23);
  mods.start(g,false);
  const id=g.cities[1].officers[0];
  const war=setupWar(g,{from:1,to:2,ids:[id],commander:id,gold:0,rice:500});
  war.def.rice=500;
  const f=new Field(g,war,'att'),u=f.side('att')[0],t=f.side('def')[0];
  f.O(t.id).soldiers=1000;
  f.O(id).exp=0;
  return {g,war,f,u,t,burn,slow,events};
}
function advance(f) { f.endTurn();return f.endTurn(); }

test('refresh one status, read only the original caster and count real daily damage, including after suspension',async()=>{
  const {f,u,t,g,burn,war,events}=await start(m=>m.modify('war.strategyTickDamage',n=>n*2));
  f.addWarEffect(burn,{caster:u,target:t,data:{n:3}});
  f.addWarEffect(burn,{caster:u,target:t,data:{n:300}});
  assert.deepEqual(f.warEffectBadges(t),[{id:burn,name:'Fire',days:2}]);
  assert.equal(f.endTurn(),undefined);
  assert.equal(f.O(t.id).soldiers,1000);
  assert.equal(f.endTurn().effectHits[0].loss,600);
  assert.equal(f.getWarEffect(burn,t).days,1);
  const saved=JSON.parse(JSON.stringify(f.snapshot()));
  const next=Field.restore(g,war,saved);
  const foe=next.units.find(v=>v.id===t.id);
  assert.equal(next.getWarEffect(burn,foe).caster,u.id);
  assert.equal(advance(next).effectHits[0].loss,400);
  assert.equal(g.officerStats[u.id]['strategy.damage'],1000);
  assert.equal(g.officerStats[u.id]['strategy.hits'],undefined);
  assert.equal(next.O(u.id).exp,500);
  assert.deepEqual(next.warEffectBadges(foe),[]);
  assert.equal(next.snapshot().warEffects,undefined);
  assert.deepEqual(events,[[burn,false],[burn,true],[burn,'expired']]);
});

test('army effect applies to the next two recoveries, not to previews or existing mobility',async()=>{
  const {f,u,t,slow}=await start();
  f.pool.def=f.pool.att=0;
  const base=f.recoveredPool('def'),mine=f.recoveredPool('att');
  f.addWarEffect(slow,{caster:u,target:'def',data:{rate:0.5}});
  assert.equal(f.warEffectBadges(t)[0].name,'Slow');
  assert.deepEqual(f.warEffectBadges(u),[]);
  for(let i=0;i<5;i++)assert.equal(f.recoveredPool('def'),Math.floor(base/2));
  assert.equal(f.recoveredPool('att'),mine);
  assert.equal(f.pool.def,0);
  for(let i=0;i<2;i++){
    f.pool.def=0;
    advance(f);
    assert.equal(f.pool.def,Math.floor(base/2));
  }
  f.pool.def=0;
  advance(f);
  assert.equal(f.pool.def,base);
});

test('retreat and manual removal expire only the affected targets, missing mods stay dormant',async()=>{
  const {f,u,t,g,war,burn,events}=await start();
  f.addWarEffect(burn,{caster:u,target:t,data:{n:50}});
  f.addWarEffect(burn,{caster:t,target:u,data:{n:50}});
  assert.equal(f.removeWarEffect(burn,u),true);
  assert.equal(f.removeWarEffect(burn,u),false);
  const saved=f.snapshot();
  t.gone=true;
  assert.deepEqual(advance(f).effectHits,[]);
  assert.deepEqual(events.slice(-2),[[burn,'removed'],[burn,'gone']]);
  mods.dispose();
  const paused=Field.restore(g,war,saved),foe=paused.side('def')[0];
  assert.deepEqual(paused.warEffectBadges(foe),[]);
  assert.deepEqual(advance(paused).effectHits,[]);
  assert.equal(paused.snapshot().warEffects[0].days,2);
});

test('an effect created on morning or refreshed inside onDay never ticks twice that day',async()=>{
  let id,days=[];
  const {f,t}=await start(m=>{
    id=m.warEffects.register({id:'refresh',days:1,onDay:({field,target,day})=>{
      days.push(day);
      field.addWarEffect(id,{target});
    }});
    m.on('war.dayStart',({field,day})=>{if(day===2)field.addWarEffect(id,{target:t});});
  });
  advance(f);advance(f);advance(f);
  assert.deepEqual(days,[3,4]);
  assert.equal(f.getWarEffect(id,t).days,1);
});
