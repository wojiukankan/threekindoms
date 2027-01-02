import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, closeMessages } from '../shared/game.mjs';

test('found a faction with a custom ruler and a free officer', async () => {
  const game = await startGame();
  try {
    const page = await game.open();
    page.setDefaultTimeout(10000);
    await skipIntro(page);
    const toggle = async enabled => {
      await page.locator('[data-mod-manager]').click();
      const button = page.locator('[data-mod-group="gameplay"] [data-mod="founding"]');
      assert.equal(await button.getAttribute('aria-pressed'), String(!enabled));
      await button.click();
      if (enabled) await page.locator('[data-mod="peerless-officers"]').click();
      await Promise.all([page.waitForEvent('load'), page.getByText('应用并重新加载').click()]);
      await page.waitForFunction(() => window.__game?.debug);
      await skipIntro(page);
    };
    await toggle(true);
    await page.getByText('新的征程').click();
    await page.getByText('自建势力', {exact:true}).click();
    const box = page.locator('[data-modal=found]');
    assert.equal(await box.locator('option').count(), 11);
    await box.locator('select').selectOption({index:1});
    const city = Number(await box.locator('select').inputValue());
    await box.getByText('部下').first().click();
    await box.getByText('自定义武将', {exact:true}).click();
    const form = page.locator('[data-modal=create-officer]');
    await form.locator('input').first().fill('云起');
    assert.equal(await form.locator('input[type=number]').count(), 4);
    const numbers = form.locator('input[type=number]');
    await numbers.last().fill('100');
    assert.equal(await numbers.last().inputValue(), '99');
    await numbers.first().fill('98');
    assert.equal(await numbers.first().inputValue(), '61');
    assert.match(await form.locator('.found-remaining').innerText(), /0 \/ 280/);
    await numbers.last().fill('95');
    assert.equal(await form.locator('select option').count(), 27);
    await form.locator('select').selectOption('command');
    assert.match(await form.locator('.found-effect').innerText(), /300/);
    await form.locator('.primary').click();
    await box.locator('.found-row').first().getByText('君主').click();
    await box.locator('.primary').click();
    await page.waitForSelector('body[data-screen=strategy]');
    const stop = closeMessages(page);
    try { await page.waitForFunction(() => window.__game.g.current === window.__game.g.player); }
    finally { stop(); }
    assert.deepEqual(await page.evaluate(() => {
      const { g, G } = window.__game;
      const f = g.factions[g.player];
      return [G.name(f.ruler), G.maxHp(g.officers[f.ruler]), G.troopCap(g,f.ruler), f.city, g.cities[f.city].officers.length, G.saveQuick(g), G.loadQuick(g)?.player];
    }), ['云起', 95, 1300, city, 2, true, 8]);
    await page.goto(game.url);
    await page.waitForFunction(() => window.__game?.debug);
    await skipIntro(page);
    const reopen = async () => {
      await page.getByText('新的征程').click();
      await page.getByText('自建势力', {exact:true}).click();
      await box.waitFor();
    };
    const reload = async () => {
      await page.reload();
      await page.waitForFunction(() => window.__game?.debug);
      await skipIntro(page);
    };
    await reopen();
    const saved = box.locator('.found-row').first();
    assert.match(await saved.locator('b').innerText(), /云起.*军神/s);
    await saved.getByText('君主').click();
    await saved.getByText('编辑').click();
    await form.locator('input').first().fill('云舒');
    assert.equal(await form.locator('select').inputValue(), 'command');
    await form.locator('select').selectOption('');
    await form.getByText('选择头像').click();
    const gallery = page.locator('[data-modal=found-portraits]');
    await gallery.locator('input').fill('关羽');
    await gallery.getByText('关羽', {exact:true}).click();
    await form.locator('input[type=range]').first().press('ArrowRight');
    const art = await form.locator('.avatar').getAttribute('src');
    await form.locator('.primary').click();
    assert.match(await box.locator('.found-summary').innerText(), /云舒/);
    await box.getByText('取消').click();
    await reload();
    await reopen();
    assert.equal(await saved.locator('b').innerText(), '云舒');
    assert.equal(await saved.locator('.avatar').getAttribute('src'), art);
    assert.match(await saved.locator(':scope > small').innerText(), /武 62/);
    await saved.getByText('君主').click();
    await saved.getByText('删除').click();
    assert.ok(await box.locator('.primary').isDisabled());
    await box.getByText('撤销').click();
    assert.ok(await box.locator('.primary').isEnabled());
    await saved.getByText('删除').click();
    await reload();
    await reopen();
    assert.equal(await box.getByText('编辑', {exact:true}).count(), 0);
    await reload();
    await toggle(false);
    assert.deepEqual(await page.evaluate(() => {
      const { G } = window.__game;
      const saved = G.loadQuick();
      return [G.name(saved.factions[saved.player].ruler), saved.requiredMods ?? []];
    }), ['云起', []]);
    await page.getByText('新的征程').click();
    await page.locator('.ruler').first().waitFor();
    assert.equal(await page.locator('[data-plugin-action="founding/found"]').count(), 0);
    assert.deepEqual(page.errors, []);
  } finally { await game.close(); }
});

test('standalone founding ZIP opens without the built-in copy', async t => {
  const { officialOnly, installBundles } = await import('../shared/gameplay-bundles.mjs');
  const game = await startGame();
  t.after(() => game.close());
  const page = await game.open('&flat', {setup:officialOnly});
  await installBundles(page, ['mod-founding']);
  await skipIntro(page);
  await page.getByText('新的征程').click();
  await page.locator('[data-plugin-action="founding/found"]').click();
  await page.locator('[data-modal=found] .found-row').first().getByText('君主').click();
  await page.locator('[data-modal=found] .primary').click();
  await page.waitForSelector('body[data-screen=strategy]');
  assert.equal(await page.evaluate(() => window.__game.g.player), 8);
  assert.deepEqual(page.errors, []);
});
