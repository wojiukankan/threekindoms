import test from 'node:test';
import assert from 'node:assert/strict';
import {activeRuleset,rule,selectRuleset,vanilla} from '../../engine/core/ruleset.js';
import {activateRuleset,discoverRulesets} from '../../engine/mod/rulesets.js';
import {missingCapabilities} from '../../engine/mod/bundle.js';
import {unpack} from '../../engine/mod/archive.js';
import {zipOf} from '../shared/zip.mjs';
import {read} from '../../tools/database/read_base.mjs';
import {createCatalog} from '../../engine/mod/catalog.js';

test('rulesets are discovered as data, selected once and switch back to vanilla',async()=>{
  assert.deepEqual(read('rulesets/vanilla/mod.json').capabilities,vanilla.capabilities);
  const cat=createCatalog([{folder:'world',meta:{id:'world',version:1,rulesets:['test']}}]);
  const found=await discoverRulesets(cat,[],path=>{
    assert.equal(path,'mods/world/rulesets/test/mod.json');
    return {id:'test',version:'1.0',type:'ruleset',capabilities:['orders']};
  },assert.fail);
  const f=rule('calc',n=>n*3);
  let loaded=0;
  found.get('test').load=async()=>{ loaded++; return {rules:{calc:(base,n)=>base(n)+1}}; };
  assert.equal(loaded,0);
  assert.equal(await activateRuleset('absent',found),false);
  assert.equal(f(2),6);
  assert.ok(await activateRuleset({id:'test'},found));
  assert.equal(loaded,1);
  assert.equal(f(2),7);
  assert.deepEqual(missingCapabilities({requires:{capabilities:['orders','war']}},activeRuleset()),['war']);
  assert.deepEqual(missingCapabilities({},activeRuleset()),[]);
  selectRuleset('vanilla');
  assert.equal(f(2),6);
});

test('ruleset scripts in a ZIP are distinct from same-ID gameplay and stay dormant',()=>{
  const json=o=>Buffer.from(JSON.stringify({version:'1.0',...o}));
  const files={'bundle.json':json({id:'two',rulesets:['same'],gameplay:['same']})};
  for(const dir of ['rulesets','gameplay']) {
    files[dir+'/same/mod.json']=json({id:'same',type:dir==='rulesets'?'ruleset':'mod'});
    files[dir+'/same/main.js']=Buffer.from('throw Error("not selected")');
  }
  const {items}=unpack(zipOf(files));
  assert.deepEqual(items.map(p=>p.kind),['mod','ruleset']);
  assert.equal(items[1].id,'same');
});
