import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro,closeMessages} from '../shared/game.mjs';

test('Built-in Changping on a landscape phone shows Bai Qi, Qin troops and the BCE date after loading',async t=>{
  const server=await startGame({width:667,height:360});
  t.after(()=>server.close());
  const page=await server.open('&flat&phone&fixedseed',{hasTouch:true});
  page.setDefaultTimeout(20000);
  await skipIntro(page);
  await page.locator('[data-mod-manager]').tap();
  const manager=page.locator('[data-modal="mod-manager"]');
  const group=manager.locator('[data-mod-group="gameplay"]');
  await group.locator('[data-toggle-bundle]').tap();
  for (const [kind,id] of [['scenario','zhanguo-260'],['mod','zhanguo-heroes'],['mod','zhanguo-troops']]) {
    const toggle=group.locator('[data-kind="'+kind+'"][data-mod="'+id+'"]');
    assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  }
  await Promise.all([page.waitForEvent('load'),manager.getByText('应用并重新加载').tap()]);
  await page.waitForFunction(()=>window.__game?.debug);
  await skipIntro(page);
  await page.getByText('新的征程').tap();
  const campaign=page.locator('[data-campaign="zhanguo-260"]');
  assert.match(await campaign.innerText(),/长平之战[\s\S]*公元前260/);
  await campaign.tap();
  await page.locator('[data-campaign-go]').tap();
  assert.match(await page.locator('.level').first().innerText(),/3个月后可进攻/);
  await page.locator('.level',{hasText:'LEVEL 1'}).tap();
  await page.locator('.ruler',{hasText:'秦昭襄王'}).tap();
  await page.locator('.setup-start').tap();
  const stop=closeMessages(page,{aiTurns:true});
  try { await page.locator('.dock').waitFor(); } finally { stop(); }
  const date=page.locator('.topbar .date');
  assert.match(await date.innerText(),/公元前260年\s*4月/);
  await page.locator('[data-tab="army"]').tap();
  const recruit=page.locator('.dock [data-act="conscript"]');
  assert.match(await recruit.innerText(),/每100兵16金/);
  assert.match(await recruit.getAttribute('title'),/每100兵16金/);
  await recruit.tap();
  const draft=page.getByRole('dialog',{name:'征兵'});
  assert.match(await draft.innerText(),/每100人 16 金/);
  await draft.getByText('取消').tap();
  const state=()=>page.evaluate(async()=>{
    const {G,g}=window.__game,{mods}=await import('./engine/mod/runtime.js');
    const id=G.entityId('officers','zg_bai_qi');
    const count=G.troopComposition(g,id).filter(key=>key==='zhanguo-troops/zg_raider').length;
    return [g.content.scenario,g.year,g.month,G.entityKey('cities',G.officerCity(g,id).id),count,mods.errors];
  });
  const before=await state();
  assert.deepEqual(before,['zhanguo-260',-259,3,'yewang',1,[]]);
  assert.equal(await page.evaluate(()=>{
    const {G,g}=window.__game;
    return G.save(g,1) && G.load(1)?.content.scenario;
  }),'zhanguo-260');
  await page.reload();
  await page.waitForFunction(()=>window.__game?.debug);
  await skipIntro(page);
  // A phone can create a more recent autosave on reload.
  const resume=page.getByRole('button',{name:/继续(上次|记录)/});
  assert.match(await resume.innerText(),/公元前260年4月.*秦昭襄王/);
  await resume.tap();
  await page.locator('.dock').waitFor();
  assert.deepEqual(await state(),before);
  assert.match(await date.innerText(),/公元前260年\s*4月/);

  await page.locator('.wikibtn').tap();
  const officer=page.locator('.wikitable tbody tr',{hasText:'白起'});
  assert.match(await officer.innerText(),/野王/);
  await officer.locator('.nm').tap();
  const card=page.getByRole('dialog',{name:'白起'});
  for (const [label,pattern] of [['人屠',/全军普攻伤害 \+40%.*\+80%/],['军制',/秦锐士[\s\S]*专属兵种 1 队/]]) {
    await card.getByRole('button',{name:label,exact:true}).tap();
    const panel=page.getByRole('dialog',{name:label});
    assert.match(await panel.innerText(),pattern);
    await panel.getByRole('button',{name:'OK'}).tap();
  }
  assert.deepEqual(page.errors,[]);
});
