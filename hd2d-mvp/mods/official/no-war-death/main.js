import { option } from '../option.js';

export function register(mod) {
  option(mod, 'noWarDeath', 'no_war_death', { category:'officer', row:'war_death', refresh:'talent' });
}
