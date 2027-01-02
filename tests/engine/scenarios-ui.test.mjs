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
  const dir='mods/examples/'+folder+'/sample-10/';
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
    files[folder+'/trial/'+path]=Buffer.from(JSON.stringify(row));
  }
  return files;
}

function trial(version='1.0.0') {
  return {name:'trial.zip',mimeType:'application/zip',buffer:zipOf({
    'bundle.json':Buffer.from(JSON.stringify({id:'trial',version,maps:['trial'],scenarios:['trial'],mods:['trial']})),
    ...fixture('maps'),...fixture('scenarios',version),
    'mods/trial/mod.json':Buffer.from(JSON.stringify({id:'trial',name:'Trial',version})),
    'mods/trial/main.js':Buffer.from('export function register(mod){mod.skills.register({id:"demo"})}'),
  })};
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
  const archives=[trial()];
  await open();
  const manager=p.locator('[data-modal="mod-manager"]');
  await manager.locator('input[type=file]').setInputFiles(archives);
  await manager.locator('[data-kind="mod"][data-mod="trial"]').waitFor();
  const report=await manager.locator('[role="status"]').innerText();
  for(const kind of ['地图','剧本','玩法']) assert.ok(report.includes(kind),report);
  await apply();
  assert.ok(await p.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    return !!mods.definition('skills','trial/demo');
  }));
  await install([trial('1.1.0')]);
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
    const {create}=await import('./mods/wojiukankan/gameplay/corps/manager.js');
    const {deliver}=await import('./mods/wojiukankan/gameplay/corps/logistics.js');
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
  await p.locator('[data-bundle="trial"]').getByText('卸载整合包').click();
  await apply();
  assert.equal(await p.evaluate(()=>window.__game.G.load(1).cities.length),30);
  await install(archives);
  assert.equal(await p.evaluate(()=>window.__game.G.load(1).cities.length),10);
  const editor=await p.context().newPage();
  await editor.goto(new URL('/tools/editor/save-editor.html',p.url()).href);
  await editor.locator('[data-campaign-records]:visible').click({timeout:10000});
  await editor.locator('[data-record-source="trial"]').click({timeout:10000});
  await editor.waitForFunction(()=>window.__editor?.g?.cities.length===10,null,{timeout:10000});
  await editor.close();
  await p.getByText('继续战斗',{exact:false}).click();
  await p.waitForFunction(()=>window.__game.war?.field?.resumed);
  assert.deepEqual(await p.evaluate(()=>{
    const {g,war}=window.__game;
    return [g.cities.length,war.field.day,war.field.war.city,g.mods.corps.data.groups[0].ids];
  }),[10,3,1,[4]]);
  assert.deepEqual(p.errors,[]);
});

test('existing ZIP records stay untouched while two bundles share a gameplay component',async t=>{
  const server=await startGame({width:844,height:390});
  t.after(()=>server.close());
  const p=await server.open('&flat',{hasTouch:true});
  p.setDefaultTimeout(15000);
  await skipIntro(p);
  await p.evaluate(async()=>{
    const {updateLibrary}=await import('./engine/mod/library.js');
    await updateLibrary(new Map([['paired',new Uint8Array([1,2,3]).buffer]]));
    localStorage.setItem('haou-hd2d-save@paired:2','preserve');
  });
  const open=()=>p.locator('[data-mod-manager]').click();
  const apply=async()=>{
    await Promise.all([p.waitForEvent('load'),p.getByText('应用并重新加载').click()]);
    await skipIntro(p);
  };
  await open();
  const extra={name:'extra.zip',mimeType:'application/zip',buffer:zipOf({
    'bundle.json':Buffer.from(JSON.stringify({id:'extra',version:'1',mods:['corps','paired']})),
    ...Object.fromEntries(['corps','paired'].flatMap(id=>[
      ['mods/'+id+'/mod.json',Buffer.from(JSON.stringify({id,version:'0.1'}))],
      ['mods/'+id+'/main.js',Buffer.from('export function register(){}')],
    ])),
  })};
  const sample={name:'ten.zip',mimeType:'application/zip',buffer:readFileSync('tests/fixtures/b-series-ten-cities.zip')};
  const manager=p.locator('[data-modal="mod-manager"]');
  await manager.locator('input[type=file]').setInputFiles([sample,extra]);
  await manager.locator('[data-bundle="extra"]').waitFor();
  assert.equal(await manager.locator('[data-mod="corps"]').count(),1);
  const entire = manager.locator('[data-toggle-bundle="ten-cities"]');
  assert.equal(await entire.getAttribute('aria-pressed'),'true');
  await entire.click();
  assert.equal(await entire.getAttribute('aria-pressed'),'false');
  const shared = manager.locator('[data-bundle="extra"] [data-shared="corps"]');
  assert.equal(await shared.getAttribute('aria-pressed'),'false');
  assert.equal(await manager.locator('[data-toggle-bundle="extra"]').getAttribute('aria-pressed'),'mixed');
  await shared.click();
  assert.equal(await manager.locator('[data-mod="corps"]').getAttribute('aria-pressed'),'true');
  await apply();
  const state=()=>p.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    return ['corps','domestic-exp','paired'].map(id=>mods.plugins.get(id)?.version??null);
  });
  assert.deepEqual(await state(),['1.0.0',null,'0.1']);
  await open();
  await manager.locator('[data-bundle="ten-cities"]').getByText('卸载整合包').click();
  await apply();
  assert.deepEqual(await state(),['0.1',null,'0.1']);
  assert.deepEqual(await p.evaluate(async()=>{
    const {library}=await import('./engine/mod/library.js');
    const errors=[];
    const ids=(await library(e=>errors.push(e.message))).map(b=>b.id);
    const old=await new Promise(resolve=>{
      const req=indexedDB.open('hd2d-local-mods');
      req.onsuccess=()=>{
        const get=req.result.transaction('zips').objectStore('zips').get('paired');
        get.onsuccess=()=>resolve([...new Uint8Array(get.result)]);
        req.result.close();
      };
    });
    return [ids,errors,old,localStorage.getItem('haou-hd2d-save@paired:2')];
  }),[['extra'],[],[1,2,3],'preserve']);
  assert.deepEqual(p.errors,[]);
});
