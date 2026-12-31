// Run against an extracted APK's assets/public. Fulfill requests directly
// from those files, so a working development server cannot hide missing assets.
import { resolve, sep } from 'node:path';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { launchChrome } from '../shared/headless.mjs';
import { newCampaign } from '../../tests/shared/game.mjs';

const root=resolve(process.argv[2]);
const origin='http://localhost:8673';
const browser=await launchChrome(origin);
try {
  for(const [pack,count] of [['none',30],['sample-cities',32]]) {
    const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      const path=resolve(root,'.'+decodeURIComponent(url.pathname));
      if (url.origin!==origin || !path.startsWith(root+sep) || !existsSync(path))
        return route.fulfill({status:404,body:''});
      await route.fulfill({path});
    });
    await page.goto(origin+'/index.html?mute&pack='+pack);
    await page.waitForFunction(()=>window.__game?.debug,null,{timeout:60000});
    await newCampaign(page);
    const result=await page.evaluate(()=>{
      const {G,g}=window.__game;
      const written=G.save(g,1);
      return [g.cities.length,written,G.load(1)?.cities.length,G.contentSource().pack];
    });
    assert.deepEqual(result,[count,true,count,pack==='none'?null:pack]);
    assert.deepEqual(errors,[]);
    console.log(pack,count,'cities: offline start and save/load passed');
    await page.close();
  }
} finally { await browser.close(); }
