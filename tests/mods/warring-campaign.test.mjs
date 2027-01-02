import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import {mods} from '../../engine/mod/runtime.js';
import {readContent} from '../../tools/database/read_base.mjs';
import {mortality,replenish} from '../../mods/vanilla/rulesets/vanilla/warring.js';
import {prepareCampaign} from '../../mods/vanilla/rulesets/vanilla/turn/campaign.js';

async function open(scenario) {
  const {data,source}=await readContent({scenario});
  G.setData(data,source);
  return G.newGame(1,1,11231);
}

for (const scenario of ['zhanguo-230','japan-sengoku-1600']) {
  test(scenario+' player goes first once, every house still acts exactly once',async()=>{
    const g=await open(scenario);
    const turns=[], order=g.realm?.turnOrder ?? G.data().rules.turn_orders[g.order];
    const month=g.month;
    const visit=f=>{
      if (g.month!==month) {
        assert.equal(f,order[0]);
        assert.equal(g.realm.firstOrder,undefined);
        g.over={type:'stop'};
      } else turns.push(f);
      g.books=0;
    };
    await G.run(g,{event:async()=>{},aiTurn:visit,playerTurn:visit});
    assert.deepEqual(turns,[1,...order.filter(f=>f!==1)]);
  });

  test(scenario+' annual recruits survive a cold load with names, portraits and no extra soldiers',async()=>{
    const g=await open(scenario), n=g.officers.length;
    const count=g.officers.filter(o=>o.status===G.SERVING).length;
    const ref=structuredClone(g);
    replenish(g);
    const extra=g.officers.slice(n);
    assert.equal(extra.length,count<90 ? 20 : count<120 ? 12 : count<150 ? 8 : count<180 ? 4 : 0);
    assert.equal(new Set(extra.map(o=>G.name(o.id))).size,extra.length);
    assert.ok(extra.some(o=>o.status===G.RONIN));
    assert.ok(extra.some(o=>o.status===G.SERVING));
    for (const o of extra) {
      assert.ok(o.war>=35 && o.war<=78 && o.int>=35 && o.int<=78 && o.soldiers===0);
      assert.equal(g.cities[o.loc].officers.includes(o.id),o.status===G.SERVING);
    }
    replenish(ref);
    assert.deepEqual(g,ref);
    const copy=JSON.parse(JSON.stringify(g));
    await open(scenario);
    G.registerClones(copy);
    for (const o of extra) {
      assert.equal(G.name(o.id),o.localName);
      assert.equal(G.artOf(o.id),o.art);
      assert.equal(G.debutInfo(o.id,copy).kind,'local');
      assert.ok(G.nameMatches(o.id,o.localName));
    }
    assert.equal(G.newGame(1,1,1).officers.length,n);
  });
}

// Simulate another allocation taking the last slot during the same annual batch.
for (const event of ['officer.recruited','officer.beforeRecruit']) {
  test('annual recruits respect capacity changed during '+event,async t=>{
    const g=await open('zhanguo-230'), start=g.officers.length;
    const ids=g.cities.flatMap(c=>c.officers);
    const first=g.cities[g.factions[1].city], second=g.cities[g.factions[2].city];
    const queued=event==='officer.recruited';
    const targets=queued ? [first,second] : [first];
    for (const c of g.cities) {
      if (targets.includes(c)) c.officers=ids.splice(0,9);
      else { c.faction=G.NONE; c.officers=[]; }
    }
    let filled;
    t.mock.method(mods,'emit',(type,game,{city})=>{
      if (type!==event || filled) return;
      filled=queued ? targets.find(c=>c!==city) : city;
      filled.officers.push(ids.shift());
    });
    const joined=replenish(g);
    assert.ok(filled);
    assert.ok(targets.every(c=>c.officers.length===10));
    assert.equal(g.officers.length,start+1);
    const newcomer=g.officers[start];
    if (queued) assert.equal(newcomer.status,G.SERVING);
    else {
      assert.equal(newcomer.status,G.RONIN);
      assert.ok(!filled.officers.includes(newcomer.id));
      assert.deepEqual(joined,[]);
    }
  });
}

test('mortality bands count serving officers, not the historical debut pool',async()=>{
  const g=await open('zhanguo-260');
  for (const [n,rate] of [[89,.1],[90,.25],[120,.5],[150,.8],[180,1]]) {
    g.officers.forEach((o,i)=>o.status=i<n ? G.SERVING : G.UNAPPEARED);
    assert.equal(mortality(g),rate);
  }
  const all=await open('zhanguo-heroes');
  all.year+=200;
  assert.deepEqual(G.naturalDeaths(all,1),[]);
  const vanilla=await open('vanilla-189'), before=structuredClone(vanilla);
  replenish(vanilla);
  assert.equal(mortality(vanilla),1);
  assert.deepEqual(vanilla,before);
});

test('a two-officer army can occupy an empty city and must leave a real governor',async()=>{
  const g=await open('zhanguo-230'), f=3;
  const src=g.cities[g.factions[f].city], target=g.cities[G.roads(src.id)[0]];
  const ruler=g.factions[f].ruler;
  const id=src.officers.find(i=>i!==ruler);
  assert.ok(id!=null);
  for (const c of G.citiesOf(g,f)) if (c!==src) c.faction=0;
  src.officers=[ruler,id]; src.rice=500; src.gold=500;
  target.faction=G.NONE; target.officers=[];
  g.officers[id].loyalty=100;
  const move=()=>assert.fail('no other city to draw from');
  const prepare=()=>prepareCampaign(g,f,G.rng(g),()=>true,null,move,()=>true);
  prepare();
  assert.deepEqual(src.officers,[ruler]);
  assert.deepEqual(target.officers,[id]);
  assert.equal(target.faction,f);
  assert.ok(src.rice<500);
});
