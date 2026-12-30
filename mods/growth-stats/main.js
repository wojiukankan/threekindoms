import { growthHpGain, growthVirtueGain } from './rules.js';

export function register(mod) {
  mod.secrets.register({
    id:'growth', default:false,
    name:mod.t('name'), description:mod.t('description'),
  });
  mod.lifecycle({
    load({game, secrets}) {
      // Import the earlier standalone rule once.
      if (game.growthStats) { secrets.growth = true; delete game.growthStats; }
    },
  });
  mod.on('officer.levelUp', ({ secrets, officer, previousStats, maxHp, settings }) => {
    if (!secrets.growth) return;
    const gain = Math.min(growthHpGain(previousStats.war), settings.hpCap - maxHp);
    if (gain > 0) {
      officer.maxHp = maxHp + gain;
      officer.hp = Math.min(officer.maxHp, officer.hp + gain);
    }
  });
  mod.on('officer.studySuccess', ({ secrets, officer, settings, result, name }) => {
    if (!secrets.growth) return;
    const gain = Math.max(0, Math.min(growthVirtueGain(officer.virtue), settings.virtueCap - officer.virtue));
    officer.virtue += gain;
    result.virtueGain = gain;
    if (gain && name) result.msg = mod.t('study', { name, n:result.gain, v:gain, cost:result.cost });
  });
}
