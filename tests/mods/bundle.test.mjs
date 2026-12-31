import test from 'node:test';
import assert from 'node:assert/strict';
import { unpack } from '../../engine/mod/archive.js';
import { buildBundle } from '../../tools/mods/bundle.mjs';
import { readFileSync } from 'node:fs';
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
test('a bundle and its components read their own README even in a wrapper directory', async()=>{
  const source={...files, 'ReadMe.md':Buffer.from('整包说明'),
    'mods/demo/readme.md':Buffer.from('玩法说明'), 'scenarios/demo/README.md':Buffer.from('剧本说明')};
  const bundle=unpack(zipOf(Object.fromEntries(Object.entries(source).map(([k,v])=>['release/'+k,v]))));
  assert.equal(await bundle.readme(),'整包说明');
  assert.deepEqual(await Promise.all(bundle.items.map(p=>p.readme?.())),['剧本说明',undefined,'玩法说明']);
  const single=unpack(zipOf({...files,'bundle.json':json({...row,mods:['demo']}),'mods/demo/README.md':Buffer.from('单项说明')}));
  assert.equal(await single.readme(),'单项说明');
});
test('publishing a collection includes its guide alongside the gameplay notes',async()=>{
  const root='mods/wojiukankan';
  const bundle=unpack(buildBundle(JSON.parse(readFileSync(root+'/bundle.json')),root));
  assert.equal(await bundle.readme(),readFileSync(root+'/README.md','utf8'));
  assert.equal(await bundle.items.find(p=>p.id==='coalition').readme(),readFileSync(root+'/gameplay/coalition/readme.md','utf8'));
});
test('only bundles import and a missing component never returns a partial bundle',()=>{
  assert.throws(()=>unpack(zipOf({'mod.json':json(row),'main.js':files['mods/demo/main.js']})));
  assert.throws(()=>unpack(zipOf({...files,'bundle.json':json({...row,mods:['demo','absent']})})));
  assert.throws(()=>unpack(zipOf({...files,'maps/demo/map.json':json({...row,id:'wrong'})})));
});

import {activeComponents} from '../../engine/mod/library.js';
test('shared components resolve by version and survive replacement or removal',()=>{
  const a={id:'a',items:[{...row,kind:'mod',version:'1.9'},{...row,kind:'map'}]};
  const b={id:'b',items:[{...row,kind:'mod',version:'1.10'}]};
  for (const pair of [[a,b],[b,a]]) assert.deepEqual(activeComponents(pair),[b.items[0],a.items[1]]);
  assert.deepEqual(activeComponents([a]),a.items);
  const updated={...a,items:[{...b.items[0]}]};
  assert.equal(activeComponents([b,updated])[0],updated.items[0]);
  assert.deepEqual(activeComponents([b]),b.items);
});

import {components} from '../../engine/mod/bundle.js';
test('gameplay and B-series mods share the same runtime identity',()=>{
  const archive=zipOf({...files,'bundle.json':json({...row,gameplay:['demo'],mods:['demo']}),
    'gameplay/demo/mod.json':json(row),'gameplay/demo/main.js':files['mods/demo/main.js']});
  assert.deepEqual(unpack(archive).items.map(p=>p.kind),['mod']);
  assert.deepEqual(components({...row,rulesets:['vanilla']}),
    [{kind:'ruleset',id:'vanilla',root:'rulesets/vanilla/mod.json'}]);
});
