import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaults, names, report, type Id, type Result } from '../src/shared/model';
import { compare, formatComparison, parseReport } from '../src/features/compare';

const results: Result[] = (Object.keys(names) as Id[]).map((id) => ({
  id,
  status: 'pass',
  detail: 'Example',
}));
function fixture(changes: Partial<Record<Id, Partial<Result>>> = {}) {
  return report(
    defaults,
    results.map((r) => ({ ...r, ...changes[r.id] })),
    'browser',
  );
}
const before = fixture({
  turn: { status: 'skip' },
  stun: { status: 'fail' },
  audio: { metrics: { lossPct: 1.2, jitterMs: 14 } },
  ice: { metrics: { rttMs: 12 } },
});
const after = fixture({
  turn: { status: 'pass' },
  audio: { status: 'warn', metrics: { lossPct: 3.3, jitterMs: 10 } },
  ice: { metrics: { protocol: 'udp' } },
});

test('matches checks by ID and separates coverage, better and worse outcomes', () => {
  const result = compare(before, { ...after, results: [...after.results].reverse() });
  assert.deepEqual(result.summary, { improved: 1, worse: 1, coverageChanged: 1 });
  assert.equal(result.checks[3].change, 'Added');
  assert.equal(compare(after, before).checks[3].change, 'Skipped');
  assert.match(formatComparison(result), /\+2.1 pp/);
  assert.equal(result.checks[5].metrics.find((m) => m.key === 'jitterMs')?.delta, -4);
  assert.equal(result.checks[4].metrics.find((m) => m.key === 'rttMs')?.delta, null);
  assert.equal(result.checks[4].metrics.find((m) => m.key === 'protocol')?.delta, null);
});
test('flags mismatched settings and keeps zero deltas', () => {
  const data = compare(before, { ...before, seconds: 10, source: 'cli', mode: 'relay-only' });
  assert.deepEqual(data.differences, ['source', 'mode', 'seconds']);
  assert.equal(data.checks[5].metrics[0].delta, 0);
  assert.equal(data.summary.improved, 0);
});
test('rejects invalid metadata, incomplete checks, invalid metrics and duplicate IDs', () => {
  for (const data of [
    null,
    { ...before, version: 2 },
    { ...before, completedAt: 'n/a' },
    { ...before, seconds: 0 },
    { ...before, results: before.results.slice(1) },
    { ...before, results: before.results.map(() => results[0]) },
    fixture({ audio: { metrics: { jitterMs: 'bad' } } }),
    fixture({ video: { metrics: { protocol: 'test\nunsafe' } } }),
    { ...before, results: results.map((r) => ({ ...r, status: 'ok' })) },
  ]) {
    assert.throws(() => parseReport(JSON.stringify(data)));
  }
  assert.throws(() => parseReport('invalid'));
});
test('CLI compares local exports offline, prints JSON and rejects bad inputs', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rtc-doctor-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const a = join(dir, 'a.json'),
    b = join(dir, 'b.json');
  writeFileSync(a, JSON.stringify(before));
  writeFileSync(b, JSON.stringify(after));
  const run = () =>
    spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/main.ts', 'compare', a, b, '--json'], {
      encoding: 'utf8',
    });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), compare(before, after));
  writeFileSync(b, 'bad-input');
  const invalid = run();
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /Report B/);
  assert.doesNotMatch(invalid.stderr, /bad-input/);
});
