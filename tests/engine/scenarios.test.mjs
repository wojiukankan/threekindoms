import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scenarioCatalog,readScenario} from '../../engine/core/entity/scenario.js';
import * as G from '../../engine/core/game/game.js';

const read=path=>JSON.parse(readFileSync(new URL('../../'+path,import.meta.url)));
test('default catalog leaves test openings opt-in',async()=>{
  const [original,...rest]=await scenarioCatalog(read);
  assert.deepEqual(rest,[]);
  assert.equal(original.ruleset,'vanilla');
  assert.equal(original.map,'vanilla-30');
  const all=await scenarioCatalog(read,{samples:true});
  assert.deepEqual(all.map(row=>row.cityCount),[30,10,32]);
  for(const row of all) {
    assert.ok(row.name.en && row.description['zh-Hans']);
    assert.equal((await readScenario(read,row.id)).data.cities.length,row.cityCount);
  }
});

test('symbolic references follow the map, extra people borrow art and absent people leave queues',async()=>{
  for(const [id,expected] of [['sample-10',0],['vanilla-189',2]]) {
    const {data}=await readScenario(path=>{
      const d=read(path);
      if(path.endsWith('/scenario.json')) d.addOfficers=[{key:'guest',like:'guan_yu',war:70}];
      if(path.endsWith('/officers.json')) {
        d.find(o=>o.id===38).city='bing_zhou';
        d.splice(d.findIndex(o=>o.id===1),1);
        d.push({key:'guest',appear:'search_city',city:'bing_zhou',year:190});
      }
      if(path.endsWith('/events.json')) d.search_table.bing_zhou=[1,'guest'];
      return d;
    },id);
    G.setData(data);
    const g=G.newGame(4,1,42);
    assert.equal(g.officers[38].loc,expected);
    assert.equal(g.officers[1].status,G.DEAD);
    assert.equal(G.artOf(237),38);
    assert.deepEqual(G.searchQueue(expected),[237]);
    assert.equal(g.officers[237].war,70);
  }
});
