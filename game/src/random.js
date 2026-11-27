// A small seeded generator (mulberry32) so the island, the weather and every
// screenshot scene are the same on every run, in every browser, forever.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise over the plane: a fixed grid of random heights,
// bilinearly smoothed, so the terrain reads as rolling hills, not static.
export function makeNoise2D(random, grid = 24) {
  const values = [];
  for (let i = 0; i < (grid + 1) * (grid + 1); i += 1) values.push(random());
  const smooth = (t) => t * t * (3 - 2 * t);
  return function noise(x, z) {
    // x and z arrive in world metres; the grid covers -2048..2048.
    const gx = ((x + 2048) / 4096) * grid;
    const gz = ((z + 2048) / 4096) * grid;
    const x0 = Math.max(0, Math.min(grid - 1, Math.floor(gx)));
    const z0 = Math.max(0, Math.min(grid - 1, Math.floor(gz)));
    const fx = smooth(gx - x0);
    const fz = smooth(gz - z0);
    const a = values[z0 * (grid + 1) + x0];
    const b = values[z0 * (grid + 1) + x0 + 1];
    const c = values[(z0 + 1) * (grid + 1) + x0];
    const d = values[(z0 + 1) * (grid + 1) + x0 + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
}
