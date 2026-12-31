import test from 'node:test';
import assert from 'node:assert/strict';
import { startGame } from '../shared/game.mjs';

test('officer badges, squad chips, extra battle actions and results use the displayed side',async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open();
  await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    await mods.install({id:'panels',version:'1'}, {register(m){
      m.ui.officer.badges(({officerId,live})=>({label:'Badge',value:officerId+'-'+live.side}));
      m.ui.battle.actions(({ui,side,officerId,round})=>ui.h('button',{
        class:'tq-btn','data-action':'sample',onclick:()=>window.__action=[side,officerId,round],
      },'Sample'));
      m.ui.battle.results(({ui,side,officerId,result,battle})=>
        ui.h('span',{'data-result':'sample'},[side,officerId,result.lossD,battle.over.why].join('/')));
      m.effects.register({id:'test',name:'Sample FX',permanent:true});
      m.on('battle.deployed',({battle})=>{
        for (const unit of battle.units.filter(u=>u.side==='d' && u.kind!=='gen'))
          battle.addEffect('panels/test',{unit});
      });
    }});
    window.__game.debug.quickTactical(153,191,2,{human:'d'});
  });
  await page.locator('.tq-form').first().click();
  await page.locator('.tq-deploy:not(.arming)').click();
  await page.locator('.tq-start button').waitFor();
  const rows=await page.evaluate(()=>window.__tq.effects('d').filter(r=>r.id==='panels/test').map(r=>r.on));
  assert.ok(rows.length>new Set(rows).size);
  assert.equal(await page.locator('.tq-card.me .tq-fx .fx-custom').count(),new Set(rows).size);
  await page.locator('[data-action="sample"]').click();
  assert.deepEqual(await page.evaluate(()=>window.__action),['d',191,1]);
  await page.locator('.tq-card.me .tq-face').click();
  await page.locator('.shade .ocard-pair').waitFor();
  assert.deepEqual(await page.locator('.ocard-tags .tagc').filter({hasText:'Badge'}).allTextContents(),['Badge 153-a','Badge 191-d']);
  await page.keyboard.press('Escape');
  await page.locator('.shade').waitFor({state:'detached'});
  await page.locator('.tq-start button:not(.arming)').click();
  await page.evaluate(()=>{window.__tq.over={why:'time'};});
  assert.match(await page.locator('[data-result="sample"]').innerText(),/^d\/191\/\d+\/time$/);
  await page.locator('.tq-result button').click();
  assert.deepEqual(page.errors,[]);
});
