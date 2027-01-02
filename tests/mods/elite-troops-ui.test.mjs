import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, newCampaign } from '../shared/game.mjs';

test('elite troops editor restricts new choices by original rank and remembers reserves in saves', async t => {
  const server = await startGame();
  t.after(() => server.close());
  const page = await server.open('&flat&fixedseed', {
    setup:ctx => ctx.addInitScript(() => localStorage.setItem('hd2d-plugins-v1',
      JSON.stringify({'elite-troops':{enabled:true}}))),
  });
  await newCampaign(page);
  await page.evaluate(() => {
    const { G, g } = window.__game;
    Object.assign(g.officers[38], { war:97, level:2, soldiers:700 });
    G.setTroopComposition(g,38,[null,null,null,null,null,null,null,null,null,'old/guard'],'elite-troops');
  });
  await page.locator('.citypanel .roster .off',{hasText:'关羽'}).click();
  const open = page.getByRole('button',{name:'兵种编成'}), panel = page.getByRole('dialog',{name:'兵种编成'});
  const slot = i => panel.locator('[data-elite-slot="'+i+'"]');
  const options = i => slot(i).locator('option').evaluateAll(rows => rows.map(row => row.value));
  await open.click();
  await slot(1).waitFor();
  assert.match(await panel.innerText(),/走 1 步或原地连攻 2 次.*击灭目标后才能换目标/);
  assert.match(await panel.innerText(),/行动 2 次.*最多远射 1 次.*飞将.*铁骑.*再射/);
  assert.deepEqual(await options(1),['','inf','elite-troops/heavy']);
  assert.deepEqual(await options(5),['','inf','elite-troops/heavy','arc','elite-troops/crossbow']);
  assert.deepEqual(await options(9),['','arc','elite-troops/crossbow','cav','elite-troops/horsebow']);
  assert.equal(await slot(10).inputValue(),'old/guard');
  await slot(1).selectOption('inf');
  await slot(5).selectOption('elite-troops/heavy');
  await slot(9).selectOption('elite-troops/crossbow');
  await panel.getByRole('button',{name:'OK'}).click();
  await open.click();
  assert.equal(await slot(9).inputValue(),'elite-troops/crossbow');
  assert.match(await panel.locator('.live').innerText(),/重步兵 ×1/);
  const saved = await page.evaluate(() => {
    const {g,G} = window.__game;
    G.save(g,1);
    return G.savedTroopComposition(G.load(1),38,'elite-troops');
  });
  assert.deepEqual(saved,['inf',null,null,null,'elite-troops/heavy',null,null,null,'elite-troops/crossbow','old/guard']);
  await panel.getByRole('button',{name:'全部恢复自动'}).click();
  assert.equal(await slot(5).inputValue(),'');
  assert.deepEqual(await page.evaluate(async () => {
    const {g,G} = window.__game, {mods} = await import('./engine/mod/runtime.js');
    return [G.savedTroopComposition(g,38,'elite-troops'), mods.errors];
  }),[[],[]]);
  assert.deepEqual(page.errors,[]);
});
