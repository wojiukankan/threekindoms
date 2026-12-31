import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readHantLayers,campaignLayers} from '../../engine/i18n/bundle-hant.js';
import {makeConverter,makeReverse,mergeHant} from '../../engine/i18n/zh.js';
import base from '../../engine/i18n/zhtable.js';
import {readCatalog} from '../../engine/mod/catalog.js';
import {activeComponents} from '../../engine/mod/library.js';
import {unpack} from '../../engine/mod/archive.js';
import {zipOf} from '../../tools/mods/zip.mjs';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
const vanilla={id:'vanilla-189',ruleset:'vanilla',map:'vanilla-30'};
const merged=(layers,scenario,pack,plugins)=>mergeHant(base,campaignLayers(layers,scenario,pack,plugins));

test('shipped content uses its own tables without extending vanilla or the static base',async()=>{
  const shipped=await readCatalog(read);
  const layers=await readHantLayers(shipped,[],read);
  assert.equal(merged(layers,vanilla),base);
  const text='谦勋俭诞钦罗佥卢龚';
  assert.equal(makeConverter(base)(text),text);
  const ctx=merged(layers,{...vanilla,id:'rivals-194'});
  assert.equal(makeConverter(ctx)(text),'謙勳儉誕欽羅僉盧龔');
  assert.equal(makeReverse(ctx)('陶謙'),'陶谦');
  assert.equal(makeConverter(merged(layers,vanilla,null,['corps']))('辖区'),'轄區');
  assert.equal(makeConverter(merged(layers,vanilla,{id:'sample-cities'}))('测试'),'測試');
  assert.equal(makeConverter(base)(text),text);
});

const json=value=>Buffer.from(JSON.stringify(value));
function fixture({version=1,table,declared=true}={}) {
  const path='locales/zh-Hant.json';
  const meta={id:'mixed',version,scenarios:['start'],maps:['world'],gameplay:['first','second'],packs:['cities'],rulesets:['custom']};
  if (declared) meta.i18n={'zh-Hant':path};
  const files={'root/bundle.json':json(meta)};
  if (table) files['root/'+path]=typeof table==='string'?Buffer.from(table):json(table);
  for (const [dir,file] of [['scenarios','scenario'],['maps','map'],['gameplay','mod'],['packs','pack'],['rulesets','mod']]) {
    for (const id of meta[dir]) {
      const where='root/'+dir+'/'+id+'/';
      files[where+file+'.json']=json({id,version,...(dir==='rulesets'?{type:'ruleset'}:{})});
      if(file==='mod') files[where+'main.js']=Buffer.from('throw Error("must not execute")');
    }
  }
  return unpack(zipOf(files));
}

test('gameplay order, rules, map, pack and campaign override one another only while active',async()=>{
  const names=['mod:first','mod:second','ruleset:custom','map:world','pack:cities','scenario:start'];
  const labels=['甲','乙','丙','丁','戊','己'];
  const components=Object.fromEntries(names.map((k,i)=>[k,{phrases:{地名:labels[i]}}]));
  const bundle=fixture({table:{chars:{龚:'龔'},phrases:{地名:'城池',将军:'大將軍'},components}});
  const index=await readHantLayers({rows:[]},bundle.items);
  const assertResult=(label,scenario=vanilla,pack=null,plugins=['first','second'])=>{
    const table=merged(index,scenario,pack,plugins);
    assert.equal(makeConverter(table)('龚地名'),'龔'+label);
    assert.equal(makeReverse(table)('大將軍'),'将军');
  };
  assertResult('甲',vanilla,null,['second','first']);
  assertResult('乙');
  assertResult('丙',{ruleset:{id:'custom'}});
  assertResult('丁',{ruleset:'custom',map:{id:'world'}});
  assertResult('戊',{map:'world'},'cities');
  assertResult('己',{id:'start',map:'world',ruleset:'custom'},'cities');
  assert.equal(merged(index,vanilla),base);
});

test('missing, malformed and old tables leave the winning component playable',async()=>{
  const good=fixture({table:{chars:{卢:'盧'}}});
  const builtin={rows:[{folder:'source',meta:{id:'source',version:1,scenarios:['start'],i18n:{'zh-Hant':'text.json'}}}]};
  const noFile=async()=>{ throw Error('not available'); };
  assert.equal(merged(await readHantLayers(builtin,[],noFile),{id:'start'}),base);
  for(const item of [{},{declared:false},{table:'{'},{table:{chars:{卢:null},phrases:{花名:'<b>花</b>'}}}]) {
    const chosen=activeComponents([good,fixture({...item,version:2})]);
    assert.equal(chosen.length,6);
    const index=await readHantLayers(builtin,chosen,()=>({chars:{卢:'盧'}}));
    assert.equal(merged(index,{id:'start'}),base);
  }
});
