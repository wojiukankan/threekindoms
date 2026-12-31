import test from 'node:test';
import assert from 'node:assert/strict';
import {readCatalog} from '../../engine/mod/catalog.js';

test('content paths use the owning bundle, regardless of IDs shared across kinds',async()=>{
  const files={
    'mods/index.json':['source','extra'],
    'mods/source/bundle.json':{id:'release',version:'1',maps:['x'],scenarios:['x'],gameplay:['x']},
    'mods/extra/bundle.json':{id:'extra',version:'1',packs:['x']},
  };
  const catalog=await readCatalog(k=>files[k]);
  const read=catalog.reader(path=>path);
  assert.deepEqual(read('maps/index.json'),['x']);
  assert.deepEqual(read('mods/plugins.json'),['source/gameplay/x']);
  assert.equal(read('maps/x/sites.json'),'mods/source/maps/x/sites.json');
  assert.equal(read('scenarios/x/locales/en.json'),'mods/source/scenarios/x/locales/en.json');
  assert.equal(read('mods/x/pack.json'),'mods/extra/packs/x/pack.json');
  assert.equal(read('database/maps/skirmishes.json'),'database/maps/skirmishes.json');
  assert.equal(read('assets/maps/board.json'),'assets/maps/board.json');
});

import {contentReader,packReader} from '../../engine/mod/library.js';
test('ZIPs read their own data and borrow templates from the indexed map',async()=>{
  const cat=await readCatalog(path=>path==='mods/index.json'?['base']:{id:'base',version:1,maps:['world']});
  const installed=[{id:'world',kind:'map',json:path=>path},{id:'city',pack:true,json:path=>path}];
  const read=contentReader(installed,cat.reader(path=>'disk/'+path));
  assert.equal(await read('maps/world/cities.json'),'cities.json');
  assert.equal(await contentReader([],cat.reader(path=>path))('maps/world/battles.json'),'mods/base/maps/world/battles.json');
  assert.equal(await packReader(installed,cat)('city')('mods/city/roads.json'),'roads.json');
});
