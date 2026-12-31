import test from 'node:test';
import assert from 'node:assert/strict';
import {storageKeys,unavailableRecords,campaignRecords} from '../../engine/core/save/source.js';

const keys=(scenario,version='1.0',pack=null)=>storageKeys({content:{
  scenario,version,map:{id:'area:10/南',version},ruleset:'vanilla',pack,
}});
function store(...list) {
  return {length:list.length,key:i=>list[i],getItem(){assert.fail('should not read any save body');}};
}

test('missing campaign groups slot, auto, quick and suspend keys across versions',()=>{
  const id='new:campaign/甲', old=keys(id), update=keys(id,'2.1');
  const data=store(old.root,old.slot(1),old.backup(1),old.quick,old.quick+':bak',update.auto,update.suspend);
  assert.deepEqual(unavailableRecords([],[],data),[{
    row:{id,name:id},count:4,battle:true,missing:{scenario:id,map:'area:10/南',pack:null},
  }]);
  const installed=[{id,version:'3.0',map:'area:10/南',ruleset:'vanilla'}];
  assert.deepEqual(unavailableRecords(installed,[],data),[]);
});

test('pack-only records, combined records and a suspended battle keep separate identities',()=>{
  const basic=storageKeys({pack:{id:'extra'}});
  const both=keys('trial','1.0','extra');
  const battle=keys('extra');
  const data=store(basic.root,basic.slot(2),basic.quick,basic.auto,basic.suspend,both.slot(3),battle.suspend);
  const list=unavailableRecords([],[],data);
  assert.deepEqual(list.map(({missing,count,battle})=>[missing,count,battle]),[
    [{scenario:null,map:null,pack:'extra'},4,true],
    [{scenario:'trial',map:'area:10/南',pack:'extra'},1,false],
    [{scenario:'extra',map:'area:10/南',pack:null},0,true],
  ]);
  const rows=[{id:'trial'},{id:'extra'}];
  assert.deepEqual(unavailableRecords(rows,[],data),[{
    row:{id:'extra',name:'extra'},count:5,battle:true,missing:{scenario:null,map:null,pack:'extra'},
  }]);
  assert.deepEqual(unavailableRecords(rows,['extra'],data),[]);
});

test('unrelated keys, malformed escapes and orphan backups never create missing entries',()=>{
  const spare=keys('orphan'), base=storageKeys({}), current=keys('current');
  const data=store('hd2d-plugins-v1',base.slot(1),base.suspend,spare.backup(1),spare.quick+':bak',
    'haou-hd2d-save@removed:2:bak','haou-hd2d-save:scenario:bad',spare.suspend+':1',
    spare.auto.replace('orphan','bad%zz'),current.slot(1),current.suspend);
  const row={id:'current',version:'1.0',map:'area:10/南',ruleset:'vanilla'};
  assert.deepEqual(unavailableRecords([row],[],data),[]);
  assert.deepEqual(campaignRecords([row],data),[{row,count:1,battle:true}]);
  assert.deepEqual(unavailableRecords([],[],{get length(){throw Error('unavailable');}}),[]);
});
