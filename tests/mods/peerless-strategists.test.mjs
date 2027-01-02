import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Field, FOREST, MOUNT, PLAIN, RIVER} from '../../engine/core/battle/field.js';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {mods} from '../../engine/mod/runtime.js';
import * as heroes from '../../mods/wojiukankan/gameplay/peerless-officers/main.js';
import * as titles from '../../mods/wojiukankan/gameplay/officer-titles/main.js';

G.setData((await readOpening()).data);
mods.services.G=G;
const who=key=>G.entityId('officers',key);
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

async function start() {
  await mods.install({id:'officer-titles'},titles);
  await mods.install({id:'peerless-officers'},heroes);
  const g=G.newGame(1,1,37);
  mods.start(g,true); // A campaign that predates these traits.
  return g;
}

async function battle(caster,enemy='gao_lan') {
  const g=await start(), id=who(caster);
  g.cities[1].officers=[id];
  g.cities[2].officers=[who(enemy),who('yuan_xi')];
  const war=setupWar(g,{from:1,to:2,ids:[id],commander:id,gold:0,rice:1000});
  war.def.rice=1000;
  const f=new Field(g,war,'att'),[u]=f.side('att'),[t,other]=f.side('def');
  for (const [unit,x] of [[u,3],[t,5],[other,6]]) {
    Object.assign(unit,{x,y:6});
    Object.assign(f.O(unit.id),{level:5,exp:0,soldiers:1000});
  }
  f.terr=()=>FOREST;
  f.pool.att=50;
  f.r=()=>0;
  return {g,f,u,t,other};
}
function advance(f) { f.endTurn(); return f.endTurn(); }

test('Lu Xun burns only the primary fire target, using current troops on each of two days across a save',async()=>{
  await mods.install({id:'area'},{register(m){
    m.rules.register('war.strategyTargets',({field,target})=>field.side(target.side));
  }});
  const {f,g,u,t,other}=await battle('lu_xun','sima_yi');
  f.r=n=>n-1;
  assert.equal(f.cast(u,0,t).hit,false);
  assert.deepEqual(f.warEffectBadges(t),[]);
  f.r=()=>0;
  for (const id of [5,7]) assert.equal(f.cast(u,id,t).effective,true);
  assert.deepEqual(f.warEffectBadges(t),[]);
  assert.equal(f.cast(u,0,t).hits.length,2);
  assert.deepEqual(f.warEffectBadges(other),[]);
  const before=f.O(t.id).soldiers, nearby=f.O(other.id).soldiers;
  assert.equal(advance(f).effectHits[0].loss,Math.floor(before/10));
  assert.equal(f.warEffectBadges(t)[0].days,1);
  const resumed=Field.restore(g,f.war,JSON.parse(JSON.stringify(f.snapshot())));
  resumed.O(t.id).soldiers=257;
  assert.equal(advance(resumed).effectHits[0].loss,25);
  assert.equal(resumed.O(t.id).soldiers,232);
  assert.equal(resumed.O(other.id).soldiers,nearby);
  assert.deepEqual(resumed.warEffectBadges(t),[]);
  assert.equal(g.officerStats[u.id]['strategy.hits'],3);
});

test('Lu Xun can refresh burning via the AI without spreading or doubling its ticks',async()=>{
  const {f,u,t,other}=await battle('lu_xun');
  f.human='def';
  f.terr=()=>PLAIN;
  f.O(other.id).soldiers=100;
  for (let i=0;i<2;i++) {
    f.pool.att=6;
    const action=f.aiStrategy(u,false);
    assert.equal(action.id,0);
    assert.equal(action.t,t);
    assert.deepEqual(f.warEffectBadges(t).map(row=>row.days),[2]);
    const remaining=f.O(t.id).soldiers;
    assert.deepEqual(advance(f).effectHits.map(row=>row.loss),[Math.floor(remaining/10)]);
  }
  assert.equal(f.O(other.id).soldiers,100);
  assert.equal(advance(f).effectHits.length,1);
  assert.deepEqual(f.warEffectBadges(t),[]);
});

test('Guo Jia retries once for free, using Sima Yi’s reduced odds on both player and AI attempts',async()=>{
  const {g,f,u,t,other}=await battle('guo_jia','sima_yi');
  const p=f.strategyProbability(u,0,other);
  t.y+=3;
  assert.equal(f.strategyProbability(u,0,other),p*2);
  t.y-=3;
  assert.equal(f.odds(u,0,other),Math.round(p+(100-p)*p/100));
  f.pool.att=6;
  let rolls=[65535,0,0];
  f.r=()=>rolls.shift();
  const cast=f.cast(u,0,other);
  assert.equal(cast.first.hit,false);
  assert.equal(cast.retry.hit,true);
  assert.equal(cast.repeat,undefined);
  assert.equal(cast.hits.length,1);
  assert.equal(f.pool.att,0);
  f.human='def';
  f.pool.att=8;
  rolls=[65535,65535];
  const action=f.aiStrategy(u,false);
  assert.equal(action.id,5);
  assert.equal(action.res.retry.hit,false);
  assert.equal(f.pool.att,0);
  const stats=g.officerStats[u.id];
  assert.deepEqual([stats['strategy.uses'],stats['strategy.hits']],[4,1]);
});

test('Guo Jia rolls a second single-target attack for free and never retries that second roll',async()=>{
  const {f,g,u,t}=await battle('guo_jia');
  f.pool.att=6;
  const rolls=[0,0,255];
  f.r=()=>rolls.shift();
  const fire=f.cast(u,0,t);
  assert.equal(fire.hit,true);
  assert.equal(fire.repeat.hit,false);
  assert.equal(fire.hits.length,1);
  assert.equal(f.pool.att,0);
  assert.equal(rolls.length,0);
  const stats=g.officerStats[u.id];
  assert.deepEqual([stats['strategy.uses'],stats['strategy.hits']],[2,1]);

  f.human='def';
  f.terr=()=>PLAIN;
  f.pool.att=6;
  f.r=()=>0;
  const action=f.aiStrategy(u,false);
  assert.equal(action.id,0);
  assert.equal(action.res.repeat.hit,true);
  assert.deepEqual(action.res.hits.map(h=>h.u),[action.t,action.t]);
  assert.equal(f.pool.att,0);
  assert.deepEqual([stats['strategy.uses'],stats['strategy.hits']],[4,3]);
  assert.equal(stats['strategy.damage'],2000-f.troops('def'));
});

test('Guo Jia repeats Trap and Rockfall, including both losses against the same target',async()=>{
  const {f,u,t}=await battle('guo_jia');
  f.O(t.id).hp=100;
  f.pool.att=14;
  const trap=f.cast(u,1,t);
  assert.equal(trap.hits.length,2);
  assert.ok(trap.hits.every(h=>h.u===t && h.hp<0));
  u.x=t.x-1;
  f.terr=x=>x===u.x ? MOUNT : FOREST;
  const rocks=f.cast(u,9,t);
  assert.deepEqual(rocks.hits.map(h=>h.hp<0?'hp':'soldiers'),['hp','soldiers','hp','soldiers']);
  assert.equal(f.pool.att,0);
});

test('Guo Jia only retries missed area strategies and never repeats hits on control or supplies',async()=>{
  const {f,u,t,other}=await battle('guo_jia');
  const rolls=[255,0,0,0];
  f.r=()=>rolls.shift();
  const retry=f.cast(u,7,t);
  assert.equal(retry.first.hit,false);
  assert.equal(retry.retry.hit,true);
  assert.deepEqual(retry.hits.map(h=>h.u),[t,other]);
  assert.equal(f.pool.att,42);
  f.r=()=>0;
  for (const id of [7,2,5,12]) {
    if (id===12) f.terr=()=>RIVER;
    const r=f.cast(u,id,t);
    assert.equal(r.effective,true);
    assert.equal(r.repeat,undefined);
  }
  assert.equal(f.pool.att,12);
});

test('a fire strategy expanded by another mod does not give Guo Jia a second area attack',async()=>{
  await mods.install({id:'area'},{register(m){
    m.rules.register('war.strategyTargets',({field,target})=>field.side(target.side));
  }});
  const {f,u,t,other}=await battle('guo_jia');
  f.O(other.id).soldiers=0;
  const fire=f.cast(u,0,t);
  assert.equal(fire.repeat,undefined);
  assert.deepEqual(fire.hits.map(h=>h.u),[t,other]);
});

test('Jia Xu weakens only the next two enemy recoveries, with no refresh for zero damage',async()=>{
  const {f,u,t,other}=await battle('jia_xu');
  f.pool.def=0;
  const normal=f.recoveredPool('def'),reduced=Math.floor(normal*80/100);
  f.r=n=>n-1;
  assert.equal(f.cast(u,2,t).hit,false);
  assert.equal(f.recoveredPool('def'),normal);
  f.r=()=>0;
  f.pool.def=1;
  assert.equal(f.cast(u,2,t).effective,true);
  assert.equal(f.recoveredPool('def'),1+reduced);
  assert.equal(f.pool.def,1);
  assert.deepEqual(f.warEffectBadges(other).map(row=>row.days),[2]);
  assert.deepEqual(f.warEffectBadges(u),[]);
  advance(f);
  assert.equal(f.pool.def,1+reduced);
  f.O(t.id).soldiers=0;
  assert.equal(f.cast(u,0,t).effective,false);
  assert.equal(f.warEffectBadges(t)[0].days,1);
  f.O(t.id).soldiers=1000;
  assert.equal(f.cast(u,2,other).effective,true);
  assert.deepEqual(f.warEffectBadges(t).map(row=>row.days),[2]);
  for (const expected of [reduced,reduced,normal]) {
    f.pool.def=0;
    advance(f);
    assert.equal(f.pool.def,expected);
  }
});

test('Jia Xu weakens the original enemy army after defection, even when casting as the defender',async()=>{
  const {f,u,t,other}=await battle('yuan_shao','jia_xu');
  const recruit={...u,id:who('gao_lan'),commander:false,x:4};
  f.units.push(recruit);
  f.O(recruit.id).loyalty=10;
  f.endTurn();
  f.pool.def=10;
  assert.equal(f.cast(t,8,recruit,true).effective,true);
  assert.equal(recruit.side,'def');
  assert.equal(f.warEffectBadges(u)[0].days,2);
  assert.deepEqual(f.warEffectBadges(recruit),[]);
  assert.deepEqual(f.warEffectBadges(other),[]);
});

test('Jia Xu must inflict an ambush loss before weakening the army',async()=>{
  const {f,u,t}=await battle('jia_xu');
  for (const soldiers of [0,1000]) {
    f.O(t.id).soldiers=soldiers;
    assert.equal(f.cast(u,11,null).hit,true);
    assert.deepEqual(f.warEffectBadges(t),[]);
    assert.equal(f.ambushCheck(t).damage>0,soldiers>0);
    assert.equal(f.warEffectBadges(t).length,soldiers ? 1 : 0);
  }
});

test('Xun Yu boosts only his own city’s regular gold and rice, multiplying the governor title bonus',async()=>{
  const g=await start(),id=who('xun_yu'),city=g.cities[1];
  const held=mods.context(mods.plugins.get('officer-titles'),g).titles;
  const other=who('gao_lan');
  for(const kind of ['gold','rice']) {
    city[kind]=0;
    city.officers=[other,id];
    const base=G.previewCityIncome(g,city,kind).amount;
    city.officers.reverse();
    assert.equal(G.previewCityIncome(g,city,kind).amount,Math.floor(base*120/100));
    const hook=kind==='gold'?'city.goldGain':'city.riceGain';
    assert.equal(mods.modify(hook,g,100,{city,action:'search'}),100);
  }
  held.grant(id,'governor',3);
  for (const kind of ['gold','rice']) {
    city.officers=[other,id];
    const base=G.previewCityIncome(g,city,kind).amount;
    city.officers.reverse();
    const expected=Math.floor(base*138/100);
    assert.equal(G.previewCityIncome(g,city,kind).amount,expected);
    assert.equal(new Map(G.income(g,kind)).get(city.id),expected);
    assert.equal(city[kind],expected);
  }
});
