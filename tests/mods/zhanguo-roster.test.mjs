import test from 'node:test';
import assert from 'node:assert/strict';
import {readContent} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {mods} from '../../engine/mod/runtime.js';
import {specialCount} from '../../mods/vanilla/rulesets/vanilla/skills.js';
import {strategists} from '../../mods/wojiukankan-zhanguo/gameplay/zhanguo-heroes/strategists.js';

const {data,source}=await readContent({scenario:'zhanguo-heroes'});
G.setData(data,source);
const g=G.newGame(0,1,1);
const cast=data.officers.filter(o=>o.appear!=='absent');

test('all 369 characters are distinct and available in the timeless campaign',()=>{
  assert.equal(cast.length,369);
  assert.equal(new Set(cast.map(o=>o.key)).size,369);
  assert.equal(g.balance.aging,false);
  for (const lang of ['zh-Hans','ja','en']) {
    const names=cast.map(o=>data.strings[lang]['officer.'+o.key]);
    assert.ok(names.every(Boolean));
    if(lang==='zh-Hans') assert.equal(new Set(names).size,369);
  }
  const service=cast.filter(o=>o.appear==='initial');
  assert.equal(new Set(service.map(o=>G.artOf(o.id))).size,168);
  const free=Object.values(data.search_table).flat();
  assert.equal(new Set(free).size,369-168);
  for(const o of cast) {
    assert.match(o.key,/^zg_/);
    assert.ok(G.artOf(o.id)<237);
    assert.equal(o.year,g.year);
    assert.equal(free.includes(o.id),o.appear==='search_city');
  }
});

test('all houses receive eight cities and the same initial forces and resources',()=>{
  const starts=G.playableFactions(g).map(f=>{
    const cities=G.citiesOf(g,f.id);
    assert.equal(cities.length,8);
    assert.equal(cities.flatMap(c=>c.officers).length,24);
    return ['gold','rice','reserve','pop'].map(k=>cities.reduce((n,c)=>n+c[k],0))
      .concat(cities.reduce((n,c)=>n+G.troopsOf(g,c),0));
  });
  assert.equal(starts.length,7);
  assert.deepEqual(starts,Array(7).fill(starts[0]));
  assert.equal(g.cities.filter(c=>c.faction===G.NONE).length,16);
});

test('advanced tactics use the historical officer key and the original level tables',async t=>{
  t.after(()=>mods.dispose());
  await mods.install({id:'zhanguo-heroes'},{register:strategists});
  const count=(key,level)=>specialCount(G.entityId('officers','zg_'+key),level);
  assert.equal(count('sun_bin',3),0);
  assert.equal(count('sun_bin',7),16);
  assert.equal(count('wu_qi',7),15);
  assert.equal(count('han_fei',5),14);
  assert.equal(count('bai_qi',4),12);
  assert.equal(count('ying_zheng',8),0);
  assert.deepEqual(mods.errors,[]);
});
