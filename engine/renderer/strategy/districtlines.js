import { Color } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

// The territory pass already knows the nearest seat of every ground vertex.
// Follow the mesh triangles so even on a mountainside the line rests on the land.
function trace(board, owners, palette) {
  const { ground, sea } = board, near = board.territoryCells();
  const pos = ground.geometry.attributes.position, indices = ground.geometry.index.array;
  const ids = new Int16Array(near.length);
  for (let i = 0; i < near.length; i++)
    ids[i] = near[i] < 0 || pos.getY(i) < sea ? -1 : owners[near[i]];

  const points = [], colors = [];
  const mid = (a, b) => [(pos.getX(a) + pos.getX(b)) / 2, (pos.getY(a) + pos.getY(b)) / 2, (pos.getZ(a) + pos.getZ(b)) / 2];
  function segment(a, b, end) {
    const color = palette.get(Math.min(ids[a], ids[b]) || Math.max(ids[a], ids[b]));
    points.push(...mid(a,b), ...end);
    colors.push(...color, ...color);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2];
    const x = ids[a], y = ids[b], z = ids[c];
    if (x < 0 || y < 0 || z < 0 || (x === y && y === z)) continue;
    if (x === y) segment(c,a,mid(c,b));
    else if (y === z) segment(a,b,mid(a,c));
    else if (z === x) segment(b,c,mid(b,a));
    else {
      const center = ['getX','getY','getZ'].map(get => (pos[get](a) + pos[get](b) + pos[get](c)) / 3);
      segment(a,b,center); segment(b,c,center); segment(c,a,center);
    }
  }
  if (!points.length) return [];
  const geometry = new LineSegmentsGeometry().setPositions(points).setColors(colors);
  return [false, true].map(ink => {
    const material = new LineMaterial({ vertexColors: ink, color: ink ? 0xffffff : 0x20180e,
      linewidth: ink ? 1.5 : 3, opacity: ink ? .95 : .5, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const line = new LineSegments2(geometry, material);
    line.name = ink ? 'district-lines' : 'district-shadow';
    line.renderOrder = ink ? 2 : 1;
    ground.add(line);
    return line;
  });
}

export function districtLines(world) {
  let key = '', lines = [];
  return {
    show(visible) { for (const line of lines) line.visible = visible; },
    update(game, districts, only) {
      // -1 skips other houses, 0 represents the ruler's own district.
      const active = districts.size && (only == null || only === game.player);
      const owners = active ? game.cities.map(c => c.faction === game.player ? districts.get(c.id)?.id ?? 0 : -1) : [];
      const next = owners.join(',');
      if (key === next) return;
      key = next;
      for (const line of lines) {
        line.removeFromParent();
        line.material.dispose();
        if (line.material.vertexColors) line.geometry.dispose();
      }
      const palette = new Map();
      for (const {id,color} of districts.values()) palette.set(id,new Color(color).toArray());
      lines = active ? (world.boards ?? [world]).flatMap(board => trace(board, owners, palette)) : [];
    },
  };
}
