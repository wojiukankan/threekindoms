import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro } from '../shared/game.mjs';

test('manual crossbows fire twice on one click and prompt for a second target only after a kill', async t => {
  const game = await startGame();
  t.after(() => game.close());
  const page = await game.open('&flat&fixedseed', {
    setup:ctx => ctx.addInitScript(() => localStorage.setItem('hd2d-plugins-v1',
      JSON.stringify({'manual-tactical':{enabled:true},'elite-troops':{enabled:true}}))),
  });
  await skipIntro(page);
  await page.evaluate(async () => {
    const {mods} = await import('./engine/mod/runtime.js');
    const bow = 'elite-troops/crossbow';
    window.shots = [];
    await mods.install({id:'volley-test'}, {register(m) {
      m.on('battle.start', ({battle}) => {
        for (const side of Object.values(battle.side)) side.start = side.o.soldiers = 300;
        battle.side.a.F = 40;
        battle.side.d.tp = 0;
      });
      m.rules.register('battle.composition', ({side}) => side === 'a' ? [bow,bow,'arc'] : ['arc','arc','arc']);
      m.on('battle.deployed', ({battle}) => {
        // Two crossbows face a healthy squad and a one-man squad. Both also see the central squad.
        const cells = {a:[[5,2],[5,6],[3,4]],d:[[7,2],[7,6],[5,4]]};
        for (const u of battle.units) if (u.idx) {
          [u.x,u.y] = cells[u.side][u.idx-1];
          if (u.side === 'd' && u.idx === 2) u.hp = 1;
        }
      });
      m.on('unit.attack', ({attacker,target,hit,ranged,event}) =>
        window.shots.push([attacker.idx,target.idx,hit,ranged,event.kill]));
    }});
    window.__game.debug.quickTactical(51,38,2);
  });
  await page.locator('.tq-form').first().click();
  await page.locator('.tq-deploy:not(.arming)').click();
  await page.locator('.tq-start button:not(.arming)').waitFor();
  await page.locator('.tq-speed button',{hasText:'4×'}).click();
  await page.locator('[data-controller="manual-tactical/manual"]').click();
  await page.locator('.tq-start button').click();

  async function turn() {
    await page.waitForFunction(() => {
      const next = document.querySelector('[data-manual-wait]');
      return next && next !== window.lastChoice;
    }, null, {timeout:15000});
    return page.evaluate(() => window.__tq.getCurrentUnit().idx);
  }
  async function shoot(idx) {
    const cell = await page.waitForFunction(i => {
      const {tview,debug} = window.__game;
      const target = window.__tq.units.find(u => u.side === 'd' && u.idx === i);
      const tile = tview.scene.children.find(m => m.visible &&
        m.userData.choice?.x === target.x && m.userData.choice.y === target.y);
      if (!tile) return;
      const {left,top,width,height} = debug.renderer.domElement.getBoundingClientRect();
      const point = tile.position.clone().project(tview.camera);
      // A reused choice tile's world matrix is updated by the next render.
      if (tview.hover(point) !== tile.userData.choice) return;
      window.lastChoice = document.querySelector('[data-manual-wait]');
      return [left+(1+point.x)*width/2, top+(1-point.y)*height/2];
    },idx,{timeout:5000});
    await page.mouse.click(...await cell.jsonValue());
  }

  assert.equal(await turn(),1);
  assert.match(await page.locator('.tq-controller-panel').innerText(),/弩兵/);
  await shoot(1);
  assert.equal(await turn(),2);
  assert.deepEqual(await page.evaluate(() => window.shots),[[1,1,true,true,false],[1,1,true,true,false]]);
  await shoot(2);
  assert.equal(await turn(),2);
  assert.equal(await page.locator('.tq-controller-panel .move').count(),0);
  assert.deepEqual(await page.evaluate(() => window.shots.slice(2)),[[2,2,true,true,true]]);
  await shoot(3);
  assert.equal(await turn(),3);
  assert.deepEqual(await page.evaluate(() => window.shots.slice(3)),[[2,3,true,true,false]]);
  assert.deepEqual(page.errors,[]);
});
