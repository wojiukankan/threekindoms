import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readOpening} from '../../tools/database/read_base.mjs';
import * as G from '../../engine/core/game/game.js';
import {Tactical,GW,GH} from '../../engine/core/battle/tactical.js';
import {mods} from '../../engine/mod/runtime.js';
import * as heroes from '../../mods/wojiukankan/gameplay/peerless-officers/main.js';
import * as elite from '../../mods/wojiukankan/gameplay/elite-troops/main.js';

G.setData((await readOpening()).data);
mods.services.G=G;
const heavy='elite-troops/heavy', crossbow='elite-troops/crossbow', horsebow='elite-troops/horsebow';
afterEach(()=>{assert.deepEqual(mods.errors,[]); mods.dispose();});

async function start({elites=true,register}={}) {
  if (elites) await mods.install({id:'elite-troops'},elite);
  if (register) await mods.install({id:'probe'},{register});
  await mods.install({id:'peerless-officers'},heroes);
  const g=G.newGame(4,1,37);
  mods.start(g,false);
  return g;
}

function board(g,hero,ours=['inf'],theirs=['inf'],count=ours.length*100) {
  const id=key=>G.entityId('officers',key), left=id(hero), right=id('yuan_shao');
  for (const [officer,slots,soldiers] of [[left,ours,count],[right,theirs,theirs.length*100]]) {
    Object.assign(g.officers[officer],{level:8,war:97,army:'plain',soldiers,hp:100,exp:0});
    G.setTroopComposition(g,officer,slots,'peerless-officers');
  }
  const b=new Tactical(g,left,right,2,G.rng(g),{human:'a'});
  b.map=Array.from({length:GH},()=>Array(GW).fill(0));
  b.deploy();
  for (const side of Object.values(b.side)) {
    side.F=40;
    side.eq.atk=side.eq.def=side.tp=0;
  }
  const a=b.units.filter(u=>u.side==='a'), d=b.units.filter(u=>u.side==='d');
  for(const [units,x] of [[a,1],[d,14]]) {
    for (const u of units) Object.assign(u,{x,y:u.idx});
  }
  return {b,a,d};
}

function place(unit,x,y=4) { Object.assign(unit,{x,y}); }
function focus(b,u) { b.queue=b.queue.filter(v=>v===u); }
function act(b,u,manual,action) {
  const ev=b.step(manual);
  if (!manual) return ev;
  assert.equal(ev.type,'control');
  assert.equal(ev.u,u);
  return b.perform(action);
}
const attack=target=>({type:'attack',target});
const move=x=>({type:'move',x,y:4});

test('Xu Chu alone gains melee damage and protection, with no ranged or duel bonus',async()=>{
  const g=await start({elites:false});
  const {b,a,d}=board(g,'xu_chu',['inf'],['inf','inf','arc']);
  assert.equal(b.attack(a[0],d[1],false).dmg,88);
  assert.equal(b.attack(a[1],d[2],false).dmg,40);
  d[2].hp=100;
  assert.equal(b.attack(d[2],a[0],false).dmg,8);
  assert.equal(b.attack(d[3],a[0],true).dmg,14);
  assert.equal(b.attack(d[2],a[1],false).dmg,40);
  function duel(key) {
    const {b,a,d}=board(g,key);
    place(a[0],3); place(d[0],4);
    g.seed=57;
    const ev=b.strike(a[0],d[0],false);
    assert.equal(ev.type,'duel');
    return ['a','d'].map(s=>ev.duel.act(s,'feint').dmg);
  }
  const normal=duel('hua_xiong');
  assert.ok(normal.every(n=>n>0));
  assert.deepEqual(duel('xu_chu'),normal);
});

test('Xiahou Dun counts net troop losses in full tenths, ignoring officer HP and surviving retreats',async()=>{
  const g=await start({elites:false});
  const {b,a,d}=board(g,'xiahou_dun',['inf','inf','inf']);
  function blow(unit) {
    d[1].hp=100;
    return b.attack(unit,d[1],false).dmg;
  }
  a[1].hp=71;
  a[2].out=true;
  assert.equal(blow(a[0]),40);
  a[1].hp=70;
  assert.equal(blow(a[0]),44);
  a[0].hp=b.side.a.hp=10;
  assert.equal(blow(a[3]),44);
  a[1].hp=40;
  assert.equal(blow(a[3]),48);
  b.recoverTroops(a[1],1,'probe');
  assert.equal(blow(a[3]),44);
  a[0].hp=b.side.a.hp=100;
  a[2].out=false;
  a[1].dead=a[2].dead=true;
  a[3].hp=90;
  assert.equal(blow(a[0]),68);
  a[3].dead=true;
  assert.equal(blow(a[0]),68);
  const alone=board(g,'xiahou_dun',[]);
  assert.equal(alone.b.attack(alone.a[0],alone.d[1],false).dmg,40);
});

for(const manual of [false,true]) {
  const mode=manual?'manual':'AI';
  test(mode+': Xu Chu, Xiahou Dun and Wei Yan resolve ordinary strikes under the same rules',async()=>{
    const g=await start({elites:false});
    for(const [key,slot,hp,damage] of [['xu_chu',0,100,88],['xiahou_dun',0,80,48],['wei_yan',1,80,34]]) {
      const {b,a,d}=board(g,key);
      a[1].hp=hp;
      const u=a[slot];
      place(u,2); place(d[1],3);
      focus(b,u);
      const hit=act(b,u,manual,attack(d[1]));
      assert.equal(hit.dmg,damage);
      assert.equal(a[1].hp,key==='wei_yan'?90:hp);
    }
  });

  test('Zhang He '+mode+': two free infantry actions, a bow step, and unchanged crossbow volleys',async()=>{
    const g=await start();
    for(const type of ['inf',heavy,'arc',crossbow]) {
      const {b,a,d}=board(g,'zhang_he',[type]);
      const u=a[1],ranged=u.kind==='arc';
      place(u,2); place(d[1],ranged?5:3);
      focus(b,u);
      const {actionsLeft,attacksLeft}=b.actionState(u);
      assert.deepEqual([actionsLeft,attacksLeft],type===crossbow?[1,1]:type==='arc'?[2,1]:[2,2]);
      assert.equal(act(b,u,manual,attack(d[1])).type,'attack');
      if(type==='arc') {
        assert.deepEqual(b.getAvailableTargets(u),[]);
        assert.equal(act(b,u,manual,move(3)).type,'move');
      } else {
        const next=type===crossbow?b.step(manual):act(b,u,manual,attack(d[1]));
        assert.equal(next.type,'attack');
        assert.equal(next.t,d[1]);
      }
      assert.equal(b.queue.length,0);
    }
  });

  test('Sun Ce '+mode+': general and both cavalry variants charge on movement, infantry never do',async()=>{
    const g=await start();
    for(const type of ['gen','cav',horsebow,'inf']) {
      const {b,a,d}=board(g,'sun_ce',[type==='gen'?'inf':type]);
      const u=type==='gen'?a[0]:a[1];
      // The diagonal approach keeps even horse archers out of line until contact.
      place(u,2); place(d[1],3,5); place(d[0],14);
      focus(b,u);
      assert.equal(act(b,u,manual,move(3)).type,'move');
      if(type==='inf') { b.endRound(); focus(b,u); }
      const blow=act(b,u,manual,attack(d[1]));
      assert.equal(blow.dmg,type==='inf'?40:80);
      d[1].hp=100;
      assert.equal(b.attack(u,d[1],false).dmg,40);
    }
  });

  test('Taishi Ci '+mode+': bow and volley shots pierce just one foe, resolving its own defense',async()=>{
    const g=await start();
    for(const type of ['arc',crossbow,horsebow]) {
      const {b,a,d}=board(g,'taishi_ci',[type],['inf','cav','inf']);
      const u=a[1];
      place(u,2); place(d[1],4); place(d[2],5); place(d[3],6);
      focus(b,u);
      assert.equal(b.attackRange(u),type==='arc'?6:type===crossbow?5:3);
      const first=act(b,u,manual,attack(d[1]));
      if (type===horsebow) {
        assert.equal(first.secondaryHits,undefined);
        assert.equal(d[2].hp,100);
        continue;
      }
      for (const shot of type===crossbow?[first,b.step(manual)]:[first]) {
        assert.equal(shot.dmg,type==='arc'?28:18);
        assert.equal(shot.secondaryHits.length,1);
        const [hit]=shot.secondaryHits;
        assert.equal(hit.t,d[2]);
        assert.equal(hit.scale,1);
        assert.equal(hit.dmg,type==='arc'?21:13);
      }
      assert.equal(d[3].hp,100);
      assert.equal(b.queue.length,0);
    }
  });
}

test('Wei Yan heals the attacking squad from real damage, including both volley hits and uneven squads',async()=>{
  const g=await start();
  const {b,a,d}=board(g,'wei_yan',[crossbow,'inf'],['inf','inf'],101);
  const u=a[1];
  place(u,2); place(d[1],5);
  assert.equal(u.startHp,51);
  u.hp=48;
  d[1].hp=7;
  focus(b,u);
  const opening=b.step();
  assert.equal(opening.dmg,7);
  assert.equal(opening.recoveries[0].gain,2);
  assert.equal(u.hp,50);
  place(d[2],5);
  assert.equal(b.step().recoveries[0].gain,1);
  assert.equal(u.hp,51);
  assert.equal(a[2].hp,50);
  b.side.a.hp=a[0].hp=60;
  assert.equal(b.attack(a[0],d[2],false).recoveries,undefined);
  assert.equal(b.side.a.hp,60);
});

test('Sun Ce retains a single charge across turns, counterattacks and shots, spending it even on a miss',async()=>{
  let miss=false;
  const g=await start({register:m=>m.modify('unit.hitChance',n=>miss?0:n)});
  const {b,a,d}=board(g,'sun_ce',[horsebow],['inf','inf']);
  const u=a[1];
  place(u,2); place(d[1],5); place(d[2],4,7);
  focus(b,u);
  for (const x of [3,4]) assert.equal(act(b,u,true,move(x)).type,'move');
  b.endRound();
  assert.equal(b.attack(u,d[2],true).dmg,24);
  assert.equal(b.attack(u,d[1],false,true).dmg,40);
  d[1].hp=100;
  assert.equal(b.attack(u,d[1],false).dmg,80);
  d[1].hp=100;
  b.move(u,3,4,false);
  place(d[1],4);
  miss=true;
  assert.equal(b.attack(u,d[1],false).miss,true);
  miss=false;
  assert.equal(b.attack(u,d[1],false).dmg,40);
});

test('Taishi Ci respects walls, extended range, prior area rules, and ordinary archers without elite troops',async()=>{
  const g=await start({elites:false,register:m=>{
    m.rules.register('unit.attackTargets',({ray,previous})=>ray[2]?
      [...previous,{unit:ray[1],scale:0.5},{unit:ray[2],scale:0.25}]:undefined);
  }});
  const {b,a,d}=board(g,'taishi_ci',['arc'],['inf','inf','inf']);
  const u=a[1];
  place(u,2); place(d[1],4); place(d[2],8); place(d[3],9);
  b.map[4][7]=1;
  assert.equal(b.attackTargets(u,d[1]).length,1);
  b.map[4][7]=0;
  assert.equal(b.attackTargets(u,d[1]).length,2);
  d[2].x=9; d[3].x=10;
  assert.equal(b.attackTargets(u,d[1]).length,1);
  b.side.a.fx.xbow=3;
  assert.equal(b.attackRange(u),8);
  assert.deepEqual(b.attackTargets(u,d[1]).map(row=>row.scale),[1,1,0.25]);
  const other=board(g,'hua_xiong',['arc'],['inf','inf']);
  place(other.a[1],2); place(other.d[1],4); place(other.d[2],5);
  assert.equal(other.b.attackRange(other.a[1]),4);
  assert.equal(other.b.attack(other.a[1],other.d[1],true).secondaryHits,undefined);
});
