export const names = {
  dns: 'DNS resolution',
  https: 'HTTPS reachability',
  stun: 'STUN discovery',
  turn: 'TURN relay',
  ice: 'ICE connection',
  audio: 'Audio quality',
  video: 'Video quality',
};
export type Id = keyof typeof names;
export type Status = 'pass' | 'warn' | 'fail' | 'skip';
export type Result = {
  id: Id;
  status: Status;
  detail: string;
  advice?: string;
  metrics?: Record<string, number | string>;
};
export type Config = {
  target: string;
  stun: string;
  turn: string;
  username: string;
  credential: string;
  relay: boolean;
  seconds: number;
};
export const defaults: Config = {
  target: 'example.com',
  stun: 'stun:stun.l.google.com:19302',
  turn: '',
  username: '',
  credential: '',
  relay: false,
  seconds: 5,
};
export function validHost(value: string): boolean {
  return (
    value.length <= 253 &&
    value.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
  );
}
function validIce(value: string, kind: 'turn' | 'stun'): boolean {
  const parsed = /^(stun|turn|turns):([a-z0-9.-]+)(?::(\d{1,5}))?(?:\?transport=(udp|tcp))?$/.exec(
    value,
  );
  if (!parsed) return false;
  const [, scheme, host, port, transport] = parsed;
  if (!validHost(host) || (port && (+port < 1 || +port > 65535))) return false;
  if (kind === 'stun') return scheme === 'stun' && !transport;
  return scheme === 'turn' || (scheme === 'turns' && transport !== 'udp');
}
export function validate(config: Config): string | undefined {
  if (!validHost(config.target)) return 'Enter a hostname without a scheme, port or path.';
  if (!validIce(config.stun, 'stun')) return 'Enter a STUN URI such as stun:stun.example.org:3478.';
  if (config.turn && !validIce(config.turn, 'turn'))
    return 'Check the TURN URI, port and transport.';
  if (config.turn && (!config.username || !config.credential))
    return 'Provide both a TURN username and password.';
  if (!config.turn && config.relay) return 'Relay-only mode requires a TURN server.';
  if (!Number.isInteger(config.seconds) || config.seconds < 3 || config.seconds > 30)
    return 'Use a whole duration from 3 to 30 seconds.';
}
export function report(config: Config, results: Result[], source: 'browser' | 'cli') {
  return {
    version: 1,
    completedAt: new Date().toISOString(),
    source,
    mode: config.relay ? 'relay-only' : 'loopback',
    seconds: config.seconds,
    results: [...results].sort(
      (a, b) => Object.keys(names).indexOf(a.id) - Object.keys(names).indexOf(b.id),
    ),
    summary: {
      passed: results.filter((r) => r.status === 'pass').length,
      warnings: results.filter((r) => r.status === 'warn').length,
      failed: results.filter((r) => r.status === 'fail').length,
      skipped: results.filter((r) => r.status === 'skip').length,
    },
  };
}
export function formatReport(data: ReturnType<typeof report>) {
  const { passed, warnings, failed, skipped } = data.summary;
  return [
    'RTC Doctor  /  ' + data.source + '  /  ' + data.mode + '  /  ' + data.completedAt,
    '',
    ...data.results.map((r) =>
      [
        r.status.toUpperCase().padEnd(6) + names[r.id] + ' — ' + r.detail,
        r.metrics &&
          Object.entries(r.metrics)
            .map(([key, v]) => key + '=' + v)
            .join('  '),
        r.advice,
      ]
        .filter(Boolean)
        .join('\n      '),
    ),
    '',
    [
      passed + ' passed',
      warnings + (warnings === 1 ? ' warning' : ' warnings'),
      failed + ' failed',
      skipped + ' skipped',
    ].join('  ·  '),
    'Synthetic media between two peers on this device (' + data.seconds + ' s).',
  ].join('\n');
}
