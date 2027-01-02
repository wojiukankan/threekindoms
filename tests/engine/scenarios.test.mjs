import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scenarioCatalog,readScenario} from '../../engine/core/entity/scenario.js';
import * as G from '../../engine/core/game/game.js';

import {read} from '../../tools/database/read_base.mjs';
test('default catalog leaves test openings opt-in',async()=>{
  const [original,...rest]=await scenarioCatalog(read);
  assert.deepEqual(rest,[]);
  assert.equal(original.ruleset,'vanilla');
  assert.equal(original.map,'vanilla-30');
  const all=await scenarioCatalog(read,{samples:true});
  for (const [id, count] of [['vanilla-189',30],['sample-10',10],['sample-32',32]]) {
    assert.equal(all.find(row=>row.id===id)?.cityCount,count,id);
  }
  assert.deepEqual(all.map(row=>row.id),read('scenarios/index.json'));
  for(const row of all) {
    assert.ok(row.name.en && row.description['zh-Hans']);
    assert.equal((await readScenario(read,row.id)).data.cities.length,row.cityCount);
  }
});

test('symbolic references follow the map, extra people borrow art and absent people leave queues',async()=>{
  for(const [id,expected] of [['sample-10',0],['vanilla-189',2]]) {
    const {data}=await readScenario(path=>{
      const d=read(path);
      if(path.endsWith('/scenario.json')) d.addOfficers=[{key:'guest',like:'guan_yu',war:70}];
      if(path.endsWith('/officers.json')) {
        d.find(o=>o.id===38).city='bing_zhou';
        d.splice(d.findIndex(o=>o.id===1),1);
        d.push({key:'guest',appear:'search_city',city:'bing_zhou',year:190});
      }
      if(path.endsWith('/events.json')) d.search_table.bing_zhou=[1,'guest'];
      return d;
    },id);
    G.setData(data);
    const g=G.newGame(4,1,42);
    assert.equal(g.officers[38].loc,expected);
    assert.equal(g.officers[1].status,G.DEAD);
    assert.equal(G.artOf(237),38);
    assert.deepEqual(G.searchQueue(expected),[237]);
    assert.equal(g.officers[237].war,70);
  }
});

import {checkScenario} from '../../tools/scenarios/check_scenario.mjs';
import {createScenario} from '../../tools/scenarios/create_scenario.mjs';
import {scenarioZip} from '../../tools/scenarios/build_scenario_zip.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {unzipSync} from '../../engine/mod/vendor/zip.js';

test('author tools fork a complete campaign and locate broken references',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'scenario-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  createScenario('test','sample-32',dir);
  const files=unzipSync(scenarioZip('test',null,dir));
  for(const name of ['scenario','cities','events','officers','strategy']) assert.ok(files['scenarios/test/'+name+'.json']);
  assert.deepEqual(await checkScenario('sample-10'),[]);
  const log=(await checkScenario('sample-10',path=>{
    const d=read(path);
    if(path==='scenarios/sample-10/cities.json') { d.pop(); d[0].officers=Array(11).fill(38); }
    if(path.endsWith('/events.json')) d.search_table.unknown=[9999];
    if(path.endsWith('/scenario.json')) d.dependencies=['missing'];
    if(path.endsWith('/strategy.json')) d.turn_orders[0]=[0];
    return d;
  })).join('\n');
  for(const problem of ['cities.json: missing','capacity','duplicate officer','events.json: search_table target','dependencies missing','strategy.json: turn_orders','ruler']) assert.ok(log.includes(problem),problem);
});

import {campaignRecords} from '../../engine/core/save/source.js';

test('record discovery uses only storage keys, including an unconsumed battle',async()=>{
  const rows=await scenarioCatalog(read,{samples:true});
  const row=rows.find(r=>r.id==='sample-10'), keys=G.storageKeys({content:{...row,scenario:row.id}});
  const list=[keys.suspend,keys.slot(1),keys.backup(1),'haou-hd2d-save:1'];
  assert.deepEqual(campaignRecords(rows,{length:list.length,key:i=>list[i]}).map(x=>[x.row.id,x.count,x.battle]),
    [['vanilla-189',1,false],['sample-10',1,true]]);
});

import {campaignPlan,plan} from '../../engine/mod/order.js';
test('required dependencies are ordered for one campaign, recommendations stay optional',()=>{
  const catalog=[{id:'a',dependencies:['b']},{id:'b'},{id:'c'}],prefs={b:{enabled:false}};
  const {effective,missing}=campaignPlan({dependencies:['a','absent'],recommended:['c']},catalog,prefs);
  assert.deepEqual(plan(catalog,effective).ordered.map(p=>p.id),['b','a']);
  assert.deepEqual(missing,['absent']);
  assert.deepEqual(prefs,{b:{enabled:false}});
});

test('local names do not leak into a later vanilla campaign',async()=>{
  const {data}=await readScenario(path=>{
    const obj=read(path);
    if(path.endsWith('/scenario.json')) obj.locales={'zh-Hans':{'officer.guan_yu':'客将'}};
    return obj;
  },'sample-10');
  G.setData(data);
  assert.equal(G.name(38),'客将');
  G.setData((await readScenario(read)).data);
  assert.equal(G.name(38),'关羽');
});

import {zipOf} from '../shared/zip.mjs';
import {unpack} from '../../engine/mod/archive.js';
import {contentKey,contentReader,overlay} from '../../engine/mod/library.js';
import {bundleMap} from '../../tools/maps/map.mjs';
test('four archive types coexist, one update replaces only its own type',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'catalog-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'map.zip');
  bundleMap('sample-10',file);
  const map=unpack(readFileSync(file)).items[0], scenario=unpack(scenarioZip('sample-10')).items[0];
  const zip=(name,v)=>unpack(zipOf({
    'bundle.json':Buffer.from(JSON.stringify({id:'demo',version:v,[name+'s']:['sample-10']})),
    [name+'s/sample-10/'+name+'.json']:Buffer.from(JSON.stringify({id:'sample-10',version:v})),
    'mods/sample-10/main.js':Buffer.from('export function register(){}')})).items[0];
  const all=overlay([map,scenario,zip('mod','1'),zip('pack','1')],[zip('mod','2')]);
  assert.equal(new Set(all.map(contentKey)).size,4);
  assert.equal(all.find(p=>p.kind==='mod').version,'2');
  assert.equal(map.load,undefined);
  const reader=contentReader(all,read);
  assert.equal((await scenarioCatalog(reader)).length,2);
  assert.equal((await readScenario(reader,'sample-10')).data.cities.length,10);
});

test('localized house names are scoped to an independent campaign',async t=>{
  const {locale,setLocale}=await import('../../engine/i18n/i18n.js');
  const {readContent}=await import('../../tools/database/read_base.mjs');
  const previous=locale();
  t.after(()=>setLocale(previous));
  for(const scenario of ['sample-10','vanilla-189']) {
    const {data,source}=await readContent({scenario});
    G.setData(data,source);
    const g=G.newGame(4,1,42);
    for(const [lang,name] of [['zh-Hans','并州义军'],['en','Bing Volunteers']]) {
      setLocale(lang);
      assert.equal(G.factionName(g,4),scenario==='sample-10'?name:G.name(g.factions[4].ruler));
    }
  }
});

import {buildBundle} from '../../tools/mods/bundle.mjs';
test('one examples ZIP supplies three campaigns, two maps, a skill, a ruleset and the city pack',async()=>{
  const dir='mods/examples';
  const zip=buildBundle(JSON.parse(readFileSync(dir+'/bundle.json')),dir);
  const {id,items}=unpack(zip);
  assert.equal(id,'examples');
  assert.deepEqual(items.map(p=>p.kind+'/'+p.id).sort(),[
    'map/sample-10','map/sample-32','mod/skill-demo','pack/sample-cities',
    'ruleset/short-war','scenario/five-cities','scenario/sample-10','scenario/sample-32',
  ]);
  const reader=contentReader(items,path=>{
    if(path==='maps/index.json') return ['vanilla-30'];
    if(path==='scenarios/index.json') return ['vanilla-189'];
    assert.ok(!path.includes('sample-'),path);
    return read(path);
  });
  const campaigns=await scenarioCatalog(reader);
  for (const n of [10,32]) {
    const id='sample-'+n;
    assert.equal((await readScenario(reader,id)).data.cities.length,n);
    assert.ok(campaigns.some(s=>s.id===id));
  }
});
