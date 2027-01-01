import {
  compare,
  describe,
  displayDelta,
  maxBytes,
  parseReport,
  type Snapshot,
} from '../features/compare';
import { names } from '../shared/model';

const labels = { pass: 'Passed', fail: 'Failed', warn: 'Warning', skip: 'Skipped' };
function render(output: HTMLElement, a?: Snapshot, b?: Snapshot) {
  output.replaceChildren();
  if (!a || !b) return;
  const data = compare(a, b);
  const summary = document.createElement('h3');
  summary.setAttribute('role', 'status');
  summary.textContent = describe(data);
  output.append(summary);
  if (data.differences.length) {
    const warning = document.createElement('p');
    warning.className = 'caution';
    warning.textContent =
      'Interpret changes with care. Runs differ in ' +
      data.differences.map((key) => (key === 'seconds' ? 'duration' : key)).join(', ') +
      '.';
    output.append(warning);
  }
  const table = document.createElement('table');
  table.setAttribute('aria-label', 'Diagnostic comparison');
  const head = table.createTHead().insertRow();
  for (const title of ['Check', 'A', 'B', 'B − A']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = title;
    head.append(th);
  }
  for (const check of data.checks) {
    const group = table.createTBody();
    const row = group.insertRow();
    const title = document.createElement('th');
    title.scope = 'row';
    title.textContent = names[check.id];
    row.append(title);
    row.insertCell().textContent = labels[check.before];
    row.insertCell().textContent = labels[check.after];
    const change = row.insertCell();
    change.textContent = check.change === 'Unchanged' ? 'Same' : check.change;
    change.dataset.change = check.change;
    for (const metric of check.metrics) {
      const line = group.insertRow();
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = metric.label + (metric.unit ? ' (' + metric.unit + ')' : '');
      line.append(label);
      line.insertCell().textContent = String(metric.before ?? '—');
      line.insertCell().textContent = String(metric.after ?? '—');
      line.insertCell().textContent = displayDelta(metric);
    }
  }
  const note = document.createElement('p');
  note.textContent =
    'Changes are B minus A. Loss changes use percentage points (pp). A dash means no comparable value.';
  output.append(table, note);
}

function slot(dialog: HTMLDialogElement, side: 'A' | 'B', update: () => void) {
  const input = dialog.querySelector<HTMLInputElement>('#file' + side)!;
  const meta = dialog.querySelector<HTMLElement>('#meta' + side)!;
  let snapshot: Snapshot | undefined;
  function set(value: Snapshot | undefined, label: string) {
    snapshot = value;
    meta.className = '';
    meta.textContent = value
      ? [
          label,
          new Date(value.completedAt).toLocaleString(),
          value.source,
          value.mode,
          value.seconds + '\u00a0s',
        ].join(' · ')
      : 'Choose a report';
    update();
  }
  input.onchange = async () => {
    const file = input.files?.[0];
    set(undefined, '');
    if (!file) return;
    try {
      if (file.size > maxBytes) throw Error('Choose a file up to 256 KiB.');
      const data = parseReport(await file.text());
      if (input.files?.[0] === file) set(data, 'Imported');
    } catch (error) {
      if (input.files?.[0] !== file) return;
      meta.className = 'invalid';
      meta.textContent =
        error instanceof Error && error.name === 'Error' ? error.message : 'Cannot read this file.';
    }
  };
  return {
    get: () => snapshot,
    reset(value?: Snapshot) {
      input.value = '';
      set(value, side === 'A' ? 'Previous run' : 'Latest run');
    },
  };
}

export function setupComparison(button: HTMLButtonElement) {
  const dialog = document.querySelector<HTMLDialogElement>('#comparison')!;
  const recent = dialog.querySelector<HTMLButtonElement>('#recent')!;
  const output = dialog.querySelector<HTMLElement>('#comparisonResults')!;
  let previous: Snapshot | undefined;
  let latest: Snapshot | undefined;
  function update() {
    render(output, a.get(), b.get());
  }
  const a = slot(dialog, 'A', update);
  const b = slot(dialog, 'B', update);
  function restore() {
    a.reset(previous);
    b.reset(latest);
    recent.hidden = !latest;
  }
  recent.onclick = restore;
  button.onclick = () => {
    restore();
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  dialog.onclose = () => {
    a.reset();
    b.reset();
  };
  return (run: Snapshot) => {
    previous = latest;
    latest = run;
  };
}
