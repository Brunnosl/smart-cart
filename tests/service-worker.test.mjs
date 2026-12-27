import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

function worker(sourceCode, caches, fetch) {
  const listeners = {};
  const state = { skipped: false };
  const self = {
    location: { origin: 'https://cart.test' },
    navigator: { onLine: false },
    clients: { async claim() {} },
    async skipWaiting() { state.skipped = true; },
    addEventListener(type, callback) { listeners[type] = callback; },
  };
  vm.runInNewContext(sourceCode, { self, caches, fetch, URL, Response });
  return { ...listeners, state };
}

function cacheStorage({ failPrecache = false } = {}) {
  const stores = new Map();
  return {
    stores,
    async open(name) {
      if (!stores.has(name)) {
        const entries = new Map();
        stores.set(name, {
          async addAll() {
            if (failPrecache) throw new Error('precache unavailable');
          },
          async match(request) { return entries.get(typeof request === 'string' ? request : request.url)?.clone(); },
          async put(request, response) { entries.set(typeof request === 'string' ? request : request.url, response.clone()); },
        });
      }
      return stores.get(name);
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
}

test('a failed precache does not activate the new worker or delete the old cache', async () => {
  const caches = cacheStorage({ failPrecache: true });
  await caches.open('lista-inteligente-v4');
  const listeners = worker(source, caches, () => Promise.reject(new Error('offline')));
  const installation = { pending: [], waitUntil(promise) { this.pending.push(promise); } };
  listeners.install(installation);
  await assert.rejects(Promise.all(installation.pending), /precache unavailable/);
  assert.equal(listeners.state.skipped, false);
  assert.equal(caches.stores.has('lista-inteligente-v4'), true);
});

function requestEvent(url, mode = 'navigate') {
  let response;
  const pending = [];
  return {
    request: { url, mode, method: 'GET' },
    waitUntil(promise) { pending.push(promise); },
    respondWith(promise) { response = promise; },
    get response() { return response; },
    pending,
  };
}

test('service worker only falls back to the current generic offline page', async () => {
  const caches = cacheStorage();
  await (await caches.open('lista-inteligente-v5')).put('https://cart.test/historico', new Response('old private page'));
  const current = await caches.open('lista-inteligente-v6');
  await current.put('/offline.html', new Response('generic offline page'));
  const listeners = worker(source, caches, () => Promise.reject(new Error('offline')));
  const event = requestEvent('https://cart.test/historico');
  listeners.fetch(event);
  assert.equal(await (await event.response).text(), 'generic offline page');
  await Promise.all(event.pending);
});

test('a write to an already-open old cache does not restore its deleted cache entry', async () => {
  const caches = cacheStorage();
  let release;
  const network = new Promise(resolve => { release = resolve; });
  const oldWorker = worker(source.replace('lista-inteligente-v6', 'lista-inteligente-v5'), caches, () => network);
  const currentWorker = worker(source, caches, () => Promise.reject(new Error('offline')));
  const event = requestEvent('https://cart.test/assets/app.js', 'cors');
  oldWorker.fetch(event);
  assert.equal(event.pending.length, 1);
  await Promise.resolve();
  await caches.open('lista-inteligente-v6');
  const activation = { pending: [], waitUntil(promise) { this.pending.push(promise); } };
  currentWorker.activate(activation);
  await Promise.all(activation.pending);
  release(new Response('asset'));
  assert.equal(await (await event.response).text(), 'asset');
  await Promise.all(event.pending);
  assert.equal(caches.stores.has('lista-inteligente-v5'), false);
  assert.equal(caches.stores.has('lista-inteligente-v6'), true);
});

test('a delayed old cache creation cannot provide fallback to the new worker', async () => {
  const caches = cacheStorage();
  let releaseOpen;
  const delayedCaches = {
    ...caches,
    open(name) {
      if (name !== 'lista-inteligente-v5') return caches.open(name);
      return new Promise(resolve => { releaseOpen = () => resolve(caches.open(name)); });
    },
  };
  const oldWorker = worker(source.replace('lista-inteligente-v6', 'lista-inteligente-v5'), delayedCaches, () => Promise.resolve(new Response('old asset')));
  const currentWorker = worker(source, caches, () => Promise.reject(new Error('offline')));
  const event = requestEvent('https://cart.test/assets/app.js', 'cors');
  oldWorker.fetch(event);
  const current = await caches.open('lista-inteligente-v6');
  await current.put('/offline.html', new Response('generic offline page'));
  const activation = { pending: [], waitUntil(promise) { this.pending.push(promise); } };
  currentWorker.activate(activation);
  await Promise.all(activation.pending);
  releaseOpen();
  await Promise.all(event.pending);
  assert.equal(caches.stores.has('lista-inteligente-v5'), true);
  const offline = requestEvent('https://cart.test/historico');
  currentWorker.fetch(offline);
  assert.equal(await (await offline.response).text(), 'generic offline page');
  await Promise.all(offline.pending);
});

test('assets fall back to the network when CacheStorage is unavailable', async () => {
  for (const failedOperation of ['open', 'match']) {
    const caches = cacheStorage();
    const failingCaches = {
      ...caches,
      async open(name) {
        if (failedOperation === 'open') throw new Error('cache open failed');
        const cache = await caches.open(name);
        return { ...cache, async match() { throw new Error('cache match failed'); } };
      },
    };
    const listeners = worker(source, failingCaches, () => Promise.resolve(new Response('network asset')));
    const event = requestEvent('https://cart.test/assets/app.js', 'cors');
    listeners.fetch(event);
    assert.equal(await (await event.response).text(), 'network asset');
    await Promise.all(event.pending);
  }
});

test('assets remain available from the current cache when offline', async () => {
  const caches = cacheStorage();
  await (await caches.open('lista-inteligente-v6')).put('https://cart.test/assets/app.js', new Response('cached asset'));
  const listeners = worker(source, caches, () => Promise.reject(new Error('offline')));
  const event = requestEvent('https://cart.test/assets/app.js', 'cors');
  listeners.fetch(event);
  assert.equal(await (await event.response).text(), 'cached asset');
  await Promise.all(event.pending);
});

test('activation removes v5 but leaves unrelated caches untouched', async () => {
  const caches = cacheStorage();
  await caches.open('lista-inteligente-v5');
  await caches.open('lista-inteligente-v6');
  await caches.open('unrelated');
  const listeners = worker(source, caches, () => Promise.reject(new Error('offline')));
  const event = { pending: [], waitUntil(promise) { this.pending.push(promise); } };
  listeners.activate(event);
  await Promise.all(event.pending);
  assert.deepEqual([...caches.stores.keys()].sort(), ['lista-inteligente-v6', 'unrelated']);
});

test('online navigation responses, callbacks and private URLs are never stored', async () => {
  const caches = cacheStorage();
  const listeners = worker(source, caches, () => Promise.resolve(new Response('private response')));
  for (const path of ['/', '/historico', '/login', '/auth/confirm?token_hash=secret',
    '/auth/reset?code=secret', '/join/secret', '/receitas/admin', '/?code=secret']) {
    const event = requestEvent('https://cart.test' + path);
    listeners.fetch(event);
    assert.equal(await (await event.response).text(), 'private response');
    await Promise.all(event.pending);
  }
  const current = await caches.open('lista-inteligente-v6');
  for (const path of ['/', '/historico', '/login', '/auth/confirm?token_hash=secret',
    '/auth/reset?code=secret', '/join/secret', '/receitas/admin', '/?code=secret']) {
    assert.equal(await current.match('https://cart.test' + path), undefined);
  }
});

test('offline private navigation uses only the generic fallback, never v5 content', async () => {
  const caches = cacheStorage();
  const old = await caches.open('lista-inteligente-v5');
  const current = await caches.open('lista-inteligente-v6');
  await current.put('/offline.html', new Response('generic offline'));
  for (const path of ['/login', '/auth/confirm?token_hash=secret', '/auth/reset?code=secret', '/join/secret', '/receitas/admin']) {
    await old.put('https://cart.test' + path, new Response('old private response'));
    const event = requestEvent('https://cart.test' + path);
    worker(source, caches, () => Promise.reject(new Error('offline'))).fetch(event);
    assert.equal(await (await event.response).text(), 'generic offline');
  }
});

test('HTML returned for a static asset is not cached', async () => {
  for (const contentType of ['text/html', 'Text/HTML; charset=utf-8']) {
    const caches = cacheStorage();
    const listeners = worker(source, caches, () => Promise.resolve(new Response('<html>private</html>', {
      headers: { 'content-type': contentType },
    })));
    const event = requestEvent('https://cart.test/assets/app.js', 'cors');
    listeners.fetch(event);
    await event.response;
    await Promise.all(event.pending);
    assert.equal(await (await caches.open('lista-inteligente-v6')).match(event.request), undefined);
  }
});
