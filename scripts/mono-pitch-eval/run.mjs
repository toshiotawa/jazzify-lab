#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { monoFixtures, noiseFixtures, rate, stressFixtures, supplementalFixtures } from './fixtures.mjs';
import { checkMono, checkSensitivity, fixtureHash, score, sha, summarize } from './score.mjs';
import { createReplay } from './worker.mjs';
import { baselineSource, selectSensitivity, sensitivityReference } from './sensitivity.mjs';
import { recordedFixtures } from './recorded.mjs';

function guidedCandidates(fixture) {
  return {
    notes: fixture.expected.map(({ midi, start, end }) => ({ midi, start, end })),
    repeats: fixture.repeats,
  };
}

const { values: options } = parseArgs({ options: {
  supplement: { type: 'boolean' }, before: { type: 'boolean' }, gate: { type: 'boolean' }, 'web-only': { type: 'boolean' },
  level: { type: 'string' }, 'ui-level': { type: 'string' }, noise: { type: 'boolean' },
  recorded: { type: 'boolean' }, holdout: { type: 'boolean' }, validation: { type: 'boolean' },
  'held-out': { type: 'boolean' }, stress: { type: 'boolean' }, guided: { type: 'boolean' },
} });
const sensitivity = options.level !== undefined || options['ui-level'] !== undefined ? selectSensitivity(options) : null;
const suites = ['supplement', 'noise', 'recorded', 'holdout', 'validation', 'held-out', 'stress'].filter((key) => options[key]);
assert.ok(suites.length <= 1, 'Select only one suite');
const suite = suites[0] ?? 'core';
assert.ok(sensitivity || suite === 'core' || suite === 'supplement', 'Specify --level or --ui-level');
const historical = options.before && !sensitivity && !options.guided;
const reference = options.guided && options.before
  ? 'HEAD'
  : sensitivity ? sensitivityReference : 'd4761375cb7b4fb1703113fc450d11d77e3d04bc';
const root = fileURLToPath(new URL('../../', import.meta.url));
const runPath = (before, setting) => resolve(root, '.build-derived/mono',
  options.guided ? 'guided' : setting ? 'sens/matrix' : '.',
  before ? 'before' : 'after', setting ? setting.scale + '-' + setting.level : '.',
  !setting && suite === 'core' && !options.guided ? '.' : suite);
const directory = runPath(options.before, sensitivity);
mkdirSync(directory, { recursive: true });
const gitFile = (path) => options.guided && options.before
  ? execFileSync('git', ['show', 'HEAD:' + relative(root, path)], { cwd: root })
  : sensitivity ? baselineSource(path, sensitivity.reconstructed)
    : execFileSync('git', ['show', reference + ':' + relative(root, path)], { cwd: root });
if (sensitivity) process.stdout.write('Sensitivity ' + JSON.stringify(sensitivity) + '\n');
const replay = await createReplay(directory, options.before ? gitFile : null);
const report = {
  version: 1, baselineCommit: reference, before: Boolean(options.before), rate, sensitivity, suite,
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

function fixturesForSuite() {
  switch (suite) {
    case 'recorded':
    case 'holdout':
    case 'validation':
    case 'held-out': return recordedFixtures(suite);
    case 'stress': return stressFixtures();
    case 'noise': return noiseFixtures();
    case 'supplement': return supplementalFixtures();
    case 'core': return monoFixtures();
    default: throw new Error('Unknown suite: ' + suite);
  }
}
const fixtures = fixturesForSuite();
for (const fixture of fixtures) {
  const { pcm } = fixture;
  assert.ok(pcm.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
  const expected = options.guided ? guidedCandidates(fixture) : null;
  const { events, modelFrames } = await replay.run(pcm, sensitivity?.input, sensitivity?.inputScale, expected);
  const path = join(directory, fixture.id);
  writeFileSync(path + '.pcm', pcm);
  writeFileSync(path + '.f32', modelFrames);
  if (expected) writeFileSync(path + '.expected.json', JSON.stringify(expected));
  inputs.push(path);
  record('web', { ...fixture, pcmSha256: sha(pcm) }, events);
}
if (!options['web-only']) {
  const sources = ['PitchOnsetTracker.swift', 'PitchAttackEnvelope.swift'];
  if (!historical) sources.push('PestoPeriodicity.swift');
  const files = sources.map((file) => {
    const source = join(root, 'ios/Jazzify/Audio', file);
    if (!options.before) return source;
    const target = join(directory, file);
    writeFileSync(target, gitFile(source));
    return target;
  });
  const bin = join(directory, 'swift-replay');
  const flags = historical ? ['-D', 'BASELINE']
    : !options.before && sensitivity?.inputScale === 'mono10' ? ['-D', 'MONO10'] : [];
  if (options.before) flags.push('-D', 'BEFORE');
  execFileSync('swiftc', ['-O', '-module-cache-path', resolve(root, '.build-derived/mono/ModuleCache'), ...files, join(root, 'scripts/mono-pitch-eval/main.swift'),
    ...flags, '-o', bin], { stdio: 'inherit' });
  const args = sensitivity ? ['--level', String(sensitivity.input), ...inputs] : inputs;
  const results = JSON.parse(execFileSync(bin, args, { maxBuffer: 4_000_000 }));
  assert.equal(results.length, inputs.length);
  for (const [i, events] of results.entries()) record('ios', report.web[i], events);
  report.parityDifferences = report.web.filter((row, i) => {
    const other = report.ios[i].events;
    return row.events.length !== other.length || row.events.some((event, j) =>
      event.type !== other[j].type || event.note !== other[j].note ||
      event.sample !== other[j].sample || event.onset !== other[j].onset);
  }).map((row) => row.id);
  // HEAD の Web Worker は init の repeat mask を捨てるため、変更前の期待音再生では Web/iOS が一致しない。
  if (!historical && !(options.before && options.guided) && report.parityDifferences.length) {
    report.failures.push('Event mismatch: ' + report.parityDifferences);
  }
}
const baselineFile = options.supplement ? './supplement-baseline.json' : './baseline.json';
const baseline = options.gate && (suite === 'core' || suite === 'supplement')
  ? JSON.parse(readFileSync(new URL(baselineFile, import.meta.url))) : null;
if (baseline) {
  assert.equal(report.modelSha256, baseline.modelSha256);
  assert.deepEqual(report.web.map(fixtureHash), baseline.cases.map((item) => item.sha256), 'Frozen inputs changed');
}
report.inputsSha256 = sha(JSON.stringify(report.web.map(fixtureHash)));
process.stdout.write('Inputs ' + report.inputsSha256 + '\n');
if (options.gate && suite === 'held-out') {
  // Registered before inspecting the final split. Includes the PCM and labels.
  assert.equal(report.inputsSha256, '413ecb0dfb836d1d1a6691ddbcd2d65c78e5efe377487d2faa5d626749bcf650',
    'Final split changed. Check the recording digests and ffmpeg version.');
}
const filename = options['web-only'] ? 'web.json' : 'results.json';
function readBefore(setting) {
  const before = JSON.parse(readFileSync(join(runPath(true, setting), filename)));
  assert.equal(before.before, true);
  assert.equal(before.baselineCommit, reference);
  assert.equal(before.suite, suite);
  assert.equal(before.modelSha256, report.modelSha256);
  assert.equal(before.runtime, report.runtime);
  assert.equal(before.sensitivity.scale, setting.scale);
  assert.equal(before.sensitivity.level, setting.level);
  assert.deepEqual(before.failures, []);
  return before;
}
const compare = sensitivity && options.gate && !options.before;
// 11/12 は変更前に存在しないため、変更前の最高段階 10 と比較する。
const sameLevel = compare ? readBefore(sensitivity.level > 10 ? { scale: 'mono10', level: 10 } : sensitivity) : null;
const recommended = compare ? readBefore({ scale: 'mono10', level: 5 }) : null;
for (const platform of options['web-only'] ? ['web'] : ['web', 'ios']) {
  const rows = report[platform];
  for (const kind of new Set(rows.map((row) => row.kind))) {
    const summary = summarize(rows.filter((row) => row.kind === kind));
    process.stdout.write(`${platform} ${kind} ${JSON.stringify(summary)}\n`);
  }
  if (compare) {
    for (const reason of checkSensitivity(rows, sameLevel[platform], recommended[platform])) {
      report.failures.push(platform + ' ' + reason);
    }
  } else if (baseline && !sensitivity) {
    assert.equal(report.baselineCommit, baseline.baselineCommit);
    const frozen = baseline.cases.map((item, i) => {
      const row = rows[i];
      assert.equal(row.id, item.id);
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
const output = join(directory, filename);
writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
process.stdout.write('JSON ' + output + '\n');
if (report.failures.length) {
  process.stderr.write(report.failures.join('\n') + '\n');
  process.exitCode = 1;
}
