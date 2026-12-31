import {officialOnly,installBundles} from '../shared/gameplay-bundles.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro } from '../shared/game.mjs';

for (const [phone,bundle] of [[false,false],[true,false],[true,true]]) test('manual controller, cell selection and return to orders ' + (bundle ? 'phone bundle' : phone ? 'phone' : 'desktop'), async () => {
  const game = await startGame(phone ? { width:667, height:360 } : {});
  try {
    const page = await game.open(phone ? '&phone' : '&pack=sample-cities', {
      hasTouch:phone,
      setup:bundle ? officialOnly : ctx => ctx.addInitScript(both => {
        localStorage.setItem('hd2d-plugins-v1', JSON.stringify({
          'manual-tactical':{ enabled:true }, 'growth-stats':{ enabled:both },
        }));
      }, !phone),
    });
    if (bundle) await installBundles(page,['mod-manual-tactical']);
    await skipIntro(page);
    await page.evaluate(() => { window.__game.debug.quickTactical(51,38,2); });
    await page.locator('.tq-form').first().click();
    await page.locator('.tq-deploy:not(.arming)').click();
    await page.locator('.tq-start button:not(.arming)').waitFor();
    await page.locator('[data-controller="manual-tactical/manual"]').click();
    await page.locator('.tq-start button').click();
    const wait = page.locator('[data-manual-wait]');
    await wait.waitFor();
    await page.waitForFunction(() => window.__game.tview.scene.children.some(m => m.visible && m.userData.choice));
    const target = await page.evaluate(() => {
      const { tview, debug } = window.__game;
      const rect = debug.renderer.domElement.getBoundingClientRect();
      const m = tview.scene.children.find(m => m.visible && m.userData.choice);
      const pos = m.position.clone().project(tview.camera);
      window.firstTurn = document.querySelector('[data-manual-wait]');
      return [rect.left + (1+pos.x)*rect.width/2, rect.top + (1-pos.y)*rect.height/2];
    });
    if (phone) await page.touchscreen.tap(...target);
    else await page.mouse.click(...target);
    await page.waitForFunction(() => !window.firstTurn.isConnected, null, { timeout:5000 });
    await wait.click();
    await wait.waitFor();
    await page.locator('[data-orders]').click();
    await page.locator('.tq-orders').waitFor();
    assert.equal(await page.evaluate(() => window.__game.tview.scene.children.some(m => m.visible && m.userData.choice)), false);
    assert.deepEqual(page.errors, []);
  } finally { await game.close(); }
});
