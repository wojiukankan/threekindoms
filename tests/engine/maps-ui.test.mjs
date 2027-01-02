import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,newCampaign} from '../shared/game.mjs';

for (const mode of ['&flat','']) test('regional camera, scaled cities and picking '+(mode?'flat':'3D'),async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const page=await server.open('&scenario=sample-10&fixedseed'+mode,{setup:ctx=>
    ctx.route('**/maps/sample-10/*.json',async route=>{
      const reply=await route.fetch(), file=await reply.json();
      if (file.files) Object.assign(file,{
        boards:['north','japan'],cityScale:0.6,
        viewport:{west:134,east:141,north:39,south:33},
        territory:[[134,33],[141,33],[140,39],[134,39]],
      });
      // Use the existing test scenario with ephemeral coordinates on an extension board.
      if (file.cities) file.cities.forEach((c,i)=>Object.assign(c,{
        lon:135+i%4*1.5,lat:35+Math.floor(i/4),style:'japan',scale:i===0?1.25:1,
      }));
      await route.fulfill({response:reply,json:file});
    }),
  });
  await newCampaign(page);
  const status=await page.evaluate(()=>{
    const {strategy:s,G}=window.__game;
    s.select(null);
    s.territory(true);
    s.roads(true);
    s.resetView(null,{instant:true});
    for (let i=0;i<4;i++) s.update(0.5);
    const pts=G.data().cities.map(c=>s.screenOfCity(c.id));
    const picked=pts.map(({x,y})=>s.hover({x:2*x/innerWidth-1,y:1-2*y/innerHeight})?.id);
    return {
      all:pts.every(({x,y})=>x>0 && x<innerWidth && y>0 && y<innerHeight),
      width:Math.max(...pts.map(p=>p.x))-Math.min(...pts.map(p=>p.x)),
      picked,outside:s.world?.tintAt(0,0).near,style:G.data().cities[0].style,
      scales:s.scene?.children.filter(o=>o.isGroup && o.userData.cityLayer).map(o=>o.scale.x),
    };
  });
  assert.equal(status.style,'japan');
  assert.ok(status.all && status.width>270,JSON.stringify(status));
  assert.deepEqual(status.picked,Array.from({length:10},(_,i)=>i));
  if (!mode) {
    assert.equal(status.outside,-1);
    assert.deepEqual(status.scales,[0.75,...Array(9).fill(0.6)]);
  }
  assert.deepEqual(page.errors,[]);
});

for (const view of ['&flat','']) test('independent ten-city layer '+(view?'flat':'3D'),async t=>{
  const server=await startGame();
  t.after(()=>server.close());
  const terrain=[];
  const page=await server.open('&scenario=sample-10&fixedseed'+view,{setup:async ctx=>{
    ctx.on('response',r=>{if (r.url().includes('/flat/terrain/') && r.ok()) terrain.push(r.url());});
  }});
  await newCampaign(page);
  const result=await page.evaluate(async()=>{
    const {strategy:s,g,G}=window.__game;
    s.roads(true); s.territory(true);
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    const valid=g.cities.every(({id})=>{
      s.select(id);
      const {x,y}=s.screenOfCity(id);
      return !!s.tagOf(id) && Number.isFinite(x+y);
    });
    return [g.cities.length,!!s.flat,valid,s.world?.cities?.length??null,
      G.save(g,1) && G.load(1)?.cities.length,!s.tagOf(10)];
  });
  assert.deepEqual(result,[10,!!view,true,view?null:10,10,true]);
  assert.equal(terrain.length>0,!!view);
  assert.deepEqual(page.errors,[]);
});
