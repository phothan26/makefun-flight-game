// Coral Coast Courier — tunables for the world, the plane and the run.
// Everything the game, the renderer and the screenshot stager share lives here
// so a balance change is one number in one place.
export const STEP = 1 / 60;
export const BEST_KEY = 'coral-coast-courier-best';

// The island: 4096 m across, sea on the west, hills and fields inland.
export const WORLD = {
  size: 4096,
  half: 2048,
  seaLevel: 0,
  // The shoreline wanders around x = -650.
  shoreX: -650,
  shoreWander: 260,
};

// The Kestrel mail plane: a light single-prop with a forgiving arcade feel.
export const PLANE = {
  minSpeed: 24, // m/s: below this the wing stops flying
  maxSpeed: 92,
  cruiseSpeed: 55,
  climbRate: 9, // m/s gained at full throttle, level
  sinkRate: 6, // m/s lost at idle, level
  rollRate: 2.6, // rad/s at full aileron
  pitchRate: 1.1, // rad/s at full elevator
  turnRate: 0.9, // rad/s of heading change at full bank
  accel: 14, // m/s^2 at full throttle
  drag: 0.12, // 1/s, pulls speed toward the throttle's target
  groundFriction: 22, // m/s^2 braking on the runway
};

// Eight gold rings, in the order the courier flies them. Each entry is
// x (east), y (altitude), z (north is negative), and the radius in metres.
export const RINGS = [
  { x: 420, y: 95, z: -560, r: 18 },
  { x: -80, y: 95, z: -780, r: 18 },
  { x: -620, y: 80, z: -1050, r: 18 },
  { x: -980, y: 110, z: -520, r: 18 },
  { x: -720, y: 90, z: 120, r: 18 },
  { x: -180, y: 120, z: 480, r: 18 },
  { x: 380, y: 85, z: 700, r: 18 },
  { x: 560, y: 60, z: 180, r: 18 },
];

// Coral Coast airfield: a 640 m strip on the flat ground by the town.
export const RUNWAY = {
  x: 420, // centre of the strip
  z: 0,
  heading: 0, // runs north-south (along -z / +z)
  length: 640,
  width: 42,
  // Landing counts when the wheels touch inside this box, slow and level.
  maxTouchSpeed: 50,
  maxSink: 6,
  maxBank: 0.25,
};

export const RUN = {
  ringPoints: 1000,
  timeBonusPerSecond: 10, // leftover seconds under par add this each
  parSeconds: 300,
  landingPoints: 1500,
  crashPenalty: 0,
};
