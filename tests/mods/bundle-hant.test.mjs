import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildBundle,combineBundles,singleBundle} from '../../tools/mods/bundle.mjs';
import {unpack} from '../../engine/mod/archive.js';
import {unzipSync} from '../../engine/mod/vendor/zip.js';

const script=fileURLToPath(new URL('../../tools/mods/bundle.mjs',import.meta.url));
const path='locales/zh-Hant.json';
const put=(dir,file,value)=>{
  mkdirSync(dirname(join(dir,file)),{recursive:true});
  writeFileSync(join(dir,file),typeof value==='string'?value:JSON.stringify(value));
};
const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file)));
function temp(t) {
  const dir=mkdtempSync(join(tmpdir(),'bundle-hant-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function table(bytes) {
  const files=unzipSync(bytes);
  const json=file=>JSON.parse(new TextDecoder().decode(files[file]));
  const meta=json('bundle.json');
  assert.equal(meta.i18n['zh-Hant'],path);
  const row=json(path);
  assert.equal(row._generated,undefined);
  return row;
}

// Run the CLI against miniature cached dictionaries, independent of the local installation.
function cli(t) {
  const home=temp(t), cache=join(home,'.cache','hd2d-opencc','ver.1.2.0');
  put(cache,'STCharacters.txt','卢\t盧\n勋\t勳\n龚\t龔\n谦\t謙\n鳄\t鱷\n盐\t鹽\n鹳\t鸛\n鹊\t鵲');
  for (const dict of ['STPhrases','TSCharacters','TWPhrases','TWVariants']) put(cache,dict+'.txt','群\t群');
  const env={...process.env,HOME:home,USERPROFILE:home};
  return (command,project)=>{
    const dest=join(home,'result.zip');
    execFileSync(process.execPath,[script,command,project,'--out',dest],{env});
    if (command==='pack') return table(readFileSync(dest));
  };
}

test('pack scans only released components and leaves author files alone',t=>{
  const dir=temp(t);
  const meta={id:'river',name:'卢',version:1,gameplay:['orders'],rulesets:['short'],maps:['river'],scenarios:['spring'],packs:['ferry']};
  put(dir,'bundle.json',meta);
  put(dir,'gameplay/orders/mod.json',{id:'orders',version:1});
  put(dir,'gameplay/orders/main.js','throw Error("勋");');
  put(dir,'rulesets/short/mod.json',{type:'ruleset',id:'short',version:1});
  put(dir,'rulesets/short/main.js','throw Error("龚");');
  put(dir,'scenarios/spring/scenario.json',{id:'spring',version:1});
  put(dir,'scenarios/spring/locales/zh-Hans.json','{"name":"\\u8c26"}');
  put(dir,'maps/river/map.json',{id:'river',name:'鳄',version:1});
  put(dir,'packs/ferry/pack.json',{id:'ferry',version:1});
  put(dir,'packs/ferry/locales/zh-Hans.json',{'pack.name':'盐'});
  put(dir,'packs/unused/pack.json',{id:'unused',name:'鹳',version:1});
  put(dir,'maps/river/README.md','鹊');
  const {chars}=cli(t)('pack',dir);
  assert.deepEqual(chars,{卢:'盧',勋:'勳',龚:'龔',谦:'謙',鳄:'鱷',盐:'鹽'});
  assert.deepEqual(read(dir,'bundle.json'),meta);
  assert.equal(existsSync(join(dir,path)),false);
});

test('hant refresh drops stale conversions but retains manual edits, including identity phrases',t=>{
  const dir=temp(t), file='scenarios/a/scenario.json';
  put(dir,'bundle.json',{id:'owner',version:1,scenarios:['a'],i18n:{other:'other.json'}});
  put(dir,file,{id:'a',version:1,name:'卢谦'});
  const run=cli(t);
  run('hant',dir);
  const meta=read(dir,'bundle.json'), first=read(dir,path);
  assert.deepEqual(meta.i18n,{'zh-Hant':path,other:'other.json'});
  assert.equal(first.chars.卢,'盧');
  first.chars.谦='谦';
  first.phrases.于禁='于禁';
  put(dir,path,first);
  put(dir,file,{id:'a',version:1,name:'谦龚'});
  run('hant',dir);
  const updated=read(dir,path);
  assert.deepEqual(updated.chars,{谦:'谦',龚:'龔'});
  run('hant',dir);
  assert.deepEqual(read(dir,path),updated);
  const archive=run('pack',dir);
  assert.deepEqual(archive.chars,updated.chars);
  assert.equal(archive.phrases.于禁,'于禁');
});

test('component exports and merged ZIPs retain overrides from the winning source only',t=>{
  const root=temp(t);
  function project(id,scenario,version,value) {
    const dir=join(root,id);
    put(dir,'bundle.json',{id,version,scenarios:[scenario],i18n:{'zh-Hant':'custom.json'}});
    put(dir,'custom.json',{phrases:{姓名:value},components:{
      ['scenario:'+scenario]:{phrases:{地名:id}},'scenario:other':{phrases:{姓名:'unrelated'}}}});
    put(dir,'scenarios/'+scenario+'/scenario.json',{id:scenario,version});
    return dir;
  }
  const a=project('a','first',1,'甲'), b=project('b','second',1,'乙'), c=project('c','first',2,'丙');
  const single=table(singleBundle('scenarios','first',join(a,'scenarios')));
  assert.equal(single.phrases.姓名,'甲');
  assert.equal(single.components['scenario:first'].phrases.地名,'a');
  assert.equal(single.components['scenario:other'],undefined);
  const bytes=combineBundles([a,b,c],null,{id:'merged'});
  const combined=table(bytes);
  assert.equal(combined.phrases.姓名,undefined);
  assert.deepEqual(combined.components['scenario:first'].phrases,{姓名:'丙',地名:'c'});
  assert.deepEqual(combined.components['scenario:second'].phrases,{姓名:'乙',地名:'b'});
  assert.deepEqual(Object.fromEntries(unpack(bytes).items.map(p=>[p.id,p.hant.phrases.姓名])),
    {first:'丙',second:'乙'});
});

test('a missing or external optional table cannot copy arbitrary files into the ZIP',t=>{
  const root=temp(t), dir=join(root,'source');
  put(dir,'maps/map/map.json',{id:'map',version:1});
  put(root,'outside.json',{chars:{甲:'outside'}});
  symlinkSync(join(root,'outside.json'),join(dir,'link.json'));
  for(const file of ['../outside.json','link.json','missing.json']) {
    const meta={id:'my-map',version:1,maps:['map'],i18n:{'zh-Hant':file}};
    assert.equal(table(buildBundle(meta,dir)).chars.甲,undefined);
  }
});
