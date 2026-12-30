// Default rules, loaded before optional plugins.
export * from './opening.js';
export * from './economy.js';
export {
  searchQueue, joinQueue, queueHead, debutInfo, cityTalent, autoJoin, rulerTaken, followJoin, SPARED_HP,
  spared, preferLost, preferOf, naturalDeaths, kill, heirCandidates, autoHeir, crown, toRonin, destroyFaction,
  recruitLoyalty, capturedLoyalty, addExp, takeLevelUps
} from './officers.js';
export * from './turn.js';
export * from './commands.js';
export * from './diplomacy.js';
