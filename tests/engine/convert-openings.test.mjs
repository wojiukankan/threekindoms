import test from 'node:test';
import assert from 'node:assert/strict';
import {selectOpening,convertOpening} from '../../tools/scenarios/convert_openings.mjs';

test('opening conversion preserves disputed sites and lists unmapped IDs without guessing',()=>{
  const input=selectOpening({id:1,factionSetups:[{id:2,rulerId:99,capitalCityId:8}],
    startState:{year:190,month:1,cityOwnership:{1:2,2:3},officerPositions:[{officerId:99,factionId:2,cityId:4}]}});
  const maps={cities:{1:{key:'city'},2:{key:'city'}},officers:{}};
  const a=convertOpening(input,maps);
  assert.equal(a.start.month,0);
  assert.deepEqual(a.claims.city,[2,3]);
  assert.deepEqual(a.missing,{officers:[99],cities:[4,8]});
  assert.deepEqual(a,convertOpening(input,maps));
});

import {read,sourceDir} from '../../tools/scenarios/convert_openings.mjs';
import {join} from 'node:path';
test('both source excerpts resolve into local geography, officers or documented guests',()=>{
  const map=read(join(sourceDir,'mapping.json')), guests=read(join(sourceDir,'guests.json'));
  const people=new Set(read('database/officers/index.json').map(o=>o.key));
  const cities=new Set(read('mods/vanilla/maps/vanilla-30/cities.json').map(c=>c.key));
  assert.equal(people.size,237);
  assert.equal(people.has('zhang_bao'),true);
  for(const {key,like} of Object.values(map.officers)) {
    if(like) assert.ok(guests[key] && people.has(like) && !people.has(key));
    else assert.ok(people.has(key));
  }
  for(const row of read(join(sourceDir,'selected.json'))) {
    const out=convertOpening(row,map);
    assert.deepEqual(out.missing,{officers:[],cities:[]});
    assert.equal(out.houses.length,4);
    for(const site of [...Object.keys(out.claims),...out.houses.map(h=>h.capital),...out.positions.map(p=>p.city)])
      assert.ok(cities.has(site),site);
  }
});

import {readContent} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {mods} from '../../engine/mod/runtime.js';
import '../../tools/mods/load_official.mjs';
import {checkScenario} from '../../tools/scenarios/check_scenario.mjs';

test('heroes share one era without changing vanilla longevity, options or roster',async()=>{
  const scenario='heroes-gathering';
  assert.deepEqual(await checkScenario(scenario),[]);
  const {data,source}=await readContent({scenario});
  G.setData(data,source);
  const game=G.newGame(1,1,42);
  mods.start(game,false);
  assert.equal(game.balance.aging,false);
  assert.equal(data.officers.length,241);
  assert.equal(game.content.scenario,scenario);
  assert.deepEqual(data.factions.map(f=>data.officers[f.ruler].key),['cao_cao','liu_bei','sun_quan','lv_bu']);
  assert.equal(G.cityName(game.factions[1].city),'成都');
  assert.equal(mods.plugins.size,7);
  assert.deepEqual(mods.errors,[]);
  const original=await readContent();
  G.setData(original.data,original.source);
  const old=G.newGame(4,1,42);
  assert.equal(G.data().officers.length,237);
  assert.equal(old.balance?.aging??true,true);
  assert.equal(old.content,undefined);
});

test('190 camps can supply the Luoyang front and the three allies have their own succession',async()=>{
  const scenario='coalition-190';
  assert.deepEqual(await checkScenario(scenario),[]);
  const {data,source}=await readContent({scenario});
  G.setData(data,source);
  const g=G.newGame(2,1,42);
  assert.equal(data.officers.length,239);
  assert.deepEqual([g.year,g.month,g.balance.aging],[190,0,true]);
  assert.deepEqual(g.factions.map(f=>data.cities[f.city].key),['yan_zhou','ji_zhou','xin_ye','luo_yang']);
  for(const ally of g.factions.slice(0,3)) {
    assert.ok(G.roads(ally.city).includes(g.factions[3].city));
    assert.deepEqual(ally.alliance,g.factions.map(f=>f.id===3||f.id===ally.id?0:12));
  }
  assert.equal(data.officers[data.succession[2][0]].key,'sun_ce');
  assert.equal(G.name(g.factions[2].ruler),'孙坚');
  assert.ok(!data.officers.some(o=>o.key==='gongsun_zan'));
  for(const q of Object.values(data.search_table)) {
    const years=q.map(n=>data.officers[n].year);
    assert.deepEqual(years,[...years].sort((a,b)=>a-b));
  }
});
