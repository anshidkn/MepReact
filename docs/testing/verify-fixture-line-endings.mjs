import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const fixtureDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../content/fixtures');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mep-fixture-eol-'));
const names = ['baseline-content.v1.json', 'assets.sha256.v1.json', 'source-text.v1.json', 'manifest.v1.json'];

try {
  for (const kind of ['lf', 'crlf', 'changed']) {
    const dir = path.join(tempRoot, kind);
    fs.mkdirSync(dir);
    fs.copyFileSync(path.join(fixtureDir, 'verify-fixtures.mjs'), path.join(dir, 'verify-fixtures.mjs'));
    for (const name of names) {
      const original = fs.readFileSync(path.join(fixtureDir, name), 'utf8').replace(/\r\n/g, '\n');
      let content = kind === 'crlf' ? original.replace(/\n/g, '\r\n') : original;
      if (kind === 'changed' && name === 'baseline-content.v1.json') {
        assert(content.includes('AMEMCO'), 'expected mutation target');
        content = content.replace('AMEMCO', 'AMEMCX');
      }
      fs.writeFileSync(path.join(dir, name), content);
    }
    const result = spawnSync(process.execPath, ['verify-fixtures.mjs'], { cwd: dir, encoding: 'utf8' });
    if (kind === 'changed') {
      assert.notEqual(result.status, 0, 'modified fixture must fail');
      assert.match(result.stderr, /baseline-content\.v1\.json/, 'failure must name the changed fixture');
    } else {
      assert.equal(result.status, 0, `${kind} checkout failed: ${result.stderr}`);
    }
  }
  console.log('PASS: LF and CRLF checkouts match; changed fixture fails checksum');
} finally {
  const resolved = path.resolve(tempRoot);
  const allowed = path.resolve(os.tmpdir()) + path.sep;
  if (!resolved.startsWith(allowed) || !path.basename(resolved).startsWith('mep-fixture-eol-')) {
    throw new Error('Refusing cleanup outside fixture test directory');
  }
  fs.rmSync(resolved, { recursive: true, force: true });
}
