import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { castRun } from '../../engine/core/game/batch.js';
import { Field, FOREST, PLAIN, CASTLE } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => mods.dispose());

function setup() {
  const g = G.newGame(1,1,7);
  mods.start(g,false);
  const ids = g.cities[1].officers.slice(0,1);
  const war = setupWar(g,{from:1,to:2,ids,commander:ids[0],gold:10,rice:200});
  const f = new Field(g,war,'att'), u = f.side('att')[0], t = f.side('def')[0];
  f.units = [u,t];
  Object.assign(u,{x:5,y:5});
  Object.assign(t,{x:13,y:13});
  Object.assign(f.O(u.id),{int:90,level:3,soldiers:1000});
  Object.assign(f.O(t.id),{int:70,level:3,soldiers:1000,loyalty:30});
  f.pool.att = 40;
  f.terr = () => FOREST;
  return {f,u,t};
}

test('range previews, batch casts and the hit roll use the same diagonal reach',async () => {
  const {f,u,t} = setup();
  const seed = f.g.seed;
  assert.equal(f.strategyRange(u,0),5);
  assert.equal(f.legal(u,0,t),false);
  assert.equal(f.odds(u,0,t),0);
  assert.equal(f.whyNotInfo(u,0).code,'no_target');
  await mods.install({id:'test'},{register(m) {
    m.modify('war.strategyRange',(n,{unit,id,field,war}) =>
      unit === u && id === 0 && field === f && war === f.war ? n+2 : n);
    m.modify('war.strategyRange',(n,{id}) => id === 0 ? n+1.5 : n);
  }});
  assert.equal(f.strategyRange(u,0),8);
  assert.equal(f.strategyRange(t,0),6);
  assert.equal(f.legal(u,0,t),true);
  assert.equal(f.whyNotInfo(u,0),null);
  assert.equal(f.legal(u,1,t),false);
  assert.equal(f.strategyChance(u,0,t),20);
  assert.equal(f.odds(u,0,t),26);
  assert.equal(f.g.seed,seed);
  f.r = () => 0;
  const run = castRun(f,u,0,t,2);
  assert.deepEqual(run.steps.map(x=>x.hit),[true,true]);
  assert.equal(f.pool.att,28);
  await mods.install({id:'bonus'},{register(m){ m.modify('war.strategyChance',n=>n+5); }});
  t.x++;
  assert.equal(f.strategyChance(u,0,t),5); // threshold modifiers still see zero, targeting remains separate
  assert.equal(f.legal(u,0,t),false);
  assert.equal(f.odds(u,11,null),100);
  assert.equal(f.cast(u,0,t).ok,false);
  assert.equal(f.pool.att,28);
  mods.dispose();
  assert.equal(f.strategyRange(u,0),5);
});

test('range changes keep adjacency, terrain, no-target ambush and loyalty requirements',async () => {
  await mods.install({id:'test'},{register(m) {
    m.modify('war.strategyRange',(n,{id})=>id === 0 ? -1 : n+4);
  }});
  const {f,u,t} = setup();
  assert.equal(f.strategyRange(u,0),0);
  assert.equal(f.legal(u,0,t),false);
  assert.equal(f.canCast(u,11,null),false); // Not learned, even with a valid deployment.
  assert.equal(f.legal(u,11,null),true);
  assert.equal(f.strategyRange(u,11),0);
  assert.equal(f.legal(u,8,t),true);
  assert.ok(f.strategyChance(u,8,t)>0);
  f.O(t.id).loyalty=71;
  assert.equal(f.strategyChance(u,8,t),0);
  f.terr = () => CASTLE;
  assert.equal(f.legal(u,8,t),false);
  Object.assign(t,{x:7,y:5});
  assert.equal(f.strategyRange(u,6),1);
  assert.equal(f.legal(u,6,t),false);
  t.x--;
  assert.equal(f.legal(u,6,t),true);
  assert.equal(f.legal(u,0,t),false);
});

test('custom strategy ranges work with both the default and delegated chance formulas',async () => {
  await mods.install({id:'test'},{register(m) {
    for (const id of ['native','delegate']) {
      m.strategies.register({id,range:7,ai:true,
        chance:id === 'native' ? undefined : ({field,unit,target})=>field.hitChance(unit,target),
        cast:({target,loss})=>loss(target,10)});
    }
    m.modify('war.strategyRange',(n,{id})=>id === 'test/delegate' ? n+1 : n);
  }});
  const {f,u,t} = setup();
  assert.equal(f.legal(u,'test/native',t),false);
  assert.equal(f.legal(u,'test/delegate',t),true);
  assert.equal(f.strategyChance(u,'test/delegate',t),20);
  f.r = () => 0;
  assert.equal(f.aiStrategy(u,true).id,'test/delegate');
  Object.assign(t,{x:12,y:12});
  assert.equal(f.strategyChance(u,'test/native',t),20);
  assert.equal(f.cast(u,'test/native',t).hits[0].soldiers,-10);
  assert.deepEqual(mods.errors,[]);
});

test('AI respects per-strategy reach and does not roll the random branch for unrelated targets',async () => {
  let extended = 0;
  await mods.install({id:'test'},{register(m) {
    m.modify('war.strategyRange',(n,{id})=>id === extended ? 8 : n);
    m.rules.register('ai.strategyDecision',()=>['rnd',0]);
  }});
  const {f,u} = setup();
  const rolls = [];
  f.r = n => { rolls.push(n); return 1; };
  const a = f.aiStrategy(u,false);
  assert.equal(a.id,0);
  assert.equal(a.res.hit,true);
  assert.deepEqual(rolls,[256,5]);
  extended = 2;
  assert.equal(f.aiStrategy(u,false).id,2);
  extended = null;
  f.r = () => assert.fail('no target in range');
  assert.equal(f.aiStrategy(u,false),null);
  f.terr = () => PLAIN;
  assert.equal(f.aiStrategy(u,false),null);
});
