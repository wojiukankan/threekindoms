import test from 'node:test';
import assert from 'node:assert/strict';
import {Runtime} from '../../engine/mod/runtime.js';
import {missingRequirements,savePolicy} from '../../engine/mod/state.js';

const index = list => new Map(list.map(p=>[p.id,p]));
const register = () => {};
test('optional and setup-only plugins leave no lock on older records',async()=>{
  const runtime=new Runtime(), old={mods:{removed:{data:{count:3}}}};
  await runtime.install({id:'optional'}, {register});
  await runtime.install({id:'bonus',savePolicy:'setup',storage:'record'}, {register});
  runtime.start(old,true);
  assert.equal(savePolicy(runtime.plugins.get('optional')),'optional');
  assert.equal(savePolicy(runtime.plugins.get('bonus')),'setup');
  assert.equal(old.requiredMods,undefined);
  assert.deepEqual(missingRequirements(old,new Map(),new Map()),[]);
  assert.equal(old.mods.removed.data.count,3);
});

test('a required plugin retains its transitive dependencies and names across export and re-save',async()=>{
  const runtime=new Runtime();
  for (const p of [{id:'base',name:'基础'},{id:'link',dependencies:['base']},
    {id:'army',savePolicy:'required',dependencies:['link'],name:'兵制'},{id:'optional'}])
    await runtime.install(p,{register});
  const g={};
  runtime.start(g,false);
  const copy=JSON.parse(JSON.stringify(g));
  assert.deepEqual(copy.requiredMods.map(p=>p.id),['army','link','base']);
  assert.deepEqual(missingRequirements(copy,new Map(),new Map()),copy.requiredMods);
  assert.deepEqual(missingRequirements(copy,runtime.plugins,runtime.plugins),[]);
  runtime.plugins.get('army').dependencies=[];
  runtime.start(copy,true);
  assert.deepEqual(copy.requiredMods,g.requiredMods);
  assert.equal(missingRequirements(copy,new Map(),index([{id:'army',name:'Army'}]))[0].name,'Army');
});

test('campaign requirements apply to older saves and use successful registrations only',async()=>{
  const runtime=new Runtime();
  const campaign={id:'campaign-mod',dependencies:['helper']};
  const catalog=index([campaign,{id:'helper'}]);
  assert.deepEqual(missingRequirements({},new Map(),catalog,[campaign.id]).map(p=>p.id),['campaign-mod','helper']);
  await runtime.install({id:'helper'},{register});
  await runtime.install(campaign,{register});
  const g={};
  runtime.start(g,false,{},undefined,[campaign.id]);
  assert.deepEqual(g.requiredMods.map(row=>row.id),['campaign-mod','helper']);
});
