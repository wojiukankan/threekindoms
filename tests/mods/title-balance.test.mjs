import test, {afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {mods} from '../../engine/mod/runtime.js';
import {successRate} from '../../mods/vanilla/rulesets/vanilla/command-hooks.js';
import {govern} from '../../mods/wojiukankan/gameplay/corps/policy.js';
import * as titles from '../../mods/wojiukankan/gameplay/officer-titles/main.js';

G.setData((await readOpening()).data);
mods.services.G=G;
afterEach(()=>{assert.deepEqual(mods.errors,[]);mods.dispose();});

async function setup() {
  await mods.install({id:'officer-titles'},titles);
  const g=G.newGame(1,1,37), c=g.cities[3];
  mods.start(g,false);
  const held=mods.context(mods.plugins.get('officer-titles'),g).titles;
  return {g,c,held,id:c.officers[0],target:g.cities[2].officers[1]};
}

test('all eight titles upgrade exactly at each threshold, including combined records',async()=>{
  const {g,id,held}=await setup();
  const rows=[
    ['leader','war.victories',[2,5,10]],
    ['champion','duel.wins',[1,3,6]],
    ['vanguard','battle.kills',[1000,3000,8000]],
    ['defender','war.defended',[1,3,5]],
    ['advisor','strategy.hits',[5,15,40]],
    ['minister','civil.land',[10,25,60]],
    ['envoy','mission.hire',[1,3,6]],
    ['governor','office.governor',[6,24,48]],
  ];
  for (let rank=1;rank<=3;rank++) {
    for (const delta of [-1,0]) {
      const record=Object.fromEntries(rows.map(([,key,goals])=>[key,goals[rank-1]+delta]));
      if (rank>1) {
        record['mission.lure']=1;record['mission.hire']--;
        record['civil.pop']=3;record['civil.land']-=3;
      }
      g.officerStats={[id]:record};
      mods.start(g,true);
      for (const [key] of rows) assert.equal(held.getLevel(id,key),rank+delta,key);
    }
    assert.equal(G.troopCap(g,id),1000+rank*100);
    assert.equal(G.officerStat(g,id,'war'),g.officers[id].war+rank*2);
    assert.equal(G.officerStat(g,id,'int'),g.officers[id].int+rank*2);
    const hit=castleDef=>mods.modify('battle.damage',g,100,{targetOfficerId:id,target:{side:'d'},battle:{castleDef}});
    assert.equal(hit(true),100-rank*8);
    assert.equal(hit(false),100);
  }
});

test('old saves keep awarded ranks when civil and tenure goals move up',async()=>{
  const {g,id,held}=await setup();
  held.grant(id,'minister',2);
  held.grant(id,'governor',3);
  g.officerStats={[id]:{'civil.land':15,'office.governor':36,'war.victories':5}};
  const copy=structuredClone(g);
  mods.start(copy,true);
  const saved=mods.context(mods.plugins.get('officer-titles'),copy).titles;
  assert.equal(saved.getLevel(id,'minister'),2);
  assert.equal(saved.getLevel(id,'governor'),3);
  assert.equal(saved.getLevel(id,'leader'),2);
});

test('envoy only boosts eligible lure rolls, including AI, without changing other missions',async()=>{
  const {g,c,held,id,target}=await setup();
  const who=g.officers[target];
  const rate=(loyalty,source='player',action='lure',executor=id)=>{
    who.loyalty=loyalty;
    return successRate(g,1,action,c,executor,target,source);
  };
  for (const [count,rank] of [[1,1],[3,2],[6,3]]) {
    for (let n=g.officerStats?.[id]?.['mission.lure']??0;n<count;n++)
      mods.emit('mission.success',g,{executor:id,action:'lure'});
    assert.equal(held.getLevel(id,'envoy'),rank);
    assert.equal(G.officerStat(g,id,'virtue'),g.officers[id].virtue+2*rank);
    assert.equal(rate(75),1+3*rank);
    assert.equal(rate(76),1);
    assert.equal(rate(69,'ai'),1+3*rank);
    assert.equal(rate(70,'ai'),1);
    assert.equal(rate(60,'player','sow'),1);
    assert.equal(rate(60,'player','lure',c.officers[1]),1);
  }
  who.loyalty=76;
  g.seed=35; // Even a zero roll cannot bring a target above the last loyalty band.
  assert.equal(G.lure(g,c.id,id,target).failed,true);
  who.loyalty=75;
  g.seed=53; // Rolls 5. The natural threshold is below 5 even with the virtue bonus.
  assert.equal(G.lure(g,c.id,id,target).joined,target);
});

test('paid search shows the final fee but retains the base price for a single discount on acceptance',async()=>{
  const {g,c,id,held}=await setup();
  for (const [rank,expected] of [[0,62],[1,52],[2,43],[3,34]]) {
    if (rank) held.grant(id,'envoy',rank);
    g.seed=1;
    const offer=G.search(g,c.id,id);
    assert.equal(offer.price,62);
    assert.ok(offer.msg.includes(String(expected)));
    assert.equal(G.commandCost(g,offer.price,'hire',c,id),expected);
    assert.equal(G.commandCost(g,offer.price,'hire',c,c.officers[1]),62);
    assert.equal(G.commandCost(g,offer.price,'develop',c,id),62);
    if (rank===3) {
      c.gold=expected-1;
      assert.equal(G.hire(g,c.id,offer.offer,offer.price,id).ok,false);
      assert.equal(g.officerStats?.[id]?.['mission.hire'],undefined);
      c.gold=expected;
      assert.equal(G.hire(g,c.id,offer.offer,offer.price,id).joined,offer.offer);
      assert.equal(c.gold,0);
      assert.equal(g.officerStats[id]['mission.hire'],1);
    }
  }
});

test('a corps can afford a hire with only the discounted price in its treasury',async()=>{
  const {g,c,id,held}=await setup();
  const candidate=G.searchQueue(c.id)[0];
  Object.assign(g.officers[candidate],{hp:40,war:40,int:43}); // 41 base, 22 at rank III.
  Object.assign(c,{gold:22,gov:70});
  held.grant(id,'envoy',3);
  g.seed=1;
  const result=govern({game:g,G},{leader:id,ids:[c.id],policy:'civil'});
  assert.equal(result.failed,false);
  assert.ok(c.officers.includes(candidate));
  assert.equal(c.gold,0);
  assert.equal(g.officerStats[id]['mission.hire'],1);
});
