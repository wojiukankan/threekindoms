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

import {readFileSync,readdirSync} from 'node:fs';
import {zipOf} from '../shared/zip.mjs';
import {closeMessages} from '../shared/game.mjs';

function fixture(folder,version='1.0.0') {
  const dir=folder+'/sample-10/';
  const files={};
  for(const path of readdirSync(dir,{recursive:true}).filter(p=>p.endsWith('.json'))) {
    const row=JSON.parse(readFileSync(dir+path));
    if(path==='map.json') {
      row.id='trial';
      for (const [k,file] of Object.entries(row.files)) row.files[k]=file.replace('maps/sample-10/','maps/trial/');
    }
    if(path==='scenario.json') {
      Object.assign(row,{id:'trial',map:'trial',name:'试局',version,dependencies:['corps','domestic-exp','growth-stats']});
    }
    if(folder==='scenarios'&&path==='cities.json') row[4].faction=4;
    if(path==='officers.json') for(const o of row) if(o.city===4&&o.appear==='initial') o.faction=4;
    files['trial/'+path]=Buffer.from(JSON.stringify(row));
  }
  return {name:folder+'.zip',mimeType:'application/zip',buffer:zipOf(files)};
}

test('install, update, transport, suspend, uninstall and restore an independent campaign',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const p=await server.open('&flat&fixedseed');
  p.setDefaultTimeout(15000);
  const title=async()=>{
    await p.waitForFunction(()=>window.__game?.debug);
    await skipIntro(p);
  };
  const apply=async()=>{
    await Promise.all([p.waitForEvent('load'),p.getByText('应用并重新加载').click()]);
    await title();
  };
  const open=()=>p.locator('[data-mod-manager]').click();
  const install=async files=>{
    await open();
    await p.locator('[data-modal="mod-manager"] input[type=file]').setInputFiles(files);
    await p.locator('[data-kind="scenario"][data-mod="trial"]').waitFor();
    await apply();
  };
  await title();
  await p.evaluate(()=>{
    const {G}=window.__game;
    G.save(G.newGame(4,1,12),1);
  });
  const archives=[fixture('maps'),fixture('scenarios')];
  const script={name:'gameplay.zip',mimeType:'application/zip',buffer:zipOf({
    'mod.json':Buffer.from(JSON.stringify({id:'trial',name:'Trial',version:'1.0.0'})),
    'main.js':Buffer.from('export function register(mod){mod.skills.register({id:"demo"})}'),
  })};
  await open();
  const manager=p.locator('[data-modal="mod-manager"]');
  await manager.locator('input[type=file]').setInputFiles([...archives,script]);
  await manager.locator('[data-kind="mod"][data-mod="trial"]').waitFor();
  const report=await manager.locator('[role="status"]').innerText();
  for(const kind of ['地图','剧本','玩法']) assert.ok(report.includes(kind),report);
  await apply();
  assert.ok(await p.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    return !!mods.definition('skills','trial/demo');
  }));
  await install([fixture('scenarios','1.1.0')]);
  await p.getByText('新的征程').click();
  await p.locator('[data-campaign="trial"]').click();
  await p.locator('[data-campaign-go]').click();
  for(const key of ['corps/autonomy','domestic-exp/experience']) await p.locator('[data-secret="'+key+'"]').click();
  await p.locator('.ruler',{hasText:'刘备'}).dblclick();
  await p.waitForFunction(()=>document.body.dataset.screen==='strategy');
  const stop=closeMessages(p,{aiTurns:true});
  try { await p.waitForSelector('.dock'); } finally { stop(); }
  const result=await p.evaluate(async()=>{
    const {g,G,debug}=window.__game;
    const {mods}=await import('./engine/mod/runtime.js');
    const {create}=await import('./mods/corps/manager.js');
    const {deliver}=await import('./mods/corps/logistics.js');
    const {Field}=await import('./engine/core/battle/field.js');
    const {suspend}=await import('./engine/core/save/suspend.js');
    const group=create(g.mods.corps.data.groups=[]);
    group.ids=[4];
    const before=g.cities[0].gold;
    const order={kind:'gold',to:0,amount:100};
    deliver({...mods.context(mods.plugins.get('corps'),g),t:key=>key},group,order);
    const gained=g.cities[0].gold-before;
    G.save(g,1);
    const old=G.load(1);
    const ids=g.cities[0].officers.slice(0,2);
    const war=debug.setupWar(g,{from:0,to:1,ids,commander:ids[0],gold:10,rice:100});
    const field=new Field(g,war,'att');
    field.day=3;
    const ok=suspend(g,war,field,{side:'att',after:{kind:'att'}});
    return [old.content.version,old.content.map,old.mods.corps.data.groups[0].ids,
      old.mods['domestic-exp'].secrets.experience,mods.plugins.has('growth-stats'),gained>0,order.done,ok];
  });
  assert.deepEqual(result,['1.1.0','trial',[4],true,true,true,true,true]);
  await p.reload(); await title();
  await open();
  for (const kind of ['scenario','map']) await p.locator('section').filter({has:p.locator('[data-kind="'+kind+'"][data-mod="trial"]')}).getByText('卸载 ZIP').click();
  await apply();
  assert.equal(await p.evaluate(()=>window.__game.G.load(1).cities.length),30);
  await install(archives);
  assert.equal(await p.evaluate(()=>window.__game.G.load(1).cities.length),10);
  await p.getByText('继续战斗',{exact:false}).click();
  await p.waitForFunction(()=>window.__game.war?.field?.resumed);
  assert.deepEqual(await p.evaluate(()=>{
    const {g,war}=window.__game;
    return [g.cities.length,war.field.day,war.field.war.city,g.mods.corps.data.groups[0].ids];
  }),[10,3,1,[4]]);
  assert.deepEqual(p.errors,[]);
});

test('a legacy pack and a new script with the same id keep separate files',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const p=await server.open('&flat');
  await skipIntro(p);
  const pack=zipOf({'pack.json':Buffer.from('{"id":"paired","version":"1.0.0","game":2}')});
  await p.evaluate(async bytes=>{
    const {updateLibrary}=await import('./engine/mod/library.js');
    await updateLibrary(new Map([['paired',new Uint8Array(bytes).buffer]]));
  },[...pack]);
  await p.reload(); await skipIntro(p);
  await p.locator('[data-mod-manager]').click();
  const script=zipOf({'mod.json':Buffer.from('{"id":"paired","version":"1.0.0"}'),
    'main.js':Buffer.from('export function register(){}')});
  await p.locator('[data-modal="mod-manager"] input[type=file]').setInputFiles({
    name:'paired.zip',mimeType:'application/zip',buffer:script});
  await p.locator('[data-mod="paired"][data-kind="mod"]').waitFor();
  await Promise.all([p.waitForEvent('load'),p.getByText('应用并重新加载').click()]);
  await p.waitForFunction(()=>window.__game?.debug);
  const entries=await p.evaluate(async()=>{
    const {library}=await import('./engine/mod/library.js');
    return (await library()).map(row=>row.storageKey).sort();
  });
  assert.deepEqual(entries,['mod.paired','paired']);
  assert.deepEqual(p.errors,[]);
});
