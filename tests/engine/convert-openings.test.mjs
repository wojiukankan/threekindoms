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
