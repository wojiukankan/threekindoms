import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, resumeCampaign, zipOf } from '../shared/game.mjs';

const json = value => Buffer.from(JSON.stringify({version:'1.0.0', ...value}));
const script = Buffer.from('export function register(mod){mod.lifecycle({new({state}){state.set("turns",7)}})}');
const fixture = {name:'policies.zip',mimeType:'application/zip',buffer:zipOf({
  'bundle.json':json({id:'policies',gameplay:['army','notes']}),
  'gameplay/army/mod.json':json({id:'army',name:'试验兵制',savePolicy:'required'}),
  'gameplay/army/main.js':script,
  'gameplay/notes/mod.json':json({id:'notes',name:'随军笔记'}),
  'gameplay/notes/main.js':script,
})};

for (const battle of [false,true]) test(battle
  ? 'missing gameplay leaves the suspended battle intact'
  : 'required gameplay blocks Continue until restored, optional gameplay retains data while off', async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&flat&fixedseed');
  const manager=page.locator('[data-modal="mod-manager"]');
  const open=()=>page.locator('[data-mod-manager]').click();
  const apply=async()=>{
    await Promise.all([page.waitForEvent('load'),manager.getByText('应用并重新加载').click()]);
    await page.waitForFunction(()=>window.__game?.debug);
    await skipIntro(page);
  };
  await skipIntro(page);
  await open();
  await manager.locator('input[type=file]').setInputFiles(fixture);
  for (const [id,policy] of [['army','required'],['notes','optional']]) {
    await manager.locator('section').filter({has:page.locator('[data-mod="'+id+'"]')})
      .locator('[data-policy="'+policy+'"]').waitFor({timeout:10000});
  }
  await apply();
  assert.ok(await page.evaluate(async battle=>{
    const {G,debug}=window.__game, {mods}=await import('./engine/mod/runtime.js');
    const g=G.newGame(4,1,42);
    g.current=g.player; g.monthDone=true;
    mods.start(g,false);
    if (!battle) return G.save(g,1);
    const {Field}=await import('./engine/core/battle/field.js');
    const {suspend}=await import('./engine/core/save/suspend.js');
    const ids=g.cities[14].officers.slice(0,2);
    const war=debug.setupWar(g,{from:14,to:12,ids,commander:ids[0],gold:50,rice:500});
    return suspend(g,war,new Field(g,war,'att'),{side:'att',after:{kind:'att'}});
  },battle));
  const snapshot=()=>page.evaluate(key=>localStorage.getItem(key),battle?'haou-hd2d-suspend':'haou-hd2d-save:1');
  const before=await snapshot();
  assert.ok(before);
  await open();
  await manager.locator('[data-mod="army"]').click();
  await manager.locator('[data-mod="notes"]').click();
  await apply();
  await page.getByText(battle?'继续战斗':'继续记录').click();
  const dialog=page.locator('[data-modal="missing-mods"]');
  const reason=await dialog.innerText({timeout:10000});
  assert.match(reason,/试验兵制/);
  assert.doesNotMatch(reason,/随军笔记/);
  assert.equal(await page.locator('body').getAttribute('data-screen'),'title');
  assert.equal(await snapshot(),before);
  if (!battle) {
    await page.keyboard.press('Escape');
    await open();
    await manager.locator('[data-mod="army"]').click();
    await apply();
    await resumeCampaign(page);
    assert.deepEqual(await page.evaluate(async()=>{
      const {mods}=await import('./engine/mod/runtime.js');
      return [mods.plugins.has('army'),mods.plugins.has('notes'),window.__game.g.mods.notes.data.turns];
    }),[true,false,7]);
  }
  assert.deepEqual(page.errors,[]);
});

test('missing ZIPs are named on quick load and in the campaign records list',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&flat&fixedseed');
  page.setDefaultTimeout(12000);
  await page.evaluate(()=>{
    const {G}=window.__game;
    const g=G.newGame(4,1,42);
    g.requiredMods=[{id:'removed',name:'外部兵种'}];
    G.saveQuick(g);
    const keys=G.storageKeys({content:{scenario:'lost-story',map:'lost-world',ruleset:'vanilla'}});
    localStorage.setItem(keys.slot(1),JSON.stringify(g));
    localStorage.setItem('haou-hd2d-save@lost-pack:1',JSON.stringify(g));
  });
  await page.reload();
  await skipIntro(page);
  await page.keyboard.press('F8');
  const notice=page.locator('[data-modal="missing-mods"]');
  assert.match(await notice.innerText(),/外部兵种.*未安装/);
  await page.keyboard.press('Escape');
  await page.locator('[data-campaign-records]').click();
  for (const [kind,match] of [['scenario',/lost-story.*lost-world/],['pack',/lost-pack/]]) {
    const row=page.locator('[data-record-missing="'+kind+'"]');
    assert.ok(await row.isDisabled());
    assert.match(await row.innerText(),match);
  }
  assert.deepEqual(page.errors,[]);
});
