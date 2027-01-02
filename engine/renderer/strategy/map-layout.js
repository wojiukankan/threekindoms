// Keep the authoring tools and both strategy views in the same board coordinates.
export const toX = lon => (lon - 111.5) * 0.9, toZ = lat => 31.5 - lat;
export const fromX = x => x / 0.9 + 111.5, fromZ = z => 31.5 - z;
export const TIER_KIND = { capital: 'city-capital', major: 'city-major', county: 'city-county', pass: 'pass' };

export function rectangle(bounds) {
  const {west,east,north,south}=bounds ?? {};
  if (![west,east,north,south].every(Number.isFinite) || west>=east || south>=north) return null;
  return {x0:toX(west),x1:toX(east),z0:toZ(north),z1:toZ(south)};
}

export const mapView = data => rectangle(data.geography?.viewport);
const positive = n => Number.isFinite(n) && n>0 ? n : 1;
export const cityScale = (data,city) => positive(data.geography?.cityScale)*positive(city.scale);

// Compile the boundary once. The renderer queries it for each land sample.
export function territoryMask(data) {
  const region=data.geography?.territory ?? data.geography?.viewport;
  if (!region || region==='all') return null;
  const box=rectangle(region);
  if (box) return (x,z)=>x>=box.x0 && x<=box.x1 && z>=box.z0 && z<=box.z1;
  if (!Array.isArray(region) || region.length<3 ||
      !region.every(p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite))) return null;
  const points=region.map(([lon,lat])=>[toX(lon),toZ(lat)]);
  return (x,z)=>{
    let inside=false;
    for (let i=0,j=points.length-1;i<points.length;j=i++) {
      const [ax,az]=points[j], [bx,bz]=points[i];
      if (z<Math.min(az,bz) || z>Math.max(az,bz)) continue;
      const cross=(x-ax)*(bz-az)-(z-az)*(bx-ax);
      if (Math.abs(cross)<1e-10 && x>=Math.min(ax,bx) && x<=Math.max(ax,bx)) return true;
      if ((az>z)!==(bz>z) && (cross<0)===(bz>az)) inside=!inside;
    }
    return inside;
  };
}
