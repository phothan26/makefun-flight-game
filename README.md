[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Rank](https://make.fun/badge/best-flight-game-20261126-0057/phothan26/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Reward](https://make.fun/badge/best-flight-game-20261126-0057/phothan26/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

# Coral Coast Courier

A complete, original flight game for [make.fun's best-flight-game-20261126-0057 bounty](https://make.fun/bounty/best-flight-game-20261126-0057) ($500 in USDC).

Fly the Kestrel mail plane off Coral Coast airfield, thread 8 gold rings over
the islands — the river valley, the western isles, the patchwork fields —
then bring her home and land gently on the coastal strip. The run is timed;
rings are worth 1,000 points each, a good landing 1,500 plus a time bonus.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts`, then
http://localhost:8080). No network, no build step, no libraries — plain
HTML, canvas WebGL and vanilla JavaScript.

- **Arrows** — pitch and bank (Up climbs, Down descends)
- **W / S** — throttle up / down
- **Mouse drag** — steer
- **V** — cockpit / chase view
- **P** — pause, **M** — mute, **Space** — brake on the ground / start

The cockpit view has a lit instrument panel: artificial horizon, altitude,
airspeed, heading and throttle. The HUD always shows score, rings, time and
a bearing arrow to the next ring.

## Layout

- `main.ts` — the hand-in program (Node 22): copies `game/` and
  `screenshots/` to `/output` and writes `dossier.json` with the vendored
  make.fun library.
- `game/` — the playable game as static files: `index.html` plus
  `src/config.js` (tunables), `src/random.js` (seeded noise), `src/world.js`
  (island, flight model, rings, landing), `src/render.js` (hand-written
  WebGL scene + HUD), `src/input.js`, `src/audio.js` (synthesized sound),
  `src/shots.js` (screenshot scenes), `src/main.js` (boot and loop).
- `screenshots/` — 4 real renders of the game's own code, taken in a desktop
  browser at 1280×480: the title on the strip, a chase view on the rings, the
  cockpit over the islands, and the finished run.
- `vendor/makefun-game.ts` — copied from the kit unchanged.
- `shots.json` — the four screenshot scenes and their URLs.

## License

MIT. See [LICENSE](LICENSE).
