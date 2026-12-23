import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

function loadModule(path, globals = {}, imports = {}) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(new URL('../' + path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(source, { exports, ...globals, require: name => {
    if (name === '@/lib/shopping-math') return loadModule('src/lib/shopping-math.ts');
    if (!(name in imports)) throw new Error('Unexpected import: ' + name);
    return imports[name];
  } });
  return exports;
}

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
}

const prefix = 'lista-inteligente-';
const item = (id, price = 1) => ({ id, name: id, price, quantity: 1, checked: false });
const row = items => ({ items, history: [], price_history: {}, frequency: {}, markets: [],
  current_market: null, budget: 0, lang: 'pt', updated_at: '2026-09-26' });
const flush = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

function syncHarness({ pull, push = async () => ({ error: null }), local = storage(), userId = 'alice' }) {
  const window = new EventTarget();
  const timers = new Map();
  const writes = [];
  const states = [];
  let effect;
  let timerId = 0;
  const filters = [];
  const write = value => {
    const chain = {
      eq: (key, expected) => { filters.push([key, expected]); return chain; },
      select: () => chain,
      maybeSingle: async () => {
        writes.push(JSON.parse(JSON.stringify(value)));
        const result = await push(value);
        return 'data' in result ? result : { ...result, data: { updated_at: '2026-10-03T12:00:00Z' } };
      },
    };
    return chain;
  };
  const hooks = loadModule('src/hooks/use-cloud-sync.ts', {
    localStorage: local, window, Event, CustomEvent,
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id),
  }, {
    react: {
      createContext: value => ({ value }), useContext: context => context.value,
      useState: initial => { const i = states.length; states.push(initial); return [initial, value => { states[i] = value; }]; },
      useEffect: fn => { effect = fn; },
    },
    '@/hooks/use-auth': { useAuth: () => ({ user: userId ? { id: userId } : null, ready: true }) },
    '@/integrations/supabase/client': { supabase: { from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: pull }) }),
      update: write, insert: write,
    }) } },
  });
  hooks.useCloudSyncEngine();
  const cleanup = effect();
  return { local, writes, states, cleanup, filters,
    resolve: choice => window.dispatchEvent(new CustomEvent('resolve-sync-conflict', { detail: choice })),
    changed: () => window.dispatchEvent(new Event('local-data-changed')),
    online: () => window.dispatchEvent(new Event('online')),
    tick: async () => { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(fn => fn()); await flush(); },
  };
}

test('decimal input preserves cents and zero, rejects invalid or negative amounts', () => {
  const { parseDecimalInput: parse } = loadModule('src/lib/number-input.ts');
  for (const [text, expected] of [['39,99', 39.99], ['39.99', 39.99], ['12,34', 12.34], ['12.', 12], ['0', 0], [' 0,50 ', 0.5], ['.5', 0.5]]) {
    assert.equal(parse(text), expected);
  }
  for (const text of ['', '-1', 'Infinity', '12abc', '1,2,3', '1e3', '0.001', '1000000']) assert.equal(parse(text), null);
});

test('monetary fields display decimal commas without losing zero or cents', () => {
  const { formatDecimalInput: format } = loadModule('src/lib/number-input.ts');
  assert.equal(format(39.99), '39,99');
  assert.equal(format(0), '0,00');
  assert.equal(format(0.5), '0,50');
  assert.equal(format(null), '');
  assert.equal(format(undefined), '');
});

test('product names matching JavaScript object properties keep their history and frequency', () => {
  const localStorage = storage();
  const api = loadModule('src/lib/storage.ts', { localStorage, window: new EventTarget(), Event });
  for (const name of ['__proto__', 'constructor']) {
    assert.equal(api.getSuggestedPrice(name), null);
    api.recordItemFrequency(name);
    api.recordItemFrequency(name);
    api.recordPrice(name, 39.99, 1);
    assert.equal(api.loadFrequency()[name], 2);
    assert.equal(api.getItemPriceStats(name).lastPrice, 39.99);
  }
});

test('stored items recover invalid quantities and prices without breaking the list', () => {
  const localStorage = storage();
  const api = loadModule('src/lib/storage.ts', { localStorage, window: new EventTarget(), Event });
  localStorage.setItem(prefix + 'items', JSON.stringify([null, { ...item('rice'), quantity: -2, price: -1 }, { bad: true }]));
  const items = api.loadItems();
  assert.equal(items.length, 1);
  assert.equal(items[0].quantity, 1);
  assert.equal(items[0].price, null);
  localStorage.setItem(prefix + 'budget', 'Infinity');
  assert.equal(api.loadBudget(), 0);
  localStorage.setItem(prefix + 'price-history', JSON.stringify({ rice: [
    { date: '2026-01-01', price: 0, quantity: 1 }, { date: '2026-01-02', price: 0, quantity: 1 },
  ] }));
  assert.equal(api.getPriceInsight('rice', 2), null);
});

test('first login creates cloud data even without subsequent edits', async t => {
  const h = syncHarness({ pull: async () => ({ data: null, error: null }) });
  t.after(h.cleanup);
  await flush();
  assert.equal(h.writes.length, 1);
  assert.equal(h.local.getItem(prefix + 'first-sync-done-alice'), '1');
  assert.equal(typeof h.states[1], 'number');
});

test('finishing a purchase persists the unpurchased items and correct total', () => {
  const localStorage = storage();
  const api = loadModule('src/lib/storage.ts', { localStorage, window: new EventTarget(), Event, crypto: webcrypto });
  const purchased = { ...item('rice', 5), quantity: 2, checked: true };
  api.saveItems([purchased, item('milk')]);
  api.finishShopping([purchased], 'Market');
  assert.equal(api.loadItems().length, 1);
  assert.equal(api.loadItems()[0].id, 'milk');
  assert.equal(api.loadHistory()[0].total, 10);
  assert.equal(api.loadHistory()[0].market, 'Market');
  api.finishShopping([]);
  assert.equal(api.loadHistory().length, 1);
});

test('failed initial read never uploads over unknown cloud data and retries online', async t => {
  let failed = true;
  const h = syncHarness({ pull: async () => failed ? { error: new Error('offline') } : { data: null, error: null } });
  t.after(h.cleanup);
  h.changed();
  await flush();
  await h.tick();
  assert.equal(h.writes.length, 0);
  assert.equal(h.states[2], true);
  failed = false;
  h.online();
  await h.tick();
  assert.equal(h.writes.length, 1);
  assert.equal(h.states[2], false);
});

test('unsent offline deletions survive reload and are not restored from the cloud', async t => {
  const local = storage();
  local.setItem(prefix + 'first-sync-done-alice', '1');
  local.setItem(prefix + 'pending-alice', '1');
  local.setItem(prefix + 'items', '[]');
  const h = syncHarness({ local, pull: async () => ({ data: row([item('deleted')]), error: null }) });
  t.after(h.cleanup);
  await flush();
  assert.deepEqual(h.writes[0].items, []);
  assert.equal(local.getItem(prefix + 'pending-alice'), null);
});

test('edits made during initial download are preserved', async t => {
  const download = deferred();
  const local = storage();
  local.setItem(prefix + 'first-sync-done-alice', '1');
  const h = syncHarness({ local, pull: () => download.promise });
  t.after(h.cleanup);
  local.setItem(prefix + 'items', JSON.stringify([item('new')]));
  h.changed();
  download.resolve({ data: row([item('old')]), error: null });
  await flush();
  assert.equal(h.writes[0].items[0].id, 'new');
});

test('failed upload remains pending and is never reported as synchronized', async t => {
  const h = syncHarness({ pull: async () => ({ data: null, error: null }), push: async () => ({ error: new Error('offline') }) });
  t.after(h.cleanup);
  await flush();
  assert.equal(h.states[0], false);
  assert.equal(h.states[1], null);
  assert.equal(h.states[2], true);
  assert.equal(h.local.getItem(prefix + 'pending-alice'), '1');
  assert.equal(h.local.getItem(prefix + 'first-sync-done-alice'), null);
});

test('cleanup prevents a late download from changing storage or uploading', async () => {
  const download = deferred();
  const h = syncHarness({ pull: () => download.promise });
  h.cleanup();
  download.resolve({ data: row([item('late')]), error: null });
  await flush();
  assert.equal(h.writes.length, 0);
  assert.equal(h.local.getItem(prefix + 'items'), null);
});

test('switching accounts saves the previous local data without uploading it to the new account', async t => {
  const local = storage();
  local.setItem(prefix + 'data-owner', 'bob');
  local.setItem(prefix + 'items', JSON.stringify([item('private-bob')]));
  const h = syncHarness({ local, pull: async () => ({ data: null, error: null }) });
  t.after(h.cleanup);
  await flush();
  assert.deepEqual(h.writes[0].items, []);
  assert.equal(JSON.parse(local.getItem(prefix + 'account-bob')).items[0].id, 'private-bob');
});

test('edits during an upload are sent afterwards without concurrent requests', async t => {
  const upload = deferred();
  let calls = 0;
  const h = syncHarness({ pull: async () => ({ data: null, error: null }),
    push: () => ++calls === 1 ? upload.promise : Promise.resolve({ error: null }) });
  t.after(h.cleanup);
  await flush();
  h.local.setItem(prefix + 'items', JSON.stringify([item('newer')]));
  h.changed();
  await h.tick();
  assert.equal(h.writes.length, 1);
  upload.resolve({ error: null });
  await flush();
  await h.tick();
  assert.equal(h.writes.length, 2);
  assert.equal(h.writes[1].items[0].id, 'newer');
  assert.equal(h.local.getItem(prefix + 'pending-alice'), null);
});

test('logout removes account data from the visible guest list and restores pending work on login', async t => {
  const local = storage();
  local.setItem(prefix + 'data-owner', 'alice');
  local.setItem(prefix + 'items', JSON.stringify([item('private')]));
  local.setItem(prefix + 'pending-alice', '1');
  syncHarness({ local, userId: null, pull: () => { throw new Error('guest must not contact database'); } });
  assert.equal(local.getItem(prefix + 'items'), null);
  assert.equal(JSON.parse(local.getItem(prefix + 'account-alice')).items[0].id, 'private');
  const h = syncHarness({ local, pull: async () => ({ data: null, error: null }) });
  t.after(h.cleanup);
  await flush();
  assert.equal(h.writes[0].items[0].id, 'private');
});

test('totals round fractional amounts consistently and do not treat missing quantities as free items', () => {
  const { subtotal, shoppingTotals } = loadModule('src/lib/shopping-math.ts');
  assert.equal(subtotal(0.125, 5), 0.63);
  assert.equal(subtotal(null, 5), null);
  assert.equal(shoppingTotals([{ quantity: 3, price: 0.1 }, { quantity: null, price: 9 }]).real, 0.3);
  assert.equal(shoppingTotals([{ quantity: null, price: 9 }]).pending, 1);
});

test('concurrent cloud edit blocks upload until user chooses, preserving both versions', async t => {
  const local = storage();
  local.setItem(prefix + 'data-owner', 'alice');
  local.setItem(prefix + 'first-sync-done-alice', '1');
  local.setItem(prefix + 'version-alice', 'older-version');
  local.setItem(prefix + 'pending-alice', '1');
  local.setItem(prefix + 'items', JSON.stringify([item('local')]));
  const h = syncHarness({ local, pull: async () => ({ data: row([item('remote')]), error: null }) });
  t.after(h.cleanup);
  await flush();
  assert.equal(h.states[3], true);
  assert.equal(h.writes.length, 0);
  h.resolve('cloud');
  await flush();
  await h.tick();
  assert.equal(h.states[3], false);
  assert.equal(h.writes.length, 0);
  assert.equal(JSON.parse(local.getItem(prefix + 'items'))[0].id, 'remote');
  const backup = JSON.parse(local.getItem(prefix + 'conflict-backup-alice'));
  assert.equal(backup.local.items[0].id, 'local');
  assert.equal(backup.cloud.items[0].id, 'remote');
});

test('compare-and-swap failure keeps unsent edits and local resolution retries with latest version', async t => {
  const local = storage();
  local.setItem(prefix + 'first-sync-done-alice', '1');
  let remoteVersion = 'old';
  let collision = true;
  const h = syncHarness({ local,
    pull: async () => ({ data: { ...row([]), updated_at: remoteVersion }, error: null }),
    push: async () => collision ? { data: null, error: null } : { data: { updated_at: 'newest' }, error: null },
  });
  t.after(h.cleanup);
  await flush();
  local.setItem(prefix + 'items', JSON.stringify([item('keep-me')]));
  h.changed();
  await h.tick();
  assert.equal(h.states[3], true);
  assert.equal(local.getItem(prefix + 'pending-alice'), '1');
  assert.ok(h.filters.some(([key, value]) => key === 'updated_at' && value === 'old'));
  remoteVersion = 'newer';
  collision = false;
  h.resolve('local');
  await flush();
  await h.tick();
  assert.ok(h.filters.some(([key, value]) => key === 'updated_at' && value === 'newer'));
  assert.equal(h.writes.at(-1).items[0].id, 'keep-me');
  assert.equal(local.getItem(prefix + 'pending-alice'), null);
  assert.equal(local.getItem(prefix + 'version-alice'), 'newest');
});
