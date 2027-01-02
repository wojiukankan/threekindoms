import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import {assemble} from '../../engine/core/entity/assembly.js';
import {read} from '../../tools/database/read_base.mjs';
import {buildBundle} from '../../tools/mods/bundle.mjs';
import {unpack} from '../../engine/mod/archive.js';
import {contentReader} from '../../engine/mod/library.js';
import {checkScenario} from '../../tools/scenarios/check_scenario.mjs';
import {setupWar} from '../../engine/core/battle/warcore.js';
import {Field} from '../../engine/core/battle/field.js';
import {placeCities} from '../../tools/maps/placement.mjs';
import {portraits} from '../../mods/wojiukankan/gameplay/japan-sengoku-heroes/art/roster.js';
import {readMap} from '../../engine/resources/maps.js';

const dir='mods/wojiukankan';
const meta=JSON.parse(readFileSync(dir+'/bundle.json'));
const {items}=unpack(buildBundle(meta,dir));
// Read Japan exclusively from the distributable archive, using only the base
// game's assets, templates and default map from disk.
const get=contentReader(items,path=>{
  if (path==='maps/index.json') return ['vanilla-30'];
  if (path==='scenarios/index.json') return ['vanilla-189'];
  assert.doesNotMatch(path,/sengoku/);
  return read(path);
});
async function open(year) {
  const {data,source,errors}=await assemble(get,{scenario:'japan-sengoku-'+year});
  assert.deepEqual(errors,[]);
  G.setData(data,source);
  return G.newGame(0,1,37);
}
const city=key=>G.entityId('cities',key);
const clan=key=>G.entityId('factions','sg_'+key);
const person=key=>G.entityId('officers','sg_'+key);

test('Sengoku ZIP includes a connected island map and deployments in both directions',async()=>{
  const {manifest,sites,cities,roads,bindings}=await readMap(get,'japan-sengoku');
  assert.equal(sites.cities.length,68);
  assert.deepEqual(placeCities(manifest,sites,{cities,placement:'check'}),[]);
  const reached=new Set(['matsumae']);
  let count=0;
  for (const key of reached) for (const other of roads[key]) {
    reached.add(other);
    assert.ok(roads[other].includes(key));
    assert.ok(Number.isInteger(bindings[key].entries[other]));
    count++;
  }
  assert.equal(reached.size,68);
  assert.equal(count,232);
  const g=await open(1560);
  const from=city('matsumae'),to=city('hirosaki'),ids=g.cities[from].officers.slice(1);
  assert.equal(G.routeStep(from,city('kagoshima')),to);
  const war=setupWar(g,{from,to,ids,commander:ids[0],gold:100,rice:300});
  const battle=new Field(g,war,'att');
  assert.deepEqual(battle.map,G.data().maps[to]);
  assert.ok(battle.retreatTargets(battle.side('att')[0]).includes(from));
  const restored=Field.restore(g,war,JSON.parse(JSON.stringify(battle.snapshot())));
  assert.deepEqual(restored.units,battle.units);
});

test('Five campaigns have separate saves, localized casts, and ordered debut queues',async()=>{
  const saves=new Set(),people=new Set();
  assert.ok(items.some(x=>x.kind==='mod' && x.id==='japan-sengoku-heroes'));
  for(const year of [1551,1560,1570,1582,1600]) {
    const id='japan-sengoku-'+year;
    assert.deepEqual(await checkScenario(id),[]);
    assert.deepEqual(items.find(p=>p.id===id).meta.dependencies,['japan-sengoku-heroes']);
    const g=await open(year),data=G.data();
    saves.add(G.storageKeys(g).root);
    assert.equal(g.year,year);
    assert.equal(g.content.scenario,id);
    assert.equal(g.cities.length,68);
    assert.equal(G.playableFactions(g).length,[1570,1582].includes(year)?20:22);
    for (const f of G.playableFactions(g)) {
      assert.equal(g.cities[f.city].officers[0],f.ruler);
      assert.ok(G.servingOfficers(g,f.id).length>=2);
    }
    for (const c of g.cities) assert.equal(c.faction===G.NONE,c.officers.length===0);
    for (const queue of [...Object.values(data.join_table),...Object.values(data.search_table)]) {
      const years=queue.map(i=>data.officers[i].year);
      assert.deepEqual(years,years.slice().sort((a,b)=>a-b));
    }
    for(const o of data.officers.filter(o=>o.appear!=='absent')) {
      assert.match(o.key,/^sg_/);
      people.add(o.key);
      for(const lang of ['zh-Hans','en','ja']) assert.ok(data.strings[lang]['officer.'+o.key]);
      assert.ok(G.artOf(o.id)<237);
      assert.ok(o.soldiers<=G.troopCap(g,o.id));
    }
  }
  assert.equal(people.size,350);
  assert.deepEqual(new Set(portraits),people);
  const heroes=items.find(item=>item.id==='japan-sengoku-heroes');
  try {
    for(const key of people) for(const folder of ['portraits','halfbody','faces']) {
      const path='art/'+folder+'/'+key+'.webp';
      assert.match(heroes.asset(path),/^blob:/,path);
    }
  } finally { heroes.release(); }
  assert.equal(saves.size,5);
});

test('The era determines which houses, alliances and armies control the front',async()=>{
  let g=await open(1551);
  assert.equal(G.citiesOf(g,clan('oda')).length,1);
  assert.equal(G.relationship(g,clan('oda'),clan('saito')),12);
  assert.equal(G.debutYear(g,person('toyotomi_hideyoshi')),1554);
  g=await open(1560);
  const east=g.cities[city('okazaki')],west=g.cities[city('kiyosu')];
  assert.equal(east.officers[0],person('imagawa_yoshimoto'));
  assert.ok(east.officers.includes(person('tokugawa_ieyasu')));
  assert.equal(west.officers[0],person('oda_nobunaga'));
  assert.ok(east.officers.length>=west.officers.length+3);
  assert.ok(G.roads(east.id).includes(west.id));
  g=await open(1570);
  const league=['asai','asakura','miyoshi','honganji'].map(clan);
  for (const a of league) for (const b of league)
    if (a!==b) assert.equal(G.relationship(g,a,b),24);
  assert.equal(G.relationship(g,clan('oda'),clan('tokugawa')),30);
  g=await open(1582);
  assert.equal(person('oda_nobunaga'),undefined);
  assert.equal(g.cities[city('kyoto')].officers[0],person('akechi_mitsuhide'));
  assert.equal(g.cities[city('himeji')].officers[0],person('toyotomi_hideyoshi'));
  g=await open(1600);
  assert.equal(g.cities[city('sekigahara')].faction,clan('ishida'));
  assert.equal(g.cities[city('gifu')].faction,clan('tokugawa'));
  assert.equal(G.factionOf(g,person('sanada_yukimura')),clan('sanada'));
  assert.equal(G.factionOf(g,person('sanada_nobuyuki')),clan('tokugawa'));
  for (const [key,n] of [['tokugawa',12],['ishida',7],['satake',0]])
    assert.equal(g.factions[clan(key)].alliance.filter(Boolean).length,n);
  assert.equal(G.relationship(g,clan('tokugawa'),clan('ishida')),0);
});
