import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildBundle} from '../../tools/mods/bundle.mjs';
import {startGame,skipIntro,closeMessages,resumeCampaign} from '../shared/game.mjs';

const releases = [
  {id:'heroes-gathering',ruler:'吕布',key:'lv_bu',aging:false},
  {id:'coalition-190',ruler:'孙坚',key:'sun_jian',aging:true},
];
const gameplay = ['corps','domestic-exp','growth-stats','peerless-officers','elite-troops'];
const json = file => JSON.parse(readFileSync(file));
const root='mods/ctxpilot';
const bundle=json(root+'/bundle.json');
const archive=buildBundle(bundle,root);

for (const {id,ruler,key,aging} of releases) test(id+' in the collection: select ruler, combine gameplay, save and resume',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  // Simulate a player with only the base game and optional gameplay installed.
  // Loading files from a matching built-in campaign must not mask an incomplete ZIP.
  const page=await server.open('&flat&fixedseed',{setup:ctx=>ctx.route('**/mods/index.json',route=>
    route.fulfill({json:json('mods/index.json').filter(folder=>'mods/'+folder!==root)}))});
  page.setDefaultTimeout(20000);
  await skipIntro(page);
  await page.locator('[data-mod-manager]').click();
  const manager=page.locator('[data-modal="mod-manager"]');
  for(const mod of gameplay) {
    const button=manager.locator('[data-kind="mod"][data-mod="'+mod+'"]');
    if(await button.getAttribute('aria-pressed')!=='true') await button.click();
  }
  await manager.locator('input[type=file]').setInputFiles({name:bundle.id+'.zip',mimeType:'application/zip',buffer:archive});
  await manager.locator('[data-kind="scenario"][data-mod="'+id+'"]').waitFor();
  await Promise.all([page.waitForEvent('load'),page.getByText('应用并重新加载').click()]);
  await page.waitForFunction(()=>window.__game?.debug);
  await skipIntro(page);
  await page.getByText('新的征程').click();
  await page.locator('[data-campaign-go]').waitFor();
  assert.equal(bundle.scenarios.length,8);
  for(const key of bundle.scenarios) {
    const button=page.locator('[data-campaign="'+key+'"]');
    assert.equal(await button.count(),1);
    assert.match(await button.textContent(),/^CtxPilot · /);
  }
  await page.locator('[data-campaign="'+id+'"]').click();
  await page.locator('[data-campaign-go]').click();
  await page.locator('.ruler').first().waitFor();
  assert.equal(await page.locator('.ruler').count(),4);
  await page.locator('.level',{hasText:'LEVEL 1'}).click();
  for(const secret of ['corps/autonomy','domestic-exp/experience']) {
    const button=page.locator('[data-secret="'+secret+'"]');
    if(await button.getAttribute('aria-pressed')!=='true') await button.click();
  }
  const card=page.locator('.ruler',{hasText:ruler});
  const portrait=await card.locator('img').evaluate(async img=>{
    await img.decode();
    const {G}=window.__game, who=Number(img.dataset.art.split(':')[1]);
    return {who,key:G.data().officers[who].key,art:G.artOf(who),path:new URL(img.src).pathname};
  });
  assert.equal(portrait.key,key);
  assert.ok(portrait.art>=0 && portrait.art<237);
  assert.ok(portrait.path.endsWith('/'+portrait.art+'-calm.webp'),portrait.path);
  if(key==='sun_jian') assert.ok(portrait.who>=237,'Sun Jian uses a new officer slot');
  await card.dblclick();
  await page.waitForFunction(()=>document.body.dataset.screen==='strategy');
  const stop=closeMessages(page,{aiTurns:true});
  try { await page.locator('.dock').waitFor(); } finally { stop(); }
  await page.locator('[data-plugin-action="corps/manage"]').waitFor();

  // Control the fee, level and stats in this isolated browser save so the two
  // study hooks can be checked independently of the campaign's initial balance.
  const result=await page.evaluate(()=>{
    const {G,g}=window.__game;
    const city=g.cities.find(c=>c.officers.length && G.data().cities[c.id].facilities.school);
    const who=city.officers[0], officer=g.officers[who];
    city.gold=999;
    Object.assign(officer,{int:20,virtue:10,level:1,exp:0});
    const studied=G.study(g,city.id,who);
    return {who,ok:studied.ok,saved:G.save(g,1)};
  });
  assert.ok(result.ok && result.saved);
  await page.reload();
  await page.waitForFunction(()=>window.__game?.debug);
  await resumeCampaign(page);
  assert.deepEqual(await page.evaluate(async who=>{
    const {G,g}=window.__game;
    const {mods}=await import('./engine/mod/runtime.js');
    const person=g.factions[g.player].ruler;
    return [g.content.scenario,g.cities.length,G.name(person),G.artOf(person),g.balance?.aging??true,
      g.mods.corps.secrets.autonomy,g.mods['domestic-exp'].secrets.experience,
      g.officers[who].virtue,g.officers[who].exp,mods.errors];
  },result.who),[id,30,ruler,portrait.art,aging,true,true,17,100,[]]);
  if (key==='lv_bu') {
    await page.locator('.citypanel .roster .off',{hasText:ruler}).click();
    await page.locator('.ocard').getByRole('button',{name:'飞将'}).click();
    const details=page.getByRole('dialog',{name:'飞将'});
    assert.match(await details.innerText(),/骑射兵.*行动 3 次.*连续近战 3 次.*最多远射 1 次.*60%/);
  }
  assert.deepEqual(page.errors,[]);
});
