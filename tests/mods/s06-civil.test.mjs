import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../engine/core/game/game.js';
import { aiTurn, DO } from '../../engine/core/turn/ai.js';
import { mods } from '../../engine/mod/runtime.js';
import { readOpening } from '../../tools/database/read_base.mjs';

G.setData((await readOpening()).data);

async function fixture(t,register) {
  t.after(()=>{ assert.deepEqual(mods.errors,[]); mods.dispose(); });
  if (register) await mods.install({ id:'civil-test' },{register});
  const g=G.newGame(0,2,1);
  mods.start(g,false);
  return g;
}

test('S06: civil gains use the actual executor on all routes, keeping legacy listeners separate', async t=>{
  const changes=[], old=[], events=[];
  const g=await fixture(t,m=>{
    m.modify('city.developmentGain',(v,{source})=>{old.push(source);return 10;});
    m.modify('city.populationGain',()=>4);
    m.modify('city.civilGain',(v,{cityId,source,action,executor,officerId,governor})=>{
      changes.push({cityId,source,action,executor,officerId,governor,v});
      return 7.75;
    });
    m.on('city.developed',({action,source,executor,gain})=>events.push([action,source,executor,gain]));
  });
  const city=g.cities[1];
  Object.assign(city,{gold:2000,rice:2000,gov:10,disaster:10,land:10,industry:10,pop:10});
  const governor=city.officers[0], deputy=city.officers[1];
  assert.ok(deputy!=null && governor!=null && deputy!==governor);
  const jobs={land:'land',industry:'industry',pop:'pop',disaster:'flood',gov:'charity'};
  // On the upper difficulty the AI's minimum outlay gives 18, 8, or 4.
  const aiGain={land:18,industry:18,pop:4,disaster:8,gov:4};
  for (const source of ['player','corps','ai']) {
    for (const [action,job] of Object.entries(jobs)) {
      const executor=source==='ai' || action==='gov' ? governor : deputy;
      const before=city[action];
      if (source==='ai') assert.equal(DO[job](g,city,()=>0),true);
      else {
        const result=action==='gov' ? G.charity(g,city.id,50,50,source)
          : action==='disaster' ? G.prevent(g,city.id,executor,10,source)
          : G.develop(g,city.id,executor,action,10,source);
        assert.equal(result.gain,7);
      }
      const v=source==='ai' ? aiGain[action] : action==='pop' ? 4 : 10;
      assert.deepEqual(changes.at(-1),{cityId:city.id,source,action,executor,officerId:executor,governor,v});
      assert.deepEqual(events.at(-1),[action,source,executor,7]);
      assert.equal(city[action]-before,7);
    }
  }
  assert.equal(changes.length,15);
  assert.deepEqual(old,[...Array(5).fill('player'),...Array(5).fill('corps')]);
});

test('S06: population uses hundreds, results use the credited amount and a failed action has no gain', async t=>{
  const seen=[];
  const g=await fixture(t,m=>{
    m.modify('city.civilGain',(n,{source,action})=>{seen.push([source,action]);return 12;},{actions:['pop']});
  });
  const city=g.cities[1];
  Object.assign(city,{gold:100,pop:9996});
  const id=city.officers[0];
  assert.equal(G.develop(g,1,id,'pop',10).gain,3);
  assert.equal(city.pop,9999);
  assert.equal(G.develop(g,1,id,'pop',10).ok,false);
  city.gold=0;
  assert.equal(DO.pop(g,city,()=>0),false);
  assert.deepEqual(seen,[['player','pop']]);
});

test('S06: city income preview reflects the full modifier chain without crediting stock or advancing time', async t=>{
  const seen=[];
  const g=await fixture(t,m=>{
    for (const [name,change] of [
      ['ai.income',()=>11], ['city.income',n=>n*2.25], ['city.goldGain',n=>n+1],
      ['city.riceGain',n=>n+3], ['city.statCap',()=>300],
    ]) m.modify(name,(n,{cityId,preview})=>{
      if (cityId===0) seen.push([name,preview]);
      return change(n);
    });
  });
  const city=g.cities[0];
  Object.assign(city,{gold:296,rice:50});
  for (const kind of ['gold','rice']) {
    const snapshot=structuredClone(g);
    const quote=G.previewCityIncome(g,kind==='gold'?0:city,kind);
    assert.deepEqual(quote,kind==='gold'
      ? {before:296,amount:25,gain:4,after:300,cap:300}
      : {before:50,amount:27,gain:27,after:77,cap:300});
    assert.deepEqual(g,snapshot);
    assert.equal(new Map(G.income(g,kind)).get(0),quote.amount);
    assert.equal(city[kind],quote.after);
    const hooks=['ai.income','city.income','city.'+kind+'Gain','city.statCap'];
    assert.deepEqual(seen.splice(0),[...hooks.map(n=>[n,true]),...hooks.map(n=>[n,false])]);
  }
});

test('S06: unmodified income agrees for every city, including empty cities and all difficulty levels', async t=>{
  await fixture(t);
  for (const level of [0,1,2]) for (const kind of ['gold','rice']) {
    const g=G.newGame(0,level,7);
    const quotes=g.cities.map(c=>G.previewCityIncome(g,c,kind));
    const ledger=G.income(g,kind);
    assert.deepEqual(ledger,g.cities.map(c=>[c.id,quotes[c.id].amount]).reverse());
    assert.deepEqual(g.cities.map(c=>c[kind]),quotes.map(q=>q.after));
  }
});

test('S06: AI base scores survive earlier modifiers, with preferred set only on the specified route', async t=>{
  const seen=[];
  const g=await fixture(t,m=>{
    m.rules.register('ai.policy',({previous})=>({...previous,weights:()=>[16,0,0],
      pickTarget:()=>({source:2,target:8})}));
    m.modify('ai.targetScore',n=>n+200);
    m.modify('ai.targetScore',(score,{cityId,target,baseScore,preferred})=>{
      seen.push({cityId,target,baseScore,preferred,score});
    });
  });
  const io={async event(){},async war(){},async afterWar(){}};
  await aiTurn(g,4,io);
  assert.deepEqual(seen.filter(x=>x.preferred),[{cityId:2,target:8,baseScore:100,preferred:true,score:300}]);
  assert.ok(seen.some(x=>!x.preferred));
  for (const x of seen.filter(x=>!x.preferred)) {
    assert.ok(x.baseScore<0);
    assert.equal(x.score,x.baseScore+200);
  }
});
