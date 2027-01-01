import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const assets = new Map([
  ['/', 'text/html'],
  ['/index.html', 'text/html'],
  ['/app.js', 'text/javascript'],
  ['/style.css', 'text/css'],
  ['/mark.svg', 'image/svg+xml'],
]);
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (!assets.has(path)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(
      new URL('../dist/web' + (path === '/' ? '/index.html' : path), import.meta.url),
    );
    res
      .writeHead(200, {
        'content-type': assets.get(path) + '; charset=utf-8',
        'cache-control': 'no-store',
      })
      .end(data);
  } catch {
    res.writeHead(500).end();
  }
});
export function listen(port = 0) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () =>
      resolve({ url: 'http://127.0.0.1:' + server.address().port, close: () => server.close() }),
    );
  });
}
if (import.meta.main || process.argv[1]?.endsWith('/serve.mjs')) {
  const { url } = await listen(4173);
  console.log('RTC Doctor  ' + url);
}
