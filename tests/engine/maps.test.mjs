import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {readMap,mapCatalog} from '../../engine/resources/maps.js';
import {read} from '../../tools/database/read_base.mjs';
import {assemble} from '../../engine/core/entity/assembly.js';
import {cityScale,fromX,fromZ,mapView,territoryMask,toX,toZ} from '../../engine/renderer/strategy/map-layout.js';

test('independent camera, city sizes and territory boundaries are optional per map',async()=>{
  assert.equal(mapView({}),null);
  assert.equal(territoryMask({}),null);
  assert.equal(cityScale({},{}),1);
  const viewport={west:100,east:120,south:28,north:40};
  const {data}=await assemble(path=>{
    const file=read(path);
    if (path==='maps/sample-10/map.json') Object.assign(file,{viewport,cityScale:0.5});
    if (path==='maps/sample-10/sites.json') Object.assign(file.cities[1],{scale:1.2,style:'japan'});
    return file;
  },{scenario:'sample-10'});
  const {x0,x1,z0,z1}=mapView(data);
  assert.deepEqual([fromX(x0),fromX(x1),fromZ(z0),fromZ(z1)],[100,120,40,28]);
  assert.equal(cityScale(data,data.cities[0]),0.5);
  assert.equal(cityScale(data,data.cities[1]),0.6);
  assert.equal(data.cities[1].style,'japan');
  const inside=territoryMask(data);
  assert.ok(inside(x0,z1) && !inside(x1+1,z1));
  data.geography.territory='all';
  assert.equal(territoryMask(data),null);
  const polygon=[[100,30],[120,30],[120,40],[110,35],[100,40]];
  for (const points of [polygon,polygon.slice().reverse()]) {
    data.geography.territory=points;
    const inLand=territoryMask(data);
    assert.ok(inLand(toX(110),toZ(35)));
    assert.ok(inLand(toX(110),toZ(33)));
    assert.ok(!inLand(toX(110),toZ(39)));
    assert.ok(!inLand(toX(99),toZ(39)));
  }
});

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
  const {drought_cities,flood_cities}=G.data().rules;
  assert.deepEqual([...drought_cities,...flood_cities].sort((a,b)=>a-b),g.cities.map(c=>c.id));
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

import {Field} from '../../engine/core/battle/field.js';
import {setupWar,autoBattle} from '../../engine/core/battle/warcore.js';

test('borrowed terrain has local entry, retreat and restored battle positions',async()=>{
  const g=await opening(), from=6, to=7, ids=g.cities[from].officers.slice(0,2);
  const war=setupWar(g,{from,to,ids,commander:ids[0],gold:10,rice:300});
  const f=new Field(g,war,'att');
  assert.equal(G.fieldArtOf(to),26);
  assert.deepEqual(f.map,read('maps/vanilla-30/battles.json')[26]);
  assert.deepEqual(f.dep,read('maps/vanilla-30/fields.json').deploy[26][25]);
  assert.deepEqual(G.data().cities[to].retreat,[4,6]);
  assert.ok(f.retreatTargets(f.side('att')[0]).includes(from));
  const resumed=Field.restore(g,war,JSON.parse(JSON.stringify(f.snapshot())));
  assert.deepEqual(resumed.dep,f.dep);
  assert.deepEqual(resumed.units,f.units);
  const result=autoBattle(g,war);
  assert.equal(g.cities[to].faction,result.attWins?war.attacker:war.defender);
});

test('exported 32-city geography matches the old pack without applying it twice',async()=>{
  const legacy=await readContent({pack:'sample-cities'});
  const converted=await readContent({scenario:'sample-32',pack:'sample-cities'});
  assert.deepEqual(converted.errors,[]);
  assert.equal(converted.source.pack,null);
  assert.equal(converted.data.cities.length,32);
  const graph=d=>d.cities.map(({key,roads,lon,lat,seat,facilities})=>({key,roads,lon,lat,seat,facilities}));
  assert.deepEqual(graph(converted.data),graph(legacy.data));
  assert.deepEqual(converted.data.maps,legacy.data.maps);
  assert.deepEqual(converted.data.villages,legacy.data.villages);
  for(const c of legacy.data.cities) for(const n of c.roads)
    assert.deepEqual(converted.data.deploy[c.id][n],legacy.data.deploy[c.id][n]??Object.values(legacy.data.deploy[c.id])[0]);
  await opening('sample-32');
  assert.equal(G.cityName(30),'会稽');
});

import {inspect,createMap,bundleMap} from '../../tools/maps/map.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

test('author diagnostics name broken routes, duplicate keys, invalid sites and battles',async()=>{
  const d=await readMap(read,'sample-10');
  assert.deepEqual(inspect(d,()=>true),[]);
  d.cities[1].key=d.cities[0].key;
  d.roads.bing_zhou=['missing'];
  d.sites.cities[4].lon=-180;
  d.bindings.cheng_du.terrain=888;
  d.roads.liang_zhou=[];
  const log=inspect(d,()=>false).join('\n');
  for(const reason of ['duplicate key','coordinates','battle 888','road bing_zhou','disconnected','missing assets'])
    assert.ok(log.includes(reason),reason);
});

test('map checks catch missing rows before a scenario dereferences them',async()=>{
  const d=await readMap(read,'sample-10');
  delete d.bindings.bing_zhou;
  delete d.roads.cheng_du;
  d.manifest.viewport={west:118,east:112,north:40,south:20};
  d.manifest.territory=[[106,30],[112,35]];
  d.sites.cities[1].scale=0;
  const errors=inspect(d);
  for (const issue of ['bing_zhou missing battle binding','cheng_du missing roads',
    'map.json viewport','map.json territory','ji_zhou scale']) assert.ok(errors.includes(issue),issue);
});

test('fork and package only map files, outside the working tree',async t=>{
  const out=mkdtempSync(join(tmpdir(),'map-'));
  t.after(()=>rmSync(out,{recursive:true,force:true}));
  const dir=createMap('trial','sample-10',out);
  const m=JSON.parse(readFileSync(join(dir,'map.json')));
  assert.equal(m.files.cities,'maps/trial/cities.json');
  const archive=join(out,'map.zip');
  bundleMap('sample-10',archive);
  const names=execFileSync('unzip',['-Z1',archive],{encoding:'utf8'}).trim().split('\n');
  assert.ok(names.includes('maps/sample-10/map.json'));
  const manifest=JSON.parse(execFileSync('unzip',['-p',archive,'bundle.json']));
  assert.equal(manifest.i18n['zh-Hant'],'locales/zh-Hant.json');
  assert.deepEqual(names.filter(n=>!n.startsWith('maps/sample-10/')).sort(),['bundle.json','locales/zh-Hant.json']);
});

test('both independent scenarios can run the AI through a full year',async()=>{
  const {aiTurn}=await import('../../engine/core/turn/ai.js');
  for (const scenario of ['sample-10','sample-32']) {
    await opening(scenario);
    const g=G.newGame(-1,1,99);
    const io={
      event:async()=>{},afterWar:async()=>G.checkFactions(g,io),
      aiTurn:async f=>{
        await aiTurn(g,f,io);
        if (g.year>=190) g.over={type:'test'};
      },
    };
    await G.run(g,io);
    assert.equal(g.year,190);
    for (const c of g.cities) for (const n of G.roads(c.id)) assert.ok(g.cities[n]);
  }
});
