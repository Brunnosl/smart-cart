import { access, readFile, unlink } from 'node:fs/promises';

const root = new URL('../dist-mobile/client/', import.meta.url);
await access(new URL('index.html', root));
const html = await readFile(new URL('index.html', root), 'utf8');
if (!html.includes('<script') || !html.includes('/assets/')) {
  throw new Error('O pacote mobile não contém a entrada JavaScript esperada.');
}
// The native app ships its own offline assets and does not need a service worker
// or the browser-only preview studio.
for (const file of ['sw.js', 'mobile-preview.html']) {
  await unlink(new URL(file, root)).catch(error => { if (error.code !== 'ENOENT') throw error; });
}
console.log('Pacote mobile pronto em dist-mobile/client.');
