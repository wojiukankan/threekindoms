import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro } from '../shared/game.mjs';

test('one manual shot shows both damage numbers and the secondary recovery before the next choice',async t=>{
  const game=await startGame();
  t.after(()=>game.close());
  const page=await game.open('&flat&fixedseed',{
    setup:ctx=>ctx.addInitScript(()=>localStorage.setItem('hd2d-plugins-v1',
      JSON.stringify({'manual-tactical':{enabled:true}}))),
  });
  await skipIntro(page);
  await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    await mods.install({id:'ray-test'},{register(m){
      m.on('battle.start',({battle})=>{
        for(const side of Object.values(battle.side)) side.start=side.o.soldiers=200;
        battle.side.a.F=40;
        battle.side.d.tp=0;
      });
      m.rules.register('battle.composition',()=>['arc','arc']);
      m.on('battle.deployed',({battle})=>{
        const cells={a:[[5,4],[3,1]],d:[[7,4],[8,4]]};
        for(const u of battle.units) if(u.idx) {
          [u.x,u.y]=cells[u.side][u.idx-1];
          if(u.idx===1) u.hp=u.side==='d'?5:95;
        }
      });
      m.rules.register('unit.attackTargets',({previous,ray})=>[...previous,{unit:ray[1],scale:0.5}]);
      m.on('unit.afterAttack',({battle,attacker,secondary})=>{
        if(secondary) battle.recoverTroops(attacker,3,'probe');
      });
    }});
    window.__game.debug.quickTactical(51,38,2);
  });
  await page.locator('.tq-form').first().click();
  await page.locator('.tq-deploy:not(.arming)').click();
  await page.locator('.tq-start button:not(.arming)').waitFor();
  await page.locator('[data-controller="manual-tactical/manual"]').click();
  await page.locator('.tq-start button').click();
  await page.locator('[data-manual-wait]').waitFor();
  const cell=await page.waitForFunction(()=>{
    const {tview,debug}=window.__game;
    const tile=tview.scene.children.find(m=>m.visible&&m.userData.choice?.x===7&&m.userData.choice.y===4);
    if(!tile) return;
    const point=tile.position.clone().project(tview.camera);
    if(tview.hover(point)!==tile.userData.choice) return;
    const {left,top,width,height}=debug.renderer.domElement.getBoundingClientRect();
    window.numbers=[];
    new MutationObserver(changes=>{
      for(const change of changes) for(const el of change.addedNodes)
        if(el.classList?.contains('dmg')) window.numbers.push(el.textContent);
    }).observe(document.body,{childList:true,subtree:true});
    return [left+(1+point.x)*width/2,top+(1-point.y)*height/2];
  },null,{timeout:5000});
  await page.mouse.click(...await cell.jsonValue());
  await page.waitForFunction(()=>window.__tq.getCurrentUnit()?.idx===2&&document.querySelector('[data-manual-wait]'),
    null,{timeout:15000});
  assert.deepEqual(await page.evaluate(()=>window.numbers),['-5','-13','+3']);
  assert.deepEqual(page.errors,[]);
});
