import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unpack } from '../../engine/mod/archive.js';
import { Runtime } from '../../engine/mod/runtime.js';
import { discover, loadPlugins } from '../../engine/mod/loader.js';

test('create, check, index and play a mod without touching the project catalog', async t => {
  const root = mkdtempSync(join(tmpdir(),'hd2d-'));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const file = path => join(root,'mods',path);
  mkdirSync(file(''));
  for (const path of ['tools/mods/create_mod.mjs','tools/mods/check_mod.mjs',
    'tools/database/content.mjs','engine/mod/bundle.js','engine/mod/vendor/zip.js']) {
    const dest = join(root,path);
    mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(new URL('../../'+path,import.meta.url),dest);
  }
  const run = (tool,...args) => spawnSync(process.execPath,['tools/mods/'+tool+'_mod.mjs',...args],{cwd:root,encoding:'utf8'});
  const ok = result => assert.equal(result.status,0,result.stderr);
  const json = path => JSON.parse(readFileSync(file(path)));
  const write = (path,data) => writeFileSync(file(path),JSON.stringify(data));
  ok(run('create','z-mod','次数'));
  assert.notEqual(run('create','z-mod').status,0);
  assert.notEqual(run('create','../oops').status,0);
  assert.equal(json('z-mod/gameplay/z-mod/locales/strings.json')['zh-Hans'].name,'次数');
  assert.deepEqual(json('z-mod/bundle.json'),{id:'z-mod',name:'次数',version:'1.0.0',gameplay:['z-mod']});
  ok(run('check','z-mod'));
  ok(run('check','--all','--index'));
  ok(run('create','a-mod'));
  ok(run('check','--all','--index'));
  assert.deepEqual(json('index.json'),['z-mod','a-mod']);

  const runtime = new Runtime(), catalog = await discover(runtime,url => json(url.pathname.split('/mods/').pop()));
  await loadPlugins(catalog,{'z-mod':{enabled:true}},runtime,url => import(pathToFileURL(file(url.pathname.split('/mods/').pop()))));
  const g = {};
  runtime.start(g,false);
  const [{plugin,value}] = runtime.entries('menu:faction');
  const open = () => value.onClick({...runtime.context(plugin,g),ui:{dialog:({text})=>text}});
  assert.match(open(),/1/);
  runtime.start(g,true);
  assert.match(open(),/2/);

  const meta = json('a-mod/gameplay/a-mod/mod.json');
  write('a-mod/gameplay/a-mod/mod.json',{...meta,settings:{
    sound:{type:'boolean',default:false}, mode:{type:'enum',default:'simple',options:['simple',{value:'full'}]},
    rate:{type:'percent',default:30}, speed:{type:'range',min:1,max:10,step:0.5,default:1.5},
  }});
  ok(run('check','a-mod'));
  write('a-mod/gameplay/a-mod/mod.json',{...meta,dependencies:['missing']});
  assert.match(run('check','a-mod').stderr,/missing/);
  write('a-mod/gameplay/a-mod/mod.json',{...meta,dependencies:['z-mod']});
  write('z-mod/gameplay/z-mod/mod.json',{...json('z-mod/gameplay/z-mod/mod.json'),dependencies:['a-mod']});
  assert.match(run('check','--all').stderr,/循环/);
  // An existing map project may receive gameplay without losing its metadata.
  mkdirSync(file('next/maps/next'),{recursive:true});
  const next={id:'published-next',version:'3.0.0',maps:['next']};
  write('next/bundle.json',next);
  write('next/maps/next/map.json',{id:'next',version:'1.0.0'});
  ok(run('create','next'));
  assert.deepEqual(json('next/bundle.json'),{...next,gameplay:['next']});
  write('a-mod/gameplay/a-mod/mod.json',meta);
  writeFileSync(file('a-mod/gameplay/a-mod/main.js'),'export function register(');
  assert.notEqual(run('check','--all','--index').status,0);
  assert.deepEqual(json('index.json'),['z-mod','a-mod']);
});

test('pack and combine from real source directories into a separate output tree', async t=>{
  const root=mkdtempSync(join(tmpdir(),'hd2d-pack-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const script=new URL('../../tools/mods/bundle.mjs',import.meta.url);
  const run=(...args)=>{
    const result=spawnSync(process.execPath,[fileURLToPath(script),...args],{cwd:root,encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
  };
  const load=name=>unpack(readFileSync(join(root,'dist/mods',name+'.zip')));
  run('pack','wojiukankan');
  const game=load('wojiukankan');
  assert.equal(game.id,'gameplay');
  assert.equal(game.name['zh-Hans'],'我就看看 · 玩法与剧本合集');
  assert.deepEqual(game.items.filter(p=>p.kind==='mod').map(p=>p.id),['growth-stats','manual-tactical','domestic-exp','corps','coalition','peerless-officers','elite-troops','officer-titles','japan-sengoku-heroes','founding','zhanguo-troops','zhanguo-heroes','zhanguo-leagues']);
  for (const item of game.items.filter(p=>p.kind==='mod')) assert.match(item.name,/^我就看看 · .+/);
  run('pack','ctxpilot');
  assert.equal(load('ctxpilot').id,'ctxpilot-scenarios');
  assert.equal(load('ctxpilot').items.length,8);
  // Build scripts may still address the project by its stable ID.
  for (const folder of ['wojiukankan','ctxpilot']) {
    const {id,items}=load(folder);
    run('pack',id);
    const oldName=load(id);
    assert.equal(oldName.id,id);
    assert.deepEqual(oldName.items.map(i=>i.id),items.map(i=>i.id));
  }
  run('pack','jicki');
  const jicki=load('jicki');
  assert.deepEqual(jicki.items.map(p=>p.id),['ai-combat','city-overview','ai-targeting']);
  assert.match(await jicki.readme(),/Copyright \(c\) 2026 tianlin/);
  for (const item of jicki.items) assert.match(await item.readme(),/jicki\/threekindoms/);
  run('pack','examples');
  assert.equal(load('examples').items.length,8);
  run('pack','sample-10');
  assert.deepEqual(load('sample-10').items.map(p=>p.kind).sort(),['map','scenario']);
  run('pack','corps');
  assert.equal(load('corps').id,'mod-corps');
  assert.deepEqual(load('corps').items.map(p=>p.id),['corps']);
  run('combine','sample-10','corps','sample-cities','corps','--out','dist/mods/mixed.zip','--name','组合测试');
  run('check','dist/mods/mixed.zip');
  const archive=load('mixed');
  assert.equal(archive.name,'组合测试');
  assert.deepEqual(archive.items.map(p=>p.kind+'/'+p.id).sort(),
    ['map/sample-10','mod/corps','pack/sample-cities','scenario/sample-10']);
});
