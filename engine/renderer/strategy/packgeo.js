// Board geometry shared by the 3D sand table and the 2D map, so a data pack's towns and roads (docs/战略地图数据包扩展设计_2026-11-17.md)
// stand in the same place on both: a road's course between two seats, the fresh water it must bridge, and a new town's seat.
// The bake's own roads and towns never come through here; without a pack only courseOf runs, as it always has for a road with no baked course.
import * as THREE from 'three';
import { toX, toZ } from './worldmap.js';

import { cityScale, TIER_KIND } from './map-layout.js';
export { TIER_KIND };

// Both views use the same road widths and dash lengths in board units.
// Keep sea dashes longer than the line width on compact maps.
export function roadStyle(data) {
  const scale = cityScale(data, {});
  return { scale, edge: 0.15 * scale, width: 0.072 * scale, dash: 0.12 * Math.sqrt(scale) };
}

// A quadratic curve from p to q bowed `bow` off the straight line, a point every 0.05.
function curve(p, q, bow, groundY) {
  const dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len;
  const cx = (p.x + q.x) / 2 + nx * bow, cz = (p.z + q.z) / 2 + nz * bow, n = Math.ceil(len / 0.05), pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, x = (1 - t) ** 2 * p.x + 2 * t * (1 - t) * cx + t * t * q.x, z = (1 - t) ** 2 * p.z + 2 * t * (1 - t) * cz + t * t * q.z;
    pts.push(new THREE.Vector3(x, groundY(x, z), z));
  }
  return pts;
}

// The road from city i to city j (i < j) by their seats `pos`, bowing round any other city on the straight line. With `wetCost`
// (a pack on the sand table) the bow is the one of a fan with the least fresh water to bridge, a little for each unit of bow so a
// dry road stays straight.
export function courseOf(i, j, pos, groundY, wetCost = null, scale = 1) {
  const p = pos[i], q = pos[j];
  const dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len;
  // A quadratic curve's offset at t is 2t(1−t)·bow: bow away from the city that needs it most.
  let bow = 0;
  pos.forEach((c, k) => {
    if (k === i || k === j) return;
    const t = ((c.x - p.x) * dx + (c.z - p.z) * dz) / (len * len), s = (c.x - p.x) * nx + (c.z - p.z) * nz;
    if (t < 0.08 || t > 0.92 || Math.abs(s) > 0.6 * scale) return;
    const need = (0.62 * scale - Math.abs(s)) / (2 * t * (1 - t));
    if (need > Math.abs(bow)) bow = need * (s > 0 ? -1 : 1);
  });
  bow = Math.max(-len * 0.45, Math.min(len * 0.45, bow));
  let pts = curve(p, q, bow, groundY);
  if (wetCost) {
    // On a scaled board prefer the city-clearing path when two routes are equally dry.
    const preferred = scale === 1 ? 0 : bow;
    let best = wetCost(pts) + Math.abs(bow - preferred) * 0.02;
    for (let k = -8; k <= 8; k++) {
      const b2 = len * 0.45 * k / 8, c = curve(p, q, b2, groundY), cost = wetCost(c) + Math.abs(b2 - preferred) * 0.02;
      if (cost < best - 1e-6) { best = cost; pts = c; }
    }
  }
  return pts;
}

export { waterIndex } from './water-index.js';

// A course's fresh water: its length, and each crossing as much as a stretch of road, so two short bridges beat one along a river.
export const wetCostOf = (waterAt) => (pts) => {
  let w = 0, runs = 0, was = false;
  for (let k = 1; k < pts.length; k++) { const on = waterAt(pts[k].x, pts[k].z); if (on) w += pts[k].distanceTo(pts[k - 1]); if (on && !was) runs++; was = on; }
  return w * 4 + runs * 0.3;
};

// Each run of a course's points over fresh water: [first, last] index, one bridge each.
export function crossings(course, waterAt) {
  const out = [];
  for (let k = 0; k < course.length;) {
    if (!waterAt(course[k].x, course[k].z)) { k++; continue; }
    let e = k; while (e + 1 < course.length && waterAt(course[e + 1].x, course[e + 1].z)) e++;
    out.push([k, e]); k = e + 1;
  }
  return out;
}

// A pack town's seat: the bake levels the ground under its own towns; a new one stands on the highest ground of its footprint, or a
// slope buries its walls. `size`: the board's piece sizes (board.json size).
export function townSeat(c, size, heightAt, scale = 1) {
  const x = toX(c.lon), z = toZ(c.lat), half = size[TIER_KIND[c.tier]] * scale / 2;
  let y = heightAt(x, z);
  for (let k = 0; k < 16; k++) for (const f of [0.5, 1]) y = Math.max(y, heightAt(x + Math.cos(k * Math.PI / 8) * half * f, z + Math.sin(k * Math.PI / 8) * half * f));
  return { x, z, y, half };
}

// The sand table's height at (x, z), from its board.json and height.bin (bilinear, as engine/renderer/strategy/sandtable.js heightAt).
export function heightField(meta, height) {
  const [X0, , Z0] = meta.box, [GW, GH] = meta.grid, [dx, dz] = meta.step;
  const at = (k, j) => meta.h[0] + height[Math.min(GH - 1, Math.max(0, j)) * GW + Math.min(GW - 1, Math.max(0, k))] / 65535 * (meta.h[1] - meta.h[0]);
  return (x, z) => {
    const fk = (x - X0) / dx, fj = (z - Z0) / dz, k = Math.floor(fk), j = Math.floor(fj), a = fk - k, b = fj - j;
    return (at(k, j) * (1 - a) + at(k + 1, j) * a) * (1 - b) + (at(k, j + 1) * (1 - a) + at(k + 1, j + 1) * a) * b;
  };
}
