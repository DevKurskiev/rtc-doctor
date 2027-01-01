import { readFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { compare, formatComparison, maxBytes, parseReport } from '../features/compare';

async function read(path: string, side: string) {
  const info = await stat(path).catch(() => null);
  if (!info?.isFile() || info.size > maxBytes)
    throw Error('Select a readable JSON file up to 256 KiB for report ' + side + '.');
  const text = await readFile(path, 'utf8').catch(() => {
    throw Error('Cannot read report ' + side + '.');
  });
  try {
    return parseReport(text);
  } catch (error) {
    throw Error(
      'Report ' + side + ' — ' + (error instanceof Error ? error.message : 'invalid report'),
      { cause: error },
    );
  }
}
export async function compareFiles(args: string[]) {
  const usage = 'Usage: rtc-doctor compare A.json B.json [--json]';
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { json: { type: 'boolean' } } });
  } catch {
    throw Error(usage);
  }
  const [a, b] = parsed.positionals;
  if (parsed.positionals.length !== 2) throw Error(usage);
  const result = compare(await read(a, 'A'), await read(b, 'B'));
  process.stdout.write(
    (parsed.values.json ? JSON.stringify(result, null, 2) : formatComparison(result)) + '\n',
  );
}
