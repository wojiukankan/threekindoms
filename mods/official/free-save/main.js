import { option } from '../option.js';

export function register(mod) {
  option(mod, 'freeSave', 'free_save', { category:'other', refresh:'save' });
  mod.rules.toggle('save.consumesBook', ({ secrets }) => secrets.freeSave ? false : undefined);
}
