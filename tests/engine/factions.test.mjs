import test from 'node:test';
import assert from 'node:assert/strict';
import {scaleFixture} from '../../tools/simulation/scale_fixture.mjs';
import * as G from '../../engine/core/game/game.js';
import {aiProfile} from '../../mods/vanilla/rulesets/vanilla/realm.js';
import {duelLoot} from '../../mods/vanilla/rulesets/vanilla/battle/tactical.js';

for (const count of [3,7,12]) test(count+' houses take one turn each, no neutral diplomacy',async()=>{
  const d=await scaleFixture(count*3,count,180);
  d.factions[0].like=3;
  d.factions[0].alliance={1:5,7:5};
  d.factions[0].heirs=[count*3];
  d.rules.turn_orders=[[0,7,0]];
  G.setData(d);
  const g=G.newGame(-1,1,189);
  assert.equal(aiProfile(g,d,0),3);
  assert.equal(g.factions[1].alliance[0],5);
  assert.ok(!g.factions[0].alliance[7]);
  assert.equal(G.autoHeir(g,0),count*3);
  assert.equal(duelLoot(g,0,173,()=>0),null);
  const seen=[];
  await G.run(g,{event:async()=>{},aiTurn:async f=>{
    seen.push(f); if(seen.length===count) g.over={};
  }});
  assert.deepEqual(seen,G.playableFactions(d).map(f=>f.id));
  assert.equal(g.month,0);
});
