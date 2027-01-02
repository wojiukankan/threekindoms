import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readMap} from '../../engine/resources/maps.js';
import {connect,firstHop} from '../../engine/core/entity/roads.js';
import {battleSite,bindBattles,exits} from '../../engine/core/entity/battles.js';
import {read} from '../../tools/database/read_base.mjs';
import {inspect} from '../../tools/maps/map.mjs';
import {placeCities} from '../../tools/maps/placement.mjs';

// Read the new map from this bundle even when the developer has a different mod index.
const root='mods/wojiukankan-zhanguo/';
const local=path=>JSON.parse(readFileSync(root+path,'utf8'));
const layout=await readMap(path=>path.startsWith('maps/china-zhanguo/')?local(path):read(path),'china-zhanguo');
const {manifest,sites,cities,bindings,battles,fields,roads,locales}=layout;
const passes={
  hangu:['yueyang','yiyang'], wuguan:['shangyi','wan'], linjin:['shaoliang','anyi'],
  jingxing:['jinyang','lingshou'], shangdang:['wuan','changping'],
  fangcheng:['yangdi','wan'], jianmen:['jiameng','luocheng']
};

test('Zhanguo places 72 Han-style sites on dry land with localized names',()=>{
  assert.equal(manifest.id,'china-zhanguo');
  assert.deepEqual(inspect(layout),[]);
  assert.equal(cities.length,72);
  assert.equal(manifest.fitMountains,true);
  assert.deepEqual(placeCities(manifest,sites,{cities,placement:'check'}),[]);
  const summary=local('maps/china-zhanguo/'+manifest.labels);
  for (const site of sites.cities) assert.equal(site.style??'han','han');
  for (const lang of ['zh-Hans','en','ja']) {
    const names=cities.map(c=>locales[lang]['city.'+c.key]);
    assert.ok(names.every(name=>name?.trim()));
    assert.equal(new Set(names).size,cities.length,lang);
    assert.ok(summary[manifest.name][lang] && summary[manifest.description][lang]);
  }
});

test('Zhanguo has 128 two-way roads, seven strategic passes and alternate routes',()=>{
  assert.equal(Object.values(roads).flat().length,256);
  assert.deepEqual(sites.cities.filter(c=>c.tier==='pass').map(c=>c.key),Object.keys(passes));
  for (const [key,[a,b]] of Object.entries(passes)) {
    assert.equal(firstHop(k=>roads[k],a,b,()=>true),key);
    assert.deepEqual(roads[a].filter(n=>roads[b].includes(n)),[key]);
  }
  // No town becomes unreachable if any one neighbouring city is lost.
  for (const blocked of Object.keys(roads)) {
    const seen=new Set([roads[blocked][0]]);
    for (const at of seen) for (const next of roads[at]) if (next!==blocked) seen.add(next);
    assert.equal(seen.size,cities.length-1,blocked);
  }
});

test('Zhanguo binds all 256 attack directions and keeps every adjacent retreat available',()=>{
  const data={cities:connect(structuredClone(cities),roads),maps:battles,deploy:fields.deploy,villages:fields.villages};
  bindBattles(data,bindings);
  for (const city of data.cities) {
    const binding=bindings[city.key];
    assert.deepEqual(exits(data,city.id),city.roads);
    for (const from of city.roads) {
      const source=cities[from].key;
      const entry=binding.entries[source];
      assert.ok(Number.isInteger(entry),source+' → '+city.key);
      const {map,dep}=battleSite(data,{city:city.id,from});
      assert.equal(map,battles[binding.terrain]);
      assert.equal(dep,fields.deploy[binding.formation??binding.terrain][entry]);
      assert.ok(dep.attacker.length && dep.defender.length);
    }
  }
});
