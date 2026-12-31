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
