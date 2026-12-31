import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame,skipIntro,closeMessages } from '../shared/game.mjs';

test('scenario selector, HUD, markers and developer panel use one campaign',async()=>{
  const server=await startGame();
  try {
    const page=await server.open('&modDebug=1');
    await skipIntro(page);
    await page.evaluate(async()=>{
      const {mods}=await import('./engine/mod/runtime.js');
      await mods.install({id:'ui-test',version:'1'}, {register(m){
        m.scenarios.register({id:'demo',name:'Demo',start:{year:191}});
        m.ui.hud.widgets(({game})=>'HUD-'+game.year);
        m.ui.map.markers(()=>[{cityId:1,label:'Marker'}]);
        m.modify('faction.bookCount',n=>n+1);
      }});
    });
    await page.getByText('新的征程').click();
    await page.locator('[data-scenario]').selectOption('ui-test/demo');
    await page.locator('.ruler',{hasText:'刘备'}).dblclick();
    await page.waitForFunction(()=>document.body.dataset.screen==='strategy');
    const stop=closeMessages(page,{aiTurns:true});
    try { await page.waitForSelector('.dock'); } finally { stop(); }
    assert.equal(await page.evaluate(()=>window.__game.g.scenario),'ui-test/demo');
    assert.match(await page.locator('.topbar').innerText(),/HUD-191/);
    assert.equal(await page.locator('.mod-map').textContent(),'Marker');
    await page.locator('.sysmenu-btn').click();
    await page.getByText('MOD 调试',{exact:true}).click();
    const dialog=page.locator('[data-modal="mod-debug"]');
    assert.match(await dialog.innerText(),/ui-test/);
    await dialog.locator('[data-debug="hooks"]').click();
    assert.match(await dialog.innerText(),/modify:faction.bookCount/);
    await dialog.locator('[data-debug="data"]').click();
    assert.match(await dialog.innerText(),/ui-test/);
    assert.deepEqual(page.errors,[]);
  } finally { await server.close(); }
});
