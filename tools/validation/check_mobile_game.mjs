// Run against an extracted APK's assets/public. Fulfill requests directly
// from those files, so a working development server cannot hide missing assets.
import { resolve, sep } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { launchChrome } from '../shared/headless.mjs';
import { newCampaign } from '../../tests/shared/game.mjs';

const root=resolve(process.argv[2]);
const bundles=JSON.parse(readFileSync(resolve(root,'mods/index.json'),'utf8'));
const openings=[['vanilla-189','none',30]];
if (bundles.includes('examples')) openings.push(['sample-10','none',10],
  ['sample-32','none',32],['vanilla-189','sample-cities',32]);
const origin='http://localhost:8673';
const browser=await launchChrome(origin);
try {
  const desktop=process.argv.includes('--desktop');
  for(const [scenario,pack,count] of openings) {
    const page=await browser.newPage({viewport:desktop?{width:1280,height:800}:{width:844,height:390},hasTouch:!desktop});
    const errors=[],reports=[];
    page.on('console',line=>{if (line.text().startsWith('MAP_STATS ')) reports.push(JSON.parse(line.text().slice(10)));});
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      const path=resolve(root,'.'+decodeURIComponent(url.pathname));
      if (url.origin!==origin || !path.startsWith(root+sep) || !existsSync(path))
        return route.fulfill({status:404,body:''});
      await route.fulfill({path});
    });
    const started=performance.now();
    await page.goto(origin+'/index.html?mute&fixedseed&mapStats&scenario='+scenario+'&pack='+pack+(desktop?'':'&flat'));
    await page.waitForFunction(()=>window.__game?.debug,null,{timeout:60000});
    const bootMs=Math.round(performance.now()-started);
    await newCampaign(page);
    if(scenario==='sample-10') {
      const names=await page.evaluate(async()=>{
        const {G,g}=window.__game;
        const lang=await import('./engine/i18n/i18n.js');
        const old=lang.locale(), zh=G.factionName(g,4);
        lang.setLocale('en');
        const en=G.factionName(g,4);
        lang.setLocale(old);
        return [zh,en];
      });
      assert.deepEqual(names,['并州义军','Bing Volunteers']);
    }
    const result=await page.evaluate(()=>{
      const {G,g}=window.__game;
      const written=G.save(g,1);
      return [g.cities.length,written,G.load(1)?.cities.length,G.contentSource().pack];
    });
    assert.deepEqual(result,[count,true,count,pack==='none'?null:pack]);
    const stats=await page.evaluate(async()=>{
      const {g,G,debug,strategy}=window.__game;
      strategy.territory(true);
      const samples=[];
      for(let i=0;i<123;i++) samples.push(await new Promise(done=>requestAnimationFrame(done)));
      const from=g.factions[g.player].city;
      const to=G.roads(from).find(n=>g.cities[n].faction!==g.player && g.cities[n].officers.length);
      const ids=g.cities[from].officers.slice(0,2);
      for(const id of [...ids,...g.cities[to].officers]) g.officers[id].soldiers ||= 500;
      debug.fieldWar(debug.setupWar(g,{from,to,ids,commander:ids[0],gold:10,rice:500}),'att');
      return {to,fps:Math.round(122000/(samples[122]-samples[0]))};
    });
    await page.waitForFunction(to=>document.body.dataset.screen==='war' && window.__game.war?.field.war.city===to,stats.to,{timeout:60000});
    assert.deepEqual(errors,[]);
    assert.equal(reports[0]?.cities,count);
    console.log(scenario,pack,count,'cities: offline start, save/load, battle passed', {bootMs, ...stats});
    await page.close();
  }
} finally { await browser.close(); }
