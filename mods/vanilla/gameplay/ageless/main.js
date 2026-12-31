import { option } from '../option.js';

export function register(mod) {
  option(mod, 'ageless', 'ageless', { category:'officer' });
  mod.rules.toggle('officer.aging', ({ secrets }) => secrets.ageless ? false : undefined);
}
