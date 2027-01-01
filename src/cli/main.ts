import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import {
  defaults,
  formatReport,
  report,
  validate,
  type Config,
  type Result,
} from '../shared/model';
import { network } from './network';
import { compareFiles } from './compare';
declare global {
  interface Window {
    probe: (config: Config) => Promise<Result[]>;
  }
}

const help = `Usage: rtc-doctor [options]
       rtc-doctor compare A.json B.json [--json]

  --target HOST    DNS and HTTPS hostname (example.com)
  --stun URI       STUN server (stun:stun.l.google.com:19302)
  --turn URI       TURN server (set RTC_TURN_USER and RTC_TURN_PASSWORD)
  --relay          Force both peers to use TURN
  --seconds N      Media sample, 3 to 30 seconds (5)
  --json           Print a machine-readable report
  --help           Show this help
`;

async function probe(config: Config) {
  const browser = await chromium.launch({
    executablePath: process.env.RTC_CHROMIUM_PATH || undefined,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: fileURLToPath(new URL('./probe.js', import.meta.url)) });
    return await page.evaluate((config) => window.probe(config), config);
  } finally {
    await browser.close();
  }
}
async function main() {
  if (process.argv[2] === 'compare') return compareFiles(process.argv.slice(3));
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        target: { type: 'string' },
        stun: { type: 'string' },
        turn: { type: 'string' },
        relay: { type: 'boolean' },
        seconds: { type: 'string' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch {
    throw Error('Invalid arguments. Try --help.');
  }
  if (values.help) {
    process.stdout.write(help);
    return;
  }
  const config: Config = {
    target: values.target ?? defaults.target,
    stun: values.stun ?? defaults.stun,
    turn: values.turn ?? '',
    relay: values.relay ?? false,
    seconds: Number(values.seconds ?? defaults.seconds),
    username: values.turn ? (process.env.RTC_TURN_USER ?? '') : '',
    credential: values.turn ? (process.env.RTC_TURN_PASSWORD ?? '') : '',
  };
  const issue = validate(config);
  if (issue) throw Error(issue);
  const [dns, https, rtc] = await Promise.all([
    network('dns', config.target),
    network('https', config.target),
    probe(config).catch(() => {
      throw Error(
        'Browser probe unavailable. Run npx playwright install chromium or set RTC_CHROMIUM_PATH.',
      );
    }),
  ]);
  const results = [dns, https, ...rtc];
  const data = report(config, results, 'cli');
  process.stdout.write((values.json ? JSON.stringify(data, null, 2) : formatReport(data)) + '\n');
  process.exitCode = data.summary.failed ? 1 : 0;
}
main().catch((error) => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 2;
});
