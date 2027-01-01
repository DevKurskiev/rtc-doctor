import type { Result } from '../shared/model';

export function dnsResult(data: unknown): Result {
  if (data && typeof data === 'object' && 'Status' in data) {
    if (
      data.Status === 0 &&
      'Answer' in data &&
      Array.isArray(data.Answer) &&
      data.Answer.some((a) => a?.type === 1 || a?.type === 28)
    ) {
      return { id: 'dns', status: 'pass', detail: 'Address found via Google DNS over HTTPS.' };
    }
    if (data.Status === 3)
      return {
        id: 'dns',
        status: 'fail',
        detail: 'Google DNS returned NXDOMAIN.',
        advice: 'Check the hostname. Private names may only resolve through your system DNS.',
      };
    if (data.Status === 0)
      return {
        id: 'dns',
        status: 'fail',
        detail: 'No address record returned.',
        advice: 'Check A and AAAA records or try the CLI for split DNS.',
      };
  }
  return {
    id: 'dns',
    status: 'fail',
    detail: 'DNS resolver error.',
    advice: 'Compare with the system resolver using the CLI.',
  };
}

export async function webNetwork(
  id: 'dns' | 'https',
  host: string,
  signal: AbortSignal,
): Promise<Result> {
  const options = {
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  } as const;
  const start = performance.now();
  try {
    if (id === 'dns') {
      const query = async (type: string) =>
        dnsResult(
          await (
            await fetch(
              'https://dns.google/resolve?name=' + encodeURIComponent(host) + '&type=' + type,
              options,
            )
          ).json(),
        );
      let result = await query('A');
      if (result.detail === 'No address record returned.') result = await query('AAAA');
      return { ...result, metrics: { durationMs: Math.round(performance.now() - start) } };
    }
    const response = await fetch('https://' + host + '/', {
      ...options,
      method: 'HEAD',
      mode: 'no-cors',
    });
    return {
      id,
      status: 'pass',
      detail:
        response.type === 'opaque'
          ? 'HTTPS responded. Browser hides HTTP status.'
          : 'HTTPS responded (HTTP ' + response.status + ').',
      metrics: { durationMs: Math.round(performance.now() - start) },
    };
  } catch {
    signal.throwIfAborted();
    return {
      id,
      status: 'fail',
      detail: id === 'dns' ? 'Could not query Google DNS.' : 'No accessible HTTPS response.',
      advice:
        id === 'dns'
          ? 'Check DNS-over-HTTPS access or run the CLI for system DNS.'
          : 'Check DNS, TLS certificates and port 443. Browser policies can also block this probe.',
    };
  }
}
