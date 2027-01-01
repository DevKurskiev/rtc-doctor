import { names, type Id, type Result, type Status, type report } from '../shared/model';

export type Snapshot = Pick<
  ReturnType<typeof report>,
  'completedAt' | 'mode' | 'source' | 'seconds' | 'results'
>;
export const maxBytes = 256 * 1024;
const levels = { pass: 0, warn: 1, fail: 2 };
const metrics = {
  durationMs: ['Response time', 'ms'],
  addresses: ['Addresses', ''],
  candidateMs: ['Discovery time', 'ms'],
  connectMs: ['Connect time', 'ms'],
  rttMs: ['Round trip', 'ms'],
  candidate: ['Candidate', ''],
  protocol: ['Protocol', ''],
  lossPct: ['Packet loss', '%'],
  jitterMs: ['Jitter', 'ms'],
  fps: ['Frame rate', 'fps'],
  dropped: ['Dropped frames', ''],
  kbps: ['Bitrate', 'kbps'],
  packets: ['Packets', ''],
  audioSignal: ['Signal', ''],
} as const;
type Metric = keyof typeof metrics;
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function knownId(value: unknown): value is Id {
  return typeof value === 'string' && Object.hasOwn(names, value);
}
function status(value: unknown): value is Status {
  return value === 'skip' || (typeof value === 'string' && Object.hasOwn(levels, value));
}

function parseResult(value: unknown): Result {
  if (
    !object(value) ||
    !knownId(value.id) ||
    !status(value.status) ||
    typeof value.detail !== 'string'
  )
    throw Error('Invalid diagnostic check.');
  const parsed: NonNullable<Result['metrics']> = {};
  if (value.metrics !== undefined) {
    if (!object(value.metrics)) throw Error('Invalid metrics.');
    for (const [key, item] of Object.entries(value.metrics)) {
      if (!Object.hasOwn(metrics, key)) continue;
      const categorical = ['candidate', 'protocol', 'audioSignal'].includes(key);
      if (categorical && typeof item === 'string' && /^[a-z0-9-]{1,24}$/i.test(item))
        parsed[key] = item;
      else if (
        !categorical &&
        typeof item === 'number' &&
        Number.isFinite(item) &&
        item >= 0 &&
        item <= Number.MAX_SAFE_INTEGER
      )
        parsed[key] = item;
      else throw Error('Invalid metric value.');
    }
  }
  return { id: value.id, status: value.status, detail: value.detail, metrics: parsed };
}

// Rebuild the comparison from checks. Never trust a supplied summary or print raw file content.
export function parseReport(text: string): Snapshot {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error('Invalid JSON. Select an RTC Doctor report.');
  }
  if (!object(data) || data.version !== 1) throw Error('Expected an RTC Doctor v1 JSON report.');
  const { source, mode, seconds, completedAt, results } = data;
  if (
    (source !== 'cli' && source !== 'browser') ||
    (mode !== 'loopback' && mode !== 'relay-only') ||
    typeof seconds !== 'number' ||
    !Number.isInteger(seconds) ||
    seconds < 3 ||
    seconds > 30 ||
    typeof completedAt !== 'string' ||
    !Number.isFinite(Date.parse(completedAt)) ||
    !Array.isArray(results)
  )
    throw Error('Invalid report metadata.');
  const checks = results.map(parseResult);
  if (
    checks.length !== Object.keys(names).length ||
    new Set(checks.map((r) => r.id)).size !== checks.length
  )
    throw Error('Expected each of the seven checks exactly once.');
  return {
    source,
    mode,
    seconds,
    completedAt: new Date(completedAt).toISOString(),
    results: checks,
  };
}

function change(a: Status, b: Status) {
  if (a === b) return 'Unchanged';
  if (a === 'skip') return 'Added';
  if (b === 'skip') return 'Skipped';
  return levels[b] < levels[a] ? 'Improved' : 'Worse';
}
function compareMetrics(a: Result, b: Result) {
  return (Object.keys(metrics) as Metric[]).flatMap((key) => {
    const before = a.metrics?.[key] ?? null;
    const after = b.metrics?.[key] ?? null;
    if (before === null && after === null) return [];
    const [label, unit] = metrics[key];
    const delta =
      typeof before === 'number' && typeof after === 'number'
        ? Number((after - before).toFixed(2))
        : null;
    return [{ key, label, unit, before, after, delta }];
  });
}
function metadata({ source, mode, seconds, completedAt }: Snapshot) {
  return { source, mode, seconds, completedAt };
}
export function compare(before: Snapshot, after: Snapshot) {
  const checks = (Object.keys(names) as Id[]).map((id) => {
    const a = before.results.find((result) => result.id === id)!;
    const b = after.results.find((result) => result.id === id)!;
    return {
      id,
      before: a.status,
      after: b.status,
      change: change(a.status, b.status),
      metrics: compareMetrics(a, b),
    };
  });
  const differences = (['source', 'mode', 'seconds'] as const).filter(
    (key) => before[key] !== after[key],
  );
  const summary = {
    improved: checks.filter((c) => c.change === 'Improved').length,
    worse: checks.filter((c) => c.change === 'Worse').length,
    coverageChanged: checks.filter((c) => c.change === 'Added' || c.change === 'Skipped').length,
  };
  return { before: metadata(before), after: metadata(after), differences, summary, checks };
}
type Comparison = ReturnType<typeof compare>;
export function describe(data: Comparison) {
  const { improved, worse, coverageChanged } = data.summary;
  const changes = improved + worse + coverageChanged;
  return changes === 0
    ? 'All check statuses are unchanged.'
    : improved + ' improved · ' + worse + ' worse · ' + coverageChanged + ' added or skipped';
}
export function displayDelta(metric: Comparison['checks'][number]['metrics'][number]) {
  const { before, after, delta, unit } = metric;
  if (delta === null)
    return before === null || after === null ? '—' : before === after ? 'Same' : 'Changed';
  return (delta > 0 ? '+' : '') + delta + (unit === '%' ? ' pp' : '');
}
export function formatComparison(data: Comparison) {
  const label = (run: Comparison['before']) =>
    [run.completedAt, run.source, run.mode, run.seconds + ' s'].join(' · ');
  return [
    'RTC Doctor comparison (B minus A)',
    'A  ' + label(data.before),
    'B  ' + label(data.after),
    describe(data),
    ...(data.differences.length ? ['Different settings: ' + data.differences.join(', ')] : []),
    ...data.checks.flatMap((c) => [
      '',
      names[c.id] + '  ' + c.before + ' → ' + c.after + '  ' + c.change,
      ...c.metrics.map(
        (m) =>
          '  ' +
          m.label +
          (m.unit ? ' (' + m.unit + ')' : '') +
          '  ' +
          (m.before ?? '—') +
          ' → ' +
          (m.after ?? '—') +
          '  ' +
          displayDelta(m),
      ),
    ]),
  ].join('\n');
}
