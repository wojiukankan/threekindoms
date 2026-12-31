import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import {scaleFixture} from '../../tools/simulation/scale_fixture.mjs';
import {canInvade,riotProtected} from '../../mods/vanilla/rulesets/vanilla/balance.js';
import {mods} from '../../engine/mod/runtime.js';

test('184 start, small roster, relative grace periods and saved scenario rules',async()=>{
  const d=await scaleFixture(10,3,20);
  d.start={year:184,month:10};
  d.rules.balance={books:[1,3,5],aging:false};
  G.setData(d);
  const g=G.newGame(0,1,11);
  assert.equal(G.books(g,0),5);
  assert.ok(riotProtected(g));
  await G.run(g,{event:async()=>{},playerTurn:async()=>{g.over={type:'played'};}});
  assert.equal(g.over.type,'played');
  g.year++;g.month=2;
  assert.equal(riotProtected(g),false);
  assert.equal(canInvade(g),false);
  g.month=4;
  assert.equal(canInvade(g),true);
  assert.deepEqual(G.naturalDeaths({...g,year:400},0),[]);
  await mods.install({id:'year'},{register:m=>m.scenarios.register({
    id:'late',start:{year:234},balance:{attackDelay:[0,0,0]},officers:[{id:0,year:220,death:260}]
  })});
  const late=JSON.parse(JSON.stringify(G.newGame(0,0,11,'year/late')));
  assert.equal(G.debutYear(late,0),220);
  assert.equal(late.officers[0].death,260);
  assert.equal(canInvade(late),true);
  assert.equal(G.debutYear(g,0),189);
});
