import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,newCampaign} from '../shared/game.mjs';

const menu='[data-plugin-action="city-overview/open"]';
const dialog='[data-modal="city-overview"]';
const detail='[data-modal="city-overview-detail"]';

async function open(t,phone) {
  const server=await startGame(phone?{width:667,height:360}:{});
  t.after(()=>server.close());
  const page=await server.open('&fixedseed&flat'+(phone?'&phone':''),{hasTouch:phone,setup:ctx=>
    ctx.addInitScript(()=>localStorage.setItem('hd2d-plugins-v1',JSON.stringify({
      'city-overview':{enabled:true},corps:{enabled:true},
    })))});
  await newCampaign(page,'袁绍');
  await page.waitForSelector('.dock');
  return page;
}

test('city overview opens from the map, sorts, filters by corps, shows details and focuses an empty city with ID zero',async t=>{
  const page=await open(t,false);
  const panel=page.locator(dialog);
  const original=await page.evaluate(()=>{
    const {g,debug}=window.__game;
    g.mods.corps.secrets.autonomy=true;
    g.mods.corps.data.groups=[{id:2,leader:g.cities[1].officers[0],policy:'support',ids:[1]}];
    debug.hud();
    return JSON.stringify(g);
  });
  await page.locator(menu).click();
  const rows=panel.locator('tbody tr[data-city]');
  assert.equal(await rows.count(),3);
  const first=rows.first();
  await panel.locator('[data-sort="troops"]').click();
  const largest=await first.getAttribute('data-city');
  await panel.locator('[data-sort="troops"]').click();
  assert.notEqual(await first.getAttribute('data-city'),largest);
  await panel.locator('select').selectOption('group-2');
  assert.equal(await rows.count(),1);
  assert.equal(await first.getAttribute('data-city'),'1');
  await first.getByRole('button',{name:'查看幽州详情'}).click();
  assert.match(await page.locator(detail).innerText(),/后方支援/);
  await page.keyboard.press('Escape');
  await page.locator(detail).waitFor({state:'detached'});
  await panel.locator('select').selectOption('all');
  await panel.locator('[data-view="civil"]').click();
  assert.match(await panel.innerText(),/预计收米/);
  await panel.locator('input').fill('并州');
  assert.equal(await rows.count(),1);
  assert.match(await first.innerText(),/尚未侦察/);
  assert.equal(await first.locator('button').count(),1);
  await panel.locator('[data-issues]').click();
  assert.equal(await rows.count(),0);
  await panel.locator('[data-issues]').click();
  await panel.locator('input').fill('辽东');
  await first.getByRole('button',{name:'定位到辽东'}).click();
  await panel.waitFor({state:'detached'});
  assert.equal(await page.locator('.citypanel h2').innerText(),'辽东');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__game.g))===original,true);
  assert.deepEqual(await page.evaluate(async()=>(await import('./engine/mod/runtime.js')).mods.errors),[]);
  assert.deepEqual(page.errors,[]);
});

test('phone overview scrolls within the panel and locates a city from its details',async t=>{
  const page=await open(t,true);
  await page.locator(menu).tap();
  const panel=page.locator(dialog);
  await panel.locator('select').selectOption('all');
  await panel.locator('[data-view="civil"]').tap();
  assert.ok(await panel.evaluate(box=>{
    const list=box.querySelector('.jco-scroll');
    return box.clientWidth>=box.scrollWidth && box.clientHeight>=box.scrollHeight &&
      list.clientHeight>100 && list.scrollHeight>list.clientHeight;
  }));
  await panel.locator('input').fill('高览');
  await panel.getByRole('button',{name:'查看幽州详情'}).tap();
  await page.locator(detail).getByRole('button',{name:'定位到幽州'}).tap();
  await panel.waitFor({state:'detached'});
  assert.equal(await page.locator('.citypanel h2').innerText(),'幽州');
  assert.deepEqual(page.errors,[]);
});
