import test from 'node:test';
import assert from 'node:assert/strict';
import {selectOpening,convertOpening} from '../../tools/scenarios/convert_openings.mjs';

test('opening conversion preserves disputed sites and lists unmapped IDs without guessing',()=>{
  const input=selectOpening({id:1,factionSetups:[{id:2,rulerId:99,capitalCityId:8}],
    startState:{year:190,month:1,cityOwnership:{1:2,2:3},officerPositions:[{officerId:99,factionId:2,cityId:4}]}});
  const maps={cities:{1:{key:'city'},2:{key:'city'}},officers:{}};
  const a=convertOpening(input,maps);
  assert.equal(a.start.month,0);
  assert.deepEqual(a.claims.city,[2,3]);
  assert.deepEqual(a.missing,{officers:[99],cities:[4,8]});
  assert.deepEqual(a,convertOpening(input,maps));
});
