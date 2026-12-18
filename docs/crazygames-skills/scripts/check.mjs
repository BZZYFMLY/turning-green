// Consistency check of the skill set: `node scripts/check.mjs` (exit code 1 on a problem).
// - every cg-* folder has a SKILL.md whose frontmatter name equals the folder and has a description;
// - every relative link in a markdown file and every relative import in a code example resolves, inside this repo;
// - every shared file exists once: a file name appears in only one skill's references/ (others link to it);
// - every SKILL.md has a "## Sources" section with docs.crazygames.com URLs, every reference .md a "> Source:" line;
// - the README and the cg-overview index list every skill;
// - every code example parses (node --check).
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const bad = (/** @type {string} */ file, /** @type {string} */ msg) => problems.push(`${relative(root, file).split(sep).join('/')}: ${msg}`);
const inside = (/** @type {string} */ p) => !relative(root, p).startsWith('..');

const skills = readdirSync(root).filter((d) => d.startsWith('cg-') && statSync(join(root, d)).isDirectory()).sort();
const owners = new Map();

for (const skill of skills) {
  const dir = join(root, skill);
  const skillMd = join(dir, 'SKILL.md');
  if (!existsSync(skillMd)) { bad(dir, 'no SKILL.md'); continue; }
  const text = readFileSync(skillMd, 'utf8');
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text.replace(/\r\n/g, '\n'));
  if (!fm) bad(skillMd, 'no frontmatter');
  else {
    const name = /^name:\s*(.+)$/m.exec(fm[1])?.[1].trim();
    const desc = /^description:\s*(.+)$/m.exec(fm[1])?.[1].trim() ?? '';
    if (name !== skill) bad(skillMd, `frontmatter name "${name}" is not the folder name`);
    if (desc.length < 40 || desc.length > 1024) bad(skillMd, `description length ${desc.length} (40–1024)`);
  }
  if (!/^## Sources\n[\s\S]*docs\.crazygames\.com/m.test(text.replace(/\r\n/g, '\n'))) bad(skillMd, 'no "## Sources" with docs.crazygames.com');
  const refs = join(dir, 'references');
  if (existsSync(refs)) {
    for (const f of readdirSync(refs)) {
      if (owners.has(f)) bad(join(refs, f), `also in ${owners.get(f)}/references: keep one copy and link to it`);
      else owners.set(f, skill);
      if (f.endsWith('.md') && !/^> Source: .*docs\.crazygames\.com/m.test(readFileSync(join(refs, f), 'utf8'))) bad(join(refs, f), 'no "> Source:" line');
    }
  }
}

/** @param {string} d @returns {string[]} */
const walk = (d) => readdirSync(d).flatMap((n) => {
  if (n === 'node_modules' || n.startsWith('.git')) return [];
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

for (const file of walk(root)) {
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.md')) {
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split('#')[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      const p = resolve(dirname(file), target);
      if (!inside(p)) bad(file, `link leaves the skill set: ${target}`);
      else if (!existsSync(p)) bad(file, `broken link: ${target}`);
    }
  }
  if (/\.(m?js)$/.test(file)) {
    for (const m of text.matchAll(/^\s*import[\s\S]*?from\s+'(\.{1,2}\/[^']+)'/gm)) {
      const p = resolve(dirname(file), m[1]);
      if (!inside(p) || !existsSync(p)) bad(file, `unresolved import: ${m[1]}`);
    }
    if (file.includes(`${sep}references${sep}`)) {
      try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); } catch (e) { bad(file, `does not parse: ${String(e.stderr).split('\n').find((l) => /Error/.test(l))}`); }
    }
  }
}

const readme = readFileSync(join(root, 'README.md'), 'utf8');
const overview = existsSync(join(root, 'cg-overview', 'SKILL.md')) ? readFileSync(join(root, 'cg-overview', 'SKILL.md'), 'utf8') : '';
for (const skill of skills) {
  if (!readme.includes(`(./${skill}/SKILL.md)`)) bad(join(root, 'README.md'), `does not list ${skill}`);
  if (skill !== 'cg-overview' && !overview.includes(`\`${skill}\``)) bad(join(root, 'cg-overview', 'SKILL.md'), `index does not mention ${skill}`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`${skills.length} skills, ${owners.size} reference files: OK`);
