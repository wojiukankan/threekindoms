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

test('same slot in two campaigns follows source on title and editor',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const p=await server.open('&flat');
  const base=p.url();
  const save=()=>p.evaluate(()=>{
    const {G}=window.__game;
    const g=G.newGame(4,1,42);
    g.current=4; g.monthDone=true;
    G.save(g,1);
    return G.load(1).cities.length;
  });
  assert.equal(await save(),30);
  await p.goto(base+'&scenario=sample-10');
  await p.waitForFunction(()=>window.__game?.debug);
  assert.equal(await save(),10);
  await p.reload();
  await skipIntro(p);
  await p.locator('[data-campaign-records]:visible').click();
  await p.locator('[data-record-source="vanilla-189"]').click();
  await p.waitForFunction(()=>window.__game?.G.load(1)?.cities.length===30);
  await p.goto(new URL('/tools/editor/save-editor.html',base).href);
  await p.locator('[data-campaign-records]:visible').click({timeout:10000});
  await p.locator('[data-record-source="sample-10"]').click();
  await p.waitForFunction(()=>window.__editor?.g?.cities.length===10,null,{timeout:10000});
  assert.deepEqual(p.errors,[]);
});
