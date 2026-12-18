import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../cg-build-target/references/zipDir.mjs', import.meta.url));

/** Reads a zip's entries from its central directory. @param {Buffer} zip */
function entries(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const method = zip.readUInt16LE(at + 10), size = zip.readUInt32LE(at + 20), nameLen = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.subarray(at + 46, at + 46 + nameLen).toString('utf8');
    const dataAt = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(dataAt, dataAt + size);
    out.push({ name, data: method === 8 ? inflateRawSync(raw) : raw });
    at += 46 + nameLen + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return out;
}

test('zips a folder with index.html first, paths relative and with forward slashes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cgzip-'));
  mkdirSync(join(dir, 'pkg', 'assets', 'img'), { recursive: true });
  writeFileSync(join(dir, 'pkg', 'assets', 'a.js'), 'console.log(1);'.repeat(100));
  writeFileSync(join(dir, 'pkg', 'assets', 'img', 'ű.bin'), Buffer.from([1, 2, 3]));
  writeFileSync(join(dir, 'pkg', 'index.html'), '<!doctype html><title>x</title>');
  const out = join(dir, 'game.zip');
  execFileSync(process.execPath, [script, join(dir, 'pkg'), out]);
  const list = entries(readFileSync(out));
  assert.deepEqual(list.map((e) => e.name), ['index.html', 'assets/a.js', 'assets/img/ű.bin']);
  assert.equal(list[0].data.toString(), '<!doctype html><title>x</title>');
  assert.equal(list[1].data.toString(), 'console.log(1);'.repeat(100));
  assert.deepEqual([...list[2].data], [1, 2, 3]);
});
