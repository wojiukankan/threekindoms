import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {skipIntro} from './game.mjs';

// Hide the checkout's copies so a missing ZIP module cannot pass via a builtin.
export const officialOnly = ctx => ctx.route('**/mods/plugins.json', route =>
  route.fulfill({json:JSON.parse(readFileSync('mods/plugins.json')).filter(id=>id.startsWith('vanilla/gameplay/'))}));

export async function installBundles(page,ids) {
  await skipIntro(page);
  await page.locator('[data-mod-manager]').click();
  const manager=page.locator('[data-modal="mod-manager"]');
  await manager.locator('input[type=file]').setInputFiles(ids.map(id=>'bundles/'+id+'.zip'));
  await manager.locator('[data-bundle="'+ids.at(-1)+'"]').waitFor({timeout:10000});
  await Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
  await page.waitForFunction(()=>window.__game?.debug);
  const expected=ids.flatMap(id=>JSON.parse(readFileSync('bundles/'+id+'/bundle.json')).mods);
  assert.deepEqual(await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    return [[...mods.plugins.values()].filter(m=>m.installed).map(m=>m.id).sort(),mods.errors];
  }),[[...new Set(expected)].sort(),[]]);
}
