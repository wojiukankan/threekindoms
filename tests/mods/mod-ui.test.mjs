import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, closeMessages, openCmds } from '../shared/game.mjs';

test('enable growth in manager, reload, apply growth directly and play with a data pack', async () => {
  const server = await startGame();
  try {
    const page = await server.open('&pack=sample-cities');
    await skipIntro(page);
    await page.locator('[data-mod-manager]').click();
    await page.locator('[data-mod="growth-stats"]').click();
    await page.locator('[data-mod="manual-tactical"]').click();
    await page.locator('.mod-list input').first().fill('83');
    await Promise.all([page.waitForEvent('load'), page.getByText('应用并重新加载').click()]);
    await page.waitForFunction(() => window.__game?.debug);
    await skipIntro(page);
    await page.getByText('新的征程').click();
    assert.equal(await page.locator('[data-secret="growth-stats/growth"]').count(),0);
    await page.locator('.ruler', { hasText:'刘备' }).dblclick();
    await page.waitForFunction(() => document.body.dataset.screen === 'strategy');
    const stop = closeMessages(page, { aiTurns:true });
    try {
      await page.waitForSelector('.dock');
      assert.deepEqual(await page.evaluate(() => {
        const {g,G} = window.__game;
        const o = g.officers[0];
        o.war = 50; o.hp = 70; o.maxHp = 82; o.level = 1; o.exp = G.data().rules.level_exp[0];
        G.addExp(g, 0, 0);
        G.save(g, 1);
        const save = G.load(1);
        return [save.cities.length, save.mods['growth-stats'].settings.hpCap,
          save.mods['manual-tactical'].version, save.officers[0].maxHp, save.officers[0].hp];
      }), [32,83,'1.0.0',83,71]);
    } finally { stop(); }
    await page.evaluate(async () => {
      const {mods} = await import('./engine/mod/runtime.js');
      await mods.install({ id:'fixture' }, { register(m) {
        m.ui.menu('faction', { id:'info', label:'测试面板', onClick:ctx => ctx.ui.dialog({
          title:'扩展', text:'选择', choices:['完成'],
        }) });
        m.commands.register({ id:'farm', name:'测试内政', execute:({city}) => {
          city.gold += 1; return { ok:true, msg:'完成' };
        } });
      } });
      window.__game.debug.hud();
    });
    await page.locator('[data-plugin-action="fixture/info"]').click();
    await page.getByRole('button', { name:'完成' }).click();
    const books = await page.evaluate(() => window.__game.g.books);
    await openCmds(page, '城');
    await page.locator('[data-plugin-action="fixture/farm"]').click();
    await page.waitForFunction(n => window.__game.g.books === n - 1, books);
    assert.deepEqual(page.errors, []);
  } finally { await server.close(); }
});
