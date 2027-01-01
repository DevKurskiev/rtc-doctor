import type { Config, Id, Result } from '../shared/model';
import { quality, type Sample } from './quality';

type Progress = (id: Id, result?: Result) => void;
function wait(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

function relayServer(c: Config): RTCIceServer {
  return { urls: c.turn, username: c.username, credential: c.credential };
}

async function discovery(
  id: 'stun' | 'turn',
  config: Config,
  signal: AbortSignal,
): Promise<Result> {
  const relay = id === 'turn';
  if (relay && !config.turn)
    return {
      id,
      status: 'skip',
      detail: 'No TURN server configured.',
      advice: 'Add temporary credentials in settings to check relay allocation.',
    };
  const type = relay ? 'relay' : 'srflx';
  const start = performance.now();
  let peer: RTCPeerConnection | undefined;
  let found = false;
  let code: number | undefined;
  try {
    peer = new RTCPeerConnection({
      iceServers: [relay ? relayServer(config) : { urls: config.stun }],
      iceTransportPolicy: relay ? 'relay' : 'all',
    });
    peer.onicecandidate = ({ candidate }) => {
      if (candidate?.type === type) found = true;
    };
    peer.onicecandidateerror = (event) => {
      code = event.errorCode;
    };
    peer.createDataChannel('probe');
    await peer.setLocalDescription(await peer.createOffer());
    while (!found && peer.iceGatheringState !== 'complete' && performance.now() - start < 6500)
      await wait(50, signal);
    if (found)
      return {
        id,
        status: 'pass',
        detail: relay ? 'Allocated a relay candidate.' : 'Server-reflexive candidate found.',
        metrics: { candidateMs: Math.round(performance.now() - start) },
      };
    return {
      id,
      status: 'fail',
      detail:
        (relay ? 'No relay candidate.' : 'No server-reflexive candidate.') +
        (code ? ' ICE error ' + code + '.' : ''),
      advice: relay
        ? 'Check temporary credentials, URI, transport and relay availability.'
        : 'Verify the STUN hostname and UDP access. Browser privacy settings or candidate deduplication can hide a result.',
    };
  } catch {
    signal.throwIfAborted();
    return {
      id,
      status: 'fail',
      detail: 'Unable to start candidate gathering.',
      advice: 'Check the server URI and browser WebRTC support.',
    };
  } finally {
    peer?.close();
  }
}

function syntheticMedia(peer: RTCPeerConnection, cleanup: Array<() => void>) {
  const context = new AudioContext();
  cleanup.push(() => void context.close());
  const oscillator = context.createOscillator();
  const destination = context.createMediaStreamDestination();
  oscillator.frequency.value = 440;
  oscillator.connect(destination);
  oscillator.start();
  void context.resume().catch(() => {
    /* Suspended audio is reported by the receiver check. */
  });
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const pen = canvas.getContext('2d');
  if (!pen) throw Error('Canvas unavailable');
  const draw = () => {
    pen.fillStyle = '#063737';
    pen.fillRect(0, 0, 640, 360);
    pen.fillStyle = '#12e6ab';
    pen.fillRect((Math.floor(performance.now() / 3) % 700) - 60, 0, 60, 360);
  };
  draw();
  const interval = setInterval(draw, 40);
  cleanup.push(() => clearInterval(interval));
  const tracks = [
    ...destination.stream.getAudioTracks(),
    ...canvas.captureStream(25).getVideoTracks(),
  ];
  for (const track of tracks) {
    cleanup.push(() => track.stop());
    peer.addTrack(track);
  }
  return context;
}

// Buffer trickled candidates until the corresponding remote SDP has been applied.
function forward(source: RTCPeerConnection, target: RTCPeerConnection, fail: () => void) {
  const queued: RTCIceCandidate[] = [];
  const loopback: RTCIceCandidateInit[] = [];
  let ready = false;
  const add = (c: RTCIceCandidate) => void target.addIceCandidate(c).catch(fail);
  source.onicecandidate = ({ candidate }) => {
    if (!candidate) return;
    // Only retry UDP ports advertised by our own peer, never relay candidates.
    if (candidate.type === 'host' && candidate.protocol === 'udp' && candidate.address) {
      const fields = candidate.candidate.split(' ');
      fields[4] = '127.0.0.1';
      loopback.push({ ...candidate.toJSON(), candidate: fields.join(' ') });
    }
    if (ready) add(candidate);
    else queued.push(candidate);
  };
  return {
    ready() {
      ready = true;
      queued.forEach(add);
    },
    retry() {
      for (const candidate of loopback) void target.addIceCandidate(candidate).catch(fail);
      return loopback.length;
    },
  };
}

async function call(config: Config, signal: AbortSignal, progress: Progress) {
  const cleanup: Array<() => void> = [];
  let connected = false;
  progress('ice');
  try {
    const options: RTCConfiguration = config.relay
      ? { iceServers: [relayServer(config)], iceTransportPolicy: 'relay' }
      : { iceServers: [] };
    const sender = new RTCPeerConnection(options);
    cleanup.push(() => sender.close());
    const receiver = new RTCPeerConnection(options);
    cleanup.push(() => receiver.close());
    let candidateError = false;
    const fail = () => {
      candidateError = true;
    };
    const offerReady = forward(sender, receiver, fail);
    const answerReady = forward(receiver, sender, fail);
    const channel = sender.createDataChannel('doctor');
    let echoed = false;
    receiver.ondatachannel = ({ channel }) => {
      channel.onmessage = () => channel.send('pong');
    };
    channel.onopen = () => channel.send('ping');
    channel.onmessage = ({ data }) => {
      if (data === 'pong') echoed = true;
    };
    let context: AudioContext | undefined;
    try {
      context = syntheticMedia(sender, cleanup);
    } catch {
      /* ICE can still be checked without media APIs. */
    }
    // Pull the remote audio through a silent sink. Some browsers report zero
    // playout samples without an output device, even with decoded audio.
    let analyser: AnalyserNode | undefined;
    receiver.ontrack = ({ track }) => {
      if (track.kind !== 'audio' || !context) return;
      const stream = new MediaStream([track]);
      // Chromium needs the remote track attached to a media element for playout.
      const playback = new Audio();
      playback.muted = true;
      playback.srcObject = stream;
      void playback.play().catch(() => {
        /* The signal check covers blocked playback. */
      });
      cleanup.push(() => {
        playback.pause();
        playback.srcObject = null;
      });
      analyser = context.createAnalyser();
      const sink = context.createMediaStreamDestination();
      context.createMediaStreamSource(stream).connect(analyser).connect(sink);
      cleanup.push(() => sink.stream.getTracks().forEach((t) => t.stop()));
    };
    const start = performance.now();
    const offer = await sender.createOffer();
    await sender.setLocalDescription(offer);
    await receiver.setRemoteDescription(offer);
    offerReady.ready();
    const answer = await receiver.createAnswer();
    await receiver.setLocalDescription(answer);
    await sender.setRemoteDescription(answer);
    answerReady.ready();
    let retried = false;
    while (!echoed) {
      if (
        candidateError ||
        sender.connectionState === 'failed' ||
        performance.now() - start > 12000
      )
        throw Error('ICE timeout');
      if (!config.relay && !retried && performance.now() - start > 1500) {
        retried = offerReady.retry() + answerReady.retry() > 0;
      }
      await wait(40, signal);
    }
    const mediaStart = performance.now();
    const metrics: Record<string, string | number> = {
      connectMs: Math.round(performance.now() - start),
    };
    const stats = await sender.getStats();
    stats.forEach((row) => {
      if (row.type !== 'transport') return;
      const pair = stats.get(row.selectedCandidatePairId);
      if (!pair) return;
      const local = stats.get(pair.localCandidateId);
      if (local?.candidateType) metrics.candidate = local.candidateType;
      if (local?.protocol) metrics.protocol = local.protocol;
      if (typeof pair.currentRoundTripTime === 'number')
        metrics.rttMs = Math.round(pair.currentRoundTripTime * 1000);
    });
    connected = true;
    progress('ice', {
      id: 'ice',
      status: retried ? 'warn' : 'pass',
      detail: retried
        ? 'Echo received after a loopback retry.'
        : (config.relay ? 'Relay' : 'Local') + ' data channel echoed a message.',
      metrics,
      advice: retried
        ? 'Direct ICE was slow or blocked. Check VPN routing and local firewall rules. Compare with relay-only mode.'
        : undefined,
    });
    progress('audio');
    progress('video');
    let signalDetected = false;
    const waveform = new Float32Array(512);
    for (let i = 0; i < config.seconds * 5; i++) {
      await wait(200, signal);
      if (analyser) {
        analyser.getFloatTimeDomainData(waveform);
        if (waveform.some((value) => Math.abs(value) > 0.01)) signalDetected = true;
      }
    }
    const inbound = await receiver.getStats();
    const elapsed = (performance.now() - mediaStart) / 1000;
    for (const id of ['audio', 'video'] as const) {
      let sample: Sample | undefined;
      inbound.forEach((row) => {
        if (row.type === 'inbound-rtp' && row.kind === id) sample = row;
      });
      const result = quality(id, sample, elapsed, id === 'audio' ? signalDetected : undefined);
      if (id === 'audio' && context?.state === 'suspended') {
        progress(id, {
          id,
          status: 'fail',
          detail: 'Browser suspended the audio source.',
          advice: 'Allow autoplay or start another run from the active tab.',
        });
      } else progress(id, result);
    }
  } catch {
    signal.throwIfAborted();
    if (!connected)
      progress('ice', {
        id: 'ice',
        status: 'fail',
        detail: 'No data channel echo.',
        advice: config.relay
          ? 'Verify both allocations and allowed relay ports.'
          : 'Check WebRTC permissions, local firewall and browser support.',
      });
    for (const id of ['audio', 'video'] as const)
      progress(id, {
        id,
        status: connected ? 'fail' : 'skip',
        detail: connected ? 'Could not read receiver statistics.' : 'ICE connection required.',
        advice: connected
          ? 'Retry with an active tab in a current Chromium browser.'
          : 'Resolve the ICE failure first and run the test again.',
      });
  } finally {
    cleanup.reverse().forEach((fn) => fn());
  }
}

export async function session(
  config: Config,
  signal: AbortSignal,
  progress: Progress,
): Promise<Result[]> {
  const results: Result[] = [];
  const emit: Progress = (id, result) => {
    signal.throwIfAborted();
    if (result) results.push(result);
    progress(id, result);
  };
  await Promise.all(
    (['stun', 'turn'] as const).map(async (id) => {
      emit(id);
      emit(id, await discovery(id, config, signal));
    }),
  );
  await call(config, signal, emit);
  return results;
}
