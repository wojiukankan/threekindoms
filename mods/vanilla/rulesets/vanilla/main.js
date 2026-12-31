// Default rules, loaded before optional plugins.
export * from './opening.js';
export { debutYear } from './balance.js';
export * from './economy.js';
export { cityCap, draftRate } from './city-hooks.js';
export {
  searchQueue, joinQueue, queueHead, debutInfo, cityTalent, autoJoin, rulerTaken, followJoin, SPARED_HP,
  spared, preferLost, preferOf, naturalDeaths, kill, heirCandidates, autoHeir, crown, toRonin, destroyFaction,
  recruitLoyalty, capturedLoyalty, addExp, takeLevelUps
} from './officers.js';
export * from './turn.js';
export * from './commands.js';
export { availability as commandAvailable, commandBookCost, commandCost } from './command-hooks.js';
export * from './diplomacy.js';
export { relationship } from './relations.js';
export * from './batch.js';
export * from './turn/ai.js';
export * from './turn/ahuinan.js';
export * from './battle/field.js';
export * from './battle/warcore.js';
export * from './battle/tactical.js';
export * from './battle/skirmish.js';
export * from './random.js';
