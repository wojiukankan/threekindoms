import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as G from '../../engine/core/game/game.js';
import {mods} from '../../engine/mod/runtime.js';
import {readOpening} from '../../tools/database/read_base.mjs';
import {cityRows,selectRows} from '../../mods/jicki/gameplay/city-overview/main.js';

G.setData((await readOpening()).data);
const root = new URL('../../mods/jicki/gameplay/city-overview/',import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path,root),'utf8'));
const meta = json('mod.json');
const settings = Object.fromEntries(Object.entries(meta.settings).map(([key,s])=>[key,s.default]));
const context = g => ({game:g,G,settings,cityKnown:()=>false});
const filter = (rows,scope,options={}) => selectRows(rows,{scope,query:'',key:'id',ascending:true,...options}).map(r=>r.id);
afterEach(()=>{ assert.deepEqual(mods.errors,[]); mods.dispose(); });

test('city overview is optional and its warning settings are translated in all three locales',()=>{
  assert.equal(meta.enabledByDefault,false);
  const labels=json(meta.labels);
  for (const key of ['zh-Hans','en','ja']) {
    assert.deepEqual(Object.keys(labels[key]).sort(),Object.keys(labels['zh-Hans']).sort());
    for (const entry of Object.values(meta.settings)) assert.ok(labels[key][entry.name]);
  }
});

test('overview follows scouting even in searches, sort order, formulas and totals',()=>{
  const g=G.newGame(1,1,7), hidden=g.cities[2], visible=g.cities[6];
  hidden.gold=9999;
  g.cities[5].placeholder=true;
  const calls=[];
  const ctx={...context(g),cityKnown:id=>id===visible.id,G:{...G,
    previewCityIncome(game,c,k) { calls.push(c.id); return G.previewCityIncome(game,c,k); },
  }};
  const rows=cityRows(ctx,[]);
  assert.ok(!calls.includes(hidden.id) && calls.includes(visible.id));
  assert.equal(calls.length,2*rows.filter(r=>r.known).length);
  assert.ok(!rows.some(r=>r.id===5));
  assert.deepEqual(Object.keys(rows.find(r=>r.id===2)).sort(),['city','id','known','lord','own','vacant']);
  assert.deepEqual(filter(rows,'all',{query:G.name(hidden.officers[0])}),[]);
  assert.deepEqual(filter(rows,'all',{query:G.cityName(2)}),[2]);
  assert.equal(rows.find(r=>r.id===6).governor,G.name(visible.officers[0]));
  for (const ascending of [true,false]) {
    const order=filter(rows,'all',{key:'gold',ascending});
    assert.ok(order.indexOf(2)>order.indexOf(6));
  }
  assert.equal(rows.find(r=>r.id===0).days,null);
});

test('overview uses actual recruit needs, defender food and net tax quotes without changing the campaign',async()=>{
  await mods.install({id:'overview-fixture'},{register(m) {
    m.modify('officer.troopCap',n=>n+100);
    m.modify('war.foodCost',(n,{war,side,preview})=>side==='def' && preview && war.city===1 ? 20 : n);
    m.modify('city.goldGain',()=>60);
    m.modify('city.statCap',()=>200,{keys:['gold']});
  }});
  const g=G.newGame(1,1,7);
  mods.start(g,false);
  const c=g.cities[1];
  Object.assign(c,{gold:180,rice:125});
  const before=structuredClone(g);
  const row=cityRows(context(g),[]).find(r=>r.id===1);
  assert.equal(row.goldGain,20);
  assert.equal(row.riceGain,G.previewCityIncome(g,c,'rice').gain);
  assert.equal(row.capacity,3300);
  assert.equal(row.shortage,3300-G.troopsOf(g,c)-c.reserve);
  assert.equal(row.pop,c.pop*100);
  assert.equal(row.daily,20);
  assert.equal(row.days,6);
  assert.ok(row.alerts.includes('urgent'));
  assert.deepEqual(g,before);
});

test('frontier, corps, direct, alerts and empty filters respond to local conditions',()=>{
  const g=G.newGame(1,1,7);
  const groups=[{id:3,leader:77,ids:[1,3],policy:'balanced'}];
  const ctx={...context(g),settings:{...Object.fromEntries(Object.keys(settings).map(k=>[k,0])),minOfficers:4}};
  const rows=cityRows(ctx,groups);
  assert.deepEqual(filter(rows,'own'),[1,3,4]);
  assert.deepEqual(filter(rows,'group-3'),[1,3]);
  assert.deepEqual(filter(rows,'direct'),[4]);
  assert.ok(filter(rows,'front').includes(1));
  assert.deepEqual(filter(rows,'all',{issues:true}),[1]);
  assert.deepEqual(filter(rows,'vacant'),G.activeCities(g).filter(c=>c.faction===G.NONE).map(c=>c.id));
  g.factions[g.player].alliance[g.cities[2].faction]=1;
  const allied=cityRows(ctx,groups);
  assert.ok(filter(allied,'rear').includes(1));
  assert.deepEqual(filter(allied,'own',{issues:true}),[]);
});
