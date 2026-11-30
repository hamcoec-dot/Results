'use strict';
// Guard for the mutation run (layer 5): every test/*.test.js is either in stryker.config.json's
// tap.testFiles or listed below with the reason it is left out. Before this guard the write-in and
// early-split suites (Nov 2026) were simply forgotten, so Stryker never ran the tests that cover that
// code and four files fell under the 85 % bar. A new suite now fails here until someone decides.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const TEST_DIR = __dirname;
const config = JSON.parse(fs.readFileSync(path.join(TEST_DIR, '..', 'stryker.config.json'), 'utf8'));
const inStryker = new Set(config.tap.testFiles.map((f) => path.basename(f)));

// Left out of Stryker's runs on purpose. Each mutant reruns every test that covers it, so these
// stay out: slow, random, or they cannot run inside Stryker's copy of functions/.
const NOT_FOR_STRYKER = {
  'bench.test.js': 'timing budgets; machine noise would make mutants look killed',
  'fuzz.test.js': 'random inputs and about 35 s per run, too slow to repeat for every mutant',
  'gen-fixture-oracle.test.js': 'tests the fixture generator in tools/, not the mutated files',
  'gen-fixture.property.test.js': 'property test (nightly workflow runs it at 100,000 runs)',
  'merge-parity.property.test.js': 'property test (nightly workflow runs it at 100,000 runs)',
  'pycompat.property.test.js': 'property test (nightly workflow runs it at 100,000 runs)',
  'roundtrip.property.test.js': 'property test (nightly workflow runs it at 100,000 runs)',
  'load-election-night.test.js': 'tests tools/load-election-night.js, which is outside functions/ and so missing in Stryker\'s copy',
  'monitoring.test.js': 'tests tools/setup-monitoring.js, outside functions/ (missing in Stryker\'s copy)',
  'restore-previous.test.js': 'tests tools/restore-previous.js, outside functions/ (missing in Stryker\'s copy)',
  'stryker-testfiles.test.js': 'this guard: it reads the config, it tests no source file',
};

const suites = fs.readdirSync(TEST_DIR).filter((f) => f.endsWith('.test.js')).sort();

test('every test suite is in Stryker\'s testFiles or in the commented not-for-Stryker list', () => {
  const unplaced = suites.filter((f) => !inStryker.has(f) && !(f in NOT_FOR_STRYKER));
  assert.deepEqual(unplaced, [], 'add each new suite to functions/stryker.config.json (tap.testFiles) or to NOT_FOR_STRYKER above, with the reason');
});

test('no suite is in both lists, and neither list names a file that does not exist', () => {
  assert.deepEqual(Object.keys(NOT_FOR_STRYKER).filter((f) => inStryker.has(f)), [], 'in both lists');
  assert.deepEqual([...inStryker].filter((f) => !suites.includes(f)), [], 'in testFiles but missing on disk');
  assert.deepEqual(Object.keys(NOT_FOR_STRYKER).filter((f) => !suites.includes(f)), [], 'in NOT_FOR_STRYKER but missing on disk');
});

test('the mutation bar is still 85 %', () => {
  assert.equal(config.thresholds.break, 85);
});
