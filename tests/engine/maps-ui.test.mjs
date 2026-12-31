import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,newCampaign} from '../shared/game.mjs';

for (const view of ['&flat','']) test('independent ten-city layer '+(view?'flat':'3D'),async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const terrain=[];
  const page=await server.open('&scenario=sample-10&fixedseed'+view,{setup:async ctx=>{
    ctx.on('response',r=>{if (r.url().includes('/flat/terrain/') && r.ok()) terrain.push(r.url());});
  }});
  await newCampaign(page);
  const result=await page.evaluate(async()=>{
    const {strategy:s,g,G}=window.__game;
    s.roads(true); s.territory(true);
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    const valid=g.cities.every(({id})=>{
      s.select(id);
      const {x,y}=s.screenOfCity(id);
      return !!s.tagOf(id) && Number.isFinite(x+y);
    });
    return [g.cities.length,!!s.flat,valid,s.world?.cities?.length??null,
      G.save(g,1) && G.load(1)?.cities.length,!s.tagOf(10)];
  });
  assert.deepEqual(result,[10,!!view,true,view?null:10,10,true]);
  assert.equal(terrain.length>0,!!view);
  assert.deepEqual(page.errors,[]);
});
