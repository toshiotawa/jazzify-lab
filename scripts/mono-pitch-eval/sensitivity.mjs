import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const sensitivityReference = '70578577f2bfcc59ebee3628d37d959ccc6eb51d';
const tenStepReference = '96748fd6904d6cefa6e89b6302be579116643a6e'; // parent of 1a789ed7

export function selectSensitivity(options) {
  assert.ok(options.level === undefined || options['ui-level'] === undefined, 'Choose one sensitivity scale');
  const ui = options['ui-level'] !== undefined;
  const level = Number(ui ? options['ui-level'] : options.level);
  assert.ok(Number.isInteger(level) && level >= 1 && level <= (ui ? 5 : 12), 'Invalid sensitivity level');
  // Prefer an unmodified 70578577 replay wherever the exact thresholds exist.
  const uiEquivalent = [1, 3, 5, 6.5, 8].indexOf(level) + 1;
  const native = ui || (options.before && uiEquivalent > 0);
  return {
    level, scale: ui ? 'ui5' : 'mono10',
    input: native && !ui ? uiEquivalent : level,
    inputScale: native ? 'ui5' : 'mono10',
    reconstructed: Boolean(options.before && !native),
  };
}

// For levels absent from 70578577, take ONLY the historical calibration functions.
// The worker, tracker state machine, envelope and periodicity all stay at 70578577.
export function baselineSource(path, reconstructed) {
  const source = (ref) => execFileSync('git', ['show', ref + ':' + relative(root, path)], { cwd: root, encoding: 'utf8' });
  const current = source(sensitivityReference);
  if (!reconstructed) return current;
  if (path.endsWith('/PitchOnsetTracker.swift')) {
    const marker = 'enum PitchOnsetSensitivity {';
    const old = source(tenStepReference);
    assert.ok(current.includes(marker) && old.includes(marker));
    return current.slice(0, current.indexOf(marker)) + old.slice(old.indexOf(marker));
  }
  if (path.endsWith('/pitchOnsetTracker.ts')) {
    const old = source(tenStepReference);
    const start = current.indexOf('const toLegacyOnsetSensitivity');
    const from = old.indexOf('const minConfidenceForSensitivity');
    const boundary = 'export interface PitchFrame {';
    assert.ok(start >= 0 && from >= 0 && current.indexOf(boundary) > start && old.indexOf(boundary) > from);
    return current.slice(0, start) + old.slice(from, old.indexOf(boundary)) + current.slice(current.indexOf(boundary));
  }
  return current;
}
