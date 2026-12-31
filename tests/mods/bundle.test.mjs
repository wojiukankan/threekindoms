import test from 'node:test';
import assert from 'node:assert/strict';
import { unpack } from '../../engine/mod/archive.js';
import { zipOf } from '../shared/zip.mjs';

const json = row => Buffer.from(JSON.stringify(row));
const row = {id:'demo',version:'1.0.0'};
const files = {
  'bundle.json':json({...row,mods:['demo'],maps:['demo'],scenarios:['demo']}),
  'mods/demo/mod.json':json(row),
  'mods/demo/main.js':Buffer.from('export function register(){}'),
  'maps/demo/map.json':json(row),
  'scenarios/demo/scenario.json':json({...row,map:'demo'}),
};
test('one bundle, independent component roots, optional wrapper',()=>{
  for (const dir of ['','release/']) {
    const {items}=unpack(zipOf(Object.fromEntries(Object.entries(files).map(([k,v])=>[dir+k,v]))));
    assert.deepEqual(items.map(p=>p.kind),['scenario','map','mod']);
    assert.equal(items[2].json('../map.json'),undefined);
    assert.deepEqual(items[1].json('map.json'),row);
  }
});
test('only bundles import and a missing component never returns a partial bundle',()=>{
  assert.throws(()=>unpack(zipOf({'mod.json':json(row),'main.js':files['mods/demo/main.js']})));
  assert.throws(()=>unpack(zipOf({...files,'bundle.json':json({...row,mods:['demo','absent']})})));
  assert.throws(()=>unpack(zipOf({...files,'maps/demo/map.json':json({...row,id:'wrong'})})));
});
