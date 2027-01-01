import type { Result } from '../shared/model';

export type Sample = {
  packetsReceived?: number;
  packetsLost?: number;
  jitter?: number;
  bytesReceived?: number;
  framesDecoded?: number;
  framesDropped?: number;
  totalSamplesReceived?: number;
};
const round = (value: number) => Math.round(value * 100) / 100;
export function quality(
  id: 'audio' | 'video',
  sample: Sample | undefined,
  elapsed: number,
  signalDetected?: boolean,
): Result {
  const {
    packetsReceived: received,
    packetsLost,
    jitter,
    bytesReceived,
    framesDecoded,
    framesDropped,
  } = sample ?? {};
  if (!received || !bytesReceived || (id === 'video' && !framesDecoded)) {
    return {
      id,
      status: 'fail',
      detail: 'No usable ' + id + ' received.',
      advice: 'Check codecs and inbound RTP stats. Keep this tab visible and retry.',
    };
  }
  const lost = packetsLost === undefined ? undefined : Math.max(0, packetsLost);
  const loss = lost === undefined ? undefined : (lost * 100) / (received + lost);
  const ms = jitter === undefined ? undefined : jitter * 1000;
  const fps = framesDecoded === undefined ? undefined : framesDecoded / elapsed;
  const metrics = {
    packets: received,
    kbps: round((bytesReceived * 8) / elapsed / 1000),
    ...(signalDetected === undefined
      ? {}
      : { audioSignal: signalDetected ? 'detected' : 'silent' }),
    ...(loss !== undefined ? { lossPct: round(loss) } : {}),
    ...(ms !== undefined ? { jitterMs: round(ms) } : {}),
    ...(fps !== undefined ? { fps: round(fps) } : {}),
    ...(framesDropped !== undefined ? { dropped: framesDropped } : {}),
  };
  if (signalDetected === false)
    return {
      id,
      status: 'warn',
      detail: 'Audio packets arrived but no tone was detected.',
      metrics,
      advice: 'Check the audio decoder and Web Audio permissions.',
    };
  if (ms === undefined || loss === undefined)
    return {
      id,
      status: 'warn',
      detail: 'Incomplete RTP statistics.',
      metrics,
      advice: 'Retry in a browser that reports jitter and packet loss.',
    };
  const slow = id === 'video' && fps !== undefined && fps < 12;
  const network = loss >= 2 || ms >= 30;
  return {
    id,
    status: slow || network ? 'warn' : 'pass',
    metrics,
    detail:
      round(loss) +
      '% loss · ' +
      round(ms) +
      ' ms jitter' +
      (fps === undefined ? '' : ' · ' + round(fps) + ' fps'),
    advice: network
      ? 'Check network congestion and relay distance. Compare with a local run.'
      : slow
        ? 'Keep this tab visible and check CPU load and encoder performance.'
        : undefined,
  };
}
