import { growthHpGain, growthVirtueGain } from './rules.js';

export function register(mod) {
  mod.secrets.register({
    id:'growth', default:false,
    name:{ 'zh-Hans':'成长强化', en:'Officer growth' },
    description:{ 'zh-Hans':'升级增加体力，读书增加人德', en:'Gain HP on level-up and Virtue through study' },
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
    if (gain && name) result.msg = mod.locale() === 'en'
      ? `${name} Int +${result.gain}, Virtue +${gain} (${result.cost} gold)`
      : `${name} 智力 +${result.gain}、人德 +${gain}（花费${result.cost}金）`;
  });
}
