import test from 'node:test';
import assert from 'node:assert/strict';
import { Runtime } from '../../engine/mod/runtime.js';
import { discover } from '../../engine/mod/loader.js';
import { unpack } from '../../engine/mod/archive.js';
import { zipOf } from '../shared/zip.mjs';

test('built-in and ZIP settings keep types, saved choices and defaults added by a later release',async()=>{
  const bundle = {id:'options',version:'1',gameplay:['sample']};
  const manifest = {id:'sample',version:'1',name:'name',entry:'main.js',labels:'labels.json',settings:{
    enabled:{type:'boolean',name:'effects',default:true},
    mode:{type:'enum',default:'off',options:['off','on']},
    limit:{default:3,min:1,max:10},
    rate:{type:'percent',default:20},
    duration:{type:'range',default:10,min:1,max:20,step:0.5},
  },presets:[{id:'alternate',name:'Alternate',settings:{enabled:false,mode:'on',rate:0,duration:1.5}}]};
  const labels = {'zh-Hans':{name:'Example',effects:'Effects'}};
  const files = {'bundle.json':bundle,'gameplay/sample/mod.json':manifest,'gameplay/sample/labels.json':labels};
  const [builtin] = await discover(new Runtime(),url=>{
    if (url.pathname.endsWith('/mods/index.json')) return ['options'];
    return structuredClone(files[url.pathname.split('/options/')[1]]);
  });
  const zip = Object.fromEntries(Object.entries(files).map(([path,value])=>[path,Buffer.from(JSON.stringify(value))]));
  zip['gameplay/sample/main.js'] = Buffer.from('export function register(){}');
  const [installed] = unpack(zipOf(zip)).items;
  for (const meta of [builtin,installed]) {
    assert.equal(meta.settings.enabled.name,'Effects');
    const runtime = new Runtime(), game = {};
    await runtime.install(meta,{register(){}});
    const chosen = meta.presets[0].settings;
    runtime.start(game,false,{sample:{settings:chosen}});
    const actual = () => runtime.context(runtime.plugins.get('sample'),runtime.current).settings;
    assert.deepEqual(actual(),{...chosen,limit:3});
    const saved = JSON.parse(JSON.stringify(game));
    await runtime.install({...meta,version:'2',settings:{...meta.settings,newOption:{default:false}}},{register(){}});
    runtime.start(saved,true,{sample:{settings:{rate:99,enabled:true}}});
    assert.deepEqual(actual(),{...chosen,limit:3,newOption:false});
    runtime.start({},false);
    assert.deepEqual(actual(),{enabled:true,mode:'off',limit:3,rate:20,duration:10,newOption:false});
    assert.deepEqual(runtime.errors,[]);
  }
});
