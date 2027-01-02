import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import { assemble } from '../../engine/core/entity/assembly.js';
import { read } from '../../tools/database/read_base.mjs';
import { buildBundle } from '../../tools/mods/bundle.mjs';
import { unpack } from '../../engine/mod/archive.js';
import { contentReader } from '../../engine/mod/library.js';
import { checkScenario } from '../../tools/scenarios/check_scenario.mjs';
import { setupWar } from '../../engine/core/battle/warcore.js';
import { Field } from '../../engine/core/battle/field.js';
import { portraits } from '../../mods/wojiukankan/gameplay/zhanguo-heroes/art/roster.js';

const root='mods/wojiukankan';
const meta=JSON.parse(readFileSync(root+'/bundle.json'));
const {items}=unpack(buildBundle(meta,root));
const get=contentReader(items,path=>{
  if(path==='maps/index.json') return ['vanilla-30'];
  if(path==='scenarios/index.json') return ['vanilla-189'];
  assert.doesNotMatch(path,/zhanguo/);
  return read(path);
});
const periods=[260,356,318,284,230,'heroes'];
async function open(year) {
  const {data,source,errors}=await assemble(get,{scenario:'zhanguo-'+year});
  assert.deepEqual(errors,[]);
  G.setData(data,source);
  return G.newGame(0,2,37);
}
const id=key=>G.entityId('cities',key);
const officer=key=>G.entityId('officers','zg_'+key);
const sizes=g=>G.playableFactions(g).map(f=>G.citiesOf(g,f.id).length);

test('the shipping archive starts all six campaigns with isolated saves and ordered queues',async()=>{
  assert.deepEqual(meta.scenarios.filter(id=>id.startsWith('zhanguo-')),periods.map(p=>'zhanguo-'+p));
  const slots=new Set();
  const people=new Set();
  for(const year of periods) {
    assert.deepEqual(await checkScenario('zhanguo-'+year),[]);
    const g=await open(year),data=G.data();
    slots.add(G.storageKeys(g).root);
    assert.equal(g.year,1-(year==='heroes'?260:year));
    assert.equal(g.content.scenario,'zhanguo-'+year);
    assert.equal(g.cities.length,72);
    assert.ok(G.upgrade(JSON.parse(JSON.stringify(g))));
    assert.equal(g.balance.aging,year!=='heroes');
    for(const f of G.playableFactions(g)) assert.equal(g.cities[f.city].officers[0],f.ruler);
    for(const c of g.cities) assert.equal(c.officers.length===0,c.faction===G.NONE);
    const queues=[...Object.values(data.search_table),...Object.values(data.join_table)];
    const pending=new Set(queues.flat());
    for(const ids of queues) {
      const years=ids.map(i=>data.officers[i].year);
      assert.deepEqual(years,years.slice().sort((a,b)=>a-b));
    }
    for(const o of data.officers.filter(o=>o.appear!=='absent')) {
      assert.match(o.key,/^zg_/);
      people.add(o.key);
      assert.equal(pending.has(o.id),o.appear!=='initial');
      assert.ok(o.death>=Math.max(g.year+10,o.year));
      assert.ok(o.soldiers<=G.troopCap(g,o.id));
      for(const lang of ['zh-Hans','en','ja']) assert.ok(data.strings[lang]['officer.'+o.key]);
    }
  }
  assert.equal(slots.size,6);
  assert.equal(portraits.length,369);
  assert.deepEqual(new Set(portraits),people);
  const heroes=items.find(item=>item.kind==='mod' && item.id==='zhanguo-heroes');
  try {
    for(const key of people) for(const folder of ['portraits','halfbody','faces']) {
      const path='art/'+folder+'/'+key+'.webp';
      assert.match(heroes.asset(path),/^blob:/,path);
    }
  } finally { heroes.release(); }
});

test('minor states have officers to spare after garrisoning their cities',async()=>{
  const counts={
    356:{zhou:3,lu:3,song:5,zhongshan:4,yue:4,ba:3,shu:6,wei_minor:3},
    318:{zhou:3,lu:3,song:5,zhongshan:4,ba:3,shu:6,wei_minor:3},
    284:{zhou:3,lu:3},
    260:{zhou:3,lu:3}
  };
  for(const [year,states] of Object.entries(counts)) {
    const g=await open(Number(year));
    for(const [key,count] of Object.entries(states)) {
      const cities=G.citiesOf(g,G.entityId('factions','zg_'+key));
      assert.equal(cities.flatMap(c=>c.officers).length,count,year+' '+key);
      assert.ok(cities.every(c=>c.reserve>=0));
    }
  }
});

test('capitals and border deployments change with the era',async()=>{
  let g=await open(356);
  assert.equal(g.factions[0].city,id('yueyang'));
  assert.equal(G.officerCity(g,officer('shang_yang')).id,id('yueyang'));
  assert.equal(G.officerCity(g,officer('sun_bin')).id,G.officerCity(g,officer('tian_ji')).id);
  assert.notEqual(g.cities[id('chengdu')].faction,g.cities[id('jiangzhou')].faction);
  g=await open(318);
  assert.equal(g.factions[0].city,id('xianyang'));
  assert.equal(G.officerCity(g,officer('zhang_yi')).id,id('xianyang'));
  g=await open(284);
  assert.equal(G.officerCity(g,officer('tian_dan')).id,id('jimo'));
  assert.equal(G.officerCity(g,officer('yue_yi')).id,id('julu'));
  assert.equal(g.cities[id('suiyang')].faction,G.entityId('factions','zg_qi'));
  g=await open(230);
  assert.deepEqual(sizes(g),[32,13,9,7,5,5,1]);
  assert.equal(g.factions[0].ruler,officer('ying_zheng'));
  assert.equal(G.officerCity(g,officer('wang_jian')).id,id('yangdi'));
  assert.equal(G.officerCity(g,officer('li_mu')).id,id('wuan'));
  assert.equal(G.officerCity(g,officer('xiang_yan')).id,id('chen'));
});

test('Zhao protects Wuyang without stripping the Qin front or creating extra troops',async()=>{
  for (const [year,names,men,roster,total] of [
    [260,['ping_yuan_jun','mao_sui'],1330,18,15100],
    [230,['si_ma_shang'],765,10,7280],
  ]) {
    const g=await open(year), town=g.cities[id('wuyang')];
    const cities=G.citiesOf(g,G.entityId('factions','zg_zhao'));
    assert.deepEqual(town.officers,names.map(officer));
    assert.equal(G.troopsOf(g,town),men);
    assert.equal(cities.flatMap(c=>c.officers).length,roster);
    assert.equal(cities.reduce((n,c)=>n+G.troopsOf(g,c),0),total);
    assert.ok(cities.every(c=>c.officers.length>0));
    if (year===230) assert.deepEqual(g.cities[id('wuan')].officers,['li_mu','hu_zhe'].map(officer));
    else assert.deepEqual(g.cities[id('handan')].officers,['zhao_xiao_cheng_wang','lin_xiang_ru'].map(officer));
  }
});

test('Changping has full armies, a retreat route and a resumable battlefield',async()=>{
  const g=await open(260);
  assert.deepEqual(sizes(g),[21,14,12,8,7,5,3,1,1]);
  const from=id('yewang'),to=id('changping');
  for(const [town,generals] of [[from,['bai_qi','wang_he']],[to,['lian_po','zhao_kuo']]]) {
    assert.deepEqual(g.cities[town].officers.slice(0,2),generals.map(officer));
    assert.ok(G.troopsOf(g,g.cities[town])>=4000);
  }
  const ids=g.cities[from].officers.slice(0,3);
  const war=setupWar(g,{from,to,ids,commander:ids[0],gold:300,rice:750});
  const field=new Field(g,war,'att');
  assert.ok(field.retreatTargets(field.side('att')[0]).includes(from));
  const restored=Field.restore(g,war,JSON.parse(JSON.stringify(field.snapshot())));
  assert.deepEqual(restored.units,field.units);
});
