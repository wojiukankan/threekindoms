// The vanilla functions provide defaults for all rulesets. Their exported
// bindings dispatch to the selected implementation, including internal calls.
export * from '../../mods/vanilla/rulesets/vanilla/main.js';
export {activeRuleset, registerRuleset, selectRuleset} from './ruleset.js';
