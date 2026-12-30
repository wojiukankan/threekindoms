import { option } from '../option.js';

export function register(mod) {
  option(mod, 'freeSave', 'free_save', { category:'other', refresh:'save' });
}
