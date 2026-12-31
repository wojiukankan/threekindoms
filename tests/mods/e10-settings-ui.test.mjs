import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, zipOf } from '../shared/game.mjs';

const manifest = id => ({id,version:'1.0.0',apiVersion:1,entry:'main.js',labels:'strings.json',name:'name',
  enabledByDefault:true,
  settings:{
    cap:{name:'cap',default:10,min:1,max:20},
    sound:{type:'boolean',name:'sound',default:true,group:'general',description:'soundHint'},
    mode:{type:'enum',name:'mode',default:1,group:'general',options:[{value:1,name:'low'},{value:2,name:'high'}]},
    rate:{type:'percent',name:'rate',default:30,group:'rates'},
    amount:{type:'range',name:'amount',min:0,max:10,step:0.5,default:2,group:'rates'},
  },
  presets:[{id:'bonus',name:'bonus',settings:{sound:false,mode:2,rate:80,amount:3.5}}],
});
const labels = {'zh-Hans':{name:'参数示例',cap:'上限',general:'基本设置',sound:'提示音',soundHint:'战斗结束后播放提示音',
  mode:'难度',low:'初级',high:'高级',rates:'奖励',rate:'概率',amount:'倍率',bonus:'高奖励'}};
const bundle = id => ({ id,version:'1.0.0',gameplay:[id] });
const script = 'export function register(m){m.lifecycle({new({settings,state}){state.set("observed",settings)}})}';
const json = o => Buffer.from(JSON.stringify(o));

test('typed options, grouping, presets and defaults work for both built-in and ZIP gameplay',async t=>{
  const server = await startGame();
  t.after(()=>server.close());
  const page = await server.open('&flat',{setup:async ctx=>{
    await ctx.route('**/mods/index.json',r=>r.fulfill({json:['vanilla','sample']}));
    await ctx.route('**/mods/sample/bundle.json',r=>r.fulfill({json:bundle('sample')}));
    await ctx.route('**/mods/sample/gameplay/sample/mod.json',r=>r.fulfill({json:manifest('sample')}));
    await ctx.route('**/mods/sample/gameplay/sample/strings.json',r=>r.fulfill({json:labels}));
    await ctx.route('**/mods/sample/gameplay/sample/main.js',r=>r.fulfill({body:script,contentType:'text/javascript'}));
  }});
  const manager = page.locator('[data-modal="mod-manager"]');
  const open = async () => {
    await skipIntro(page);
    await page.locator('[data-mod-manager]').click();
  };
  const panel = id => manager.locator('[data-mod-group="'+id+'"] .mod-settings');
  await open();
  await manager.locator('input[type=file]').setInputFiles({name:'extra.zip',mimeType:'application/zip',buffer:zipOf({
    'bundle.json':json(bundle('extra')),
    'gameplay/extra/mod.json':json(manifest('extra')),
    'gameplay/extra/strings.json':json(labels),
    'gameplay/extra/main.js':Buffer.from(script),
  })});
  for (const id of ['extra','sample']) {
    const box = panel(id);
    const field = key => box.locator('[data-setting="'+key+'"]');
    await box.getByText('战斗结束后播放提示音').waitFor();
    assert.equal(await box.getByText('参数预设').count(),1);
    assert.equal(await box.locator('.mod-setting-group').count(),2);
    assert.equal(await box.getByText('高级').count(),1);
    await field('cap').fill('18');
    await box.getByText('高奖励').click();
    assert.equal(await field('cap').inputValue(),'18');
    assert.equal(await field('sound').getAttribute('aria-pressed'),'false');
    assert.equal(await field('mode').inputValue(),'2');
    assert.equal(await field('rate').inputValue(),'80');
    assert.equal(await box.locator('output').innerText(),'3.5');
    await box.getByText('恢复默认').click();
    assert.equal(await field('cap').inputValue(),'10');
    assert.equal(await field('sound').getAttribute('aria-pressed'),'true');
    assert.equal(await field('mode').inputValue(),'1');
    assert.equal(await field('rate').inputValue(),'30');
    assert.equal(await field('amount').inputValue(),'2');
    await field('sound').click();
    await field('mode').selectOption('2');
    await field('rate').fill('115');
    await field('amount').press('ArrowRight');
  }
  await Promise.all([page.waitForEvent('load'),manager.getByText('应用并重新加载').click()]);
  await page.waitForFunction(()=>window.__game?.debug);
  const observed = await page.evaluate(async()=>{
    const { mods } = await import('./engine/mod/runtime.js');
    const { preferences } = await import('./engine/mod/storage.js');
    const g = window.__game.G.newGame(4,1,42);
    mods.start(g,false,preferences());
    return [g.mods.sample.data.observed,g.mods.extra.data.observed];
  });
  const expected = {cap:10,sound:false,mode:2,rate:100,amount:2.5};
  assert.deepEqual(observed,[expected,expected]);
  assert.deepEqual(page.errors,[]);
});
