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

import * as G from '../../engine/core/game/game.js';
import {readContent} from '../../tools/database/read_base.mjs';

async function opening(scenario='sample-10') {
  const {data,source}=await readContent({scenario});
  G.setData(data,source);
  return G.newGame(4,1,42);
}

test('ten city map uses local IDs for routing, transport and movement',async()=>{
  const g=await opening();
  assert.equal(g.cities.length,10);
  assert.equal(g.factions[4].city,0);
  assert.deepEqual(G.roads(0),[1,4]);
  assert.equal(G.routeStep(0,7),4);
  assert.equal(G.routeStep(0,7,id=>id!==4),undefined);
  for(const c of g.cities) for(const id of c.officers) assert.equal(g.officers[id].loc,c.id);
  g.cities[4].faction=4;
  const id=g.cities[0].officers[1];
  assert.ok(G.transport(g,0,4,10,10,0).ok);
  assert.ok(G.moveOfficers(g,0,4,[id]).ok);
  assert.equal(G.officerCity(g,id).id,4);
  assert.notEqual(G.storageKeys(g).root,'haou-hd2d-save');
});
