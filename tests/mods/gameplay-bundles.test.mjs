import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro} from '../shared/game.mjs';
import {officialOnly,installBundles} from '../shared/gameplay-bundles.mjs';

test('collection plus individual bundles stack study effects once and survive selective uninstall',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&flat',{setup:officialOnly});
  await installBundles(page,['gameplay','mod-growth-stats','mod-skill-demo']);
  const study=()=>page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    const {G}=window.__game, g=G.newGame(4,1,42);
    mods.start(g,true);
    const city=g.cities.find(c=>c.officers.length && G.data().cities[c.id].facilities.school);
    const id=city.officers[0], officer=g.officers[id];
    Object.assign(officer,{int:20,virtue:10,level:1,exp:0});
    city.gold=999;
    G.study(g,city.id,id);
    return [officer.virtue,officer.exp,G.hasSkill('guan_yu','skill-demo/fire_master'),mods.errors];
  });
  const [virtue,exp,skill,errors]=await study();
  assert.equal(virtue,17);
  assert.deepEqual([exp,skill,errors],[100,true,[]]);
  await skipIntro(page);
  await page.locator('[data-mod-manager]').click();
  await page.locator('[data-bundle="gameplay"]').getByText('卸载整合包').click();
  await Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
  await page.waitForFunction(()=>window.__game?.debug);
  assert.deepEqual(await study(),[virtue,0,true,[]]);
  assert.deepEqual(page.errors,[]);
});

test('a single gameplay ZIP retains separate component switches on reload',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&flat',{setup:officialOnly});
  await installBundles(page,['gameplay']);
  const ids=['growth-stats','manual-tactical','domestic-exp','corps'];
  for (const selected of [ids.slice(0,2),ids.slice(2)]) {
    await skipIntro(page);
    await page.locator('[data-mod-manager]').click();
    const dialog=page.locator('[data-modal="mod-manager"]');
    assert.equal(await dialog.locator('[data-bundle]').count(),1);
    for(const id of ids) {
      const button=dialog.locator('[data-mod="'+id+'"]');
      if((await button.getAttribute('aria-pressed')==='true')!==selected.includes(id)) await button.click();
    }
    await Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
    await page.waitForFunction(()=>window.__game?.debug);
    assert.deepEqual(await page.evaluate(async()=>{
      const {mods}=await import('./engine/mod/runtime.js');
      return [...mods.plugins.values()].filter(p=>p.installed).map(p=>p.id).sort();
    }),[...selected].sort());
  }
  assert.deepEqual(page.errors,[]);
});
