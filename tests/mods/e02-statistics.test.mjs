import test from 'node:test';
import assert from 'node:assert/strict';
import { readOpening } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { mods } from '../../engine/mod/runtime.js';
import { Field } from '../../engine/core/battle/field.js';
import { setupWar,autoBattle } from '../../engine/core/battle/warcore.js';
G.setData((await readOpening()).data);

async function start(t) {
  t.after(()=>mods.dispose());
  const g=G.newGame(4,1,371);
  const stats=owner=>mods.context(mods.plugins.get(owner),mods.current).stats;
  for (const id of ['x','y']) await mods.install({id,version:'1'},{register(m){
    m.stats.track();
    m.stats.register('local');
    m.modify('war.strategyChance',()=>100);
    m.providers.register('office.corpsLeaders',()=>[0]);
  }});
  mods.start(g,false);
  return {g,stats};
}

test('no counters without consumers, one shared tally with two readers, independent custom key and reload',async t=>{
  const empty=G.newGame(4,1,42);
  mods.start(empty,false);
  mods.emit('mission.success',empty,{executor:0,action:'hire'});
  assert.equal(empty.officerStats,undefined);
  const {g,stats}=await start(t);
  mods.emit('mission.success',g,{executor:0,action:'hire'});
  const x=stats('x');
  assert.equal(x.get(0,'mission.hire'),1);
  x.add(0,'local',2);
  assert.equal(stats('y').get(0,'local'),0);
  assert.equal(stats('y').get(0,'x/local'),2);
  await mods.sequence('month.start',g,{month:1});
  assert.equal(x.get(0,'office.corps'),1);
  const copy=JSON.parse(JSON.stringify(g));
  mods.start(copy,true);
  assert.equal(stats('x').get(0,'local'),2);
  assert.equal(stats('x').get(0,'office.corps'),1);
  assert.deepEqual(mods.errors,[]);
});

function war(g) {
  const [a,b]=g.cities.filter(c=>c.officers.length);
  return setupWar(g,{from:a.id,to:b.id,ids:[a.officers[0]],commander:a.officers[0],gold:10,rice:400});
}
test('real skirmish records once at settlement, credits the two officers and actual strategy loss',async t=>{
  const {g,stats}=await start(t);
  const field=new Field(g,war(g),'att'), a=field.side('att')[0], d=field.side('def')[0];
  const s=stats('x');
  g.officers[d.id].soldiers=12;
  field.pool.att=100;
  const cast=field.cast(a,0,d,true);
  assert.ok(cast.hit);
  assert.equal(s.get(a.id,'strategy.uses'),1);
  assert.equal(s.get(a.id,'strategy.damage'),12-g.officers[d.id].soldiers);
  g.officers[d.id].soldiers=100;
  const res=field.attack(a,d);
  res.battle.deploy();
  res.battle.units.find(u=>u.side==='d'&&u.kind!=='gen').hp-=23;
  res.battle.over={why:'retreat',side:'d'};
  res.battle.result();
  assert.equal(s.get(a.id,'battle.battles'),0);
  res.settle(); res.settle();
  assert.equal(s.get(a.id,'battle.wins'),1);
  assert.equal(s.get(a.id,'battle.kills'),23);
  assert.equal(s.get(d.id,'battle.losses'),23);
  assert.deepEqual(mods.errors,[]);
});

test('war results and duel streaks stay independent, no invented kills in auto resolve',async t=>{
  const {g,stats}=await start(t), s=stats('x');
  const battle={side:{a:{id:0},d:{id:1}}};
  for(const winner of [0,0,1]) mods.emit('duel.end',g,{battle,result:{winner}});
  assert.deepEqual([s.get(0,'duel.wins'),s.get(0,'duel.streak'),s.get(1,'duel.streak')],[2,0,1]);
  const w=war(g),id=w.att.ids[0];
  const result=autoBattle(g,w);
  assert.equal(s.get(id,'war.battles'),1);
  assert.equal(s.get(id,result.attWins?'war.victories':'war.defeats'),1);
  assert.equal(s.get(id,'battle.kills'),0);
  assert.deepEqual(mods.errors,[]);
});

test('actual stats changes award one title, apply its linked trait and survive reload',async t=>{
  t.after(()=>mods.dispose());
  const events=[];
  await mods.install({id:'test',version:'1'}, {register(m){
    m.stats.register('score');
    m.traits.register({id:'tag',personal:true,modifiers:{'officer.stat':(n,c)=>c.key==='war'?n+1:n}});
    m.titles.register({id:'rank',traits:['tag'],condition:({stats,officerId})=>stats.get(officerId,'score')>=2});
    m.on('officer.titleChanged',e=>events.push(e.action));
  }});
  const g=G.newGame(4,1,7);
  mods.start(g,false);
  const {stats}=mods.context(mods.plugins.get('test'),g);
  stats.add(0,'score'); stats.add(0,'score'); stats.add(0,'score');
  assert.deepEqual(events,['grant']);
  assert.equal(G.officerStat(g,0,'war'),g.officers[0].war+1);
  const copy=JSON.parse(JSON.stringify(g));
  mods.start(copy,true);
  const {titles}=mods.context(mods.plugins.get('test'),copy);
  assert.ok(titles.has(0,'rank'));
  assert.equal(G.officerStat(copy,0,'war'),g.officers[0].war+1);
  titles.revoke(0,'rank');
  assert.equal(G.officerStat(copy,0,'war'),g.officers[0].war);
  assert.deepEqual(mods.errors,[]);
});
