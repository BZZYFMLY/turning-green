// The game's version, shown on the main menu (spec/crazygames.md#verziószám).
//
// game/package.json holds major.minor.patch. Every merge into main adds one to the patch: the version is the package
// version plus the number of main merges after the one that brought that package version. So nobody edits the patch;
// a new minor or major is set by hand in package.json (its patch then counts from there).
//
//   node scripts/appVersion.mjs          prints the version for the checked-out commit (CI on main: full history)
//
// Off main (develop, a local build) the version gets "-dev"; without git history it is the package version.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PKG = fileURLToPath(new URL('../package.json', import.meta.url));

/** @param {string[]} args */
const git = (args) => execFileSync('git', args, { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** @param {{ main?: boolean }} [opt] main: count the merges of the checked-out main branch */
export function appVersion({ main = false } = {}) {
  const base = JSON.parse(readFileSync(PKG, 'utf8')).version;
  if (!main) return `${base}-dev`;
  try {
    // The commit that last changed the "version" line, and the first-parent (merge) commits of main that contain it.
    const since = git(['log', '-1', '--format=%H', '-G', '"version":', '--', 'package.json']);
    const merges = git(['rev-list', '--first-parent', 'HEAD']).split('\n').filter(Boolean);
    let n = 0;
    for (const c of merges) {
      try { git(['merge-base', '--is-ancestor', since, c]); n++; } catch { break; }
    }
    const [major, minor, patch] = base.split('.').map(Number);
    return `${major}.${minor}.${patch + Math.max(0, n - 1)}`;
  } catch {
    return base;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) console.log(appVersion({ main: true }));
