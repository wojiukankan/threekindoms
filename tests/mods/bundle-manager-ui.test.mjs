import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, closeMessages } from '../shared/game.mjs';

test('bundle controls, individual campaigns and growth settings survive apply but discard edits on Back', async t => {
  const server = await startGame();
  t.after(() => server.close());
  const page = await server.open('&flat&fixedseed');
  const manager = page.locator('[data-modal="mod-manager"]');
  const group = id => manager.locator('[data-mod-group="' + id + '"]');
  const toggle = id => group(id).locator('[data-toggle-bundle="' + id + '"]');
  const gameplay = group('gameplay'), campaigns = group('ctxpilot-scenarios');
  const growth = gameplay.locator('[data-mod="growth-stats"]');
  const chibi = campaigns.locator('[data-mod="chibi-208"]');
  const inputs = gameplay.locator('input[type=number]');
  const open = async () => {
    await page.locator('[data-mod-manager]').click();
    await manager.waitFor();
  };
  const back = async () => {
    await manager.getByText('返回', { exact:true }).click();
    await manager.waitFor({ state:'hidden' });
  };
  const checkGroup = async (id, state, count) => {
    assert.equal(await toggle(id).getAttribute('aria-pressed'), state, id);
    assert.equal(await group(id).locator('[data-mod][aria-pressed=true]').count(), count, id);
  };
  await skipIntro(page);
  await open();
  assert.deepEqual(await manager.locator('[data-mod-group]').evaluateAll(groups =>
    groups.map(g => g.dataset.modGroup).sort()), ['ctxpilot-scenarios', 'examples', 'gameplay', 'jicki', 'vanilla', 'wojiukankan-zhanguo']);
  assert.equal(await group('vanilla').locator('[data-mod="warlike-ai"]').count(), 1);
  assert.equal(await group('examples').locator('[data-mod="skill-demo"]').count(), 1);
  assert.equal(await gameplay.locator('[data-mod]').count(), 15);
  assert.equal(await campaigns.locator('[data-kind="scenario"]').count(), 8);
  // Maps are available by default. The nine plugins and five scenarios start off.
  await checkGroup('gameplay', 'mixed', 1);
  assert.equal(await gameplay.locator('[data-mod="japan-sengoku"]').getAttribute('aria-pressed'), 'true');
  await toggle('gameplay').click();
  await checkGroup('gameplay', 'true', 15);
  await toggle('gameplay').click();
  await checkGroup('gameplay', 'false', 0);
  await checkGroup('jicki', 'false', 0);
  await toggle('jicki').click();
  await checkGroup('jicki', 'true', 3);
  await group('jicki').locator('[data-mod="ai-combat"]').click();
  await checkGroup('jicki', 'mixed', 2);
  await toggle('jicki').click();
  await toggle('jicki').click();
  await checkGroup('jicki', 'false', 0);
  await growth.click();
  await checkGroup('gameplay', 'mixed', 1);
  await inputs.nth(0).fill('83');
  await inputs.nth(1).fill('61');
  await gameplay.locator('[data-readme="coalition"]').click();
  const readme = page.locator('[data-modal="mod-readme"]');
  await readme.getByText('谁会结盟', { exact:true }).waitFor();
  assert.match(await readme.locator('table').innerText(), /3000 预备兵/);
  await readme.getByText('返回', { exact:true }).click();
  await checkGroup('gameplay', 'mixed', 1);
  await checkGroup('ctxpilot-scenarios', 'false', 0);
  await chibi.click();
  await checkGroup('ctxpilot-scenarios', 'mixed', 1);
  await Promise.all([page.waitForEvent('load'), manager.getByText('应用并重新加载').click()]);
  await page.waitForFunction(() => window.__game?.debug);
  await skipIntro(page);

  // Change both the saved options and child switches, then leave without applying.
  await open();
  await inputs.nth(0).fill('92');
  await inputs.nth(1).fill('70');
  await growth.click();
  await chibi.click();
  await back();
  await open();
  await checkGroup('gameplay', 'mixed', 1);
  await checkGroup('ctxpilot-scenarios', 'mixed', 1);
  assert.equal(await growth.getAttribute('aria-pressed'), 'true');
  assert.equal(await chibi.getAttribute('aria-pressed'), 'true');
  assert.equal(await inputs.nth(0).inputValue(), '83');
  assert.equal(await inputs.nth(1).inputValue(), '61');
  await back();

  await page.getByText('新的征程').click();
  await page.locator('[data-campaign="chibi-208"]').click();
  assert.equal(await page.locator('[data-campaign]').count(), 2);
  await page.locator('[data-campaign-go]').click();
  await page.locator('.ruler', { hasText:'刘备' }).dblclick();
  await page.waitForFunction(() => document.body.dataset.screen === 'strategy');
  const stop = closeMessages(page, { aiTurns:true });
  try { await page.locator('.dock').waitFor(); } finally { stop(); }

  // Both gains would exceed the chosen caps with the default settings.
  assert.deepEqual(await page.evaluate(() => {
    const { g, G } = window.__game;
    const city = g.cities.find(c => c.officers.length && G.data().cities[c.id].facilities.school);
    const id = city.officers[0], o = g.officers[id];
    city.gold = 999;
    Object.assign(o, { hp:70, maxHp:82, war:50, level:1, exp:0, int:20, virtue:60 });
    G.addExp(g, id, G.data().rules.level_exp[0]);
    G.study(g, city.id, id);
    return [g.content.scenario, o.maxHp, o.hp, o.virtue];
  }), ['chibi-208', 83, 71, 61]);
  assert.deepEqual(page.errors, []);
});

test('selecting a pack switches from an independent campaign, disabling it applies to new games only', async t => {
  const server = await startGame();
  t.after(() => server.close());
  const page = await server.open('&flat&packs&scenario=sample-10&pack=none');
  const title = async () => {
    await page.waitForFunction(() => window.__game?.debug);
    await skipIntro(page);
  };
  await title();
  assert.equal(await page.evaluate(() => window.__game.G.data().cities.length), 10);
  await page.locator('.tt-menu button', {hasText:'数据包'}).click();
  await Promise.all([page.waitForEvent('load'), page.locator('.packs button', {hasText:'加城样例'}).click()]);
  await title();
  assert.deepEqual(await page.evaluate(() => {
    const {G} = window.__game;
    return [G.contentSource().scenario, G.data().pack?.id, G.data().cities.length, G.save(G.newGame(4,1,42),1)];
  }), ['vanilla-189', 'sample-cities', 32, true]);

  await page.locator('[data-mod-manager]').click();
  const manager = page.locator('[data-modal="mod-manager"]');
  await manager.locator('[data-kind="pack"][data-mod="sample-cities"]').click();
  await Promise.all([page.waitForEvent('load'), manager.getByText('应用并重新加载').click()]);
  await title();
  const remembered = page.url();
  for (const url of [remembered, remembered + '&pack=sample-cities']) {
    if (url !== page.url()) { await page.goto(url); await title(); }
    assert.equal(await page.evaluate(() => window.__game.G.load(1)?.cities.length), 32);
    await page.getByText('新的征程').click();
    await page.locator('.ruler').first().waitFor();
    assert.equal(await page.evaluate(() => window.__game.G.data().cities.length), 30);
  }
  assert.deepEqual(page.errors, []);
});

test('phone README keeps markup inert, scrolls wide tables locally and falls back to the description', async t => {
  const server = await startGame({ width:667, height:360 });
  t.after(() => server.close());
  const page = await server.open('&phone&flat', { hasTouch:true });
  await skipIntro(page);
  const panel = page.locator('[data-modal="mod-readme"]');
  const show = source => page.evaluate(async text => {
    const { showReadme } = await import('./engine/mod/ui/readme.js');
    void showReadme({ id:'fixture', name:'Fixture', description:{ 'zh-Hans':'备用说明' },
      async readme() { if (text == null) throw Error('missing'); return text; } });
  }, source);
  await show([
    '## Notes', '- **Test** [label](other.md) ![picture](unused.png) <img>',
    '```html', '<button>code</button>', '```',
    '| Column | ' + 'W'.repeat(90) + ' |', '| --- | --- |', '| A | B |',
  ].join('\n'));
  assert.equal(await panel.locator('li strong').innerText(), 'Test');
  assert.match(await panel.locator('li').innerText(), /label picture <img>/);
  assert.equal(await panel.locator('pre code').innerText(), '<button>code</button>');
  assert.equal(await panel.locator('article :is(a,img,button)').count(), 0);
  assert.ok(await panel.locator('table').evaluate(table => {
    const wrap = table.parentElement, body = table.closest('article');
    return wrap.scrollWidth > wrap.clientWidth && body.scrollWidth <= body.clientWidth;
  }));
  await page.keyboard.press('Escape');
  await panel.waitFor({ state:'hidden' });
  await show(null);
  await panel.getByText('备用说明', { exact:true }).waitFor();
  await panel.getByText('返回', { exact:true }).click();
  assert.deepEqual(page.errors, []);
});
