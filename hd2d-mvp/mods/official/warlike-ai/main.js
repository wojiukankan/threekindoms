import { option } from '../option.js';

export function register(mod) {
  option(mod, 'warlike', 'warlike', { category:'faction', change(game, on) { if (!on) delete game.warlikeFought; } });
}
