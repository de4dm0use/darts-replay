import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

await mkdir('assets', { recursive: true });
for (const style of ['normal', 'italic']) {
  await copyFile(
    'node_modules/@fontsource-variable/inter/files/inter-latin-wght-' + style + '.woff2',
    'assets/inter-' + style + '.woff2',
  );
}
const notices = [];
for (const module of ['lucide', '@fontsource-variable/inter', 'mediabunny']) {
  const path = 'node_modules/' + module + '/';
  const { version } = JSON.parse(await readFile(path + 'package.json'));
  const source =
    module === 'mediabunny'
      ? '\nSource: https://www.npmjs.com/package/mediabunny/v/' + version + ' (unmodified, bundled)'
      : '';
  notices.push(
    module + ' ' + version + source + '\n\n' + (await readFile(path + 'LICENSE', 'utf8')),
  );
}
await writeFile('assets/licenses.txt', notices.join('\n\n'));
await build({
  entryPoints: ['src/app.js', 'src/indexer.js'],
  outdir: 'assets',
  bundle: true,
  format: 'esm',
  minify: true,
  target: ['es2022', 'safari16'],
  logLevel: 'info',
  legalComments: 'none',
  banner: { js: '/*! Third-party licenses and sources: ./licenses.txt */' },
});
