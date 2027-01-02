import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assemble} from '../../engine/core/entity/assembly.js';
import {battleSite, exits} from '../../engine/core/entity/battles.js';
import {unpack} from '../../engine/mod/archive.js';
import {contentReader} from '../../engine/mod/library.js';
import {readMap} from '../../engine/resources/maps.js';
import {read, root} from '../../tools/database/read_base.mjs';
import {compileMap, writeMap} from '../../tools/maps/compile.mjs';
import {inspect} from '../../tools/maps/map.mjs';
import {buildBundle} from '../../tools/mods/bundle.mjs';

async function fixture() {
  const {cities,sites,roads,bindings}=await readMap(read,'sample-10');
  const rows=sites.cities.map(({id,key,tier,lon,lat})=>({
    key,tier,lon,lat,like:cities[id].boardId,name:key,roads:roads[key],
  }));
  Object.assign(rows[0],{name:'并州',style:'japan',scale:0.9});
  rows[1].name={'zh-Hans':'冀州',en:'Ji'};
  rows[1].roads=['yan_zhou','luo_yang']; // An implied reverse edge comes after the authored choices.
  rows[7].binding=bindings.cheng_du;
  return {id:'map-trial',version:'1.0.0',cities:rows,cityScale:0.8,viewport:{west:102,east:118,south:29,north:39}};
}

test('compact source compiles deterministically into an independent map with all battle bindings',async()=>{
  const spec=await fixture(), copy=structuredClone(spec);
  const layout=compileMap(spec);
  assert.deepEqual(spec,copy);
  assert.deepEqual(compileMap(spec),layout);
  assert.deepEqual(inspect(layout),[]);
  assert.ok(layout.manifest.resources.terrain);
  assert.equal(layout.manifest.cityScale,0.8);
  assert.deepEqual(layout.manifest.viewport,spec.viewport);
  assert.deepEqual(layout.cities.map(c=>c.id),spec.cities.map((_,i)=>i));
  assert.deepEqual(layout.cities[0].facilities,read('maps/vanilla-30/cities.json')[2].facilities);
  assert.deepEqual(layout.roads.ji_zhou,['yan_zhou','luo_yang','bing_zhou']);
  for (const c of spec.cities) assert.equal(layout.bindings[c.key].terrain,c.like);
  assert.equal(layout.locales['zh-Hans']['city.bing_zhou'],'并州');
  assert.equal(layout.locales.en['city.ji_zhou'],'Ji');
});

test('CLI and repeated writes preserve the project and the game can assemble the packaged map',async t=>{
  const project=mkdtempSync(join(tmpdir(),'map-compile-'));
  t.after(()=>rmSync(project,{recursive:true,force:true}));
  const spec=await fixture(), src=join(project,'source.json'), manifest=join(project,'bundle.json');
  const owner={id:'owner',name:'Test',author:'Fixture',version:'2.0.0'};
  writeFileSync(manifest,JSON.stringify(owner));
  writeFileSync(src,JSON.stringify(spec));
  const report=join(project,'placement.json');
  execFileSync(process.execPath,[join(root,'tools/maps/compile.mjs'),src,project,report]);
  const checked=JSON.parse(readFileSync(report));
  assert.deepEqual(checked.errors,[]);
  assert.deepEqual(checked.placement,compileMap(spec).report.placement);
  const meta=()=>JSON.parse(readFileSync(manifest,'utf8'));
  assert.deepEqual(meta().maps,[spec.id]);
  spec.cities[0].name='并州新名';
  writeMap(compileMap(spec),project);
  assert.deepEqual(meta().maps,[spec.id]);
  for (const [k,v] of Object.entries(owner)) assert.equal(meta()[k],v);

  const bundle=unpack(buildBundle(meta(),project));
  const reader=contentReader(bundle.items,path=>{
    const file=read(path);
    if (path==='scenarios/sample-10/scenario.json') file.map=spec.id;
    return file;
  });
  assert.deepEqual(inspect(await readMap(reader,spec.id)),[]);
  const {data}=await assemble(reader,{scenario:'sample-10'});
  assert.equal(data.geography.id,spec.id);
  assert.equal(data.strings['zh-Hans']['city.bing_zhou'],'并州新名');
  assert.equal(data.cities[0].style,'japan');
  assert.equal(data.cities[0].scale,0.9);
  assert.deepEqual(data.cities[1].roads,[2,3,0]);
  assert.deepEqual(exits(data,7),[4,6]);
  const battle=battleSite(data,{city:7,from:6});
  assert.deepEqual(battle.map,read('maps/vanilla-30/battles.json')[26]);
  assert.deepEqual(battle.dep,read('maps/vanilla-30/fields.json').deploy[26][25]);
});

test('automatic roads and approach directions work without any vanilla city IDs',()=>{
  const spec={id:'trial',placement:'check',cities:[
    {key:'center',name:'甲',lon:111,lat:31,terrain:'mountain'},
    {key:'west',name:'乙',lon:109,lat:31,terrain:'river'},
    {key:'east',name:'丙',lon:113,lat:31,terrain:'plain'},
  ]};
  const d=compileMap(spec);
  assert.deepEqual(inspect(d),[]);
  assert.deepEqual(new Set(d.roads.center),new Set(['west','east']));
  assert.equal(d.report.roads.length,2);
  assert.equal(d.report.battles.length,3);
  for (const {key,terrain} of spec.cities) {
    const value=d.fields.terrain_names.indexOf(terrain);
    const count=grid=>grid.flat().filter(v=>v===value).length;
    const top=d.battles.map(count).sort((a,b)=>b-a)[4];
    assert.ok(count(d.battles[d.bindings[key].terrain])>=top);
    assert.deepEqual(Object.keys(d.bindings[key].entries),d.roads[key]);
  }
  const {terrain,entries}=d.bindings.center;
  const dx=id=>{
    const {attacker,defender}=d.fields.deploy[terrain][id];
    const avg=points=>points.reduce((s,[x])=>s+x,0)/points.length;
    return avg(attacker)-avg(defender);
  };
  assert.ok(dx(entries.west)<0 && dx(entries.east)>0);
  assert.deepEqual(compileMap(spec).report,d.report);
});

test('handwritten connections, templates and entry overrides retain priority',()=>{
  const spec={id:'trial',placement:'check',cities:[
    {key:'a',name:'甲',lon:111,lat:31,roads:['b'],terrain:'river',
      binding:{terrain:26,formation:2,entries:{b:8},retreat:['b']}},
    {key:'b',name:'乙',lon:109,lat:31,like:4},
    {key:'c',name:'丙',lon:113,lat:31,tier:'pass'},
  ]};
  const exact=compileMap(spec);
  assert.deepEqual(exact.roads.c,[]);
  assert.ok(inspect(exact).includes('disconnected c'));
  const connected=compileMap({...spec,autoRoads:true});
  assert.deepEqual(inspect(connected),[]);
  assert.equal(connected.roads.a[0],'b');
  const a=connected.bindings.a;
  assert.deepEqual([a.terrain,a.formation,a.entries.b,a.retreat],[26,2,8,['b']]);
  assert.equal(connected.bindings.b.terrain,4);
  assert.deepEqual(connected.report.battles[0].retreat,['b']);
});

test('simulate a new map and scenario straight from ZIP without changing the builtin catalog',async t=>{
  const project=mkdtempSync(join(tmpdir(),'map-sim-'));
  t.after(()=>rmSync(project,{recursive:true,force:true}));
  const spec=await fixture(),scenario='trial-opening';
  writeMap(compileMap(spec),project);
  const dir=join(project,'scenarios',scenario), archive=join(project,'trial.zip');
  cpSync(join(root,'mods/examples/scenarios/sample-10'),dir,{recursive:true});
  const opening={...read('scenarios/sample-10/scenario.json'),id:scenario,map:spec.id};
  writeFileSync(join(dir,'scenario.json'),JSON.stringify(opening));
  buildBundle({id:'map-review',version:'1.0.0',maps:[spec.id],scenarios:[scenario]},project,archive);
  const script=join(root,'tools/simulation/check_opening.mjs');
  const {reports:[report],pluginErrors}=JSON.parse(execFileSync(process.execPath,
    [script,'--bundle',archive,'--months','12','--seeds','2']));
  assert.deepEqual(pluginErrors,[]);
  assert.deepEqual([report.scenario,report.map,report.cities],[scenario,spec.id,10]);
  assert.equal(report.roundTrips,21);
  assert.equal(report.runs.length,6);
  for(const run of report.runs) {
    assert.equal(run.monthsCompleted,12);
    assert.equal(Object.keys(run.holdings).length,7);
    assert.ok(Object.values(run.holdings).reduce((a,b)=>a+b,0)<=10);
  }
  assert.ok(!read('maps/index.json').includes(spec.id));
});
