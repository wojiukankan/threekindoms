export { nextFactionId } from '../entity/identity.js';
// Stable game API shared by the UI, data packs, plugins and Node tools.
export {
  hasSkill, skillsOf, playableFactions, activeCities, servingOfficers, unified, contentSource, entity, entityId, entityKey, NONE, DEAD, FACTION_COLORS, factionColor, factionTroops, officerTroops, data, loadData, setData,
  PLACE_NAMES, placeNames, setPlaceNames, cityOrigName, placeNamePairs, usePack, PACK_CHOICE, loadWithPack,
  loadRegions, lookOf, artOf, fieldArtOf, maxHp, rng, officerCity, factionOf, cityKnown, citiesOf, alive, isRuler, roads, routeStep,
  name, nameMatches, cityName, equipName, armyName, villageName, packName, listedPackName, seatName,
  factionName, troopsOf, SERVING, UNAPPEARED, RONIN
} from './context.js';
export { formatYear } from '../../i18n/i18n.js';
export * from '../save/records.js';
export {
  debutYear, PER_OFFICER, troopCap, unequip, SPARED_HP, relationship, cityCap, draftRate, commandAvailable, commandBookCost, commandCost, addExp, allianceOffer, appoint, assignTroops, autoHeir, autoJoin,
  bookAllowance, books, breakAlliance, buyEquip, buyRice, capturedLoyalty, changeEquipment, changeLoyalty, charity,
  checkFactions, cityTalent, conscript, conscriptMax, conscriptNeed, crown, debutInfo, destroyFaction,
  devCost, devCostRange, develop, disaster, disasterCost, disasterCostRange, equipBlock, evaluator,
  followJoin, heal, heirCandidates, hire, income, joinQueue, kill, lure, moveOfficers, naturalDeaths,
  newGame, officerStat, payAlliance, preferLost, preferOf, prevent, previewCityIncome, queueHead, recruitLoyalty, reward,
  riots, rulerTaken, run, search, searchQueue, sellRice, sellTreasure, sow, spared, statFull, study,
  studyAllowed, studyFee, succession, takeLevelUps, talentCount, toRonin, transport, unificationParts,
  unificationScore, wearEquip
} from '../rules.js';
export { baseTroopComposition, troopComposition, savedTroopComposition, setTroopComposition, canDowngradeTroop, downgradeTroop } from '../battle/troops.js';
export { troopInfo, troopTypes } from '../battle/troop-types.js';
export { warFoodCost, marchFoodCost } from '../battle/armies.js';
