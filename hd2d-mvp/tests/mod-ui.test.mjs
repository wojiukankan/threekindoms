import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, closeMessages } from './game.mjs';

test('enable growth in manager, reload, pick secret and play with a data pack', async () => {
  const server = await startGame();
  try {
    const page = await server.open('&pack=sample-cities');
    await skipIntro(page);
    await page.locator('[data-mod-manager]').click();
    await page.locator('[data-mod="growth-stats"]').click();
    await Promise.all([page.waitForEvent('load'), page.getByText('应用并重新加载').click()]);
    await page.waitForFunction(() => window.__game?.debug);
    await skipIntro(page);
    await page.getByText('新的征程').click();
    await page.locator('[data-secret="growth-stats/growth"]').click();
    await page.locator('.ruler', { hasText:'刘备' }).dblclick();
    await page.waitForFunction(() => document.body.dataset.screen === 'strategy');
    const stop = closeMessages(page, { aiTurns:true });
    try {
      await page.waitForFunction(() => window.__game.g.current === window.__game.g.player);
      assert.deepEqual(await page.evaluate(() => {
        const {g,G} = window.__game;
        G.save(g, 1);
        const save = G.load(1);
        return [save.cities.length, save.mods['growth-stats'].secrets.growth];
      }), [32,true]);
    } finally { stop(); }
    assert.deepEqual(page.errors, []);
  } finally { await server.close(); }
});
