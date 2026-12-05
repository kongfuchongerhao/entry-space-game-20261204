// Starfall Survey v2: build the submission output from this repository.
// Copies the game/ and screenshots/ beside this file into the output
// directory, then writes the dossier buildDossier derives from them.
// Node 22, standard library only, deterministic: the same inputs always
// write the same bytes.

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameSrc = join(repoRoot, 'game');
const shotsSrc = join(repoRoot, 'screenshots');
const gameDst = join(outDir, 'game');
const shotsDst = join(outDir, 'screenshots');

mkdirSync(outDir, { recursive: true });
rmSync(gameDst, { recursive: true, force: true });
rmSync(shotsDst, { recursive: true, force: true });
cpSync(gameSrc, gameDst, { recursive: true });
cpSync(shotsSrc, shotsDst, { recursive: true });

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`wrote ${join(outDir, 'dossier.json')}`);
