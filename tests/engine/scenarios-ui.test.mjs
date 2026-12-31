import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro} from '../shared/game.mjs';

test('phone preview is reversible and attaches the selected map before setup',async t=>{
  const server=await startGame({width:844,height:390});
  t.after(()=>server.close());
  const p=await server.open('&scenarios&flat',{hasTouch:true});
  await skipIntro(p);
  for(const cancel of [true,false]) {
    await p.getByText('新的征程').click();
    await p.locator('[data-campaign="sample-10"]').click();
    await p.locator('.campaign-preview canvas').waitFor({timeout:10000});
    assert.match(await p.locator('.campaign-detail').innerText(),/10 城/);
    assert.equal(await p.evaluate(()=>window.__game.G.data().cities.length),30);
    if(cancel) await p.keyboard.press('Escape');
    else await p.locator('[data-campaign-go]').click();
  }
  await p.locator('.ruler').first().waitFor({timeout:15000});
  assert.equal(await p.evaluate(()=>window.__game.G.data().cities.length),10);
  assert.deepEqual(p.errors,[]);
});
