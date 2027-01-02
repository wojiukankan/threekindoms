import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,skipIntro} from '../shared/game.mjs';
import {officialOnly,installBundles} from '../shared/gameplay-bundles.mjs';

const owners=['elite-troops','japan-sengoku-heroes','zhanguo-troops'];
for (const zip of [false,true]) test('Troop PNGs and animation clips load from '+(zip?'standalone gameplay ZIPs':'built-in mod folders'),async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&flat&fixedseed',{setup:zip?officialOnly:undefined});
  if (zip) await installBundles(page,owners.map(id=>'mod-'+id));
  else {
    await skipIntro(page);
    await page.locator('[data-mod-manager]').click();
    const manager=page.locator('[data-modal="mod-manager"]');
    for(const id of owners) await manager.locator('[data-mod="'+id+'"]').click();
    await Promise.all([page.waitForEvent('load'),manager.getByText('应用并重新加载').click()]);
    await page.waitForFunction(()=>window.__game?.debug);
  }
  const result=await page.evaluate(async({owners,zip})=>{
    const {loadTroopSheets,squadLook}=await import('./engine/renderer/tactical/troop-looks.js');
    const {loadPixelTexture}=await import('./engine/assets/assets.js');
    const types=window.__game.G.troopTypes().filter(row=>owners.includes(row.owner));
    const looks={a:'attacker',d:'defender'}, sprites={};
    const units=types.flatMap(row=>Object.keys(looks).map(side=>({side,troop:row.key,kind:row.base})));
    const urls=new Set(), images=new Set();
    const load=async url=>{
      if(zip?!url.startsWith('blob:'):!url.includes('/gameplay/')) throw Error(url);
      urls.add(url);
      return loadPixelTexture(url);
    };
    await loadTroopSheets(units,looks,sprites,load);
    await loadTroopSheets(units,looks,sprites,()=>{throw Error('cache miss')});
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    let frames=0;
    for(const unit of units){
      const look=looks[unit.side], name=squadLook(unit,look,{},sprites);
      if(name!==unit.troop) throw Error('Unexpected fallback '+unit.troop);
      const strip=sprites['troop-'+look+'-'+name];
      for(const {tex,meta} of [strip,strip.turn]){
        const [w,h]=meta.cell, img=tex.image;
        if(img.naturalWidth!==w*meta.frames.length||img.naturalHeight!==h) throw Error(img.src);
        canvas.width=img.width;canvas.height=h;
        ctx.drawImage(img,0,0);
        images.add(canvas.toDataURL());
        for(const [i,frame] of meta.frames.entries()){
          const px=ctx.getImageData(i*w,0,w,h).data;
          if(!px.some((v,k)=>k%4===3&&v>127)||px[3]) throw Error('Bad transparency '+frame);
          frames++;
        }
        const ranged=types.find(row=>row.key===name).range>1;
        for(const prefix of meta===strip.turn.meta?['front:','back:']:['']){
          for(const clip of ['idle','walk','attack','hurt',...(ranged?['volley']:[])])
            if(!meta.clips[prefix+clip]?.length) throw Error(name+' '+prefix+clip);
        }
        for(const [action,seq] of Object.entries(meta.clips)){
          if(seq.some(([key,ms])=>!meta.frames.includes(key)||ms<=0)) throw Error(action);
          const mark=action.endsWith('volley')?'loose':action.endsWith('attack')?'hit':null;
          if(mark&&seq.filter(row=>row[2]===mark).length!==1) throw Error(action);
        }
        tex.dispose();
      }
    }
    return [types.length,urls.size,images.size,frames];
  },{owners,zip});
  assert.deepEqual(result,[11,44,44,6*2*(15+24)+5*2*(12+18)]);
  assert.deepEqual(page.errors,[]);
});
