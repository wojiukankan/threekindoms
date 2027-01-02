import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, newCampaign, closeMessages } from '../shared/game.mjs';

test('a single scrollable corps report waits for confirmation before the turn advances', async t => {
  const server = await startGame({width:667,height:360});
  t.after(() => server.close());
  const page = await server.open('&phone&flat&fixedseed',{hasTouch:true,setup:ctx =>
    ctx.addInitScript(() => localStorage.setItem('hd2d-plugins-v1',JSON.stringify({corps:{enabled:true}})))});
  await newCampaign(page,'袁绍');
  await page.waitForSelector('.dock');
  await page.evaluate(() => {
    const {g,debug} = window.__game;
    const {secrets,data} = g.mods.corps;
    secrets.autonomy = true;
    data.issued = g.year * 12 + g.month;
    // Give both districts enough work to overflow the phone viewport.
    data.groups = [1,3].map((id,i) => ({
      id:i+1,ids:[id],leader:g.cities[id].officers[0],policy:'civil',orders:[],books:4,
    }));
    debug.hud();
  });
  await page.locator('.endturn button').tap();
  await page.locator('.modal .btn.primary').tap();
  const panel = page.locator('[data-modal="corps-report"]');
  await panel.waitFor();
  const report = await page.evaluate(() => window.__game.g.mods.corps.data.report);
  assert.equal(await page.locator('.ctag .district-badge').count(),2);
  assert.equal(report.count,8);
  assert.equal(await panel.locator('details').count(),2);
  const contents = await panel.locator('.corps-report').innerText();
  assert.match(contents,/189\/1.*8 次行动/);
  for (const row of report.rows) {
    assert.ok(contents.includes('第'+row.id+'军团'));
    assert.ok(row.notes.length);
    for (const note of row.notes) assert.ok(contents.includes(note.replace(/ +/g,' ')));
  }
  await page.keyboard.press('Escape');
  await page.mouse.click(1,1);
  assert.ok(await panel.isVisible());
  assert.ok(await panel.evaluate(box => {
    const body = box.querySelector('.corps-report');
    body.scrollTop = body.scrollHeight;
    return body.scrollTop > 0 && box.scrollWidth <= box.clientWidth && box.scrollHeight <= box.clientHeight
      && box.querySelector('.primary').getBoundingClientRect().bottom <= innerHeight;
  }));
  assert.equal(await page.evaluate(() => {
    const {g} = window.__game;
    return g.current === g.player && g.month === 0;
  }),true);
  await panel.getByRole('button',{name:'确定'}).tap();
  const stop = closeMessages(page,{aiTurns:true});
  try {
    await page.waitForFunction(() => {
      const {g} = window.__game;
      return g.month === 1 && g.current === g.player && document.querySelector('.dock');
    });
  } finally { stop(); }
  await page.locator('[data-plugin-action="corps/manage"]').tap();
  const manager = page.locator('[data-modal="corps"]');
  await manager.getByRole('button',{name:'军团月报'}).tap();
  assert.equal(await manager.locator('.corps-report').innerText(),contents);
  await manager.getByRole('button',{name:'军团',exact:true}).tap();
  // Earlier saves store the date and rows only.
  await page.evaluate(() => { delete window.__game.g.mods.corps.data.report.count; });
  await manager.getByRole('button',{name:'军团月报'}).tap();
  assert.equal(await manager.locator('.corps-report b').innerText(),report.date);
  assert.equal(await manager.locator('details').count(),2);
  assert.deepEqual(await page.evaluate(async () => (await import('./engine/mod/runtime.js')).mods.errors),[]);
  assert.deepEqual(page.errors,[]);
});
