import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignEnabled, contentChoice, packMenuVisible } from '../../engine/mod/content-prefs.js';
import { scenarioCatalog } from '../../engine/core/entity/scenario.js';
import { read } from '../../tools/database/read_base.mjs';

const on = { enabled:true, explicit:true };
const off = { enabled:false, explicit:true };
const all = await scenarioCatalog(read,{samples:true});
const choices = (prefs, samples = false) => all.filter(row => campaignEnabled(prefs,row,samples)).map(row => row.id);

test('unconfigured and legacy controls preserve shipped, preview and ZIP defaults', () => {
  const prefs = { 'scenario.chibi-208':{enabled:true}, 'scenario.local':{enabled:false}, 'map.sample-10':{enabled:false} };
  assert.equal(contentChoice(prefs,'scenario.local'),undefined);
  assert.deepEqual(choices(prefs), ['vanilla-189']);
  assert.deepEqual(choices(prefs,true),all.map(row=>row.id));
  assert.equal(campaignEnabled(prefs,{id:'local',map:'sample-10'}),true);
  assert.equal(campaignEnabled({...prefs,'scenario.local':off},{id:'local'}),false);
});

test('a sample can be opened individually and disabled even with previews on', () => {
  const prefs = {'scenario.chibi-208':on,'scenario.guandu-200':off,'scenario.vanilla-189':off,
    'map.vanilla-30':off,'ruleset.vanilla':off};
  assert.deepEqual(choices(prefs),['vanilla-189','chibi-208']);
  assert.ok(!choices(prefs,true).includes('guandu-200'));
  assert.equal(campaignEnabled({},all.find(row=>row.id==='guandu-200'),true),true);
});

test('a map or ruleset switch affects dependent openings without disabling other component types', () => {
  const prefs = {'scenario.sample-10':on,'scenario.five-cities':on,'ruleset.short-war':off};
  assert.deepEqual(choices(prefs),['vanilla-189','sample-10']);
  assert.deepEqual(choices({...prefs,'ruleset.short-war':on}),['vanilla-189','sample-10','five-cities']);
  assert.deepEqual(choices({...prefs,'map.sample-10':off}),['vanilla-189']);
  const row = {id:'custom',map:{id:'world'},ruleset:'short-war'};
  assert.equal(campaignEnabled({'map.world':off},row),false);
  assert.equal(campaignEnabled(prefs,row),false);
  assert.equal(campaignEnabled({'pack.custom':off,'custom':off},row),true);
});

test('pack menu respects explicit choices and keeps active packs and preview links accessible', () => {
  const packs = [{id:'base-addon'}], local = [{id:'local'}];
  assert.equal(packMenuVisible({},packs,[]),false);
  assert.equal(packMenuVisible({'pack.base-addon':{enabled:true}},packs,[]),false);
  assert.equal(packMenuVisible({'pack.base-addon':on},packs,[]),true);
  assert.equal(packMenuVisible({},packs,local),true);
  const prefs = {'pack.local':off};
  assert.equal(packMenuVisible(prefs,packs,local),false);
  assert.equal(packMenuVisible(prefs,packs,local,{id:'local'}),true);
  assert.equal(packMenuVisible(prefs,packs,local,null,true),true);
});
