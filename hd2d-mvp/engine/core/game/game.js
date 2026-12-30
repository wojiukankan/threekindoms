// Stable game API shared by the UI, data packs, plugins and Node tools.
export {
  NONE, DEAD, FACTION_COLORS, factionColor, factionTroops, officerTroops, data, loadData, setData,
  PLACE_NAMES, placeNames, setPlaceNames, cityOrigName, placeNamePairs, usePack, PACK_CHOICE, loadWithPack,
  loadRegions, lookOf, artOf, fieldArtOf, maxHp, rng, officerCity, factionOf, citiesOf, alive, isRuler, roads,
  name, nameMatches, cityName, equipName, armyName, villageName, packName, listedPackName, seatName,
  factionName, troopsOf, SERVING, UNAPPEARED, RONIN
} from './context.js';
export * from './turn.js';
export * from './commands.js';
export * from '../save/records.js';
export * from './diplomacy.js';
export * from '../../../mods/vanilla/main.js';
