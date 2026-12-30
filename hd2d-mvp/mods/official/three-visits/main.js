import { option } from '../option.js';

export function register(mod) {
  option(mod, 'sangu', 'sangu', { category:'faction', refresh:'talent' });
}
