import test from 'node:test';
import assert from 'node:assert/strict';
import {compileMap} from '../../tools/maps/compile.mjs';
import {boardsFor} from '../../tools/maps/terrain.mjs';
import {toX,toZ} from '../../engine/renderer/strategy/map-layout.js';

const coords=({lon,lat})=>[lon,lat];
const distance=([a,b],[c,d])=>Math.hypot(toX(a)-toX(c),toZ(b)-toZ(d));
const pair=()=>({id:'trial',cityScale:0.7,cities:[
  {key:'a',name:'甲',lon:116,lat:35.5,tier:'county',roads:['b']},
  {key:'b',name:'乙',lon:116,lat:35.5,tier:'county',locked:true},
]});

test('overlap correction respects a later locked site and leaves the input intact',()=>{
  const source=pair(), layout=compileMap(source);
  const [moved,fixed]=layout.sites.cities.map(coords);
  assert.deepEqual(source,pair());
  assert.deepEqual(fixed,coords(source.cities[1]));
  assert.ok(distance(moved,fixed)>=0.68*source.cityScale);
  const edit=layout.report.placement.find(r=>r.key==='a');
  assert.deepEqual(edit.from,coords(source.cities[0]));
  assert.deepEqual(edit.to,moved);
  assert.ok(edit.issues.length);
  assert.deepEqual(edit.remaining,[]);
  assert.deepEqual(compileMap(source).report.placement,layout.report.placement);
});

test('diagnostics only and short search radius both report unresolved collisions',()=>{
  for (const options of [{placement:'check'},{maxShift:0.1}]) {
    const source={...pair(),...options}, layout=compileMap(source);
    const [a,b]=layout.sites.cities.map(coords);
    assert.deepEqual(b,coords(source.cities[1]));
    assert.ok(distance(a,b)<=(options.maxShift??0));
    assert.ok(layout.report.placement.some(r=>r.remaining.length));
  }
});

test('the same pair of seats fits once their models are scaled down',()=>{
  const source={...pair(),placement:'check',cityScale:1};
  source.cities[1].lon=116.6;
  assert.ok(compileMap(source).report.placement.some(r=>r.remaining.length));
  source.cityScale=0.45;
  assert.deepEqual(compileMap(source).report.placement,[]);
});

test('a coastal seat on the Japan extension moves onto dry land within budget',()=>{
  const source={id:'trial',boards:['north','japan'],cityScale:0.7,maxShift:0.6,
    cities:[{key:'a',name:'甲',lon:141.4,lat:42.5,tier:'county'}]};
  const board=boardsFor(source.boards).japan;
  const height=([lon,lat])=>board.heightAt(toX(lon),toZ(lat))-board.sea;
  const layout=compileMap(source), [edit]=layout.report.placement;
  assert.ok(height(coords(source.cities[0]))<0);
  assert.deepEqual(edit.to,coords(layout.sites.cities[0]));
  const [lon,lat]=edit.to, r=board.meta.size['city-county']*source.cityScale/2;
  for (const [dx,dz] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]])
    assert.ok(board.heightAt(toX(lon)+dx,toZ(lat)+dz)>=board.sea+0.02);
  assert.ok(distance(edit.from,edit.to)<=source.maxShift+1e-5);
  assert.deepEqual(edit.remaining,[]);
});
