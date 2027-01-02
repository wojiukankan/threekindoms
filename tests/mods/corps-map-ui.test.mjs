import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, newCampaign } from '../shared/game.mjs';

for (const flat of [false,true]) test('corps labels, details and borders follow district edits on '+(flat?'phone':'sand table'),async t=>{
  const server=await startGame(flat ? {width:844,height:390} : {});
  t.after(()=>server.close());
  const page=await server.open('&fixedseed'+(flat?'&phone&flat':''),{hasTouch:flat,setup:ctx=>ctx.addInitScript(()=>{
    localStorage.setItem('hd2d-plugins-v1',JSON.stringify({corps:{enabled:true}}));
    localStorage.setItem('hd2d-setup-options',JSON.stringify({modSecrets:{corps:{autonomy:true}}}));
  })});
  await newCampaign(page,'袁绍');
  const manage=page.locator('[data-plugin-action="corps/manage"]');
  const panel=page.locator('[data-modal="corps"]');
  const close=()=>panel.locator('.foot').getByText('关闭').click();
  const districts=()=>page.evaluate(()=>[...document.querySelectorAll('.ctag .district-badge')].map(b=>
    [b.parentElement.firstChild.textContent,b.title,b.textContent,getComputedStyle(b).backgroundColor]));
  const pick=async id=>{
    await page.locator('.mappick [data-cid="'+id+'"]').click();
    await page.locator('.mappick .end').click();
  };
  const visibleLines=()=>page.evaluate(async()=>{
    const s=window.__game.strategy;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    if (!s.flat) {
      const ink=s.scene.getObjectByName('district-lines');
      return !!(ink?.visible && ink.geometry.instanceCount);
    }
    // The flat renderer caches land separately from labels, flags and weather.
    const cv=s.debugUnder(), data=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;
    let blue=0;
    for(let i=0;i<data.length;i+=4)
      if(Math.abs(data[i]-116)<11 && Math.abs(data[i+1]-197)<12 && data[i+2]>238) blue++;
    return blue>12;
  });
  assert.deepEqual(await districts(),[]);
  await manage.click();
  await panel.getByText('新建军团').click();
  await pick(1);
  await panel.locator('select').nth(1).selectOption('civil');
  await close();
  assert.deepEqual(await districts(),[['幽州','第1军团','1','rgb(116, 197, 255)']]);
  await page.evaluate(()=>window.__game.strategy.tagOf(1).click());
  const details=page.locator('.city-district');
  assert.match(await details.innerText(),/第1军团\s*军团长\s*高览\s*内政发展/);
  await page.locator('.terrbtn').click();
  assert.equal(await visibleLines(),true);
  const toggleAutonomy=async()=>{
    await page.locator('.sysmenu-btn').click();
    if (flat) await page.locator('.sysmenu-tabs [data-tab="rules"]').click();
    await page.locator('.sysmenu-list button',{hasText:'军团自治'}).click();
  };
  await toggleAutonomy();
  assert.deepEqual(await districts(),[]);
  assert.equal(await details.count(),0);
  assert.equal(await visibleLines(),false);
  await toggleAutonomy();
  assert.equal((await districts()).length,1);
  assert.equal(await visibleLines(),true);
  await page.evaluate(()=>window.__game.strategy.territoryOf(4));
  assert.equal(await visibleLines(),false);
  await page.evaluate(()=>window.__game.strategy.territoryOf(null));
  assert.equal(await visibleLines(),true);
  await page.locator('.terrbtn').click();
  assert.equal(await visibleLines(),false);
  assert.equal((await districts()).length,1);
  await page.locator('.terrbtn').click();
  await manage.click();
  await panel.getByText('第1军团',{exact:true}).click();
  await panel.getByText('调整辖区').click();
  await pick(3);
  await close();
  assert.deepEqual((await districts()).map(row=>row[0]).sort(),['幽州','青州']);
  await page.evaluate(()=>{
    const {g,strategy:s,debug}=window.__game;
    g.cities[1].faction=4;
    s.refresh(g); debug.hud();
  });
  assert.deepEqual((await districts()).map(row=>row[0]),['青州']);
  assert.equal(await details.count(),0);
  await manage.click();
  await panel.getByText('第1军团',{exact:true}).click();
  await panel.getByText('解散军团').click();
  await close();
  assert.deepEqual(await districts(),[]);
  assert.equal(await visibleLines(),false);
  assert.deepEqual(await page.evaluate(async()=>(await import('./engine/mod/runtime.js')).mods.errors),[]);
  assert.deepEqual(page.errors,[]);
});
