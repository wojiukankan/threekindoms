import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startGame, resumeCampaign, skipIntro } from '../shared/game.mjs';
import * as G from '../../engine/core/game/game.js';

G.setData(JSON.parse(readFileSync(new URL('../../data/game-data.json', import.meta.url))));
const flags = { ageless:true, noWarDeath:true, noStudy:true, freeSave:true, sangu:true, warlike:true };

test('legacy campaign keeps all flags, recruitment progress and AI history through reload and save', async () => {
  const server = await startGame();
  try {
    const old = Object.assign(G.newGame(4, 1, 42), flags, {
      current:4, books:3, turnBooks:3, monthDone:true, slot:1, savedAt:1000,
      visits:{ 7:2 }, preferLost:[3], warlikeFought:[13], cheat:true,
    });
    const page = await server.open('&fixedseed', { save:JSON.stringify(old) });
    await resumeCampaign(page);
    const saved = await page.evaluate(() => {
      const {g,G} = window.__game;
      G.save(g, 2);
      return JSON.parse(localStorage.getItem('haou-hd2d-save:2'));
    });
    for (const key of [...Object.keys(flags),'visits','preferLost','warlikeFought','cheat','cities','officers','seed'])
      assert.deepEqual(saved[key], old[key], key);
    assert.equal(saved.mods, undefined);
    assert.deepEqual(page.errors, []);
  } finally { await server.close(); }
});

test('a disabled option disappears while old setup preferences and the hidden key sequence work', async () => {
  const server = await startGame({ width:667, height:360 });
  try {
    const page = await server.open('&phone', { setup:ctx => ctx.addInitScript(options => {
      localStorage.setItem('hd2d-setup-options', JSON.stringify(options));
      localStorage.setItem('hd2d-plugins-v1', JSON.stringify({ 'no-study':{ enabled:false } }));
    }, flags) });
    await skipIntro(page);
    await page.getByText('新的征程').click();
    assert.equal(await page.locator('[data-secret]').count(), 5);
    assert.equal(await page.locator('[data-secret="no-study/noStudy"]').count(), 0);
    assert.equal(await page.locator('[data-secret][aria-pressed=true]').count(), 5);
    for (let n = 0; n < 3; n++) for (const k of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']) await page.keyboard.press(k);
    assert.equal(await page.locator('.cheat', { hasText:'秘技' }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(page.errors, []);
  } finally { await server.close(); }
});
