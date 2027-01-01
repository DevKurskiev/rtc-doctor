import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
function cli(...args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/main.ts', ...args], {
    encoding: 'utf8',
  });
}
test('CLI documents options without launching a browser', () => {
  const result = cli('--help');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /--relay/);
});
test('CLI rejects invalid configuration and does not echo the target', () => {
  const result = cli('--target', 'invalid/private-input');
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.doesNotMatch(result.stderr, /private-input/);
  assert.match(result.stderr, /hostname/);
});
