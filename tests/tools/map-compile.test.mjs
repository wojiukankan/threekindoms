import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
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
