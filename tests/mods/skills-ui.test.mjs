import {officialOnly,installBundles} from '../shared/gameplay-bundles.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame, resumeCampaign, closeMessages, castGo} from '../shared/game.mjs';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';

test('skill demo loads into an old campaign, casts through the UI and can be disabled',async t=>{
  G.setData((await readOpening()).data);
  const old=Object.assign(G.newGame(4,1,42),{current:4,monthDone:true,slot:1,savedAt:1000});
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&flat&fixedseed',{save:JSON.stringify(old),setup:officialOnly});
  await installBundles(page,['mod-skill-demo']);
  await resumeCampaign(page);
  const active=await page.evaluate(async()=>{
    (await import('./engine/ui/pace.js')).setPace(4);
    const {g,G,debug}=window.__game, home=g.factions[g.player].city;
    const id=G.entityId('officers','guan_yu');
    if (!G.hasSkill(id,'skill-demo/fire_master')) return false;
    const to=G.roads(home).map(n=>g.cities[n]).find(c=>c.faction!==g.player && c.officers.length);
    for (const i of [id,...to.officers]) g.officers[i].soldiers=500;
    debug.fieldWar(debug.setupWar(g,{from:home,to:to.id,ids:[id],commander:id,gold:100,rice:5000}),'att');
    return true;
  });
  assert.ok(active);
  const stop=closeMessages(page);
  try {
    await page.waitForFunction(()=>window.__game.war?.finishDeploy!=null);
    await page.waitForTimeout(2500);
    await page.evaluate(()=>window.__game.war.finishDeploy());
    await page.waitForFunction(()=>!document.querySelector('.banner, .panel.msg') && window.__game.war.field.turn==='att');
  } finally { stop(); }
  await page.evaluate(()=>{
    const w=window.__game.war,f=w.field,u=f.side('att')[0],v=f.side('def')[0];
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      if(f.inside(u.x+dx,u.y+dy) && !f.unitAt(u.x+dx,u.y+dy)){
        v.x=u.x+dx; v.y=u.y+dy; break;
      }
    }
    f.pool.att=10;
    w.clickCell(u.x,u.y); w.openStrategies();
  });
  await page.locator('[data-sid="skill-demo/spark"]').click({timeout:8000});
  await page.evaluate(()=>{
    const w=window.__game.war,v=w.field.side('def')[0];
    w.clickCell(v.x,v.y);
  });
  await castGo(page);
  await page.waitForFunction(()=>{
    const w=window.__game.war,f=w.field;
    return !w.st.busy && f.pool.att===4 && f.O(f.side('def')[0].id).soldiers===450;
  });
  assert.deepEqual(page.errors,[]);
  const without=await server.open('&flat&fixedseed',{save:JSON.stringify(old)});
  await resumeCampaign(without);
  assert.equal(await without.evaluate(()=>window.__game.G.hasSkill('guan_yu','skill-demo/fire_master')),false);
});
