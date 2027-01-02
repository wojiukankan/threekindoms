import test from 'node:test';
import assert from 'node:assert/strict';
import { Runtime } from '../../engine/mod/runtime.js';

const game = () => ({year:190,month:0,officers:[{id:0,key:'a'},{id:1,key:'b'}]});
const stat = (r,g,id,change) => r.modify('officer.stat',g,0,{officer:g.officers[id],key:'war',change});

test('earlier listeners can change later personal handlers in the same attack',async()=>{
  const r=new Runtime(), g=game(), log=[];
  await r.install({id:'army'},{register(m){
    const on={'unit.attack':({trait})=>log.push([trait.key,trait.officerId,trait.level])};
    m.traits.register({id:'strike',personal:true,on});
    m.traits.register({id:'guard',actor:ctx=>ctx.targetOfficerId,on});
  }});
  await r.install({id:'story'},{register(m){
    m.on('unit.attack',({traits,change})=>change(traits),{priority:-1});
  }});
  r.start(g,false);
  const battle={side:{a:{id:0},d:{id:1}}}, event={u:{side:'a'},t:{side:'d'}};
  const hit=change=>r.emit('unit.attack',g,{battle,event,change});
  hit(t=>{ t.add(0,'army/strike'); t.add(1,'army/guard',2); });
  hit(t=>{ t.levelUp(0,'army/strike'); t.remove(1,'army/guard'); });
  hit(t=>t.remove(0,'army/strike'));
  assert.deepEqual(log,[['army/strike',0,1],['army/guard',1,2],['army/strike',0,2]]);
  assert.deepEqual(r.errors,[]);
});

test('a title changes its bonus and a linked trait immediately, including inside notifications',async()=>{
  const r=new Runtime(), g=game(), seen=[];
  await r.install({id:'court'},{register(m){
    m.titles.register({id:'rank',traits:['army/guard'],bonus:{war:10},
      modifiers:{'officer.stat':(n,{title})=>n+100*title.level}});
    m.on('officer.traitChanged',({officerId,level})=>seen.push([level,stat(r,g,officerId)]));
  }});
  await r.install({id:'army'},{register(m){
    m.traits.register({id:'guard',modifiers:{'officer.stat':(n,{trait})=>n+trait.level}});
    m.modify('officer.stat',(_,ctx)=>{ ctx.change?.(ctx); },{priority:-1});
  }});
  r.start(g,false);
  assert.equal(stat(r,g,0,({traits})=>traits.add(0,'guard')),1);
  assert.equal(stat(r,g,0,({titles})=>titles.grant(0,'court/rank',2)),222);
  assert.equal(stat(r,g,0,({titles})=>titles.levelUp(0,'court/rank')),333);
  assert.equal(stat(r,g,0,({titles})=>titles.revoke(0,'court/rank')),1);
  assert.deepEqual(seen,[[1,1],[2,222],[3,333],[1,1]]);
  assert.deepEqual(r.errors,[]);
});

test('the first dynamic grant converts a legacy global trait only in that save',async()=>{
  const r=new Runtime(), a=game(), b=game();
  await r.install({id:'old'},{register(m){
    m.modify('officer.stat',(_,ctx)=>{ ctx.change?.(ctx.traits); },{priority:-1});
    m.traits.register({id:'power',when:ctx=>ctx.key==='war',
      modifiers:{'officer.stat':(n,{trait})=>n+(trait?.level??10)}});
  }});
  r.start(a,false);
  assert.equal(stat(r,a,1),10);
  assert.equal(stat(r,a,1,t=>t.add(0,'power',3)),0);
  const saved=JSON.parse(JSON.stringify(a));
  assert.equal(stat(r,a,0,t=>t.remove(0,'power')),0);
  r.start(b,false);
  assert.equal(stat(r,b,0),10);
  r.start(saved,true);
  assert.deepEqual([stat(r,saved,0),stat(r,saved,1),stat(r,a,0),stat(r,b,1)],[3,0,0,10]);
  assert.deepEqual(r.errors,[]);
});

test('expiry and disabling a grantor reveal the next active source without a new grant',async()=>{
  const r=new Runtime(), g=game();
  await r.install({id:'story'},{register(m){
    m.traits.assign('a','army/guard',2);
    m.lifecycle({new:({traits})=>traits.add(0,'army/guard',{level:3,months:1})});
  }});
  await r.install({id:'army'},{register(m){
    m.traits.assign(0,'guard',1);
    m.traits.register({id:'guard',personal:true,modifiers:{'officer.stat':(n,{trait})=>n+trait.level}});
  }});
  r.start(g,false);
  assert.equal(stat(r,g,0),3);
  g.month++;
  assert.equal(stat(r,g,0),2);
  await r.sequence('month.start',g,{month:2});
  r.plugins.delete('story');
  r.reindex();
  assert.equal(stat(r,g,0),1);
  assert.deepEqual(r.errors,[]);
});

test('only held personal registrations run, with live levels and unfiltered callbacks in order',async()=>{
  const r=new Runtime(), g=game();
  r.debug=true;
  await r.install({id:'stress'},{register(m){
    for (let i=0;i<100;i++) {
      m.traits.register({id:'t'+i,personal:true,
        modifiers:{'officer.stat':(n,c)=>n+c.trait.level}},{keys:['war']});
      m.titles.register({id:'r'+i,bonus:{war:1},display:false});
    }
    for (let i=0;i<3;i++) m.traits.assign(0,'t'+i);
    m.modify('officer.stat',n=>n*2,{priority:1});
  }});
  r.start(g,false);
  const {traits,titles}=r.context(r.plugins.get('stress'),g);
  titles.grant(0,'r9');
  g.officers[0].war=1;
  const read=()=>r.officerStat(g,g.officers[0],'war',r.statIndex.get('war'));
  assert.equal(read(),10);
  const total=()=>r.entries('modify:officer.stat').reduce((s,row)=>s+row.stats.count,0);
  assert.equal(total(),5);
  traits.remove(0,'t1');
  traits.levelUp(0,'t0');
  titles.revoke(0,'r9');
  assert.equal(read(),8);
  assert.equal(total(),8);
  assert.deepEqual(traits.listOf(0).map(t=>t.level),[2,1]);
  assert.deepEqual(titles.listOf(0),[]);
  assert.deepEqual(r.errors,[]);
});
