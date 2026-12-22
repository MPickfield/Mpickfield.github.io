#!/usr/bin/env node
'use strict';

const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const suites = [
  'scripts/test-rules.js',
  'scripts/test-solver.js',
  'tests/state.test.js',
  'tests/copy.test.js',
  'tests/board.test.js',
  'tests/flow.test.js',
  'scripts/check-daily-puzzles.js'
];

let failed = 0;
suites.forEach((suite) => {
  console.log('\n> node ' + suite);
  const result = spawnSync(process.execPath, [path.join(ROOT, suite)], {
    cwd: ROOT,
    stdio: 'inherit'
  });
  if (result.status !== 0) failed++;
});

if (failed) {
  console.error('\n' + failed + ' test suite(s) failed.');
  process.exit(1);
}
console.log('\nAll test suites passed.');
