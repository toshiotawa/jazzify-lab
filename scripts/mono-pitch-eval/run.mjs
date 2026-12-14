#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { monoFixtures, rate, supplementalFixtures } from './fixtures.mjs';
import { checkMono, fixtureHash, score, sha, summarize } from './score.mjs';
import { createReplay } from './worker.mjs';

const { values: options } = parseArgs({ options: {
  supplement: { type: 'boolean' }, before: { type: 'boolean' }, gate: { type: 'boolean' }, 'web-only': { type: 'boolean' },
} });
const reference = 'd4761375cb7b4fb1703113fc450d11d77e3d04bc';
const root = fileURLToPath(new URL('../../', import.meta.url));
const directory = resolve(root, '.build-derived/mono', options.before ? 'before' : 'after', options.supplement ? 'supplement' : '.');
mkdirSync(directory, { recursive: true });
const gitFile = (path) => execFileSync('git', ['show', reference + ':' + relative(root, path)], { cwd: root });
const replay = await createReplay(directory, options.before ? gitFile : null);
const report = {
  version: 1, baselineCommit: reference, before: Boolean(options.before), rate,
  modelSha256: replay.modelSha256, runtime: replay.runtime, node: process.version,
  web: [], ios: [], failures: [],
};
const inputs = [];
function record(platform, fixture, events) {
  const { id, kind, expected, repeats, pcmSha256 } = fixture;
  const row = { id, kind, pcmSha256, expected, repeats, events, ...score(fixture, events) };
  report[platform].push(row);
  process.stdout.write(`${platform} ${id.padEnd(23)} ${row.correct}/${row.total}  FP=${row.extra}  miss=${row.misses}  pairs=${row.pairs}/${repeats.length}\n`);
}

const fixtures = options.supplement ? supplementalFixtures() : monoFixtures();
for (const fixture of fixtures) {
  const { pcm } = fixture;
  assert.ok(pcm.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
  const { events, modelFrames } = await replay.run(pcm);
  const path = join(directory, fixture.id);
  writeFileSync(path + '.pcm', pcm);
  writeFileSync(path + '.f32', modelFrames);
  inputs.push(path);
  record('web', { ...fixture, pcmSha256: sha(pcm) }, events);
}
if (!options['web-only']) {
  const files = ['PitchOnsetTracker.swift', 'PitchAttackEnvelope.swift'].map((file) => {
    const source = join(root, 'ios/Jazzify/Audio', file);
    if (!options.before) return source;
    const target = join(directory, file);
    writeFileSync(target, gitFile(source));
    return target;
  });
  if (!options.before) files.push(join(root, 'ios/Jazzify/Audio/PestoPeriodicity.swift'));
  const bin = join(directory, 'swift-replay');
  execFileSync('swiftc', ['-O', '-module-cache-path', join(directory, 'ModuleCache'), ...files, join(root, 'scripts/mono-pitch-eval/main.swift'),
    ...(options.before ? ['-D', 'BASELINE'] : []), '-o', bin], { stdio: 'inherit' });
  const results = JSON.parse(execFileSync(bin, inputs, { maxBuffer: 4_000_000 }));
  assert.equal(results.length, inputs.length);
  for (const [i, events] of results.entries()) record('ios', report.web[i], events);
  report.parityDifferences = report.web.filter((row, i) => {
    const other = report.ios[i].events;
    return row.events.length !== other.length || row.events.some((event, j) =>
      event.type !== other[j].type || event.note !== other[j].note ||
      event.sample !== other[j].sample || event.onset !== other[j].onset);
  }).map((row) => row.id);
  if (!options.before && report.parityDifferences.length) report.failures.push('Event mismatch: ' + report.parityDifferences);
}
const baselineFile = options.supplement ? './supplement-baseline.json' : './baseline.json';
const baseline = options.gate ? JSON.parse(readFileSync(new URL(baselineFile, import.meta.url))) : null;
for (const platform of options['web-only'] ? ['web'] : ['web', 'ios']) {
  const rows = report[platform];
  for (const kind of ['phrase', 'control']) {
    const summary = summarize(rows.filter((row) => row.kind === kind));
    process.stdout.write(`${platform} ${kind} ${JSON.stringify(summary)}\n`);
  }
  if (baseline) {
    assert.equal(report.baselineCommit, baseline.baselineCommit);
    assert.equal(report.modelSha256, baseline.modelSha256);
    assert.equal(rows.length, baseline.cases.length);
    const frozen = baseline.cases.map((item, i) => {
      const row = rows[i];
      assert.equal(row.id, item.id);
      assert.equal(fixtureHash(row), item.sha256, row.id + ' diverged from the frozen inputs');
      if (options.before) {
        const { correct, extra, pairs, seconds } = row;
        assert.deepEqual({ correct, extra, pairs, seconds }, item[platform]);
      }
      return { ...row, ...item[platform] };
    });
    if (!options.before) {
      for (const reason of checkMono(rows, frozen)) report.failures.push(platform + ' ' + reason);
    }
  }
}
const output = join(directory, options['web-only'] ? 'web.json' : 'results.json');
writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
process.stdout.write('JSON ' + output + '\n');
if (report.failures.length) {
  process.stderr.write(report.failures.join('\n') + '\n');
  process.exitCode = 1;
}
