import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { startGame, skipIntro, closeMessages, zipOf } from '../shared/game.mjs';

test('two ZIP mods, campaign switches, district selection on strategy map and saved orders', async () => {
  const server = await startGame({width:915,height:480});
  try {
    const page = await server.open('');
    await skipIntro(page);
    await page.locator('[data-mod-manager]').click();
    const files = ['corps','domestic-exp'].map(id => {
      const root = 'mods/' + id + '/';
      const paths = readdirSync(root).filter(p => /\.(js|json)$/.test(p)).concat('locales/strings.json');
      return {name:id+'.zip',mimeType:'application/zip',buffer:zipOf(Object.fromEntries(paths.map(p => [p,readFileSync(root+p)])))};
    });
    await page.locator('[data-modal="mod-manager"] input[type=file]').setInputFiles(files);
    await page.getByText('卸载 ZIP').nth(1).waitFor();
    await Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
    await page.waitForFunction(() => window.__game?.debug);
    await skipIntro(page);
    await page.getByText('新的征程').click();
    for (const secret of ['corps/autonomy','domestic-exp/experience']) await page.locator('[data-secret="'+secret+'"]').click();
    await page.locator('.ruler',{hasText:'袁绍'}).dblclick();
    await page.waitForFunction(() => document.body.dataset.screen === 'strategy');
    const stop = closeMessages(page,{aiTurns:true});
    try { await page.waitForSelector('.dock'); } finally { stop(); }
    await page.locator('[data-plugin-action="corps/manage"]').click();
    await page.getByText('新建军团',{exact:true}).click();
    await page.locator('.mappick [data-cid="1"]').click();
    await page.locator('.mappick .end').click();
    await page.getByText('下达任务',{exact:true}).click();
    await page.locator('[data-modal="corps"] .foot').getByText('关闭').click();
    assert.deepEqual(await page.evaluate(async () => {
      const {G,g}=window.__game, {mods}=await import('./engine/mod/runtime.js');
      G.save(g,1);
      const save = G.load(1), a = save.mods.corps.data.groups[0];
      return [a.ids,a.books,a.orders[0].amount,save.mods['domestic-exp'].secrets.experience,mods.errors];
    }),[[1],0,100,true,[]]);
    assert.deepEqual(page.errors,[]);
  } finally { await server.close(); }
});
