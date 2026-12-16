// Downloads the CrazyGames package that the main deploy built (.github/workflows/deploy-cloudflare.yml, artifact
// "turning-green-crazygames") into build-crazy-games/ at the repository root (git-ignored), ready to drag into the
// CrazyGames Developer Portal (its contents: index.html and assets/).
//
//   npm run download:cg            the latest successful main deploy
//   npm run download:cg -- <run>   a given workflow run id
//
// Needs the GitHub CLI (gh), signed in. The folder is emptied first, so it always holds exactly one package.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'build-crazy-games');
const ARTIFACT = 'turning-green-crazygames';

/** @param {string[]} args */
const gh = (args) => execFileSync('gh', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

let run = process.argv[2];
if (run && !/^\d+$/.test(run)) {
  console.error(`not a run id: ${run}`);
  process.exit(1);
}
if (!run) {
  run = gh(['run', 'list', '--workflow', 'deploy-cloudflare.yml', '--branch', 'main', '--status', 'success',
    '--limit', '1', '--json', 'databaseId', '--jq', '.[0].databaseId']);
  if (!run) {
    console.error('no successful main deploy found (deploy-cloudflare.yml)');
    process.exit(1);
  }
}

if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
console.log(`run ${run} → ${OUT}`);
gh(['run', 'download', run, '-n', ARTIFACT, '-D', OUT]);

const files = readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length;
if (!existsSync(join(OUT, 'index.html'))) {
  console.error('the package has no index.html at its root');
  process.exit(1);
}
console.log(`${files} files. Drag the contents of build-crazy-games/ (index.html and assets/) into the Developer Portal.`);
