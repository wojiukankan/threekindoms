import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro} from '../shared/game.mjs';

// Exercise the real shaders on the installed board, with synthetic large owner IDs.
for (const [count,width,height] of [[26,1280,800],[30,844,390],[40,1280,800]]) {
  test('territory and opening list with '+count+' houses',async()=>{
    const server=await startGame({width,height});
    try {
      const errors=[];
      const page=await server.open('',{hasTouch:width<900,setup:async ctx=>{
        ctx.on('page',p=>p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|GL_INVALID/.test(m.text())) errors.push(m.text());}));
        await ctx.route('**/scenarios/vanilla-189/scenario.json',async route=>{
          const reply=await route.fetch(), body=await reply.json();
          body.factions.push({id:7,placeholder:true,ruler:null});
          for(let id=8;id<=count;id++) body.factions.push({id,key:'test_'+id,ruler:id,like:id%7});
          await route.fulfill({response:reply,json:body});
        });
      }});
      await skipIntro(page);
      const palette=await page.evaluate(count=>{
        const {G,strategy}=window.__game;
        const g=G.newGame(4,1,17);
        for(const id of [15,16,25,count]) g.cities[id%30].faction=id;
        strategy.refresh(g); strategy.territory(true);
        return [15,16,25,count].map(G.factionColor);
      },count);
      assert.equal(new Set(palette).size,4);
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      await page.getByText('新的征程').click();
      const houses=page.locator('.ruler');
      assert.equal(await houses.count(),count);
      await houses.last().scrollIntoViewIfNeeded();
      await houses.last().click();
      assert.equal(await houses.last().getAttribute('aria-pressed'),'true');
      assert.deepEqual([...page.errors,...errors],[]);
    } finally { await server.close(); }
  });
}
