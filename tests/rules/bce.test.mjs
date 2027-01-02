import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readContent } from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import { setLocale } from '../../engine/i18n/i18n.js';

const {data,source} = await readContent();
data.start = { year:-259, month:11 };
G.setData(data,source);

test('BCE is display-only, including year zero and the record scroll', () => {
  assert.equal(G.formatYear(-259),'公元前260');
  assert.equal(G.formatYear(-259,'〇一二三四五六七八九'),'公元前二六〇');
  assert.equal(G.formatYear(0),'公元前1');
  assert.equal(G.formatYear(1),'1');
  assert.equal(G.formatYear(189),'189');
  setLocale('ja');
  assert.equal(G.formatYear(-259),'紀元前260');
  setLocale('en');
  assert.equal(G.formatYear(0),'1 BCE');
  setLocale('zh-Hans');
});

test('negative dates do not reveal unscouted rivals, including after a save', () => {
  const g = G.newGame(0,1,41);
  assert.equal(g.year,-259);
  const id = g.factions[1].city;
  assert.ok(G.cityKnown(g,g.factions[0].city));
  assert.equal(G.cityKnown(g,id),false);
  g.scouted = { [id]:null };
  assert.equal(G.cityKnown(g,id),false);
  g.scouted[id] = g.year*12 + g.month;
  const loaded = G.upgrade(JSON.parse(JSON.stringify(g)));
  loaded.year++;
  loaded.month = 2;
  assert.ok(G.cityKnown(loaded,id));
  loaded.month++;
  assert.equal(G.cityKnown(loaded,id),false);
});

test('turns, debut and natural death advance across 2 BCE, 1 BCE and 1 CE',async () => {
  const g = G.newGame(0,1,47);
  g.year = -1;
  g.balance = { start:-1, deathChance:[201], aging:false };
  const recruit = g.officers.find(o => o.status === G.UNAPPEARED);
  recruit.debut = 0;
  assert.equal(G.queueHead(g,[recruit.id]).ready,false);
  const years = [];
  await G.run(g,{
    event(){}, aiTurn(){},
    playerTurn(){
      years.push(g.year);
      if (years.length === 14) g.over = {type:'stop'};
      g.books = 0;
    }
  });
  assert.deepEqual(years,[-1,...Array(12).fill(0),1]);
  g.year = 0;
  assert.equal(G.queueHead(g,[recruit.id]).ready,true);
  const id = g.cities[g.factions[0].city].officers[1];
  g.officers[id].death = 0;
  g.balance.aging = true;
  assert.deepEqual(G.naturalDeaths(g,0),[id]);
});
