import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import {mods} from '../../engine/mod/runtime.js';
import {readContent} from '../../tools/database/read_base.mjs';
import {ageTreaties} from '../../mods/vanilla/rulesets/vanilla/relations.js';
import * as leagues from '../../mods/wojiukankan-zhanguo/gameplay/zhanguo-leagues/main.js';
import * as coalition from '../../mods/wojiukankan/gameplay/coalition/main.js';
import * as warlike from '../../mods/vanilla/gameplay/warlike-ai/main.js';

async function open(year,options=false) {
  const {data,source}=await readContent({scenario:'zhanguo-'+year});
  G.setData(data,source);
  mods.services.G=G;
  await mods.install({id:'zhanguo-leagues'},leagues);
  if (options) {
    await mods.install({id:'coalition'},coalition);
    await mods.install({id:'warlike-ai',storage:'record'},warlike);
  }
  const g=G.newGame(0,2,23);
  mods.start(g,false);
  return g;
}
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});
const house=k=>G.entityId('factions','zg_'+k);
const policy=(g,faction,prior={sourceExtra:3,giveDrop:0,keepDrop:0})=>mods.rule('ai.policy',g,prior,{faction});
function advance(g) {
  if(++g.month===12) {g.month=0;g.year++;}
  ageTreaties(g);
}

for(const [year,keys,enemy] of [[318,['wei','han','zhao','yan','chu'],'qin'],[284,['yan','qin','zhao','wei','han'],'qi']]) {
  test(year+' BCE: all ten treaties are bilateral, expire once and never pay supplies',async()=>{
    const g=await open(year), group=keys.map(house);
    const before=structuredClone(g.cities);
    const check=n=>{
      for (const a of G.playableFactions(g)) for (const b of G.playableFactions(g))
        assert.equal(G.relationship(g,a.id,b.id),a.id!==b.id && group.includes(a.id) && group.includes(b.id) ? n : 0);
    };
    check(24);
    const f=group[0], {source,target}=policy(g,f).pickTarget(g,f);
    assert.ok(G.roads(source).includes(target));
    assert.equal(g.cities[target].faction,house(enemy));
    for(let i=0;i<23;i++) advance(g);
    check(1);
    const loaded=G.upgrade(JSON.parse(JSON.stringify(g)));
    assert.equal(G.relationship(loaded,group[0],group[1]),1);
    advance(g);
    await mods.sequence('month.start',g,{year:g.year,month:g.month+1});
    check(0);
    assert.deepEqual(g.cities,before);
  });
}

test('the 24-city threshold, 36 months and monthly supplies belong only to Coalition',async()=>{
  const g=await open(260,true);
  g.warlike=true;
  const policyAI=policy(g,1);
  assert.ok(policyAI.strengthCheck);
  assert.equal(policyAI.sourceExtra,2);
  const step=()=>mods.sequence('month.start',g,{year:g.year,month:g.month+1});
  const change=key=>{g.cities[G.entityId('cities',key)].faction=0;};
  change('fenyin');change('pingyang');
  await step();
  assert.equal(g.mods.coalition.data.league,undefined);
  change('yiyang');
  assert.equal(G.citiesOf(g,0).length,24);
  const front=g.cities[G.entityId('cities','changping')];
  const initial=front.reserve;
  advance(g);
  await step();
  const league=g.mods.coalition.data.league;
  assert.equal(league.target,0);
  assert.ok(league.members.includes(front.faction));
  assert.equal(league.end-g.year*12-g.month,36);
  assert.equal(front.reserve,initial+3200);
  await step();
  assert.equal(front.reserve,initial+3200);
  advance(g);
  await step();
  assert.equal(front.reserve,initial+3400);
});

test('all-era campaign retains normal AI even with the whole bundle enabled',async()=>{
  const g=await open('heroes');
  const initial={sourceExtra:3,giveDrop:0,keepDrop:0};
  assert.equal(policy(g,0,initial),initial);
});

for(const [year,from,to] of [[260,'yewang','changping'],[230,'yangdi','xinzheng']]) {
  test(year+' BCE: Qin has enough officers to attack its historical objective and honors new treaties',async()=>{
    const g=await open(year),qin=house('qin');
    const ai=policy(g,qin);
    const source=G.entityId('cities',from),target=G.entityId('cities',to);
    assert.deepEqual(ai.pickTarget(g,qin),{source,target});
    assert.ok(g.cities[source].officers.length>=g.cities[target].officers.length+ai.sourceExtra);
    const other=g.cities[target].faction;
    g.factions[qin].alliance[other]=g.factions[other].alliance[qin]=12;
    assert.notEqual(ai.pickTarget(g,qin)?.target,target);
  });
}
