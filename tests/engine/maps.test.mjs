import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {readMap,mapCatalog} from '../../engine/resources/maps.js';
const read = path => JSON.parse(readFileSync(new URL('../../'+path,import.meta.url)));

test('map catalog contains only geography, templates and resource references',async()=>{
  assert.ok((await mapCatalog(read)).includes('vanilla-30'));
  const {manifest,cities,sites,battles,fields}=await readMap(read);
  assert.equal(cities.length,30);
  assert.equal(sites.cities.length,30);
  for (const site of cities) {
    for (const key of ['faction','gold','rice','officers','soldiers']) assert.ok(!(key in site));
    assert.ok(battles[site.id] && fields.deploy[site.id]);
  }
  for (const path of Object.values(manifest.resources)) assert.ok(existsSync(new URL('../../'+path,import.meta.url)));
});

test('the original manifest reproduces all 30 sites, roads and battle templates',async()=>{
  const layout=await readMap(read,'vanilla-30');
  const legacy=read('tools/legacy/game-data.json');
  assert.deepEqual(layout.battles,legacy.maps);
  assert.deepEqual(layout.fields.deploy,legacy.deploy);
  assert.deepEqual(layout.fields.villages,legacy.villages);
  for(const {id,roads,facilities} of layout.cities) {
    assert.deepEqual(roads,legacy.cities[id].roads);
    assert.deepEqual(facilities,legacy.cities[id].facilities);
  }
});
