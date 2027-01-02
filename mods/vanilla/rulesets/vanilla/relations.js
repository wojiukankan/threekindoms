import { mods } from '../../../../engine/mod/runtime.js';

// Effective treaty months for a directional relationship query. Stored timers
// remain symmetric and are advanced once, even if a mod grants temporary peace.
export function relationship(g,faction,target) {
  const months = g.factions[faction].alliance[target] ?? 0;
  if (!mods.has('faction.relationship')) return months;
  return Math.max(0,Math.floor(mods.modify('faction.relationship',g,months,{faction,target})));
}

// A human recipient sees the actual terms. Query the modifier just once,
// then sign the same offer if accepted.
export function proposeTreaty(g,faction,target,months,source,executor) {
  const detail = {faction,target,source,executor};
  const duration = Math.max(0,Math.floor(mods.modify('alliance.duration',g,months,detail)));
  return { duration, sign() {
    g.factions[faction].alliance[target] = g.factions[target].alliance[faction] = duration;
    if (duration) mods.emit('alliance.created',g,{...detail,duration});
  } };
}

export function treaty(g,faction,target,months,source,executor) {
  const proposal = proposeTreaty(g,faction,target,months,source,executor);
  proposal.sign();
  return proposal.duration;
}

export function ageTreaties(g) {
  const expired = mods.has('alliance.expired') ? [] : null;
  for (const f of g.factions) f.alliance = f.alliance.map((months,target) => {
    if (expired && months === 1 && f.id < target) expired.push({faction:f.id,target});
    return Math.max(0,months-1);
  });
  if (expired) for (const detail of expired) mods.emit('alliance.expired',g,detail);
}

export function beginDiplomacy(g,detail) {
  mods.emit('diplomacy.before',g,detail);
  return mods.rule('diplomacy.before',g,true,detail);
}

export function endDiplomacy(g,detail,result,success) {
  mods.emit('diplomacy.after',g,{...detail,result,success});
}

// AI attempts start only after a valid actor and target have been selected.
export function aiAttempt(g,detail) {
  detail.source = 'ai';
  const allowed = beginDiplomacy(g,detail);
  if (allowed === true) return true;
  endDiplomacy(g,detail,{ok:false},false);
  return false;
}
