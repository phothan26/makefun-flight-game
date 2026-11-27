// Coral Coast Courier — the island, the plane and the rules of the run.
//
// The world is a seeded heightfield: sea on the west, a winding river valley
// running north to south inland, rolling hills, patchwork fields and a small
// town beside the airfield. The plane is an arcade flight model (pitch, bank,
// throttle) with a stall, terrain and water crashes, ring passes and a
// landing check on the runway. Everything advances in fixed 1/60 s steps.
import { BEST_KEY, PLANE, RINGS, RUN, RUNWAY, STEP, WORLD } from './config.js';
import { createRandom, makeNoise2D } from './random.js';

export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASHED = 4;
export const EVENT_OVER = 8;

// The river winds south through the valley: its centreline at each z.
function riverX(z) {
  return -180 + 150 * Math.sin(z * 0.0009) + 60 * Math.sin(z * 0.0023 + 1.7);
}

export function createWorld(seed) {
  return buildWorld(createRandom(seed));
}

function buildWorld(random) {
  const hills = makeNoise2D(random, 24);
  const detail = makeNoise2D(random, 64);
  const fieldNoise = makeNoise2D(random, 12);

  // Ground height in metres at (x, z). Sea is 0; land rises east of the shore.
  function groundHeight(x, z) {
    const shore = WORLD.shoreX + WORLD.shoreWander * Math.sin(z * 0.0011 + 0.6);
    // The seabed slopes gently down west of the shore, so the sea plane
    // (y = 0.4) covers it instead of the land poking through the water.
    if (x < shore) return -2.5 - (shore - x) * 0.008;
    const inland = Math.max(0, (x - shore) / 900); // 0 at the beach, 1 far inland
    let h = 3 + inland * 46 * (0.35 + hills(x, z));
    h += (detail(x, z) - 0.5) * 7 * inland;
    // The river carves a valley: near its centreline the ground drops to ~1 m.
    const riverD = Math.abs(x - riverX(z));
    const carve = Math.max(0, 1 - riverD / 130);
    h = h * (1 - carve * 0.92) + 1.2 * carve;
    // The airfield is bulldozed flat: the strip itself is perfectly level,
    // with a clear departure corridor north and south of it so a climbing
    // plane never meets a hillside, blending smoothly into the island.
    const ex = Math.abs(x - RUNWAY.x) / 420;
    const ez = Math.abs(z - RUNWAY.z) / 780;
    const e = ex * ex + ez * ez;
    let flat = 0;
    if (Math.abs(x - RUNWAY.x) < 60 && Math.abs(z - RUNWAY.z) < 360) flat = 1;
    else if (e < 1) flat = 1 - e;
    if (flat > 0) h = h * (1 - flat) + 4 * flat;
    return h;
  }

  function isSea(x, z) {
    const shore = WORLD.shoreX + WORLD.shoreWander * Math.sin(z * 0.0011 + 0.6);
    return x < shore;
  }

  // The colour of the ground at (x, z): sand, grass, field patch, rock, town.
  function groundColor(x, z) {
    const h = groundHeight(x, z);
    const n = fieldNoise(x, z);
    const shore = WORLD.shoreX + WORLD.shoreWander * Math.sin(z * 0.0011 + 0.6);
    if (x < shore + 26) return [0.86, 0.78, 0.55]; // beach sand
    if (Math.abs(x - riverX(z)) < 26) return [0.80, 0.72, 0.50]; // river bank
    if (h > 62) return [0.52, 0.48, 0.44]; // bare rock on the high hills
    // Patchwork fields inland: alternating green and gold by noise bands.
    if (x > -100 && n > 0.55) return [0.72, 0.66, 0.30]; // ripe field
    if (x > -100 && n > 0.42) return [0.45, 0.62, 0.28]; // young crop
    if (x > 150 && z > -260 && z < 260 && Math.abs(x - 420) < 330) {
      return [0.55, 0.55, 0.54]; // the town's grey roofs and roads
    }
    const g = 0.42 + 0.16 * hills(x, z);
    return [0.30 + 0.1 * n, g, 0.22 + 0.08 * n]; // meadow green
  }

  function resetState() {
    return {
      // Parked at the southern threshold, nose north, ready to roll.
      x: RUNWAY.x,
      y: 5.2,
      z: RUNWAY.z + RUNWAY.length / 2 - 40,
      heading: Math.PI, // facing -z (north)
      pitch: 0,
      roll: 0,
      speed: 0,
      throttle: 0,
      onGround: true,
      time: 0,
      rings: 0,
      nextRing: 0,
      score: 0,
      message: '',
      messageT: 0,
      crashed: false,
      crashReason: '',
      landed: false,
      finished: false,
      propAngle: 0,
    };
  }

  const state = resetState();

  function reset() {
    Object.assign(state, resetState());
  }

  function ringDistance(i) {
    const r = RINGS[i];
    const dx = state.x - r.x;
    const dy = state.y - r.y;
    const dz = state.z - r.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  // One fixed step. `ctl` is { pitch, roll, throttle, brake } in -1..1.
  // Returns an event mask.
  function step(dt, ctl) {
    if (state.finished || state.crashed) return 0;
    let events = 0;
    state.time += dt;
    state.propAngle += dt * (4 + state.throttle * 40);
    if (state.messageT > 0) state.messageT -= dt;

    // Throttle eases toward the lever; speed chases the throttle's target.
    state.throttle += (ctl.throttle - state.throttle) * Math.min(1, dt * 1.5);
    const targetSpeed = PLANE.minSpeed + state.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * PLANE.drag * 4);
    state.speed += Math.sin(state.pitch) * -9.8 * dt * 0.35; // climbing bleeds speed

    // Roll banks the plane; bank turns the heading; pitch follows the stick.
    state.roll += ctl.roll * PLANE.rollRate * dt;
    state.roll = Math.max(-1.2, Math.min(1.2, state.roll));
    state.roll *= Math.max(0, 1 - dt * 0.6); // the plane settles level hands-off
    state.heading += -Math.sin(state.roll) * PLANE.turnRate * dt * (0.5 + state.speed / PLANE.maxSpeed);
    state.pitch += ctl.pitch * PLANE.pitchRate * dt;
    state.pitch = Math.max(-0.5, Math.min(0.6, state.pitch));

    // Lift: above stall speed the wing flies; below it the plane sinks.
    const flying = state.speed > PLANE.minSpeed;
    const climb = flying
      ? Math.sin(state.pitch) * state.speed * 0.28 + (state.throttle - 0.45) * PLANE.climbRate * 0.5
      : -PLANE.sinkRate;
    const forwardX = Math.sin(state.heading);
    const forwardZ = Math.cos(state.heading);
    state.x += forwardX * Math.cos(state.pitch) * state.speed * dt;
    state.z += forwardZ * Math.cos(state.pitch) * state.speed * dt;
    state.y += climb * dt;

    // Stay inside the island; the sea fog turns the plane around gently.
    if (Math.abs(state.x) > WORLD.half - 60 || Math.abs(state.z) > WORLD.half - 60) {
      state.heading += Math.PI * dt * 0.5;
      state.message = 'Turning back — edge of the chart';
      state.messageT = 1.5;
    }

    const ground = groundHeight(state.x, state.z);
    const overSea = isSea(state.x, state.z);

    if (state.onGround) {
      state.y = ground + 1.2;
      if (state.speed > PLANE.minSpeed * 1.05 && state.pitch > 0.08) {
        state.onGround = false; // rotate and lift off
        state.message = 'Airborne!';
        state.messageT = 2;
      }
      if (ctl.brake) state.speed = Math.max(0, state.speed - PLANE.groundFriction * dt);
      // Rolling off the strip into the grass at speed ends the run.
      const offStrip =
        Math.abs(state.x - RUNWAY.x) > RUNWAY.width / 2 + 8 ||
        Math.abs(state.z - RUNWAY.z) > RUNWAY.length / 2 + 8;
      if (offStrip && state.speed > 30) {
        state.crashed = true;
        state.crashReason = 'Ran off the runway into the grass';
        return EVENT_CRASHED | EVENT_OVER;
      }
    } else {
      // Ring passes: within the ring's radius, roughly through its plane.
      if (state.nextRing < RINGS.length) {
        const d = ringDistance(state.nextRing);
        if (d < RINGS[state.nextRing].r) {
          state.rings += 1;
          state.nextRing += 1;
          state.score += RUN.ringPoints;
          state.message = `Ring ${state.rings} of ${RINGS.length}! +${RUN.ringPoints}`;
          state.messageT = 2.5;
          events |= EVENT_RING;
        }
      }
      // Touching down: gentle, slow and level on the strip is a landing.
      if (state.y <= ground + 1.2) {
        const onStrip =
          Math.abs(state.x - RUNWAY.x) <= RUNWAY.width / 2 &&
          Math.abs(state.z - RUNWAY.z) <= RUNWAY.length / 2;
        const sink = -climb;
        if (onStrip && state.speed <= RUNWAY.maxTouchSpeed && sink <= RUNWAY.maxSink && Math.abs(state.roll) <= RUNWAY.maxBank) {
          state.onGround = true;
          state.y = ground + 1.2;
          state.pitch = 0;
          state.roll = 0;
          if (state.nextRing >= RINGS.length) {
            state.landed = true;
            state.finished = true;
            const timeBonus = Math.max(0, Math.round((RUN.parSeconds - state.time) * RUN.timeBonusPerSecond));
            state.score += RUN.landingPoints + timeBonus;
            state.message = `Landed! +${RUN.landingPoints} landing, +${timeBonus} time bonus`;
            state.messageT = 4;
            return events | EVENT_LANDED | EVENT_OVER;
          }
          state.message = 'Touch and go — keep flying the rings';
          state.messageT = 2;
        } else if (overSea) {
          state.crashed = true;
          state.crashReason = 'Ditched in the sea';
          return events | EVENT_CRASHED | EVENT_OVER;
        } else {
          state.crashed = true;
          state.crashReason = onStrip ? 'Landing too hard — the gear gave way' : 'Crashed into the ground';
          return events | EVENT_CRASHED | EVENT_OVER;
        }
      }
      if (state.y < 0.4 && overSea) {
        state.crashed = true;
        state.crashReason = 'Ditched in the sea';
        return events | EVENT_CRASHED | EVENT_OVER;
      }
    }
    return events;
  }

  return { state, reset, step, groundHeight, groundColor, isSea, riverX, ringDistance };
}
