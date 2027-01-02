import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {startGame,skipIntro} from '../shared/game.mjs';
import {officialOnly,release} from '../shared/gameplay-bundles.mjs';

const bundle='gameplay';
const root='mods/wojiukankan/gameplay/zhanguo-heroes/art/';
const keys=['zg_ying_zheng','zg_bai_qi','zg_wu_ding_li_shi'];

for (const zip of [false,true]) test('Zhanguo portraits and expressions follow the selected scenario ('+(zip?'ZIP':'built-in')+')',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&flat&fixedseed',{setup:zip?officialOnly:undefined});
  page.setDefaultTimeout(15000);
  await skipIntro(page);
  await page.locator('[data-mod-manager]').click();
  const manager=page.locator('[data-modal="mod-manager"]');
  if (zip) {
    // Playwright accepts uploads over 50 MiB by path only.
    const dir=mkdtempSync(join(tmpdir(),'zhanguo-art-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const {name,buffer}=release(bundle);
    writeFileSync(join(dir,name),buffer);
    await manager.locator('input[type=file]').setInputFiles(join(dir,name));
    await manager.locator('[data-bundle="'+bundle+'"]').waitFor();
  } else {
    await manager.locator('[data-mod-group="'+bundle+'"] [data-toggle-bundle]').click();
  }
  await Promise.all([page.waitForEvent('load'),manager.getByText('应用并重新加载').click()]);
  await page.goto(server.url+'&flat&fixedseed&campaignAction=setup&scenario=zhanguo-heroes');
  await page.locator('.ruler').first().waitFor();
  const results=await page.evaluate(async keys=>{
    const {G}=window.__game,ui=await import('./engine/ui/components/ui.js');
    const {mods}=await import('./engine/mod/runtime.js');
    const rows=[];
    for (const key of keys) {
      const id=G.entityId('officers',key);
      const box=document.createElement('div');
      const images=[ui.face(id),ui.figure(id),ui.avatar(id),ui.frame(id),...['angry','joy','grief'].map(m=>ui.avatar(id,m))];
      box.append(...images);
      const before=images.map(i=>i.src);
      ui.restyleArt(box);
      await Promise.all(images.map(i=>i.decode()));
      const hashes=[];
      for (const i of images.slice(0,3)) {
        const hash=await crypto.subtle.digest('SHA-256',await (await fetch(i.src)).arrayBuffer());
        hashes.push(Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join(''));
      }
      rows.push({hashes,src:images.map(i=>i.src),before,art:G.artOf(id),original:G.data().officers[id].art});
    }
    const king=G.entityId('officers',keys[0]);
    G.setData(G.data(),{scenario:'vanilla-189'});
    return {rows,other:ui.face(king).getAttribute('src'),errors:mods.errors};
  },keys);
  assert.deepEqual(results.errors,[]);
  assert.match(results.other,/^assets\/characters\/portraits\/\d+\.webp$/);
  for (const [index,{hashes,src,before,art,original}] of results.rows.entries()) {
    assert.deepEqual(src,before);
    assert.deepEqual(src.slice(3),[src[1],src[2],src[2],src[2]]);
    assert.equal(art,original);
    assert.ok(src.every(url=>zip?url.startsWith('blob:'):url.includes(root)));
    assert.deepEqual(hashes,['portraits','halfbody','faces'].map(dir=>
      createHash('sha256').update(readFileSync(root+dir+'/'+keys[index]+'.webp')).digest('hex')));
  }
  assert.deepEqual(page.errors,[]);
});
