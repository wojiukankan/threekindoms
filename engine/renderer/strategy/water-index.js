// Is (x, z) on a river or lake of the board (meta.water: the rivers and lakes only; a lake's carved bed can lie below the sea's
// level, so height cannot tell)? The heightfield alone cannot identify them: their triangles are indexed once, with a margin wider
// than half a road sample, so no solid segment bridges the water between samples.
export function waterIndex(water, { cell = 0.5, margin = 0.09 } = {}) {
  const cells = new Map();
  for (const w of water) for (let i = 0; i < w.i.length; i += 3) {
    const a = w.i[i] * 3, b = w.i[i + 1] * 3, c = w.i[i + 2] * 3;
    const tri = [w.v[a], w.v[a + 2], w.v[b], w.v[b + 2], w.v[c], w.v[c + 2]];
    if (Math.abs((tri[2] - tri[0]) * (tri[5] - tri[1]) - (tri[3] - tri[1]) * (tri[4] - tri[0])) < 1e-8) continue;
    const x0 = Math.floor((Math.min(tri[0], tri[2], tri[4]) - margin) / cell), x1 = Math.floor((Math.max(tri[0], tri[2], tri[4]) + margin) / cell);
    const z0 = Math.floor((Math.min(tri[1], tri[3], tri[5]) - margin) / cell), z1 = Math.floor((Math.max(tri[1], tri[3], tri[5]) + margin) / cell);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const key = `${x},${z}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(tri); }
  }
  return (x, z) => {
    const tris = cells.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`);
    if (!tris) return false;
    for (const t of tris) {
      let neg = false, pos = false;
      for (let j = 0; j < 6; j += 2) {
        const k = (j + 2) % 6, dx = t[k] - t[j], dz = t[k + 1] - t[j + 1], cross = dx * (z - t[j + 1]) - dz * (x - t[j]);
        neg ||= cross < 0; pos ||= cross > 0;
        const q = Math.min(1, Math.max(0, ((x - t[j]) * dx + (z - t[j + 1]) * dz) / (dx * dx + dz * dz || 1)));
        if ((x - t[j] - q * dx) ** 2 + (z - t[j + 1] - q * dz) ** 2 <= margin ** 2) return true;
      }
      if (!(neg && pos)) return true;
    }
    return false;
  };
}
