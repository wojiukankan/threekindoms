import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readBase} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Field,STRATS,stratCount} from '../../engine/core/battle/field.js';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {duelLoot} from '../../mods/vanilla/rulesets/vanilla/battle/tactical.js';
import {mods} from '../../engine/mod/runtime.js';

G.setData(await readBase());
function battlefield() {
  const g=G.newGame(4,1,42);
  const a=g.cities.find(c=>c.officers.length>=2 && G.roads(c.id).some(n=>g.cities[n].officers.length>=2 && g.cities[n].faction!==c.faction));
  const to=G.roads(a.id).find(n=>g.cities[n].officers.length>=2 && g.cities[n].faction!==a.faction);
  const war=setupWar(g,{from:a.id,to,ids:a.officers.slice(0,2),commander:a.officers[0],gold:10,rice:5000});
  war.def.rice=5000;
  const field=new Field(g,war,null);
  for(const u of field.units) g.officers[u.id].soldiers=800;
  return {g,field,war,casters:field.side('att'),targets:field.side('def')};
}

test('E09 oracle: unlocks, costs, loot rolls and a legacy tick',()=>{
  const {g,field,war,casters:[actor],targets:[target]}=battlefield();
  const trace=[STRATS.map(s=>[s.id,s.cost,s.ai])];
  for(const o of g.officers) {
    for(let level=1;level<=8;level++) for(const int of [39,40,59,60,74,75,84,85,91,92])
      trace.push(stratCount(o.id,{...o,int,level},g));
    for(const draw of [0,29,30,49,50,99]) for(const level of [2,3]){
      g.officers[0].level=level;
      g.dragonFang=false;
      let calls=0;
      trace.push([duelLoot(g,0,o.id,()=>{calls++;return draw;}),calls]);
    }
  }
  actor.id=109; target.qimen=4;
  const legacy=Field.restore(g,war,JSON.parse(JSON.stringify(field.snapshot())));
  legacy.endTurn();
  const report=legacy.endTurn();
  trace.push([g.seed,report.qimen.map(x=>x.loss),g.officers[109].exp,legacy.side('def')[0].qimen]);
  assert.equal(createHash('sha256').update(JSON.stringify(trace)).digest('hex'),'bafe4c30877d992145381d944c7264da303ad7c99ba903e0f7d79b55c227ecbc');
});

test('E11 skill ownership, cross-MOD grants, reload and H09 behavior',async t=>{
  t.after(()=>mods.dispose());
  const g=G.newGame(4,1,4);
  let api;
  await mods.install({id:'a'},{register(m){
    api=m.skills;
    m.skills.register({id:'heat',modifiers:{'officer.stat':n=>n+5}});
    m.skills.assign('guan_yu','heat');
    m.skills.assign('guan_yu','heat');
  }});
  await mods.install({id:'b'},{register(m){
    m.skills.register({id:'heat'});
    m.skills.assign('zhang_fei','a/heat');
  }});
  const id=G.entityId('officers','guan_yu');
  assert.ok(api.has(id,'heat'));
  assert.ok(api.has('zhang_fei','heat'));
  assert.equal(G.hasSkill(id,'b/heat'),false);
  assert.equal(api.of(id).filter(k=>k==='a/heat').length,1);
  assert.equal(G.officerStat(g,id,'war'),g.officers[id].war+5);
  assert.equal(G.officerStat(g,1,'war'),g.officers[1].war);
  mods.dispose();
  assert.equal(G.hasSkill(id,'a/heat'),false);
});

test('E12 individual grants do not unlock unrelated skills',async t=>{
  t.after(()=>mods.dispose());
  const {field,casters:[u]}=battlefield();
  u.id=G.entityId('officers','guan_yu');
  field.O(u.id).level=1;
  const before=field.strategies(u).map(s=>s.id);
  await mods.install({id:'teacher'},{register:m=>m.skills.assign('guan_yu','qimen')});
  assert.deepEqual(field.strategies(u).map(s=>s.id),[...before,15]);
  assert.equal(G.hasSkill(109,'qimen'),true);
  assert.equal(G.hasSkill(u.id,'qimen'),true);
  mods.dispose();
  assert.deepEqual(field.strategies(u).map(s=>s.id),before);
});

test('E13 a registered strategy uses one cost, one roll and one effect',async t=>{
  t.after(()=>mods.dispose());
  const {field,casters:[u,v],targets:[target]}=battlefield();
  field.pool.att=20; target.x=u.x+1; target.y=u.y;
  let n=0;
  await mods.install({id:'fire'},{register(m){
    m.skills.register({id:'heat'});
    m.skills.assign(G.entityKey('officers',u.id),'heat');
    m.strategies.register({id:'metadata'});
    m.strategies.register({id:'burn',skill:'heat',cost:4,chance:100,range:1,
      legal:({target})=>target.x===u.x+1,cast:({loss,target})=>loss(target,20),
      modifiers:{'war.strategyEffect':x=>{n++;return x+1;}}});
  }});
  const id='fire/burn';
  assert.equal(field.legal(v,id,target),false);
  assert.equal(field.legal(u,id,v),false);
  assert.ok(!field.strategies(u).some(x=>x.id==='fire/metadata'));
  assert.equal(field.cast(u,id,target).hits[0].soldiers,-21);
  assert.equal(n,1);
  assert.equal(field.pool.att,16);
  assert.deepEqual(mods.errors,[]);
});

test('E14 independent sources, suspension, pause and expiration',async t=>{
  t.after(()=>mods.dispose());
  const {field,war,g,casters:[a,b],targets:[x,y]}=battlefield();
  field.pool.att=80;
  await mods.install({id:'delay'},{register(m){
    m.strategies.register({id:'later',chance:100,range:100,
      cast:({sustain})=>sustain(1,{amount:2}),
      onDay:({data,experience})=>experience(data.amount)});
  }});
  for(const [u,v] of [[a,x],[b,y]]) {
    field.O(u.id).exp=0;
    field.strategyChance=()=>100;
    assert.ok(field.cast(u,15,v,true).hit);
    assert.equal(v.qimenCaster,u.id);
  }
  assert.ok(field.cast(a,'delay/later',x).hit);
  const f=Field.restore(g,war,JSON.parse(JSON.stringify(field.snapshot())));
  assert.equal(f.O(a.id).exp,0);
  f.endTurn(); f.endTurn();
  for(const [u,v,bonus] of [[a,x,2],[b,y,0]]) {
    assert.equal(f.O(u.id).exp,((f.O(v.id).soldiers&255)>>1)+bonus);
  }
  const target=f.units.find(v=>v.id===x.id);
  assert.equal(target.effects,undefined);
  f.units.find(v=>v.id===a.id).gone=true;
  assert.equal(f.qimenActive(target),false);
});

test('E15 declarative equipment bonuses and loot disappear on unload',async t=>{
  t.after(()=>mods.dispose());
  const {battleEquipment}=await import('../../mods/vanilla/rulesets/vanilla/battle/equipment.js');
  const {g}=battlefield(), o=g.officers[0];
  await mods.install({id:'sword'},{register(m){
    m.equipment.register({id:'blade',base:'qinggang_sword',bonus:{atk:4},drop:{from:'guan_yu'}});
  }});
  assert.equal(duelLoot(g,0,G.entityId('officers','guan_yu'),()=>assert.fail()),5);
  const before=battleEquipment(g,o);
  mods.dispose();
  assert.equal(battleEquipment(g,o).atk,before.atk-4);
  assert.equal(o.weapon,5);
});

test('E16 AI opts into a learned tactic with a separate fee and default visual',async t=>{
  t.after(()=>mods.dispose());
  const {strategyVisual}=await import('../../engine/core/battle/field.js');
  const {field,casters:[u]}=battlefield();
  await mods.install({id:'auto'},{register(m){
    m.strategies.register({id:'burn',ai:true,aiCost:7,cost:4,range:50,chance:100,
      cast:({loss,target})=>loss(target,10)});
  }});
  field.pool.att=10;
  const act=field.aiStrategy(u,true);
  assert.equal(act.id,'auto/burn');
  assert.equal(strategyVisual(act.id),0);
  assert.equal(field.pool.att,3);
  assert.equal(act.res.hits[0].soldiers,-10);
});

test('E17 AI candidates match E09 for 237 officers at every tier and intelligence gate',()=>{
  const {field,casters:[u],targets:[v],g}=battlefield();
  field.units=[u,v];
  u.x=10; v.x=11; u.y=v.y=10;
  field.pool.att=99;
  const trace=[];
  for (const o of g.officers) for (const int of [91,92]) for (let level=1;level<=8;level++) {
    Object.assign(o,{int,level});
    u.id=o.id;
    const tried=[];
    field.legal=(_,id)=>{tried.push(id);return false;};
    field.aiStrategy(u,true);
    trace.push(tried);
  }
  assert.equal(trace.length,237*2*8);
  assert.equal(createHash('sha256').update(JSON.stringify(trace)).digest('hex'),'c9258b27d47fe47cdb847730914bdaa19da34b665f031be797867299136d2e84');
});

test('caster and exclusive equipment messages use localized officer names',async t=>{
  const {locale,setLocale,tn}=await import('../../engine/i18n/i18n.js');
  const original=locale();
  t.after(()=>setLocale(original));
  const g=G.newGame(4,1,42);
  const guan=G.entityId('officers','guan_yu'), zhang=G.entityId('officers','zhang_fei');
  for (const lang of ['zh-Hans','en']) {
    setLocale(lang);
    assert.equal(G.equipBlock(g,guan,15),null);
    assert.equal(G.equipBlock(g,zhang,23),null);
    assert.ok(G.equipBlock(g,zhang,15).includes(G.name(guan)));
    assert.ok(G.equipBlock(g,guan,23).includes(G.name(zhang)));
  }
  const vars={what:STRATS[15].name,caster:G.name(guan)};
  assert.equal(tn('roster.qimen_idle',1,vars),vars.what+' (1 day left, Guan Yu gone)');
  assert.equal(tn('roster.qimen_idle',2,vars),vars.what+' (2 days left, Guan Yu gone)');
});
