import assert from 'node:assert/strict';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {buildBundle,singleBundle} from '../../tools/mods/bundle.mjs';
import {catalog} from '../../tools/mods/catalog.mjs';
import {skipIntro} from './game.mjs';

// Hide the checkout's copies so a missing ZIP module cannot pass via a builtin.
export const officialOnly = ctx => ctx.route('**/mods/index.json', route =>
  route.fulfill({json:['vanilla']}));

const bundles=new Map(catalog.rows.map(row=>[row.meta.id,row]));
export function release(id) {
  let buffer;
  if (id.startsWith('mod-')) {
    // Simulate an already distributed standalone ZIP using the same source.
    const key=id.slice(4);
    const path=catalog.index('mods/plugins.json').find(path=>path.endsWith('/'+key));
    buffer=singleBundle('gameplay',key,'mods/'+dirname(path));
  } else {
    const {meta,folder}=bundles.get(id);
    buffer=buildBundle(meta,'mods/'+folder);
  }
  return {name:id+'.zip',mimeType:'application/zip',buffer};
}

export async function installBundles(page,ids) {
  await skipIntro(page);
  await page.locator('[data-mod-manager]').click();
  const manager=page.locator('[data-modal="mod-manager"]');
  // Playwright requires paths for uploads larger than 50 MiB.
  const dir=mkdtempSync(join(tmpdir(),'mod-upload-'));
  try {
    const files=ids.map(id=>{
      const {name,buffer}=release(id);
      const file=join(dir,name);
      writeFileSync(file,buffer);
      return file;
    });
    await manager.locator('input[type=file]').setInputFiles(files);
    await manager.locator('[data-bundle="'+ids.at(-1)+'"]').waitFor({timeout:30000});
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
  await Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
  await page.waitForFunction(()=>window.__game?.debug);
  const expected=ids.flatMap(id=>id.startsWith('mod-')?[id.slice(4)]:bundles.get(id).meta.gameplay??[]);
  assert.deepEqual(await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    return [[...mods.plugins.values()].filter(m=>m.installed).map(m=>m.id).sort(),mods.errors];
  }),[[...new Set(expected)].sort(),[]]);
}
