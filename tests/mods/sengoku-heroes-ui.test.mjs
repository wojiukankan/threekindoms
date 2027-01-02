import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro,closeMessages,resumeCampaign} from '../shared/game.mjs';

async function chooseOkehazama(t,phone=false) {
  const server=await startGame(phone ? {width:667,height:360} : {});
  t.after(()=>server.close());
  const page=await server.open('&flat&fixedseed'+(phone ? '&phone' : ''),{hasTouch:phone});
  page.setDefaultTimeout(20000);
  const press=button=>phone ? button.tap() : button.click();
  await skipIntro(page);
  await press(page.locator('[data-mod-manager]'));
  const manager=page.locator('[data-modal="mod-manager"]');
  const group=manager.locator('[data-mod-group="gameplay"]');
  await press(group.locator('[data-toggle-bundle]'));
  for (const id of ['japan-sengoku-1560','japan-sengoku-heroes'])
    assert.equal(await group.locator('[data-mod="'+id+'"]').getAttribute('aria-pressed'),'true');
  await Promise.all([page.waitForEvent('load'),press(manager.getByText('应用并重新加载'))]);
  await page.waitForFunction(()=>window.__game?.debug);
  await skipIntro(page);
  await press(page.getByText('新的征程'));
  await press(page.locator('[data-campaign="japan-sengoku-1560"]'));
  await press(page.locator('[data-campaign-go]'));
  await page.locator('.ruler').first().waitFor();
  assert.match(await page.locator('.level').first().textContent(),/6个月后可进攻/);
  const wrapped=await page.locator('.ruler .meta b').evaluateAll(nodes=>nodes.filter(n=>
    n.getClientRects().length>1).map(n=>n.innerText));
  assert.deepEqual(wrapped,[]);
  return page;
}

test('Built-in Okehazama campaign shows Nobunaga’s trait and preserves the matchlock squad after loading',async t=>{
  const page=await chooseOkehazama(t);
  await page.locator('.level',{hasText:'LEVEL 1'}).click();
  await page.locator('.ruler',{hasText:'织田信长'}).click();
  await page.locator('.setup-start').click();
  await page.waitForFunction(()=>document.body.dataset.screen==='strategy');
  const stop=closeMessages(page,{aiTurns:true});
  try { await page.locator('.dock').waitFor(); } finally { stop(); }
  await page.locator('.citypanel .roster .off',{hasText:'织田信长'}).click();
  await page.locator('.ocard').getByRole('button',{name:'第六天魔王'}).click();
  const detail=page.getByRole('dialog',{name:'第六天魔王'});
  const copy=await detail.locator('[data-sengoku]').innerText();
  assert.match(copy,/铁炮兵.*1 格.*40%.*25%/);
  assert.match(copy,/射程 5 格.*30%/);
  await detail.getByRole('button',{name:'OK'}).click();
  await page.keyboard.press('Escape');
  await page.locator('.ocard').waitFor({state:'detached'});
  await page.locator('.wikibtn').click();
  await page.locator('.wikitable tbody tr').first().waitFor();
  assert.equal(await page.locator('.wikitable tr.dead').count(),0);
  assert.equal(await page.locator('.wikibar select').first().locator('option').count(),23);
  await page.keyboard.press('Escape');
  await page.locator('.wikitable').waitFor({state:'detached'});

  const state=()=>page.evaluate(async()=>{
    const {g,G}=window.__game,{mods}=await import('./engine/mod/runtime.js');
    const id=g.factions[g.player].ruler;
    return [g.content.scenario,g.year,G.entityKey('officers',id),
      G.troopComposition(g,id).filter(key=>key==='japan-sengoku-heroes/teppo').length,mods.errors];
  });
  const before=await state();
  assert.deepEqual(before,['japan-sengoku-1560',1560,'sg_oda_nobunaga',1,[]]);
  assert.ok(await page.evaluate(()=>window.__game.G.save(window.__game.g,1)));
  await page.reload();
  await page.waitForFunction(()=>window.__game?.debug);
  await resumeCampaign(page);
  assert.deepEqual(await state(),before);
  await page.evaluate(()=>{
    const {G,g,debug}=window.__game;
    debug.quickTactical(g.factions[g.player].ruler,G.entityId('officers','sg_imagawa_yoshimoto'),2);
  });
  const matchlocks=page.locator('.tq-kinds [data-troop="japan-sengoku-heroes/teppo"]');
  await matchlocks.waitFor();
  assert.equal(await matchlocks.innerText(),'铁炮兵 ×1');
  const bar=page.locator('.tk .sb[data-troop="铁"]').first();
  await bar.waitFor({state:'attached'});
  const count=await bar.getAttribute('data-n');
  assert.match(count,/^\d+$/);
  assert.equal(await bar.getAttribute('aria-label'),'铁炮兵 '+count);
  assert.deepEqual(page.errors,[]);
});

test('Okehazama on a landscape phone keeps the final ruler visible and selectable after scrolling',async t=>{
  const page=await chooseOkehazama(t,true);
  const last=page.locator('.ruler').last();
  const name=await last.locator('b').innerText();
  assert.ok(await page.locator('.rulers').evaluate(el=>el.scrollWidth>el.clientWidth));
  await last.tap();
  assert.equal(await last.getAttribute('aria-pressed'),'true');
  assert.ok((await page.locator('.setup-start').innerText()).includes(name));
  assert.ok(await last.evaluate(el=>{
    const row=el.parentElement.getBoundingClientRect(),box=el.getBoundingClientRect();
    return box.left>=row.left && box.right<=row.right && box.top>=0 && box.bottom<=innerHeight;
  }));
  assert.deepEqual(page.errors,[]);
});
