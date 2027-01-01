import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import type { Result } from '../shared/model';

export async function network(id: 'dns' | 'https', host: string): Promise<Result> {
  const start = performance.now();
  const metrics = () => ({ durationMs: Math.round(performance.now() - start) });
  const signal = AbortSignal.timeout(7000);
  try {
    if (id === 'dns') {
      const records = await Promise.race([
        lookup(host, { all: true }),
        new Promise<never>((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
      ]);
      return {
        id,
        status: 'pass',
        detail: 'System resolver returned addresses.',
        metrics: { ...metrics(), addresses: records.length },
      };
    }
    const status = await new Promise<number>((resolve, reject) => {
      request({ hostname: host, method: 'HEAD', agent: false, signal }, (res) => {
        res.destroy();
        resolve(res.statusCode ?? 0);
      })
        .on('error', reject)
        .end();
    });
    return {
      id,
      status: status >= 500 ? 'warn' : 'pass',
      detail: 'HTTPS responded (HTTP ' + status + ').',
      metrics: metrics(),
      advice: status >= 500 ? 'Inspect the upstream server and reverse proxy.' : undefined,
    };
  } catch (error) {
    const code =
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string' &&
      /^[A-Z0-9_]+$/.test(error.code)
        ? error.code
        : 'NETWORK_ERROR';
    return {
      id,
      status: 'fail',
      detail: 'Request failed (' + code + ').',
      advice:
        id === 'dns'
          ? 'Verify the hostname, resolver and VPN settings.'
          : 'Check DNS, port 443, TLS trust and system time.',
    };
  }
}
