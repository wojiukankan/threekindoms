import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro,zipOf} from '../shared/game.mjs';
import {officialOnly,installBundles} from '../shared/gameplay-bundles.mjs';
import {readFileSync} from 'node:fs';
import {buildBundle} from '../../tools/mods/bundle.mjs';

async function observe(page) {
  return page.evaluate(async()=>{
    const {G}=window.__game;
    const {activeRuleset}=await import('./engine/core/ruleset.js');
    const g=G.newGame(4,1,42), count=G.citiesOf(g,4).length;
    const allowance=G.books(g,4);
    const wins=[4,5].map(n=>{
      const probe=structuredClone(g);
      probe.cities.forEach((c,i)=>c.faction=i<n?4:1);
      return G.unified(probe);
    });
    return {id:activeRuleset().id,count,allowance,wins};
  });
}

test('the shipped short game switches just the budget and victory test', async t=>{
  const game=await startGame();
  t.after(()=>game.close());
  const p=await game.open('&flat&fixedseed&scenario=sample-10');
  const before=await observe(p);
  assert.deepEqual(before.wins,[false,false]);
  await p.goto(p.url().replace('sample-10','five-cities'));
  await p.waitForFunction(()=>window.__game?.debug);
  assert.deepEqual(await observe(p),{...before,id:'short-war',allowance:before.allowance+2,wins:[false,true]});
  assert.deepEqual(p.errors,[]);
});

test('mixed ZIP, separate ruleset provider, missing rules and restored save',async t=>{
  const game=await startGame();
  t.after(()=>game.close());
  const p=await game.open('&flat&fixedseed',{setup:officialOnly});
  p.setDefaultTimeout(15000);
  await installBundles(p,['examples','gameplay']);
  await skipIntro(p);
  await p.getByText('新的征程').click();
  await p.locator('[data-campaign="five-cities"]').click();
  await p.locator('[data-campaign-go]').click();
  await p.locator('.ruler').first().waitFor();
  assert.equal((await observe(p)).id,'short-war');
  const token=await p.evaluate(async()=>{
    const {G}=window.__game, {mods}=await import('./engine/mod/runtime.js');
    const g=G.newGame(4,1,42);
    mods.start(g,false);
    g.current=4; g.monthDone=true;
    g.mods.corps.data.note=38;
    G.save(g,1);
    return [G.storageKeys().slot(1),g.ruleState.id,G.hasSkill('guan_yu','skill-demo/fire_master')];
  });
  assert.deepEqual(token.slice(1),['short-war',true]);
  const saved=()=>p.evaluate(k=>localStorage.getItem(k),token[0]);
  const original=await saved();
  const apply=async files=>{
    await p.locator('[data-mod-manager]').click();
    const box=p.locator('[data-modal="mod-manager"]');
    await box.locator('input[type=file]').setInputFiles(files);
    await box.locator('[role="status"]').filter({hasText:/examples|短局/}).waitFor();
    await Promise.all([p.waitForEvent('load'),box.getByText('应用并重新加载').click()]);
    await p.waitForFunction(()=>window.__game?.debug);
    await skipIntro(p);
  };
  await p.reload(); await skipIntro(p);
  const zip=(id,meta)=>({name:id+'.zip',mimeType:'application/zip',
    buffer:buildBundle({id,version:'1.2',...meta},'mods/examples')});
  await apply(zip('examples',{maps:['sample-10'],scenarios:['sample-10','five-cities'],gameplay:['skill-demo']}));
  await p.getByText('继续记录').click();
  const error=p.locator('[data-modal="missing-mods"]');
  assert.match(await error.innerText(),/short-war/);
  assert.equal(await saved(),original);
  await p.keyboard.press('Escape');
  // A second provider omits capability declarations. Warn without disabling the skill.
  const json=obj=>Buffer.from(JSON.stringify(obj));
  await apply({name:'rules-only.zip',mimeType:'application/zip',buffer:zipOf({
    'bundle.json':json({id:'rules-only',version:'1.2',name:'短局',rulesets:['short-war']}),
    'rulesets/short-war/mod.json':json({type:'ruleset',id:'short-war',version:'1.0.1'}),
    'rulesets/short-war/main.js':readFileSync('mods/examples/rulesets/short-war/main.js'),
  })});
  await p.locator('[data-mod-manager]').click();
  assert.match(await p.locator('.mod-list').innerText(),/缺少能力 war.expedition/);
  await p.keyboard.press('Escape');
  await p.getByText('继续记录').click();
  await p.waitForFunction(()=>document.body.dataset.screen==='strategy');
  assert.deepEqual(await p.evaluate(()=>[window.__game.g.ruleState.id,window.__game.g.mods.corps.data.note,
    window.__game.G.hasSkill('guan_yu','skill-demo/fire_master')]),['short-war',38,true]);
  assert.deepEqual(p.errors,[]);
});
