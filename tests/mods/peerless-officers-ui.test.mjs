import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,newCampaign} from '../shared/game.mjs';
import {officialOnly,installBundles} from '../shared/gameplay-bundles.mjs';

test('both installed bundles expose actual traits, title progress, troop editor and city overview together',async t=>{
  const game=await startGame();
  t.after(()=>game.close());
  const page=await game.open('&flat&fixedseed',{setup:officialOnly});
  page.setDefaultTimeout(15000);
  await installBundles(page,['gameplay','jicki']);
  await newCampaign(page);
  const status=await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    const {g,G}=window.__game,id=G.entityId('officers','guan_yu');
    const before=G.troopCap(g,id);
    for(let n=0;n<3;n++) mods.emit('war.end',g,{
      war:{att:{ids:[id]},def:{ids:[]}},settlement:{loser:'def'},result:{winner:g.player}
    });
    return [before,G.troopCap(g,id),mods.errors];
  });
  assert.deepEqual(status,[1300,1400,[]]);
  const traits=await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js'),{g,G}=window.__game;
    const entries=[];
    for (const officer of g.officers) {
      for (const tab of mods.provide('officer.tabs',g,{officer})) {
        if (!tab?.render) continue;
        const node=tab.render(()=>{});
        if (!node?.hasAttribute?.('data-peerless')) continue;
        entries.push([G.name(officer.id),tab.label,node.querySelector('b').textContent,node.textContent]);
      }
    }
    return entries;
  });
  assert.equal(traits.length,26);
  assert.equal(new Set(traits.map(([,label])=>label)).size,26);
  for (const rank of ['S','A+']) assert.equal(traits.filter(row=>row[2]===rank).length,13);
  const detail=name=>traits.find(row=>row[0]===name)?.[3];
  assert.match(detail('许褚'),/120%.*60%.*不影响.*单挑/);
  assert.match(detail('陆逊'),/仅火计.*主目标.*10%.*不蔓延/);
  assert.match(detail('周瑜'),/火计.*100%.*共杀.*九宫格.*\+50%.*劫火.*伤害不变/);
  assert.match(detail('郭嘉'),/未命中.*重试.*单体伤害计策.*免费追加.*不再触发/);
  assert.match(detail('刘备'),/1 本命令书.*诱纳判定 \+12.*80/);
  assert.match(detail('曹操'),/15%.*30%/);
  assert.equal(detail('孙坚'),undefined);
  await page.locator('[data-plugin-action="city-overview/open"]').waitFor();
  await page.locator('.citypanel .roster .off',{hasText:'关羽'}).click();
  const card=page.locator('.ocard');
  await card.getByRole('button',{name:'兵种编成'}).waitFor();
  assert.match(await card.locator('.ocard-tags').innerText(),/常胜将军/);
  await card.getByRole('button',{name:'军神'}).click();
  const description=page.getByRole('dialog',{name:'军神'});
  assert.match(await description.innerText(),/S .*300.*5%/);
  await description.getByRole('button',{name:'OK'}).click();
  await card.getByRole('button',{name:'封号 · 1/8'}).click();
  const list=page.locator('[data-officer-titles]');
  assert.equal(await list.locator('section').count(),8);
  const text=await list.locator('[data-title="leader"]').innerText();
  assert.match(text,/常胜将军/);
  assert.match(text,/3 \/ 5/);
  assert.match(text,/带兵上限 \+100/);
  const envoy=await list.locator('[data-title="envoy"] small').innerText();
  assert.match(envoy,/人德 \+2.*诱纳判定 \+3.*−15%/);
  assert.deepEqual(await page.evaluate(async()=>(await import('./engine/mod/runtime.js')).mods.errors),[]);
  assert.deepEqual(page.errors,[]);
});

for (const phone of [false,true]) test(`effective stats and troop limits match rosters and officer cards (${phone?'phone':'desktop'})`,async t=>{
  const game=await startGame(phone ? {width:667,height:360} : {});
  t.after(()=>game.close());
  const page=await game.open('&flat&fixedseed'+(phone?'&phone':''),{
    hasTouch:phone,
    setup:ctx=>ctx.addInitScript(()=>localStorage.setItem('hd2d-plugins-v1',JSON.stringify({
      'peerless-officers':{enabled:true}, 'officer-titles':{enabled:true},
    }))),
  });
  await newCampaign(page);
  const id=await page.evaluate(async()=>{
    const {g,G,debug}=window.__game, {mods}=await import('./engine/mod/runtime.js');
    const id=G.entityId('officers','guan_yu');
    Object.assign(g.officers[id],{war:97,int:99,virtue:98,soldiers:1100});
    const {titles}=mods.context(mods.plugins.get('officer-titles'),g);
    for (const key of ['leader','champion','advisor','envoy']) titles.grant(id,key,3);
    debug.hud();
    return id;
  });
  if (phone) await page.locator('.citypanel header').click();
  const row=page.locator(`.citypanel .off[data-id="${id}"]`);
  assert.deepEqual((await row.locator('.pair:not(.grow) b').allTextContents()).slice(0,3),['103','105','104']);
  assert.equal(await row.locator('.tr b').textContent(),'1100/1600');
  await row.click();
  const check=async card=>{
    for (const [key,n] of [['war',103],['int',105],['vir',104]]) {
      const meter=card.locator('.meter.'+key);
      assert.equal(await meter.locator('b').textContent(),n+'(+6)');
      assert.ok(await meter.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.querySelector('b').getBoundingClientRect().right<=el.getBoundingClientRect().right+1));
    }
    assert.equal(await card.locator('.ocard-gear b').first().textContent(),'1100/1600');
  };
  const card=page.locator('.officer-history-layout .ocard');
  await check(card);
  assert.match(await card.locator('.radar-chart').getAttribute('aria-label'),/武力 103.*智力 105.*人德 104/);
  const values=(await card.locator('.radar-area').getAttribute('data-values')).split(',').map(Number);
  assert.deepEqual(values.slice(1),[0.981,1,0.99]);
  await page.keyboard.press('Escape');
  await card.waitFor({state:'detached'});
  if (!phone) {
    await page.keyboard.press('r');
    const wiki=page.locator('.wikitable');
    await wiki.locator('th').nth(1).click();
    assert.equal(await wiki.locator('tbody tr').first().getAttribute('data-id'),String(id));
    assert.deepEqual((await wiki.locator('tbody tr').first().locator('td').allTextContents()).slice(1,4),['103','105','104']);
    await page.keyboard.press('Escape');
    await wiki.waitFor({state:'detached'});
  }
  await page.evaluate(id=>{window.__game.debug.quickTactical(id,51,2);},id);
  await page.locator('.tq-form').first().click();
  await page.locator('.tq-deploy:not(.arming)').click();
  await page.locator('.tq-start button').waitFor();
  await page.locator('.tq-card.me .tq-face').click();
  await check(page.locator('.ocard-pair .ocard').first());
  const other=page.locator('.ocard-pair .ocard').last();
  assert.equal(await other.locator('.meter b small').count(),0);
  assert.doesNotMatch(await other.locator('.ocard-gear b').first().textContent(),/\//);
  assert.deepEqual(await page.evaluate(async()=>(await import('./engine/mod/runtime.js')).mods.errors),[]);
  assert.deepEqual(page.errors,[]);
});
