import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,newCampaign} from '../shared/game.mjs';
import {officialOnly,installBundles} from '../shared/gameplay-bundles.mjs';

test('both installed bundles expose actual traits, title progress, troop editor and city overview together',async t=>{
  const game=await startGame();
  t.after(()=>game.close());
  const page=await game.open('&flat&fixedseed',{setup:officialOnly});
  page.setDefaultTimeout(15000);
  await installBundles(page,['gameplay','jicki']);
  await newCampaign(page);
  const status=await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    const {g,G}=window.__game,id=G.entityId('officers','guan_yu');
    const before=G.troopCap(g,id);
    for(let n=0;n<3;n++) mods.emit('war.end',g,{
      war:{att:{ids:[id]},def:{ids:[]}},settlement:{loser:'def'},result:{winner:g.player}
    });
    return [before,G.troopCap(g,id),mods.errors];
  });
  assert.deepEqual(status,[1500,1600,[]]);
  await page.locator('[data-plugin-action="city-overview/open"]').waitFor();
  await page.locator('.citypanel .roster .off',{hasText:'关羽'}).click();
  const card=page.locator('.ocard');
  await card.getByRole('button',{name:'兵种编成'}).waitFor();
  assert.match(await card.locator('.ocard-tags').innerText(),/常胜将军/);
  await card.getByRole('button',{name:'军神'}).click();
  const description=page.getByRole('dialog',{name:'军神'});
  assert.match(await description.innerText(),/500.*15%/);
  await description.getByRole('button',{name:'OK'}).click();
  await card.getByRole('button',{name:'封号 · 1/8'}).click();
  const list=page.locator('[data-officer-titles]');
  assert.equal(await list.locator('section').count(),8);
  const text=await list.locator('[data-title="leader"]').innerText();
  assert.match(text,/常胜将军/);
  assert.match(text,/3 \/ 5/);
  assert.match(text,/带兵上限 \+100/);
  const envoy=await list.locator('[data-title="envoy"] small').innerText();
  assert.match(envoy,/人德 \+2.*诱纳判定 \+3.*−15%/);
  assert.deepEqual(await page.evaluate(async()=>(await import('./engine/mod/runtime.js')).mods.errors),[]);
  assert.deepEqual(page.errors,[]);
});
