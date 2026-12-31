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
