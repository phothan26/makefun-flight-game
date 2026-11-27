// The screenshot scenes behind ?shot=start|play|cockpit|end. Each one stages
// the real game — same world, same physics, same renderer — then lets the
// caller paint it. The play and cockpit scenes fly the route forward with a
// simple autopilot (bank toward the next ring, hold the ring's altitude,
// throttle up), so the frame is what a real flight looks like; the same seed
// always gives the same frame. The end scene stages the finished run
// directly: all rings threaded, the Kestrel parked on the strip, the results
// screen up.
import { RINGS, RUNWAY, STEP } from './config.js';
import { SCREEN_LANDED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

// Steer one step toward the next ring (or the runway, once the rings are done).
function autopilot(world) {
  const s = world.state;
  const target = s.nextRing < RINGS.length
    ? RINGS[s.nextRing]
    : { x: RUNWAY.x, y: 20, z: RUNWAY.z, r: 30 };
  const dx = target.x - s.x;
  const dz = target.z - s.z;
  const wantHeading = Math.atan2(dx, dz);
  let rel = wantHeading - s.heading;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const wantAlt = target.y;
  const altErr = wantAlt - s.y;
  // Ease off near the ring: slower means a tighter turn onto the centre.
  const near = Math.hypot(dx, dz) < 300;
  return {
    pitch: Math.max(-1, Math.min(1, altErr * 0.02 + (s.speed < 40 ? 0.4 : 0))),
    roll: Math.max(-1, Math.min(1, -rel * 1.4)),
    throttle: near ? 0.55 : 0.85,
    brake: false,
  };
}

function flyFor(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.finished || world.state.crashed) break;
    world.step(STEP, autopilot(world));
  }
}

export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    flyFor(world, 52);
    return { screen: SCREEN_PLAY, view: 'chase' };
  }
  if (name === 'cockpit') {
    flyFor(world, 68);
    return { screen: SCREEN_PLAY, view: 'cockpit' };
  }
  if (name === 'end') {
    // A completed run, staged: rings done, parked at the threshold.
    const s = world.state;
    s.rings = RINGS.length;
    s.nextRing = RINGS.length;
    s.time = 247;
    s.score = 8 * 1000 + 1500 + 530;
    s.x = RUNWAY.x;
    s.z = RUNWAY.z + RUNWAY.length / 2 - 60;
    s.y = 5.2;
    s.heading = Math.PI;
    s.speed = 0;
    s.throttle = 0;
    s.onGround = true;
    s.landed = true;
    s.finished = true;
    return { screen: SCREEN_LANDED, view: 'chase' };
  }
  // start: the title screen, the Kestrel waiting on the strip at dawn.
  return { screen: SCREEN_TITLE, view: 'chase' };
}
