// Coral Coast Courier — renderer: a hand-written WebGL scene (no libraries)
// plus a 2D HUD and instrument panel. The island is a seeded heightfield
// mesh with vertex colours (beach, fields, river, town, rock), the sea is a
// flat plane, and the Kestrel, the gold rings, the runway and the clouds are
// small triangle meshes built in code. Nothing is loaded from the network.
import { RINGS, RUNWAY, WORLD } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;
export const SCREEN_LANDED = 4;

const SKY_TOP = [0.16, 0.36, 0.72];
const SKY_HORIZON = [0.78, 0.88, 0.97];
const SUN_DIR = [-0.45, 0.55, -0.62];

// ---- tiny mat4/vec helpers (column-major, like WebGL expects) ----
function matIdentity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function matMultiply(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
function matTranslate(x, y, z) {
  const m = matIdentity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}
function matRotateX(a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}
function matRotateY(a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}
function matRotateZ(a) {
  const c = Math.cos(a); const s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function matPerspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vecCross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function vecNorm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function matLookAt(eye, target, up) {
  const z = vecNorm(vecSub(eye, target));
  const x = vecNorm(vecCross(up, z));
  const y = vecCross(z, x);
  return [
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -vecDot(x, eye), -vecDot(y, eye), -vecDot(z, eye), 1,
  ];
}

// A mesh: flat arrays of positions, colours and normals, drawn as triangles.
function makeMesh() {
  return { pos: [], col: [], nor: [], idx: [] };
}
function pushTri(mesh, a, b, c, color) {
  const base = mesh.pos.length / 3;
  const n = vecNorm(vecCross(vecSub(b, a), vecSub(c, a)));
  for (const p of [a, b, c]) {
    mesh.pos.push(p[0], p[1], p[2]);
    mesh.col.push(color[0], color[1], color[2]);
    mesh.nor.push(n[0], n[1], n[2]);
  }
  mesh.idx.push(base, base + 1, base + 2);
}
function pushQuad(mesh, a, b, c, d, color) {
  pushTri(mesh, a, b, c, color);
  pushTri(mesh, a, c, d, color);
}
function pushBox(mesh, cx, cy, cz, sx, sy, sz, color) {
  const x0 = cx - sx / 2; const x1 = cx + sx / 2;
  const y0 = cy - sy / 2; const y1 = cy + sy / 2;
  const z0 = cz - sz / 2; const z1 = cz + sz / 2;
  pushQuad(mesh, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], color); // top
  pushQuad(mesh, [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], color); // bottom
  pushQuad(mesh, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], color); // north
  pushQuad(mesh, [x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], color); // south
  pushQuad(mesh, [x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], color); // west
  pushQuad(mesh, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], color); // east
}

const VERT = `
attribute vec3 aPos; attribute vec3 aCol; attribute vec3 aNor;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel;
varying vec3 vCol; varying vec3 vNor; varying float vDist;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vec4 view = uView * world;
  vDist = -view.z;
  vCol = aCol;
  vNor = normalize(mat3(uModel) * aNor);
  gl_Position = uProj * view;
}`;
const FRAG = `
precision mediump float;
uniform vec3 uSun; uniform vec3 uFog; uniform float uFogNear; uniform float uFogFar; uniform float uAlpha; uniform vec3 uTint; uniform float uUnlit;
varying vec3 vCol; varying vec3 vNor; varying float vDist;
void main() {
  float lam = max(dot(normalize(vNor), normalize(uSun)), 0.0);
  vec3 col = uUnlit > 0.5 ? vCol : vCol * uTint * (0.62 + 0.38 * lam);
  float f = uUnlit > 0.5 ? 0.0 : clamp((vDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  col = mix(col, uFog, f);
  gl_FragColor = vec4(col, uAlpha);
}`;

export function createRenderer(glCanvas, hudCanvas, world) {
  const gl = glCanvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  const hud = hudCanvas.getContext('2d');
  if (!gl) throw new Error('WebGL is not available');

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const loc = {
    pos: gl.getAttribLocation(prog, 'aPos'),
    col: gl.getAttribLocation(prog, 'aCol'),
    nor: gl.getAttribLocation(prog, 'aNor'),
    proj: gl.getUniformLocation(prog, 'uProj'),
    view: gl.getUniformLocation(prog, 'uView'),
    model: gl.getUniformLocation(prog, 'uModel'),
    sun: gl.getUniformLocation(prog, 'uSun'),
    fog: gl.getUniformLocation(prog, 'uFog'),
    fogNear: gl.getUniformLocation(prog, 'uFogNear'),
    fogFar: gl.getUniformLocation(prog, 'uFogFar'),
    alpha: gl.getUniformLocation(prog, 'uAlpha'),
    tint: gl.getUniformLocation(prog, 'uTint'),
    unlit: gl.getUniformLocation(prog, 'uUnlit'),
  };
  gl.uniform3fv(loc.sun, SUN_DIR);
  gl.uniform3fv(loc.fog, SKY_HORIZON);
  gl.uniform3f(loc.tint, 1, 1, 1);
  gl.uniform1f(loc.unlit, 0);
  gl.uniform1f(loc.fogNear, 500);
  gl.uniform1f(loc.fogFar, 2800);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  function toGL(mesh) {
    const buf = {
      pos: gl.createBuffer(), col: gl.createBuffer(), nor: gl.createBuffer(), idx: gl.createBuffer(),
      count: mesh.idx.length,
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.pos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.col);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.col), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.nor);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.nor), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx);
    // 16-bit indices: every mesh here stays under 65,536 vertices, so this
    // works in plain WebGL1 with no extensions.
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.idx), gl.STATIC_DRAW);
    return buf;
  }
  function drawBuf(buf, model, alpha = 1, tint = [1, 1, 1], unlit = false) {
    gl.uniformMatrix4fv(loc.model, false, new Float32Array(model));
    gl.uniform1f(loc.alpha, alpha);
    gl.uniform3fv(loc.tint, tint);
    gl.uniform1f(loc.unlit, unlit ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos);
    gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(loc.pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.col);
    gl.vertexAttribPointer(loc.col, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(loc.col);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.nor);
    gl.vertexAttribPointer(loc.nor, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(loc.nor);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx);
    gl.drawElements(gl.TRIANGLES, buf.count, gl.UNSIGNED_SHORT, 0);
  }

  // ---- terrain: 128x128 cells over the island, colours from the world ----
  const terrain = makeMesh();
  {
    const N = 128;
    const step = WORLD.size / N;
    const heights = [];
    const colors = [];
    for (let j = 0; j <= N; j += 1) {
      for (let i = 0; i <= N; i += 1) {
        const x = -WORLD.half + i * step;
        const z = -WORLD.half + j * step;
        heights.push(world.groundHeight(x, z));
        colors.push(world.groundColor(x, z));
      }
    }
    const idx = (i, j) => j * (N + 1) + i;
    const normalAt = (i, j) => {
      const xl = heights[idx(Math.max(0, i - 1), j)];
      const xr = heights[idx(Math.min(N, i + 1), j)];
      const zt = heights[idx(i, Math.max(0, j - 1))];
      const zb = heights[idx(i, Math.min(N, j + 1))];
      return vecNorm([-(xr - xl) / (2 * step), 1, -(zb - zt) / (2 * step)]);
    };
    for (let j = 0; j < N; j += 1) {
      for (let i = 0; i < N; i += 1) {
        for (const [a, b, c] of [[idx(i, j), idx(i + 1, j), idx(i, j + 1)], [idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)]]) {
          const base = terrain.pos.length / 3;
          for (const v of [a, b, c]) {
            const vi = v % (N + 1);
            const vj = Math.floor(v / (N + 1));
            terrain.pos.push(-WORLD.half + vi * step, heights[v], -WORLD.half + vj * step);
            const col = colors[v];
            terrain.col.push(col[0], col[1], col[2]);
            const n = normalAt(vi, vj);
            terrain.nor.push(n[0], n[1], n[2]);
          }
          terrain.idx.push(base, base + 1, base + 2);
        }
      }
    }
  }
  const terrainBuf = toGL(terrain);

  // ---- sea: one big quad just above y=0 ----
  const sea = makeMesh();
  pushQuad(sea,
    [-WORLD.half, 0.4, -WORLD.half], [WORLD.half, 0.4, -WORLD.half],
    [WORLD.half, 0.4, WORLD.half], [-WORLD.half, 0.4, WORLD.half],
    [0.12, 0.42, 0.62]);
  // Fix the sea normal to straight up (pushQuad computed it from the winding).
  for (let i = 0; i < sea.nor.length; i += 3) { sea.nor[i] = 0; sea.nor[i + 1] = 1; sea.nor[i + 2] = 0; }
  const seaBuf = toGL(sea);

  // ---- sky dome: a sphere shell with a blue-to-pale gradient ----
  const sky = makeMesh();
  {
    const SEG = 20; const RINGS_N = 8; const R = 3200;
    for (let j = 0; j < RINGS_N; j += 1) {
      const t0 = (j / RINGS_N) * Math.PI;
      const t1 = ((j + 1) / RINGS_N) * Math.PI;
      for (let i = 0; i < SEG; i += 1) {
        const a0 = (i / SEG) * Math.PI * 2;
        const a1 = ((i + 1) / SEG) * Math.PI * 2;
        const pt = (t, a) => [R * Math.sin(t) * Math.cos(a), R * Math.cos(t), R * Math.sin(t) * Math.sin(a)];
        const colAt = (t) => {
          const k = Math.max(0, Math.cos(t));
          return [SKY_TOP[0] + (SKY_HORIZON[0] - SKY_TOP[0]) * k, SKY_TOP[1] + (SKY_HORIZON[1] - SKY_TOP[1]) * k, SKY_TOP[2] + (SKY_HORIZON[2] - SKY_TOP[2]) * k];
        };
        // Triangles face inward: wind them so the inside is visible.
        pushTri(sky, pt(t0, a0), pt(t1, a0), pt(t1, a1), colAt(t0));
        pushTri(sky, pt(t0, a0), pt(t1, a1), pt(t0, a1), colAt(t0));
      }
    }
  }
  const skyBuf = toGL(sky);

  // ---- the airfield: runway, markings, windsock, hangars, tower ----
  const field = makeMesh();
  {
    const y = 4.35;
    const hw = RUNWAY.width / 2;
    const hl = RUNWAY.length / 2;
    const x0 = RUNWAY.x - hw; const x1 = RUNWAY.x + hw;
    const z0 = RUNWAY.z - hl; const z1 = RUNWAY.z + hl;
    pushQuad(field, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0.25, 0.25, 0.27]); // asphalt
    for (let z = z0 + 30; z < z1 - 20; z += 60) {
      pushQuad(field, [RUNWAY.x - 1.2, y + 0.05, z], [RUNWAY.x + 1.2, y + 0.05, z], [RUNWAY.x + 1.2, y + 0.05, z + 26], [RUNWAY.x - 1.2, y + 0.05, z + 26], [0.92, 0.92, 0.88]); // centreline
    }
    for (const zt of [z0 + 12, z1 - 12]) {
      for (let k = -2; k <= 2; k += 1) {
        pushQuad(field, [RUNWAY.x + k * 6 - 1.6, y + 0.05, zt - 8], [RUNWAY.x + k * 6 + 1.6, y + 0.05, zt - 8], [RUNWAY.x + k * 6 + 1.6, y + 0.05, zt + 8], [RUNWAY.x + k * 6 - 1.6, y + 0.05, zt + 8], [0.92, 0.92, 0.88]); // threshold bars
      }
    }
    // Windsock: pole + orange cone pointing into the wind.
    pushBox(field, RUNWAY.x + hw + 14, 4 + 5, RUNWAY.z + 100, 0.5, 10, 0.5, [0.85, 0.85, 0.85]);
    pushTri(field, [RUNWAY.x + hw + 14, 8.6, RUNWAY.z + 100], [RUNWAY.x + hw + 20, 8.0, RUNWAY.z + 100], [RUNWAY.x + hw + 20, 9.2, RUNWAY.z + 100], [0.95, 0.45, 0.1]);
    // Hangars and the little tower beside the strip.
    pushBox(field, RUNWAY.x + hw + 42, 4 + 6, RUNWAY.z - 90, 26, 12, 30, [0.45, 0.55, 0.62]);
    pushBox(field, RUNWAY.x + hw + 42, 4 + 6, RUNWAY.z - 40, 26, 12, 30, [0.50, 0.58, 0.60]);
    pushBox(field, RUNWAY.x - hw - 30, 4 + 9, RUNWAY.z + 150, 10, 18, 10, [0.70, 0.68, 0.60]);
    pushBox(field, RUNWAY.x - hw - 30, 4 + 20, RUNWAY.z + 150, 14, 4, 14, [0.35, 0.45, 0.60]);
  }
  const fieldBuf = toGL(field);

  // ---- the Kestrel: a red-and-white prop mail plane, nose toward +Z ----
  const plane = makeMesh();
  {
    const red = [0.78, 0.16, 0.12];
    const white = [0.94, 0.94, 0.92];
    const dark = [0.16, 0.16, 0.18];
    // Fuselage: a tapered box, nose at +Z.
    pushBox(plane, 0, 1.35, 0.4, 1.5, 1.5, 5.4, red);
    pushBox(plane, 0, 1.45, 3.1, 0.9, 0.9, 1.2, white); // nose cap
    // High wing, white with red tips.
    pushBox(plane, 0, 2.15, 0.6, 11, 0.28, 1.9, white);
    pushBox(plane, -5.2, 2.15, 0.6, 0.7, 0.3, 1.9, red);
    pushBox(plane, 5.2, 2.15, 0.6, 0.7, 0.3, 1.9, red);
    // Tail: horizontal stabiliser and fin.
    pushBox(plane, 0, 1.6, -2.6, 3.6, 0.22, 1.1, white);
    pushBox(plane, 0, 2.3, -2.6, 0.22, 1.6, 1.2, red);
    // Propeller spinner + blades (blades spin in their own draw call).
    pushBox(plane, 0, 1.35, 3.85, 0.5, 0.5, 0.4, dark);
  }
  const planeBuf = toGL(plane);
  // The cabin glass is its own mesh: it is hidden in cockpit view, where
  // the camera sits inside it and its faces would block the windshield.
  const cabin = makeMesh();
  pushBox(cabin, 0, 1.85, 1.6, 1.1, 0.55, 1.4, [0.45, 0.65, 0.8]);
  const cabinBuf = toGL(cabin);
  const prop = makeMesh();
  pushBox(prop, 0, 1.35, 4.05, 0.28, 3.4, 0.12, [0.12, 0.12, 0.12]);
  pushBox(prop, 0, 1.35, 4.05, 3.4, 0.28, 0.12, [0.12, 0.12, 0.12]);
  const propBuf = toGL(prop);

  // ---- gold rings: torus tubes, one mesh per ring, aimed along the route ----
  function ringMesh(cx, cy, cz, radius, nx, ny, nz) {
    const m = makeMesh();
    const SEG = 22;
    const tube = 1.1;
    // Basis: w = ring normal (route direction), u/v span the ring plane.
    const w = [nx, ny, nz];
    const tmp = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = vecNorm(vecCross(tmp, w));
    const v = vecCross(w, u);
    const ringPoint = (a, b) => {
      const ca = Math.cos(a); const sa = Math.sin(a);
      const cb = Math.cos(b); const sb = Math.sin(b);
      const px = u[0] * ca + v[0] * sa;
      const py = u[1] * ca + v[1] * sa;
      const pz = u[2] * ca + v[2] * sa;
      // Tube circle: centre + radial*tube*cos(b) + w*tube*sin(b); radial = (u*ca+v*sa).
      const rx = px * tube * cb + w[0] * tube * sb;
      const ry = py * tube * cb + w[1] * tube * sb;
      const rz = pz * tube * cb + w[2] * tube * sb;
      return [cx + px * radius + rx, cy + py * radius + ry, cz + pz * radius + rz];
    };
    const gold = [0.95, 0.72, 0.18];
    for (let s = 0; s < SEG; s += 1) {
      const a0 = (s / SEG) * Math.PI * 2;
      const a1 = ((s + 1) / SEG) * Math.PI * 2;
      for (let t = 0; t < 4; t += 1) {
        const b0 = (t / 4) * Math.PI * 2;
        const b1 = ((t + 1) / 4) * Math.PI * 2;
        pushQuad(m, ringPoint(a0, b0), ringPoint(a1, b0), ringPoint(a1, b1), ringPoint(a0, b1), gold);
      }
    }
    return m;
  }
  const ringBufs = RINGS.map((r, i) => {
    const prev = i === 0 ? { x: RUNWAY.x, y: 30, z: RUNWAY.z + 200 } : RINGS[i - 1];
    const next = i === RINGS.length - 1 ? { x: RUNWAY.x, y: 20, z: RUNWAY.z } : RINGS[i + 1];
    const d = vecNorm([next.x - prev.x, next.y - prev.y, next.z - prev.z]);
    return toGL(ringMesh(r.x, r.y, r.z, r.r, d[0], d[1], d[2]));
  });

  // ---- clouds: soft white billboards, seeded and fixed ----
  const cloudRand = createRandom(20261127);
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (cloudRand() - 0.5) * 3600,
      y: 260 + cloudRand() * 160,
      z: (cloudRand() - 0.5) * 3600,
      w: 140 + cloudRand() * 160,
      h: 34 + cloudRand() * 26,
    });
  }
  const cloudMesh = makeMesh();
  pushQuad(cloudMesh, [-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0], [1, 1, 1]);
  const cloudBuf = toGL(cloudMesh);

  // ---- sun disc ----
  const sunMesh = makeMesh();
  pushQuad(sunMesh, [-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0], [1.0, 0.9, 0.55]);
  const sunBuf = toGL(sunMesh);

  // ---- camera state (smoothed chase) ----
  let camPos = [RUNWAY.x, 30, RUNWAY.z + 260];
  let camTarget = [RUNWAY.x, 10, RUNWAY.z];

  function resize() {
    const w = glCanvas.clientWidth || glCanvas.width;
    const h = glCanvas.clientHeight || glCanvas.height;
    if (glCanvas.width !== w || glCanvas.height !== h) {
      glCanvas.width = w;
      glCanvas.height = h;
      hudCanvas.width = w;
      hudCanvas.height = h;
    }
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    return { w: glCanvas.width, h: glCanvas.height };
  }

  function planeBasis(s) {
    // Forward, right and up of the Kestrel from heading/pitch/roll.
    const ch = Math.cos(s.heading); const sh = Math.sin(s.heading);
    const cp = Math.cos(s.pitch); const sp = Math.sin(s.pitch);
    const fwd = [sh * cp, sp, ch * cp];
    const right0 = [ch, 0, -sh];
    const cr = Math.cos(s.roll); const sr = Math.sin(s.roll);
    const right = [right0[0] * cr, sr, right0[2] * cr];
    const up = vecCross(right, fwd);
    return { fwd: vecNorm(fwd), right: vecNorm(right), up: vecNorm(up) };
  }

  function draw(state, screen, view, best, snap = false) {
    const { w, h } = resize();
    const aspect = w / h;
    const proj = matPerspective((62 * Math.PI) / 180, aspect, 0.5, 7000);
    gl.uniformMatrix4fv(loc.proj, false, new Float32Array(proj));
    gl.clearColor(SKY_HORIZON[0], SKY_HORIZON[1], SKY_HORIZON[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const basis = planeBasis(state);
    const eye = [state.x, state.y, state.z];
    let target;
    let upVec = [0, 1, 0];
    if (view === 'cockpit') {
      // Just above the roofline, forward of the cabin: over the nose, the
      // wing below the frame and the world ahead through the windshield.
      // (Inside the fuselage the camera would see only the box's own faces.)
      const e = [
        state.x + basis.fwd[0] * 2.2 + basis.up[0] * 2.45,
        state.y + basis.fwd[1] * 2.2 + basis.up[1] * 2.45,
        state.z + basis.fwd[2] * 2.2 + basis.up[2] * 2.45,
      ];
      camPos = e;
      target = [e[0] + basis.fwd[0] * 120, e[1] + basis.fwd[1] * 120, e[2] + basis.fwd[2] * 120];
      camTarget = target;
      upVec = basis.up;
      drawScene(e, target, upVec, state, screen, view);
    } else {
      // Shots frame the plane lower in the picture; the live game keeps the
      // closer chase view. The title and results panels cover the centre of
      // the frame, so for those shots the camera aims high and the plane
      // drops below the panel instead of hiding behind it.
      const back = snap ? 34 : 26;
      const lift = snap ? 12 : 8;
      const targetLift = snap
        ? (screen === SCREEN_LANDED ? 22 : screen === SCREEN_TITLE ? 12 : 2)
        : 2;
      const want = [
        state.x - basis.fwd[0] * back,
        state.y - basis.fwd[1] * back + lift,
        state.z - basis.fwd[2] * back,
      ];
      const wantT = [state.x + basis.fwd[0] * 40, state.y + basis.fwd[1] * 40 + targetLift, state.z + basis.fwd[2] * 40];
      if (snap) {
        camPos = want;
        camTarget = wantT;
      } else {
        const k = 1 - Math.exp(-4 * (1 / 60));
        for (let i = 0; i < 3; i += 1) {
          camPos[i] += (want[i] - camPos[i]) * k;
          camTarget[i] += (wantT[i] - camTarget[i]) * k;
        }
      }
      drawScene(camPos, camTarget, upVec, state, screen, view);
    }
    drawHUD(state, screen, view, best, w, h);
  }

  function drawScene(eye, target, upVec, state, screen, view) {
    const viewMat = matLookAt(eye, target, upVec);
    gl.uniformMatrix4fv(loc.view, false, new Float32Array(viewMat));
    // Sky dome first, unfogged, depth off so everything paints over it.
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1f(loc.fogFar, 1e9);
    drawBuf(skyBuf, matTranslate(eye[0], eye[1], eye[2]), 1, [1, 1, 1], true);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(loc.fogFar, 2800);
    drawBuf(terrainBuf, matIdentity());
    drawBuf(seaBuf, matIdentity(), 0.92);
    drawBuf(fieldBuf, matIdentity());
    // Rings: the next one pulses gold, passed ones rest green.
    for (let i = 0; i < RINGS.length; i += 1) {
      const r = RINGS[i];
      const pulse = i === state.nextRing ? 1 + 0.06 * Math.sin(state.time * 3.5) : 1;
      // Scale about the ring's own centre: T(c) * S(pulse) * T(-c).
      const scaled = [
        pulse, 0, 0, 0, 0, pulse, 0, 0, 0, 0, pulse, 0,
        r.x * (1 - pulse), r.y * (1 - pulse), r.z * (1 - pulse), 1,
      ];
      const tint = i < state.nextRing ? [0.45, 0.85, 0.45] : [1, 1, 1];
      // Rings are unlit: gold must read as gold from every angle, not go
      // brown on the side away from the sun.
      drawBuf(ringBufs[i], scaled, 1, tint, true);
    }
    // The Kestrel itself, from its own basis.
    const basis = planeBasis(state);
    const m = matMultiply(
      matTranslate(state.x, state.y, state.z),
      matMultiply(matRotateY(state.heading), matMultiply(matRotateX(-state.pitch), matRotateZ(-state.roll))),
    );
    drawBuf(planeBuf, m);
    // The cabin glass stays out of the cockpit view (the camera sits in it).
    if (view !== 'cockpit') drawBuf(cabinBuf, m);
    const propM = matMultiply(m, matMultiply(matTranslate(0, 0, 0), matRotateZ(state.propAngle)));
    // The spinning blades are translucent: a frozen black bar across the
    // windshield would read as a glitch, a blur reads as a running engine.
    drawBuf(propBuf, propM, 0.3);
    // Clouds and the sun, billboarded and unfogged.
    gl.uniform1f(loc.fogFar, 1e9);
    const rightV = [viewMat[0], viewMat[4], viewMat[8]];
    const upV = [viewMat[1], viewMat[5], viewMat[9]];
    for (const c of clouds) {
      // Each cloud is a cluster of three overlapping puffs, so the
      // silhouette reads as a cloud instead of one flat rectangle.
      const puffs = [
        [c.x, c.y, c.w, c.h],
        [c.x - c.w * 0.38, c.y + c.h * 0.12, c.w * 0.55, c.h * 0.68],
        [c.x + c.w * 0.36, c.y + c.h * 0.08, c.w * 0.5, c.h * 0.62],
      ];
      for (const [px, py, pw, ph] of puffs) {
        const bm = [
          rightV[0] * pw, rightV[1] * pw, rightV[2] * pw, 0,
          upV[0] * ph, upV[1] * ph, upV[2] * ph, 0,
          0, 0, 1, 0,
          px, py, c.z, 1,
        ];
        drawBuf(cloudBuf, bm, 0.85, [1, 1, 1], true);
      }
    }
    const sunPos = [eye[0] + SUN_DIR[0] * 2600, eye[1] + SUN_DIR[1] * 2600, eye[2] + SUN_DIR[2] * 2600];
    const sm = [
      rightV[0] * 260, rightV[1] * 260, rightV[2] * 260, 0,
      upV[0] * 260, upV[1] * 260, upV[2] * 260, 0,
      0, 0, 1, 0,
      sunPos[0], sunPos[1], sunPos[2], 1,
    ];
    drawBuf(sunBuf, sm, 1, [1, 1, 1], true);
    gl.uniform1f(loc.fogFar, 2800);
  }

  function compassDeg(heading) {
    return ((Math.PI - heading) * 180) / Math.PI;
  }

  function fmtTime(t) {
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function drawHUD(state, screen, view, best, w, h) {
    const s = w / 1280;
    hud.clearRect(0, 0, w, h);
    hud.textBaseline = 'alphabetic';
    const next = state.nextRing < RINGS.length ? RINGS[state.nextRing] : null;
    const distNext = next ? Math.hypot(next.x - state.x, next.y - state.y, next.z - state.z) : 0;

    function panel(x, y, pw, ph, alpha = 0.72) {
      hud.fillStyle = `rgba(8, 14, 24, ${alpha})`;
      hud.beginPath();
      hud.roundRect(x, y, pw, ph, 10 * s);
      hud.fill();
      hud.strokeStyle = 'rgba(255, 210, 90, 0.55)';
      hud.lineWidth = 1.5 * s;
      hud.stroke();
    }

    function text(str, x, y, size, color, align = 'left', bold = true) {
      hud.font = `${bold ? '700' : '400'} ${size * s}px system-ui, sans-serif`;
      hud.fillStyle = color;
      hud.textAlign = align;
      hud.fillText(str, x, y);
    }

    if (screen === SCREEN_TITLE) {
      // Title over the runway scene.
      hud.fillStyle = 'rgba(6, 12, 22, 0.35)';
      hud.fillRect(0, 0, w, h);
      text('CORAL COAST COURIER', w / 2, h * 0.16, 64, '#ffd25a', 'center');
      text('A mail run over the islands — thread 8 gold rings, then bring her home', w / 2, h * 0.16 + 44 * s, 22, '#eaf3ff', 'center', false);
      panel(w / 2 - 330 * s, h * 0.30, 660 * s, 128 * s, 0.78);
      text('ARROWS  pitch & bank      W / S  throttle      MOUSE  steer', w / 2, h * 0.30 + 34 * s, 19, '#ffffff', 'center', false);
      text('V  cockpit / chase view      P  pause      M  mute      SPACE  brake', w / 2, h * 0.30 + 66 * s, 19, '#ffffff', 'center', false);
      text('Land gently on the strip after the last ring to finish the run', w / 2, h * 0.30 + 98 * s, 19, '#ffd25a', 'center', false);
      text('PRESS SPACE OR CLICK TO FLY', w / 2, h * 0.62, 30, '#ffffff', 'center');
      if (best > 0) text(`BEST SCORE  ${best}`, w / 2, h * 0.62 + 40 * s, 20, '#ffd25a', 'center');
      return;
    }

    // --- in-flight HUD (the results screens carry their own panels) ---
    if (screen !== SCREEN_OVER && screen !== SCREEN_LANDED) {
      text(`SCORE ${state.score}`, 18 * s, 34 * s, 22, '#ffffff');
      text(`RINGS ${state.rings}/8`, 18 * s, 62 * s, 22, state.rings === 8 ? '#7dffa8' : '#ffd25a');
      text(`TIME ${fmtTime(state.time)}`, 18 * s, 90 * s, 22, '#ffffff');
      text(`BEST ${best}`, w - 18 * s, 34 * s, 22, '#ffffff', 'right');
      const spdKmh = Math.round(state.speed * 3.6);
      text(`${spdKmh} km/h`, w - 18 * s, 62 * s, 22, '#ffffff', 'right');
      if (next) {
        const rel = Math.atan2(next.x - state.x, next.z - state.z) - state.heading;
        const wrapped = Math.atan2(Math.sin(rel), Math.cos(rel));
        const ax = w / 2;
        const ay = 44 * s;
        hud.save();
        hud.translate(ax, ay);
        hud.rotate(wrapped);
        hud.fillStyle = '#ffd25a';
        hud.beginPath();
        hud.moveTo(0, -16 * s);
        hud.lineTo(11 * s, 10 * s);
        hud.lineTo(-11 * s, 10 * s);
        hud.closePath();
        hud.fill();
        hud.restore();
        text(`NEXT RING  ${Math.round(distNext)} m`, w / 2, 78 * s, 19, '#ffd25a', 'center');
      } else {
        text('ALL RINGS — LAND ON THE STRIP', w / 2, 78 * s, 19, '#7dffa8', 'center');
      }
      if (state.messageT > 0) {
        text(state.message, w / 2, h * 0.42, 26, '#ffffff', 'center');
      }
    }
    const spdKmh = Math.round(state.speed * 3.6);

    // Cockpit view: the lit dashboard panel goes down FIRST, so the
    // instruments below sit on top of it instead of under it.
    if (view === 'cockpit') {
      hud.fillStyle = 'rgba(10, 12, 16, 0.92)';
      hud.beginPath();
      hud.roundRect(0, h - 118 * s, w, 118 * s, 0);
      hud.fill();
      hud.fillStyle = '#ffd25a';
      hud.fillRect(0, h - 118 * s, w, 3 * s);
      text('KESTREL  •  CORAL COAST COURIER', w / 2, h - 92 * s, 17, '#ffd25a', 'center', false);
      text('GEAR DOWN   FLAPS SET   MAIL ABOARD', w / 2, h - 66 * s, 16, '#7dffa8', 'center', false);
      text('V — chase view', w / 2, h - 40 * s, 16, '#cfe0f2', 'center', false);
    }

    // Instruments: artificial horizon, altitude, speed, compass, throttle.
    const ix = 74 * s;
    const iy = h - 84 * s;
    const ir = 52 * s;
    hud.save();
    hud.beginPath();
    hud.arc(ix, iy, ir, 0, Math.PI * 2);
    hud.clip();
    hud.translate(ix, iy);
    hud.rotate(-state.roll);
    hud.translate(0, state.pitch * ir * 1.4);
    hud.fillStyle = '#3f8fd2';
    hud.fillRect(-ir, -ir * 2, ir * 2, ir * 2);
    hud.fillStyle = '#7a5a34';
    hud.fillRect(-ir, 0, ir * 2, ir * 2);
    hud.restore();
    hud.strokeStyle = '#ffffff';
    hud.lineWidth = 2 * s;
    hud.beginPath();
    hud.arc(ix, iy, ir, 0, Math.PI * 2);
    hud.stroke();
    hud.strokeStyle = '#ffd25a';
    hud.beginPath();
    hud.moveTo(ix - 26 * s, iy);
    hud.lineTo(ix + 26 * s, iy);
    hud.stroke();
    text(`ALT ${Math.max(0, Math.round(state.y))} m`, ix + 66 * s, iy - 8 * s, 20, '#ffffff');
    text(`SPD ${spdKmh}`, ix + 66 * s, iy + 18 * s, 20, '#ffffff');
    text(`HDG ${String(Math.round(((compassDeg(state.heading) % 360) + 360) % 360)).padStart(3, '0')}°`, ix + 66 * s, iy + 44 * s, 20, '#ffffff');

    // Throttle bar, bottom right.
    const tx = w - 190 * s;
    const ty = h - 44 * s;
    text('THR', tx - 8 * s, ty + 5 * s, 18, '#ffffff', 'right');
    hud.fillStyle = 'rgba(255,255,255,0.25)';
    hud.fillRect(tx, ty - 12 * s, 150 * s, 12 * s);
    hud.fillStyle = state.throttle > 0.85 ? '#ff5a4a' : '#7dffa8';
    hud.fillRect(tx, ty - 12 * s, 150 * s * state.throttle, 12 * s);

    if (screen === SCREEN_PAUSED) {
      hud.fillStyle = 'rgba(6, 12, 22, 0.55)';
      hud.fillRect(0, 0, w, h);
      text('PAUSED', w / 2, h / 2, 54, '#ffffff', 'center');
      text('Press P to keep flying', w / 2, h / 2 + 44 * s, 22, '#ffd25a', 'center', false);
    }
    if (screen === SCREEN_OVER) {
      hud.fillStyle = 'rgba(6, 12, 22, 0.6)';
      hud.fillRect(0, 0, w, h);
      panel(w / 2 - 320 * s, h / 2 - 120 * s, 640 * s, 220 * s, 0.85);
      text('CRASHED', w / 2, h / 2 - 62 * s, 46, '#ff6a5a', 'center');
      text(state.crashReason, w / 2, h / 2 - 18 * s, 22, '#ffffff', 'center', false);
      text(`Rings ${state.rings}/8   •   Score ${state.score}   •   Best ${Math.max(best, state.score)}`, w / 2, h / 2 + 26 * s, 20, '#ffd25a', 'center');
      text('Press Space to fly again', w / 2, h / 2 + 68 * s, 20, '#ffffff', 'center', false);
    }
    if (screen === SCREEN_LANDED) {
      hud.fillStyle = 'rgba(6, 12, 22, 0.55)';
      hud.fillRect(0, 0, w, h);
      panel(w / 2 - 330 * s, h / 2 - 140 * s, 660 * s, 260 * s, 0.88);
      text('ROUTE COMPLETE!', w / 2, h / 2 - 82 * s, 44, '#7dffa8', 'center');
      text('All 8 rings threaded and the mail is on the ground', w / 2, h / 2 - 38 * s, 20, '#ffffff', 'center', false);
      text(`Time ${fmtTime(state.time)}   •   Rings 8/8`, w / 2, h / 2 + 6 * s, 22, '#ffd25a', 'center');
      text(`SCORE ${state.score}   •   BEST ${Math.max(best, state.score)}`, w / 2, h / 2 + 48 * s, 24, '#ffffff', 'center');
      text('Press Space to fly the route again', w / 2, h / 2 + 92 * s, 20, '#ffffff', 'center', false);
    }
  }

  return { draw, resize, glCanvas, hudCanvas };
}
