import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro } from '../shared/game.mjs';

async function installEffects() {
  const {mods} = await import('./engine/mod/runtime.js');
  await mods.install({id:'n03-ui'},{register(mod) {
    mod.warEffects.register({id:'burn',name:'燃烧',days:2,onDay:({loss})=>loss(7)});
    mod.warEffects.register({id:'slow',name:'迟缓',days:1});
  }});
}

test('war status badges survive Continue Battle, count down on the card and roster, and expire',async t=>{
  const server = await startGame({width:1440,height:900});
  t.after(()=>server.close());
  const page = await server.open('&flat&fixedseed');
  page.setDefaultTimeout(15000);
  await page.evaluate(installEffects);
  const {saved,ids} = await page.evaluate(async()=>{
    const {G,debug} = window.__game;
    const {mods} = await import('./engine/mod/runtime.js');
    const {Field} = await import('./engine/core/battle/field.js');
    const {suspend} = await import('./engine/core/save/suspend.js');
    const g = G.newGame(1,1,42);
    g.current = g.player;
    g.monthDone = true;
    mods.start(g,false);
    const ids = g.cities[1].officers.slice(0,2);
    for (const id of [...ids,...g.cities[2].officers]) g.officers[id].soldiers = 500;
    const war = debug.setupWar(g,{from:1,to:2,ids,commander:ids[0],gold:50,rice:200});
    const field = new Field(g,war,'att'), caster=field.side('def')[0];
    field.addWarEffect('n03-ui/burn',{target:field.side('att')[0],caster,days:2});
    field.addWarEffect('n03-ui/slow',{target:'att',caster});
    return {ids,saved:suspend(g,war,field,{side:'att',after:{kind:'att'}})};
  });
  assert.equal(saved,true);
  // Only definitions are reinstalled after reload. Both records come from storage.
  await page.reload();
  await page.waitForFunction(()=>window.__game?.debug);
  await skipIntro(page);
  await page.evaluate(installEffects);
  await page.getByText('继续战斗').click();
  async function waitDay(day) {
    await page.waitForFunction(day=>{
      const w=window.__game.war;
      return w?.field.resumed && w.field.day===day && w.field.turn==='att' &&
        !w.st.busy && !document.querySelector('.banner, .panel.msg, .shade, #fade.on') &&
        document.querySelector('.logbox p') && document.querySelector('.warbar .turn.mine');
    },day);
  }
  await waitDay(1);
  if (!await page.evaluate(()=>window.__game.warRoster.open))
    await page.locator('.warroster .wr-head').click();
  const row = id=>page.locator(`.warroster .wr-row[data-unit="${id}"]`);
  const burn = row(ids[0]).locator('.wr-tag[title^="燃烧"]');
  async function inspectCard(id,expected) {
    await row(id).click();
    const panel = page.locator(`.unitpanel:not(.compare)[data-unit="${id}"]`);
    await panel.waitFor();
    const text = await panel.locator('.chip').allTextContents();
    assert.deepEqual(text.filter(value=>/^(燃烧|迟缓)/.test(value)),expected);
  }
  async function nextDay(day) {
    // Keep the enemy in place so only the test status can inflict a loss.
    await page.evaluate(()=>{
      const w=window.__game.war;
      w.field.pool.def=0;
      w.endTurn();
    });
    await waitDay(day);
  }
  await burn.waitFor();
  assert.equal(await burn.textContent(),'燃');
  assert.equal(await burn.getAttribute('title'),'燃烧（余2日）');
  assert.equal(await row(ids[1]).locator('.wr-tag[title^="燃烧"]').count(),0);
  for (const id of ids) assert.match(await row(id).getAttribute('title'),/迟缓（余1日）/);
  await inspectCard(ids[1],['迟缓（余1日）']);
  await inspectCard(ids[0],['燃烧（余2日）','迟缓（余1日）']);
  await nextDay(2);
  await row(ids[0]).locator('.wr-tag[title="燃烧（余1日）"]').waitFor();
  assert.equal(await page.locator('.warroster .wr-tag[title^="迟缓"]').count(),0);
  await inspectCard(ids[0],['燃烧（余1日）']);
  await nextDay(3);
  await burn.waitFor({state:'detached'});
  await inspectCard(ids[0],[]);
  assert.equal(await row(ids[0]).locator('.wr-num').textContent(),'486');
  assert.equal(await page.locator('.logbox p',{hasText:'燃烧'}).count(),2);
  assert.deepEqual(page.errors,[]);
});
