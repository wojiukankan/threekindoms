import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro,closeMessages} from '../shared/game.mjs';

test('a mod can focus a city using the same scouting visibility as the strategy panel', async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&fixedseed&flat');
  await skipIntro(page);
  await page.getByText('新的征程').click();
  await page.locator('.ruler',{hasText:'刘备'}).dblclick();
  await page.waitForFunction(()=>document.body.dataset.screen==='strategy');
  const stop=closeMessages(page,{aiTurns:true});
  try { await page.waitForSelector('.dock'); } finally { stop(); }
  const result=await page.evaluate(async()=>{
    const {mods}=await import('./engine/mod/runtime.js');
    const {g,G}=window.__game;
    const {focusCity,cityKnown}=mods.services;
    const own=g.factions[g.player].city;
    const other=g.cities.find(c=>c.faction!==G.NONE && !cityKnown(c.id));
    const books=g.books;
    const focused=focusCity(other.id);
    const panel=document.querySelector('.citypanel');
    const hidden=!panel.querySelector('.stats');
    const correct=panel.querySelector('h2').textContent===G.cityName(other.id);
    const dialog=document.createElement('div');
    document.querySelector('#ui-top').append(dialog);
    const whileOpen=focusCity(other.id);
    dialog.remove();
    const back=focusCity(own);
    return [focused,correct,hidden,whileOpen,back,cityKnown(own),cityKnown(other.id),g.books===books,mods.errors];
  });
  assert.deepEqual(result,[true,true,true,false,true,true,false,true,[]]);
  assert.deepEqual(page.errors,[]);
});
