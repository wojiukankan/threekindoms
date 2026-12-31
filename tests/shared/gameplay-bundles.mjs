import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildBundle} from '../../tools/mods/bundle.mjs';
import {skipIntro} from './game.mjs';

// Hide the checkout's copies so a missing ZIP module cannot pass via a builtin.
export const officialOnly = ctx => ctx.route('**/mods/index.json', route =>
  route.fulfill({json:['vanilla']}));

export function release(id) {
  const dir='mods/'+id.replace(/^mod-/,'');
  const meta=id==='gameplay' ? {id,version:'1.0.0',gameplay:['growth-stats','manual-tactical','corps','domestic-exp']}
    : JSON.parse(readFileSync(dir+'/bundle.json'));
  const buffer=buildBundle(meta,dir,null,path=>id==='gameplay' ? 'mods/'+path.split('/')[1]+'/'+path : dir+'/'+path);
  return {name:id+'.zip',mimeType:'application/zip',buffer};
}

export async function installBundles(page,ids) {
  await skipIntro(page);
  await page.locator('[data-mod-manager]').click();
  const manager=page.locator('[data-modal="mod-manager"]');
  await manager.locator('input[type=file]').setInputFiles(ids.map(release));
  await manager.locator('[data-bundle="'+ids.at(-1)+'"]').waitFor({timeout:10000});
  await Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
  await page.waitForFunction(()=>window.__game?.debug);
  const expected=ids.flatMap(id=>id==='gameplay'?['growth-stats','manual-tactical','corps','domestic-exp']:[id.slice(4)]);
  assert.deepEqual(await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    return [[...mods.plugins.values()].filter(m=>m.installed).map(m=>m.id).sort(),mods.errors];
  }),[[...new Set(expected)].sort(),[]]);
}
