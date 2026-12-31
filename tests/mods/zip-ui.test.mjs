import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startGame, skipIntro, zipOf } from '../shared/game.mjs';

test('install ZIP with nested modules, apply, read legacy campaign and uninstall', async () => {
  const server = await startGame();
  try {
    const page = await server.open('');
    const open = async () => {
      await page.waitForFunction(() => window.__game?.debug);
      await skipIntro(page);
      await page.locator('[data-mod-manager]').click();
    };
    const apply = () => Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
    await open();
    const buffer = zipOf(Object.fromEntries(['main.js','rules.js','locales/strings.json','mod.json'].map(path =>
      ['growth-stats/' + path,readFileSync('mods/growth-stats/' + path)])));
    await page.locator('[data-modal="mod-manager"] input[type=file]').setInputFiles({name:'growth.zip',mimeType:'application/zip',buffer});
    await page.getByText('卸载 ZIP').waitFor();
    await apply();
    await open();
    assert.deepEqual(await page.evaluate(async () => {
      const {mods} = await import('./engine/mod/runtime.js');
      const {G} = window.__game;
      const game = G.newGame(4,1,42);
      mods.start(game,true);
      const city = game.cities.find(c => c.officers.length && G.data().cities[c.id].facilities.school), id = city.officers[0], o = game.officers[id];
      city.gold = 999; o.virtue = 10; o.int = 20;
      G.study(game,city.id,id);
      const slot = game.mods['growth-stats'];
      slot.secrets.growth = false;
      mods.start(game,true);
      const before = o.virtue;
      G.study(game,city.id,id);
      return [mods.plugins.get('growth-stats').installed,before > 10,o.virtue > before];
    }),[true,true,true]);
    await page.getByText('卸载 ZIP').click();
    await apply();
    await open();
    assert.equal(await page.locator('[data-mod="growth-stats"]').getAttribute('aria-pressed'),'false');
    assert.deepEqual(page.errors,[]);
  } finally { await server.close(); }
});
