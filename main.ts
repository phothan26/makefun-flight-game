// Coral Coast Courier — the hand-in program (Node 22, standard library only).
// The game itself is this directory's game/ folder: plain static files a
// desktop browser loads offline (game/index.html and its ES modules, no
// library, no network request). This program copies game/ and screenshots/
// beside it into /output and writes /output/dossier.json, the summary the
// judge reads, with the vendored make.fun library.
//
// It refuses to hand in a broken entry: every file it copies must exist and
// fit the scorer's caps (at most 4 screenshots, each at most 256 KiB; game/
// at most 993 files and 48 MiB; no path over 1,000 bytes), and the dossier
// must be exactly what buildDossier writes from what was copied.
//
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the
// bytes; the others refuse an entry the scorer would refuse.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message) {
  throw new Error(`coral-coast-courier: ${message}`);
}

function countFiles(dir) {
  let files = 0;
  let bytes = 0;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) {
      const sub = countFiles(path);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += st.size;
      if (Buffer.byteLength(path, 'utf8') > CAPS.game_path_max_bytes) fail(`path over 1,000 bytes: ${path}`);
    }
  }
  return { files, bytes };
}

const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');
if (!existsSync(join(gameDir, 'index.html'))) fail('game/index.html is missing');
if (!existsSync(shotsDir)) fail('screenshots/ is missing');
const gameCount = countFiles(gameDir);
if (gameCount.files > CAPS.game_max_files) fail(`game/ holds ${gameCount.files} files, over the 993 cap`);
if (gameCount.bytes > CAPS.game_max_bytes) fail(`game/ is ${gameCount.bytes} bytes, over the 48 MiB cap`);
const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
if (shots.length < 3 || shots.length > CAPS.screenshots.max) {
  fail(`screenshots/ holds ${shots.length} images, need 3 or 4`);
}
for (const name of shots) {
  const st = statSync(join(shotsDir, name));
  if (!st.isFile()) fail(`screenshots/${name} is not a file`);
  if (st.size > CAPS.screenshots.max_bytes) fail(`screenshots/${name} is ${st.size} bytes, over 256 KiB`);
}

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

// The dossier is byte for byte what buildDossier writes from /output.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, CAPS));
console.log(`handed in: ${gameCount.files} game files, ${shots.length} screenshots, dossier written to ${out}`);
