// Opt-in, shared counters. Store numbers only. Registration and bindings stay outside saves.
const bindings=new WeakMap();
const soldierLoss = hits => hits.reduce((n,h)=>n+Math.max(0,-(h.soldiers??0)),0);
export function registerStats(owner,register) {
  return {
    track:()=>register('statistics',true),
    register(key) {
      const name=owner+'/'+key;
      register('statistics',name);
      return name;
    },
  };
}

function update(runtime,game,id,key,delta) {
  const officer=game.officers?.[id];
  if (!officer || !Number.isFinite(delta)) return;
  const table=(game.officerStats??={});
  const row=(table[id]??={}), before=row[key]??0;
  const value=before+delta;
  if (!Number.isFinite(value) || !delta) return before;
  row[key]=value;
  runtime.emit('officer.statChanged',game,{officer,officerId:id,key,before,value,delta});
  return value;
}

export function statsFor(runtime,game,plugin) {
  if (!game) return;
  if (!bindings.has(game)) bindings.set(game,new WeakMap());
  const cache=bindings.get(game);
  if (!cache.has(plugin)) {
    const resolve=key=>key.includes('/') || !runtime.statKeys.has(plugin.id+'/'+key) ? key : plugin.id+'/'+key;
    cache.set(plugin,Object.freeze({
      get:(id,key)=>{
        const row=game.officerStats?.[id],full=resolve(key);
        return row && Object.hasOwn(row,full) ? row[full] : 0;
      },
      listOf:id=>({...game.officerStats?.[id]}),
      add:(id,key,n=1)=>{
        const full=resolve(key);
        if (full.startsWith(plugin.id+'/') && runtime.statKeys.has(full)) return update(runtime,game,id,full,n);
      },
    }));
  }
  return cache.get(plugin);
}

// Account once, before notifying listeners. No queries, previews, or inferred individual kills.
export function recordStats(runtime,game,name,d) {
  if (!game || !d || name==='officer.statChanged') return;
  const add=(id,key,n=1)=>update(runtime,game,id,key,n);
  const id=d.officer?.id??d.executor;
  switch (name) {
    case 'war.end':
      if (!d.settlement || !d.war?.att || !d.war.def) break;
      for (const side of ['att','def']) {
        const won=d.settlement.loser!==side;
        for (const who of d.war[side].ids) {
          add(who,'war.battles');
          add(who,won?'war.victories':'war.defeats');
          add(who,side==='att'?'war.sieges':'war.defenses');
          if (won) add(who,side==='att'?'war.conquests':'war.defended');
        }
      }
      break;
    case 'officer.captured':
      add(id,'war.captured');
      add(d.commander,'war.prisoners');
      break;
    case 'war.skirmishResolved': {
      const {attacker,defender,result:r}=d;
      for (const [side,who,loss,kills] of [['a',attacker.id,r.lossA,r.lossD],['d',defender.id,r.lossD,r.lossA]]) {
        add(who,'battle.battles');
        if (r.battle?.over?.side && r.battle.over.side!==side) add(who,'battle.wins');
        add(who,'battle.losses',loss??0);
        add(who,'battle.kills',kills??0);
      }
      break;
    }
    case 'duel.start':
      add(d.battle.side[d.starter]?.id,'duel.started');
      break;
    case 'duel.end': {
      const {winner,dead}=d.result;
      for (const side of ['a','d']) {
        const who=d.battle.side[side].id;
        add(who,'duel.battles');
        if (winner===who) {
          add(who,'duel.streak');
          add(who,'duel.wins');
          if (dead!=null && dead!==winner) add(who,'duel.kills');
        } else if (game.officerStats?.[who]?.['duel.streak'])
          add(who,'duel.streak',-game.officerStats[who]['duel.streak']);
      }
      break;
    }
    case 'war.strategyUsed':
      add(d.unit.id,'strategy.uses');
      if (d.result.hit) add(d.unit.id,'strategy.hits');
      if (d.result.hits.length) add(d.unit.id,'strategy.damage',soldierLoss(d.result.hits));
      break;
    case 'war.strategyTick': add(d.officerId,'strategy.damage',d.damage); break;
    case 'war.ambushHit': add(d.unit.id,'strategy.damage',d.damage); break;
    case 'city.developed':
      if (d.gain>0) add(d.executor,'civil.'+d.action);
      break;
    case 'officer.studySuccess': add(id,'civil.study'); break;
    case 'mission.success': add(d.executor,'mission.'+d.action); break;
    case 'month.start': {
      for (const c of game.cities??[]) if (c.officers[0]!=null) add(c.officers[0],'office.governor');
      const leaders=new Set(runtime.provide('office.corpsLeaders',game,{}).flat());
      for (const who of leaders) add(who,'office.corps');
      break;
    }
  }
}
