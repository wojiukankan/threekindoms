import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import { mods } from '../../engine/mod/runtime.js';
import { readContent } from '../../tools/database/read_base.mjs';
import { assemble } from '../../engine/core/entity/assembly.js';
import { readFileSync } from 'node:fs';

test('a second scenario uses the same entity keys after input shuffling',async()=>{
  const result=await assemble(path=>{
    const row=JSON.parse(readFileSync(path.replace('demo-184','vanilla-189')));
    if(path.endsWith('/scenario.json')) {
      row.start.year=184;
      row.factions.reverse();
      row.version='1.0.0';
      row.balance={talentFloor:3};
      row.map={id:'same-map',version:'1.0'};
    }
    if(path==='database/equipment/index.json') row.reverse();
    return row;
  },{scenario:'demo-184'});
  G.setData(result.data,result.source);
  const g=G.newGame(4,1,23);
  assert.equal(g.year,184);
  assert.equal(g.balance.talentFloor,3);
  assert.equal(g.content.map.id,'same-map');
  assert.equal(g.content.mapping.equipment.short_sword,0);
  assert.equal(g.factions[4].ruler,222);
  assert.equal(G.entityId('factions','liu_bei'),4);
});

test('assembly, lookup, opening and recovery do not duplicate H hooks',async()=>{
  const calls=[];
  await mods.install({id:'integration',version:'1'},{register(m){
    m.on('officer.created',({officerId})=>calls.push(officerId));
    m.modify('faction.bookCount',n=>{calls.push('books');return n;});
    m.on('city.turnStart',({cityId})=>calls.push('city'+cityId));
  }});
  const {data,source}=await readContent({pack:'sample-cities'});
  G.setData(data,source);
  assert.deepEqual(calls,[]);
  const g=G.newGame(4,1,23);
  mods.start(g,false);
  assert.deepEqual(calls,g.officers.map(o=>o.id));
  calls.length=0;
  g.order=data.rules.turn_orders.findIndex(row=>row[0]===4);
  await G.run(g,{event:async()=>{},playerTurn:async()=>{g.over={type:'done'};}});
  assert.deepEqual(calls,['books',...g.cities.map(c=>'city'+c.id)]);
  calls.length=0;
  mods.start(G.loadSnapshot(structuredClone(g)),true);
  assert.deepEqual(calls,[]);
  assert.deepEqual(mods.errors,[]);
  mods.dispose();
});

test('format 2 pack can establish a ninth new house in an early opening',async()=>{
  const {mergePack}=await import('../../engine/core/entity/pack.js');
  const {houseColor}=await import('../../engine/core/entity/identity.js');
  const {data}=await readContent();
  data.start={year:184,month:0};
  const labels={'pack.name':'测试'};
  const pack={meta:{id:'new-houses',game:2,version:'1.0.0',author:'test'},
    locales:{'zh-Hans':labels},cities:{edit:[]},officers:{add:[]},factions:[]};
  const vacant=data.cities.filter(c=>c.faction===G.NONE).slice(0,9);
  for(const [i,city] of vacant.entries()) {
    const key='house'+i,ruler='lord'+i;
    labels['faction.'+key]='势力'+i;
    labels['officer.'+ruler]='将'+i;
    pack.factions.push({key,ruler,like:'sun_ce',colors:{flag:houseColor(8+i),land:houseColor(8+i)}});
    pack.cities.edit.push({city:city.key,faction:key});
    pack.officers.add.push({key:ruler,like:'sun_ce',city:city.key,year:184});
  }
  const result=mergePack(data,pack);
  assert.deepEqual(result.errors,[]);
  G.setData(result.data);
  const g=G.newGame(16,1,19);
  assert.equal(g.factions[16].city,vacant[8].id);
  assert.equal(G.entityId('factions','house8'),16);
  assert.equal(g.cities[vacant[8].id].faction,16);
  assert.equal(G.playableFactions(g).length,16);
});
