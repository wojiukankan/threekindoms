import { option } from '../option.js';

export function register(mod) {
  option(mod, 'noStudy', 'no_study', { category:'officer', refresh:'school' });
}
