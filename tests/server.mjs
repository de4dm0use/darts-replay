import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
export async function serve(port = 0) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!/^\/(?:index\.html|styles\.css|assets\/[\w.-]+)?$/.test(path)) {
      res.writeHead(404).end();
      return;
    }
    const file = path === '/' ? 'index.html' : path.slice(1);
    let size;
    try {
      size = statSync(file).size;
    } catch {
      res.writeHead(404).end();
      return;
    }
    const types = {
      '.mp4': 'video/mp4',
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.woff2': 'font/woff2',
    };
    const headers = { 'Content-Type': types[extname(file)], 'Accept-Ranges': 'bytes' };
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)/);
    const start = range ? +range[1] : 0,
      end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1;
    if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
    res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
    const stream = createReadStream(file, { start, end });
    stream.pipe(res);
    res.on('close', () => stream.destroy());
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return server;
}
