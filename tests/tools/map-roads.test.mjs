import test from 'node:test';
import assert from 'node:assert/strict';
import {connectRoads} from '../../tools/maps/roads.mjs';

const points=coords=>coords.map(([lon,lat],i)=>({key:'abcd'[i],lon,lat}));
const inland=points([[110,35],[111,35],[111,36],[110,36]]);
const empty=()=>({a:[],b:[],c:[],d:[]});

test('roads close the local land loop without redundant diagonals',()=>{
  const roads=empty(), report=connectRoads(inland,roads);
  assert.deepEqual(roads,{a:['b','d'],b:['a','c'],c:['d','b'],d:['c','a']});
  assert.equal(report.length,4);
  assert.ok(report.every(edge=>!edge.overSea));
  assert.deepEqual(connectRoads(inland,empty()),report);
  assert.deepEqual(connectRoads(inland,roads),[]);
});

test('hand-written links retain priority and unknown references are left for inspect',()=>{
  const roads={a:['c','d','unknown'],b:[],c:['a'],d:['a']};
  const report=connectRoads(inland,roads);
  assert.deepEqual(roads.a,['c','d','unknown','b']);
  assert.equal(report.length,3);
  assert.deepEqual(connectRoads([],{}),[]);
  assert.deepEqual(connectRoads(inland.slice(0,1),{a:[]}),[]);
});

test('two land components use the shortest ordinary link across the strait',()=>{
  const sites=points([[133,33.3],[133.5,33.7],[133.5,34.8],[133.5,35]]);
  const roads=empty(), boards=['north','japan'];
  const report=connectRoads(sites,roads,boards);
  assert.deepEqual(report.filter(e=>e.overSea),[{from:'b',to:'c',overSea:true}]);
  assert.deepEqual(roads,{a:['b'],b:['a','c'],c:['d','b'],d:['c']});
  const manual={a:['d'],b:[],c:[],d:['a']};
  assert.ok(connectRoads(sites,manual,boards).every(e=>!e.overSea));
});
