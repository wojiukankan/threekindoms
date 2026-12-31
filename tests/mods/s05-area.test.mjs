import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { castRun } from '../../engine/core/game/batch.js';
import { Field, FOREST, RIVER, CASTLE, PLAIN } from '../../engine/core/battle/field.js';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { mods } from '../../engine/mod/runtime.js';

G.setData((await readOpening()).data);
afterEach(() => mods.dispose());

function setup() {
  const g = G.newGame(4,1,1);
  mods.start(g,false);
  const from = g.cities[g.factions[g.player].city];
  const to = g.cities.find(c=>c.faction!==g.player && c.officers.length>=5);
  const ids = from.officers.slice(0,1);
  const f = new Field(g,setupWar(g,{from:from.id,to:to.id,ids,commander:ids[0],gold:100,rice:1000}),'att');
  const u = f.side('att')[0], foes = f.side('def').slice(0,5);
  f.units = [u,...foes];
  Object.assign(u,{x:5,y:7});
  Object.assign(f.O(u.id),{int:90,war:60,level:1,soldiers:900,exp:0});
  foes.forEach((v,i)=>{
    Object.assign(v,{x:7+i,y:7+i});
    Object.assign(f.O(v.id),{int:70,level:1,soldiers:1000,hp:80});
  });
  f.terr = () => FOREST;
  f.r = () => 0;
  f.pool.att = 40;
  return {g,f,u,foes};
}

test('scaled area keeps one primary, deduplicates live enemies and reports each actual loss once',async () => {
  const effects = [], events = [];
  await mods.install({id:'area'},{register(m) {
    m.stats.track();
    m.rules.register('war.strategyTargets',({field,war,id,unit,target,previous})=>{
      if (id !== 0 || war !== field.war) return;
      const [,second,third] = field.side(target.side);
      return [{unit:second,scale:0.5},unit,{...target},...previous,second,third,...field.units];
    });
    m.modify('war.strategyEffect',(n,{target})=>{effects.push([target.id,n]);return n;});
    m.on('war.strategyUsed',({result})=>events.push(result));
  }});
  const {g,f,u,foes:[t,b,c,d,e]} = setup();
  d.gone = true;
  e.side = u.side;
  f.O(c.id).soldiers = 2;
  const seed = g.seed;
  const area = f.strategyTargets(u,0,t);
  assert.deepEqual(area,[{unit:t,scale:1},{unit:b,scale:0.5},{unit:c,scale:1}]);
  assert.equal(g.seed,seed);
  assert.deepEqual(effects,[]);
  assert.equal(f.O(u.id).exp,0);
  const result = f.cast(u,0,t);
  assert.deepEqual(events,[result]);
  assert.equal(result.lines.length,3);
  assert.deepEqual(effects,[[t.id,111],[b.id,55],[c.id,111]]);
  assert.deepEqual(result.hits.map(h=>-h.soldiers),[111,55,2]);
  assert.equal(f.pool.att,34);
  assert.equal(f.O(u.id).exp,55+83+84);
  const stats = g.officerStats[u.id];
  assert.equal(stats['strategy.damage'],168);
  assert.equal(stats['strategy.uses'],1);
  assert.equal(stats['strategy.hits'],1);
  assert.deepEqual(mods.errors,[]);
});

test('diagonal-only neighbours enable the same valid primary for preview and AI selection',async () => {
  const {f,u,foes:[t,b,c]} = setup();
  assert.equal(f.legal(u,7,t),false);
  assert.equal(f.legal(u,14,t),false);
  await mods.install({id:'area'},{register(m) {
    m.rules.register('war.strategyTargets',({id,target,field})=>{
      if (id === 7) return field.side(target.side).filter(v=>field.dist(v,target)<=1);
      if (id === 14) return field.component(target,true);
    });
    m.rules.register('ai.strategyDecision',()=>[7]);
  }});
  assert.deepEqual(f.component(t),[t]);
  assert.deepEqual(f.component(t,true),f.side('def'));
  assert.equal(f.whyNot(u,7),null);
  assert.equal(f.canCast(u,7,t),true);
  assert.equal(f.legal(u,14,t),true);
  const action = f.aiStrategy(u,false);
  assert.equal(action.t,t);
  assert.deepEqual(action.res.hits.map(h=>h.u),[t,b]);
  assert.equal(f.pool.att,28); // AI pays 12, only once.
  f.terr = x => x === c.x ? CASTLE : FOREST;
  assert.deepEqual(f.strategyTargets(u,14,t).map(r=>r.unit),[t,b]);
  f.terr = x => x === b.x ? CASTLE : PLAIN;
  assert.equal(f.legal(u,7,t),false);
  assert.equal(f.legal(u,14,t),false);
  assert.equal(f.legal(u,14,b),false);
});

test('extended damage preserves adjacent-only targeting, castle exclusions, water and lethal HP rules',async () => {
  await mods.install({id:'area'},{register(m) {
    m.rules.register('war.strategyTargets',({field,target})=>field.side(target.side));
  }});
  const {f,u,foes:[t,b,c]} = setup();
  f.terr = () => CASTLE;
  assert.equal(f.legal(u,6,t),false);
  t.x--;
  assert.equal(f.legal(u,6,t),true);
  assert.equal(f.cast(u,6,t).hits.length,5);
  f.terr = x => x === b.x ? RIVER : FOREST;
  assert.deepEqual(f.strategyTargets(u,4,b).map(r=>r.unit),[b]);
  assert.equal(f.strategyTargets(u,5,t).length,0);
  f.terr = x => x === u.x || x === c.x ? CASTLE : FOREST;
  f.O(b.id).hp = 1;
  const {hits} = f.cast(u,9,t);
  assert.equal(hits.some(h=>h.u===c),false);
  assert.deepEqual(hits.filter(h=>h.u===b),[{u:b,hp:-1}]);
  assert.ok(b.gone);
  assert.equal(hits.filter(h=>h.u===t).length,2);
  assert.deepEqual(mods.errors,[]);
});

test('unmodified target rule keeps original order, rolls and level-dependent damage',async () => {
  function run(id) {
    const {f,u,foes:[t,left,right,above,below]} = setup();
    for (const [v,x,y] of [[left,-1,0],[right,1,0],[above,0,-1],[below,0,1]]) {
      Object.assign(v,{x:t.x+x,y:t.y+y});
    }
    f.O(u.id).exp=900;
    const draws=[];
    f.r = n => {draws.push(n);return 0;};
    const result = f.cast(u,id,t,true);
    assert.deepEqual(result.hits.map(h=>h.u),id===7 ? [t,left,right,above,below] : [t,right,left,below,above]);
    return {result,draws,exp:f.O(u.id).exp};
  }
  const original = [run(7),run(14)];
  assert.deepEqual(original[0].draws,[256,5,5,5,5,5]);
  assert.deepEqual(original[0].result.hits.map(h=>-h.soldiers),[111,111,121,121,121]);
  await mods.install({id:'observer'},{register(m){
    m.rules.register('war.strategyTargets',({previous})=>previous);
  }});
  assert.deepEqual([run(7),run(14)],original);
});

test('a live target list is projected before payment and reused for that cast only',async () => {
  await mods.install({id:'area'},{register(m) {
    m.rules.register('war.strategyTargets',({id,field,target,previous})=>
      id === 0 && field.pool.att === 40 ? field.side(target.side) : previous);
  }});
  const {f,u,foes:[t]} = setup();
  assert.equal(f.strategyTargets(u,0,t).length,5);
  assert.equal(f.cast(u,0,t).hits.length,5);
  assert.equal(f.strategyTargets(u,0,t).length,1);
  assert.equal(f.cast(u,0,t).hits.length,1);
  assert.equal(f.pool.att,28);
});

test('water keeps its adjacent river requirement even when other areas use diagonals',async () => {
  let single = false;
  await mods.install({id:'area'},{register(m) {
    m.rules.register('war.strategyTargets',({id,field,target})=>{
      if (id===12) return single ? [target] : field.side(target.side);
    });
  }});
  const {f,u,foes:[t,b]} = setup();
  f.terr=()=>RIVER;
  assert.equal(f.legal(u,12,t),false);
  b.y=t.y;
  assert.equal(f.legal(u,12,t),true);
  single=true;
  assert.equal(f.legal(u,12,t),false);
  assert.equal(f.legal(u,10,t),true);
});

test('batch and AI still reach soldiers outside casting range through an empty primary',async()=>{
  await mods.install({id:'area'},{register(m) {
    m.rules.register('war.strategyTargets',({field,id,target})=>id===0 ? field.side(target.side) : undefined);
    m.rules.register('ai.strategyDecision',()=>[0]);
  }});
  const {f,u,foes:[t,second]}=setup();
  f.units=[u,t,second];
  t.x=u.x+5;
  second.x=t.x+1;
  second.y=t.y;
  f.O(t.id).soldiers=1;
  f.O(second.id).soldiers=150;
  const run=castRun(f,u,0,t,4);
  assert.equal(run.steps.length,2);
  assert.equal(run.stop.why,'nothing');
  assert.equal(f.pool.att,28);
  assert.equal(f.O(second.id).soldiers,0);
  assert.equal(f.aiStrategy(u,false),null);
  f.O(second.id).soldiers=100;
  const action=f.aiStrategy(u,false);
  assert.equal(action.t,t);
  assert.equal(action.res.hits[1].soldiers,-100);
});
