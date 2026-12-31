import { growthHpGain, growthVirtueGain } from './rules.js';

export function register(mod) {
  mod.on('officer.levelUp', ({ officer, previousStats, maxHp, settings }) => {
    const gain = Math.min(growthHpGain(previousStats.war), settings.hpCap - maxHp);
    if (gain > 0) {
      officer.maxHp = maxHp + gain;
      officer.hp = Math.min(officer.maxHp, officer.hp + gain);
    }
  });
  mod.on('officer.studySuccess', ({ officer, settings, result, name }) => {
    const gain = Math.max(0, Math.min(growthVirtueGain(officer.virtue), settings.virtueCap - officer.virtue));
    officer.virtue += gain;
    result.virtueGain = gain;
    if (gain && name) result.msg = mod.t('study', { name, n:result.gain, v:gain, cost:result.cost });
  });
}
