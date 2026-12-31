import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startGame,skipIntro,closeMessages,zipOf} from '../shared/game.mjs';
import {makeConverter} from '../../engine/i18n/zh.js';
import base from '../../engine/i18n/zhtable.js';

const zh=makeConverter(base);
const simplified='祢钟发';
const json=value=>Buffer.from(JSON.stringify(value));

// Two authors give the same officer different traditional spellings. Use the
// actual ZIP format so no generated dictionary can mask a missing runtime read.
function campaign(id,spelling) {
  const dir='scenarios/'+id+'/';
  const source=file=>readFileSync('mods/vanilla/scenarios/vanilla-189/'+file+'.json');
  const meta=JSON.parse(source('scenario'));
  const cities=JSON.parse(source('cities'));
  const officers=JSON.parse(source('officers'));
  const house=meta.factions.find(f=>f.key==='liu_bei');
  const ruler=officers.find(o=>o.id===house.ruler);
  const key='ni_zhongfa';
  officers.push({...ruler,id:undefined,key});
  cities.find(c=>c.id===ruler.city).officers.unshift(key);
  house.ruler=key;
  Object.assign(meta,{id,addOfficers:[{key,like:'liu_bei'}],locales:{'zh-Hans':'locales/zh-Hans.json'}});
  const path='locales/zh-Hant.json';
  return {name:id+'.zip',mimeType:'application/zip',buffer:zipOf({
    'bundle.json':json({id,version:'1.0.0',scenarios:[id],i18n:{'zh-Hant':path}}),
    [path]:json({chars:{祢:'禰'},phrases:{钟发:spelling}}),
    [dir+'scenario.json']:json(meta),
    [dir+'cities.json']:json(cities),
    [dir+'officers.json']:json(officers),
    [dir+'events.json']:source('events'),
    [dir+'strategy.json']:source('strategy'),
    [dir+'locales/summary.json']:json({name:id,description:simplified}),
    [dir+'locales/zh-Hans.json']:json({['officer.'+key]:simplified}),
  })};
}

test('traditional names follow the selected ZIP through preview, search, switching and removal',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&lang=hant&flat&fixedseed');
  const start=page.url();
  page.setDefaultTimeout(15000);
  const manager=page.locator('[data-modal="mod-manager"]');
  const title=async()=>{
    await page.waitForFunction(()=>window.__game?.debug);
    await skipIntro(page);
  };
  const apply=async()=>{
    await Promise.all([page.waitForEvent('load'),manager.getByText(zh('应用并重新加载')).click()]);
    await title();
  };
  const converted=()=>page.evaluate(async name=>(await import('./engine/i18n/lang.js')).zh(name),simplified);
  await title();
  await page.locator('[data-mod-manager]').click();
  await manager.locator('input[type=file]').setInputFiles([campaign('north','鐘髮'),campaign('south','鍾發')]);
  await manager.locator('[data-bundle="south"]').waitFor();
  await apply();

  const select=async(id,expected)=>{
    await page.getByText(zh('新的征程')).click();
    await page.locator('[data-campaign="'+id+'"]').click();
    await page.locator('[data-campaign-go]:enabled').waitFor();
    assert.equal(await page.locator('.campaign-detail p').first().textContent(),expected);
    assert.equal(await page.locator('.campaign-preview b',{hasText:expected}).count(),1);
    assert.equal(await converted(),zh(simplified),'a preview must not change the active dictionary');
    await page.locator('[data-campaign-go]').click();
    await page.locator('.ruler').first().waitFor();
    assert.equal(await converted(),expected);
    assert.equal(await page.locator('.ruler .meta b',{hasText:expected}).count(),1);
  };
  assert.equal(await converted(),zh(simplified));
  await select('north','禰鐘髮');
  await page.locator('.level',{hasText:'LEVEL 1'}).click();
  await page.locator('.ruler',{hasText:'禰鐘髮'}).dblclick();
  const stop=closeMessages(page,{aiTurns:true});
  try {
    await page.waitForFunction(()=>{
      const g=window.__game.g;
      return document.body.dataset.screen==='strategy' && g?.current===g.player && !document.querySelector('.aiturn, .panel.msg');
    });
  } finally { stop(); }
  await page.keyboard.press('r');
  await page.locator('input[type=search]').fill('禰鐘髮');
  assert.equal(await page.locator('.wikitable tbody td.nm',{hasText:'禰鐘髮'}).count(),1);

  await page.goto(start);
  await title();
  assert.equal(await converted(),zh(simplified));
  await select('south','禰鍾發');
  await page.locator('.setup-foot [data-role="back"]').click();
  await title();
  await page.locator('[data-mod-manager]').click();
  await manager.locator('[data-bundle="south"]').getByText(zh('卸载整合包')).click();
  await apply();
  assert.equal(await converted(),zh(simplified));
  await page.getByText(zh('新的征程')).click();
  await page.locator('[data-campaign="north"]').waitFor();
  assert.equal(await page.locator('[data-campaign="south"]').count(),0);
  assert.deepEqual(page.errors,[]);
});
