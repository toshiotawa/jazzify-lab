#!/usr/bin/env node
// Optional, explicit download. Audio stays in .build-derived, outside the app.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { sha } from './score.mjs';

const root = new URL('../../.build-derived/mono/sens/sources/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('recorded-sources.json', import.meta.url)));
mkdirSync(root, { recursive: true });
for (const { path, sha256 } of manifest) {
  for (const [name, digest] of Object.entries(sha256)) {
    const target = new URL(name, root);
    if (!existsSync(target)) {
      const response = await fetch('https://raw.githubusercontent.com/' + path + '/' + name);
      assert.ok(response.ok, name + ' HTTP ' + response.status);
      const bytes = new Uint8Array(await response.arrayBuffer());
      assert.equal(sha(bytes), digest, name);
      writeFileSync(target, bytes, { flag: 'wx' });
    }
    assert.equal(sha(readFileSync(target)), digest, name);
    process.stdout.write('Verified ' + name + '\n');
  }
}
