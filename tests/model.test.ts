import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, formatReport, report, validate } from '../src/shared/model';
import { dnsResult } from '../src/features/webNetwork';
import { quality } from '../src/features/quality';

test('defaults are usable and relay mode requires explicit credentials', () => {
  assert.equal(validate(defaults), undefined);
  assert.ok(validate({ ...defaults, relay: true }));
  assert.ok(validate({ ...defaults, turn: 'turn:example.org' }));
  assert.equal(
    validate({
      ...defaults,
      turn: 'turns:example.org:5349?transport=tcp',
      username: 'test',
      credential: 'temporary',
      relay: true,
    }),
    undefined,
  );
});
test('rejects unsafe targets and invalid ranges', () => {
  for (const target of [
    '',
    'https://example.org',
    'user@host',
    'x/secret',
    'x:443',
    '-bad',
    'x..y',
    'host?token=abc',
  ])
    assert.ok(validate({ ...defaults, target }));
  for (const stun of ['turn:a', 'stun:a:0', 'stun:x:65536', 'stun:x?transport=tcp'])
    assert.ok(validate({ ...defaults, stun }));
  for (const seconds of [NaN, 2, 31, 3.2]) assert.ok(validate({ ...defaults, seconds }));
});
test('reports omit credentials and device-specific hostnames', () => {
  const data = report(
    {
      ...defaults,
      username: 'fake-private',
      credential: 'fake-private',
      target: 'fake-private.example',
      turn: 'turn:fake-private.example',
    },
    [
      { id: 'video', status: 'skip', detail: 'No connection' },
      { id: 'ice', status: 'fail', detail: 'No echo' },
    ],
    'cli',
  );
  assert.deepEqual(data.summary, { passed: 0, warnings: 0, failed: 1, skipped: 1 });
  assert.equal(data.results[0].id, 'ice');
  assert.doesNotMatch(JSON.stringify(data) + formatReport(data), /fake-private/);
});
test('DNS distinguishes address records from CNAME and errors', () => {
  for (const type of [1, 28])
    assert.equal(dnsResult({ Status: 0, Answer: [{ type }] }).status, 'pass');
  for (const data of [null, {}, { Status: 0, Answer: [{ type: 5 }] }, { Status: 3 }, { Status: 2 }])
    assert.equal(dnsResult(data).status, 'fail');
});
const stream = { packetsReceived: 98, packetsLost: 0, bytesReceived: 10000, jitter: 0.005 };
test('RTP statistics use milliseconds, kilobits per second and received plus lost', () => {
  const result = quality('audio', { ...stream, packetsLost: 2 }, 4);
  assert.equal(result.status, 'warn');
  assert.deepEqual(result.metrics, { packets: 98, kbps: 20, lossPct: 2, jitterMs: 5 });
  assert.equal(quality('audio', { ...stream, packetsLost: -1 }, 4).metrics?.lossPct, 0);
  assert.equal(quality('audio', { ...stream, jitter: 0.03 }, 4).status, 'warn');
  assert.equal(quality('audio', stream, 4).status, 'pass');
  assert.equal(quality('audio', stream, 4, false).status, 'warn');
  assert.equal(quality('audio', stream, 4, true).metrics?.audioSignal, 'detected');
});
test('missing metrics and missing media are not false passes', () => {
  assert.equal(quality('audio', undefined, 4).status, 'fail');
  assert.equal(quality('audio', { ...stream, jitter: undefined }, 4).status, 'warn');
  assert.equal(quality('video', stream, 4).status, 'fail');
  assert.equal(quality('video', { ...stream, framesDecoded: 40 }, 4).status, 'warn');
  assert.equal(quality('video', { ...stream, framesDecoded: 100 }, 4).status, 'pass');
});
