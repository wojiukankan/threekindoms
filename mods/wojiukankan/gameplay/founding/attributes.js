export const stats = ['war', 'int', 'virtue', 'hp'];
export const budget = 280, maximum = 99;
export const total = values => stats.reduce((sum, key) => sum + values[key], 0);

// Old libraries had no total limit. Keep the original file until the player
// saves an edit. Distribute rounding points by largest remainder.
export function fitAttributes(pick) {
  const values = {};
  for (const key of stats) {
    const value = pick[key] ?? (key === 'hp' ? 80 : 60);
    values[key] = Math.max(1, Math.min(maximum, Math.round(value)));
  }
  const sum = total(values);
  if (sum > budget) {
    const fractions = {};
    for (const key of stats) {
      const share = values[key] * budget / sum;
      values[key] = Math.floor(share);
      fractions[key] = share - values[key];
    }
    const order = [...stats].sort((a,b) => fractions[b] - fractions[a]);
    for (const key of order.slice(0, budget - total(values))) values[key]++;
  }
  return values;
}
