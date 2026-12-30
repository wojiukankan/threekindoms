import { option } from '../option.js';

export function register(mod) {
  option(mod, 'noStudy', 'no_study', { category:'officer', refresh:'school' });
  mod.rules.toggle('officer.study', ({ secrets }) => secrets.noStudy ? false : undefined);
}
