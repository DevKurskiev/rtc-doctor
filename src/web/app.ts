import { drawWave, icon } from './art';
import { setupComparison } from './comparison';
import {
  defaults,
  names,
  validate,
  report,
  formatReport,
  type Id,
  type Config,
  type Result,
} from '../shared/model';
import { webNetwork } from '../features/webNetwork';
import { session } from '../features/session';

const descriptions: Record<Id, string> = {
  dns: 'Look up the target hostname',
  https: 'Verify a secure response',
  stun: 'Discover a public network mapping',
  turn: 'Check relay allocation',
  ice: 'Open a peer-to-peer data channel',
  audio: 'Measure packet loss and jitter',
  video: 'Measure decoded frame rate and packet loss',
};
function get<T extends HTMLElement = HTMLElement>(id: string) {
  const el = document.getElementById(id);
  if (!el) throw Error('Missing element ' + id);
  return el as T;
}
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}
document
  .querySelectorAll<HTMLElement>('[data-icon]')
  .forEach((e) => e.append(icon(e.dataset.icon ?? '')));
drawWave(document.querySelector('svg#wave')!);
let config = { ...defaults };
let latest: ReturnType<typeof report> | undefined;
let controller: AbortController | undefined;
const rows = new Map<Id, ReturnType<typeof createRow>>();
function createRow(id: Id) {
  const row = make('details');
  const line = make('summary');
  const title = make('strong', names[id]);
  const detail = make('span', descriptions[id], 'description');
  const state = make('span', '', 'state');
  const extra = make('div', '', 'extra');
  line.append(icon(id), title, detail, state, icon('chevron'));
  row.append(line, extra);
  get('checks').append(row);
  return { row, state, detail, extra };
}
for (const id of Object.keys(names) as Id[]) rows.set(id, createRow(id));

const labels = {
  pass: 'Passed',
  fail: 'Failed',
  warn: 'Warning',
  skip: 'Skipped',
  idle: 'Pending',
  running: 'Running',
  stopped: 'Stopped',
};
function render(id: Id, result?: Result, fallback: 'idle' | 'running' | 'stopped' = 'running') {
  const { row, state, detail, extra } = rows.get(id)!;
  const status = result?.status ?? fallback;
  row.dataset.status = status;
  state.textContent = labels[status];
  detail.textContent = result?.detail ?? descriptions[id];
  extra.replaceChildren();
  if (result?.metrics)
    for (const [key, val] of Object.entries(result.metrics)) {
      extra.append(make('code', key + ' = ' + val));
    }
  const note = result
    ? (result.advice ??
      (result.status === 'pass' ? 'No issues detected.' : 'Review the preceding checks and retry.'))
    : {
        dns: 'Queries Google Public DNS for A and, if needed, AAAA records.',
        https: 'Sends a HEAD request to the configured host on port 443.',
        stun: 'Looks for a server-reflexive ICE candidate from the configured STUN server.',
        turn: config.turn
          ? 'Requests a relay candidate using your temporary credentials.'
          : 'Add a TURN server in Settings to enable this check.',
        ice: 'Exchanges a ping and pong between two browser peers.',
        audio: 'Sends a synthetic tone. Flags jitter at 30 ms or loss at 2%.',
        video: 'Sends moving test frames at a target of 25 fps. Flags rates below 12 fps.',
      }[id];
  extra.append(make('p', note));
}
const start = get<HTMLButtonElement>('start');
const settings = get<HTMLButtonElement>('settings');
const exportBtn = get<HTMLButtonElement>('export');
const compareBtn = get<HTMLButtonElement>('compare');
const remember = setupComparison(compareBtn);
const summary = get('summary');
function reset() {
  latest = undefined;
  exportBtn.disabled = true;
  get('host').textContent = config.target;
  get('mode').textContent = config.relay ? 'Relay only' : 'Local loopback';
  get('duration').textContent = config.seconds + ' s media test';
  summary.textContent = 'Test connectivity and media quality from this browser.';
  get('action').textContent = 'Run diagnostics';
  for (const [id, { row }] of rows) {
    row.open = false;
    render(id, undefined, 'idle');
  }
}
reset();
start.onclick = async () => {
  if (controller) {
    controller.abort();
    return;
  }
  reset();
  controller = new AbortController();
  const signal = controller.signal;
  settings.disabled = true;
  compareBtn.disabled = true;
  document.body.classList.add('busy');
  get('action').textContent = 'Stop test';
  start.firstElementChild?.replaceChildren(icon('stop'));
  summary.textContent = 'Checking network access and ICE servers…';
  try {
    const network = async (id: 'dns' | 'https') => {
      render(id);
      const result = await webNetwork(id, config.target, signal);
      signal.throwIfAborted();
      render(id, result);
      return result;
    };
    const [dns, https, rtc] = await Promise.all([
      network('dns'),
      network('https'),
      session(config, signal, (id, result) => {
        if (!result && id === 'ice') summary.textContent = 'Connecting two browser peers…';
        if (!result && id === 'audio')
          summary.textContent = 'Measuring media quality. Keep this tab visible.';
        render(id, result);
      }),
    ]);
    latest = report(config, [dns, https, ...rtc], 'browser');
    remember(latest);
    const { passed, warnings, failed, skipped } = latest.summary;
    summary.textContent = [
      passed + ' passed',
      warnings + (warnings === 1 ? ' warning' : ' warnings'),
      failed + ' failed',
      skipped + ' skipped',
    ].join('  ·  ');
    exportBtn.disabled = false;
    const first =
      latest.results.find((r) => r.status === 'fail') ??
      latest.results.find((r) => r.status === 'warn');
    if (first) rows.get(first.id)!.row.open = true;
  } catch {
    summary.textContent = signal.aborted
      ? 'Test stopped. Run again for a complete report.'
      : 'Test interrupted. Try a current Chromium browser.';
    controller.abort();
    for (const [id, { row }] of rows)
      if (['idle', 'running'].includes(row.dataset.status ?? '')) render(id, undefined, 'stopped');
  } finally {
    controller = undefined;
    settings.disabled = false;
    compareBtn.disabled = false;
    document.body.classList.remove('busy');
    get('action').textContent = 'Run again';
    start.firstElementChild?.replaceChildren(icon('play'));
  }
};

const options = get<HTMLDialogElement>('options');
const form = get<HTMLFormElement>('config');
function fill(c: Config) {
  for (const input of form.querySelectorAll('input')) {
    if (input.type === 'checkbox') input.checked = c.relay;
    else input.value = String(c[input.name as keyof Config]);
  }
  get('problem').textContent = '';
}
settings.onclick = () => {
  fill(config);
  options.showModal();
};
get('defaults').onclick = () => fill(defaults);
form.onsubmit = (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const field = (key: string) => String(data.get(key) ?? '').trim();
  const next: Config = {
    target: field('target'),
    stun: field('stun'),
    turn: field('turn'),
    username: field('username'),
    credential: String(data.get('credential') ?? ''),
    relay: data.has('relay'),
    seconds: Number(field('seconds')),
  };
  const issue = validate(next);
  if (issue) {
    get('problem').textContent = issue;
    return;
  }
  if (!next.turn) {
    next.credential = '';
    next.username = '';
  }
  config = next;
  reset();
  options.close();
};
options.onclose = () => form.reset();
get('privacy').onclick = () => get<HTMLDialogElement>('info').showModal();
document
  .querySelectorAll<HTMLButtonElement>('.close')
  .forEach((button) => (button.onclick = () => button.closest('dialog')?.close()));
get('theme').onclick = () => {
  const dark = document.body.classList.toggle('dark');
  get('theme').setAttribute('aria-pressed', String(dark));
};
exportBtn.onclick = () => {
  if (!latest) return;
  get('preview').textContent = formatReport(latest);
  get('copy').textContent = 'Copy text';
  get<HTMLDialogElement>('download').showModal();
};
get('download').addEventListener('close', () => get('preview').replaceChildren());
get('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(get('preview').textContent ?? '');
    get('copy').textContent = 'Copied';
  } catch {
    get('copy').textContent = 'Select text above';
  }
};
get('json').onclick = () => {
  const link = make('a');
  link.download = 'rtc-doctor.json';
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(latest, null, 2)], { type: 'application/json' }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
