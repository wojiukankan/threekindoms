// The sample changes no saved officer fields. Enabling it also works on an existing campaign.
export function register(mod) {
  const skill=mod.skills.register({id:'fire_master',name:mod.t('skill')});
  mod.skills.assign('guan_yu',skill);
  mod.strategies.register({
    id:'spark',name:mod.t('spark'),skill,
    does:mod.t('does'),where:mod.t('where'),visual:'fire_arrows',
    cost:6,aiCost:6,range:5,chance:100,ai:true,
    legal:({field,target})=>field.O(target.id).soldiers>0,
    cast:({loss,target})=>loss(target,50),
  });
}
