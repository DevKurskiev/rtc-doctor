import { build } from 'esbuild';
import { chmod, copyFile, mkdir } from 'node:fs/promises';
await mkdir('dist/web', { recursive: true });
for (const file of ['index.html', 'style.css', 'mark.svg']) {
  await copyFile('src/web/' + file, 'dist/web/' + file);
}
await Promise.all([
  build({ entryPoints: ['src/web/app.ts'], outfile: 'dist/web/app.js', bundle: true }),
  build({ entryPoints: ['src/cli/probe.ts'], outfile: 'dist/probe.js', bundle: true }),
  build({
    entryPoints: ['src/cli/main.ts'],
    outfile: 'dist/cli.js',
    bundle: true,
    format: 'esm',
    platform: 'node',
    packages: 'external',
    banner: { js: '#!/usr/bin/env node' },
  }),
]);
await chmod('dist/cli.js', 0o755);
