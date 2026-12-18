// Installs the skills into a project so coding agents find them:
//   node scripts/install.mjs <project folder> [--claude] [--github] [--dry-run]
// Without --claude / --github both targets are written: <project>/.claude/skills/ (Claude Code) and
// <project>/.github/skills/ (GitHub Copilot and other agents that read it). Every cg-* folder is copied whole, and
// all of them together, because skills link to each other's references (../cg-sdk-init/references/…).
// Existing cg-* folders in the target are replaced; other skills there are left alone.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const project = args.find((a) => !a.startsWith('--'));
if (!project || !existsSync(project)) {
  console.error('usage: node scripts/install.mjs <project folder> [--claude] [--github] [--dry-run]');
  process.exit(1);
}
const dry = args.includes('--dry-run');
const picked = ['claude', 'github'].filter((t) => args.includes(`--${t}`));
const targets = (picked.length ? picked : ['claude', 'github']).map((t) => join(resolve(project), `.${t}`, 'skills'));
const skills = readdirSync(root).filter((d) => d.startsWith('cg-') && statSync(join(root, d)).isDirectory());

for (const target of targets) {
  if (resolve(target).startsWith(root)) { console.error(`refusing to install into the skill set itself: ${target}`); process.exit(1); }
  if (!dry) mkdirSync(target, { recursive: true });
  for (const old of existsSync(target) ? readdirSync(target).filter((d) => d.startsWith('cg-')) : []) {
    if (!dry) rmSync(join(target, old), { recursive: true, force: true });
  }
  for (const skill of skills) if (!dry) cpSync(join(root, skill), join(target, skill), { recursive: true });
  console.log(`${dry ? '[dry run] ' : ''}${skills.length} skills → ${target}`);
}
