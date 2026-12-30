import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createPinia, setActivePinia } from 'pinia';
import { createServer } from 'vite';

const storage = new Map();
const cacheKey = 'subFlowCache:v2';
let writes = 0;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    get length() { return storage.size; },
    getItem: key => storage.get(key) ?? null,
    setItem(key, value) {
      storage.set(key, value);
      if (key === cacheKey) writes++;
    },
    removeItem: key => storage.delete(key),
  },
});
globalThis.window = Object.assign(new EventTarget(), { location: { pathname: '/subs' } });

// Exercise the real request queue and Pinia actions with an in-memory backend.
const server = await createServer({
  configFile: false,
  ssr: { noExternal: ['@nutui/nutui'] },
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, ws: false },
  plugins: [{
    name: 'flow-test',
    enforce: 'pre',
    resolveId(id) {
      if (id === '@nutui/nutui') return '\0test-nutui';
    },
    load(id) {
      if (id === '\0test-nutui') return 'export const Toast = () => {}';
      if (id.endsWith('/src/store/appNotify.ts')) return 'export const useAppNotifyStore = () => ({ showNotify() {} })';
      if (id.endsWith('/src/hooks/useHostAPI.ts')) return 'export const getHostAPIUrl = () => "https://example.invalid"';
    },
  }],
});
after(() => server.close());
const { getFlowsUrlList } = await server.ssrLoadModule('/src/utils/getFlowsUrlList.ts');
const { useSubsStore } = await server.ssrLoadModule('/src/store/subs.ts');
const { useGlobalStore } = await server.ssrLoadModule('/src/store/global.ts');
const { useSettingsStore } = await server.ssrLoadModule('/src/store/settings.ts');
const { initStores } = await server.ssrLoadModule('/src/utils/initApp.ts');
const { default: api } = await server.ssrLoadModule('/src/api/index.ts');
const { installFlowCache } = await server.ssrLoadModule('/src/utils/flowCache.ts');

const { loadInitialLocaleMessages } = await server.ssrLoadModule('/src/locales/index.ts');
await loadInitialLocaleMessages();
setActivePinia(createPinia());
const store = useSubsStore();
installFlowCache(store, useGlobalStore().ishostApi);
const sub = name => ({ name, source: 'remote', url: 'https://example.invalid/' + name });
const success = data => ({ data: { status: 'success', data } });
const usage = download => ({ usage: { upload: 1, download }, total: 100 });
const pageHide = () => window.dispatchEvent(new Event('pagehide'));

beforeEach(t => {
  t.mock.method(console, 'log', () => {});
  storage.clear();
  storage.set('backendConfigured', 'true');
  writes = 0;
  store.$reset();
});
afterEach(() => {
  store.cancelFetchFlows();
  pageHide();
});

test('flow keys preserve order, URL deduplication, local fallback and first-line flags', () => {
  const remote = { ...sub('A'), url: '\n https://example.invalid/#hideExpire&showRemaining\nignored#noFlow' };
  const local = { ...sub('C'), source: 'local', subUserinfo: 'info' };
  const mixed = { ...local, name: 'D', url: 'mixed#%7B%22noFlow%22%3Atrue%7D', mergeSources: 'remoteFirst' };
  assert.deepEqual(getFlowsUrlList([
    remote, { ...remote, name: 'B' }, local, mixed, { ...sub('E'), noFlow: true },
  ]), [
    [remote.url, 'A', undefined, true, true],
    ['C', 'C', undefined, undefined, undefined],
    [mixed.url, 'D', true, undefined, undefined],
  ]);
});

test('name index preserves first match and follows edits and reordering', () => {
  store.subs = [sub('A'), sub('A')];
  const [first, second] = store.subs;
  assert.equal(store.getOneSub('A'), first);
  store.subs.reverse();
  assert.equal(store.getOneSub('A'), second);
  second.name = 'B';
  assert.equal(store.getOneSub('A'), first);
  assert.equal(store.getOneSub('B'), second);
});

test('cache batches writes, keeps only usage figures and refreshes non-expired entries', async () => {
  const calls = [];
  api.defaults.adapter = async ({ url }) => {
    calls.push(url);
    return success({ ...usage(20), appUrl: 'private', planName: 'private', expires: 1000 });
  };
  store.subs = Array.from({ length: 100 }, (_, i) => sub(String(i)));
  await store.fetchFlows();
  assert.equal(writes, 0);
  pageHide();
  assert.equal(writes, 1);
  assert.doesNotMatch(storage.get(cacheKey), /private|example\.invalid/);
  const cache = JSON.parse(storage.get(cacheKey));
  assert.equal(Object.keys(cache).length, 100);
  // An old subscription name could match a new prefixed key exactly.
  storage.set('subFlowCache:v1', storage.get(cacheKey));
  storage.delete(cacheKey);
  store.flows = {};
  store.subs = [sub('0')];
  assert.equal(store.flows[sub('0').url], undefined);

  cache[Object.keys(cache).find(key => key.endsWith(':1'))].at -= 8 * 86400000;
  storage.set(cacheKey, JSON.stringify(cache));

  store.flows = {};
  store.subs = [sub('0'), sub('1')];
  assert.equal(store.flows[sub('0').url].cached, true);
  assert.equal(store.flows[sub('0').url].data.expires, 1000);
  assert.equal(store.flows[sub('1').url], undefined);
  calls.length = 0;
  await store.fetchFlows(undefined, { missingOnly: true });
  await store.fetchFlows(undefined, { missingOnly: true });
  assert.deepEqual(calls, ['/api/sub/flow/0', '/api/sub/flow/1']);
});

test('clearing frontend data before pagehide also discards pending writes', async () => {
  api.defaults.adapter = async () => success(usage(10));
  await store.fetchFlows([sub('A')]);
  storage.clear();
  pageHide();
  assert.equal(storage.size, 0);
});

test('one slot prioritizes a targeted refresh and skips its stale pending copy', async () => {
  storage.set('concurrency', '1');
  const calls = [];
  const gate = Promise.withResolvers();
  api.defaults.adapter = async ({ url }) => {
    calls.push(url);
    if (calls.length === 1) await gate.promise;
    return success(usage(calls.length));
  };
  store.subs = ['A', 'B', 'C'].map(sub);
  const all = store.fetchFlows();
  await setImmediate();
  const targeted = store.fetchFlows([sub('C')]);
  await setImmediate();
  assert.deepEqual(calls, ['/api/sub/flow/A']);
  gate.resolve();
  await Promise.all([all, targeted]);
  assert.deepEqual(calls, ['/api/sub/flow/A', '/api/sub/flow/C', '/api/sub/flow/B']);
});

test('cancelling a batch stops queued work and ignores late responses', async () => {
  const gate = Promise.withResolvers();
  const calls = [];
  api.defaults.adapter = async ({ signal }) => {
    calls.push(signal);
    await gate.promise;
    return success(usage(1));
  };
  store.subs = Array.from({ length: 1000 }, (_, i) => sub(String(i)));
  const batch = store.fetchFlows();
  await setImmediate();
  store.cancelFetchFlows();
  gate.resolve();
  await batch;
  assert.equal(calls.length, 3);
  assert.ok(calls.every(signal => signal.aborted));
  assert.deepEqual(store.flows, {});
});

test('traffic starts before slow file lists finish and does not block settings or loading state', async () => {
  const calls = [];
  const files = Promise.withResolvers();
  const flows = Promise.withResolvers();
  api.defaults.adapter = async ({ url }) => {
    calls.push(url);
    if (url === '/api/utils/env') return success({ backend: 'test' });
    if (url === '/api/settings') return success({ appearanceSetting: { isSimpleMode: true } });
    if (url === '/api/subs') return success(['A', 'B', 'C', 'D'].map(sub));
    if (url === '/api/wholeFiles') await files.promise;
    if (url.startsWith('/api/sub/flow/')) {
      await flows.promise;
      return success(usage(1));
    }
    return success([]);
  };
  const init = initStores(false, true, false);
  await setImmediate();
  try {
    assert.ok(calls.includes('/api/settings') && calls.includes('/api/artifacts'));
    assert.ok(calls.includes('/api/sub/flow/A'));
    assert.equal(useGlobalStore().isLoading, true);
    files.resolve();
    await setImmediate();
    assert.equal(useGlobalStore().isLoading, false);
    assert.equal(useGlobalStore().fetchResult, true);
  } finally {
    files.resolve();
    flows.resolve();
    await init;
  }
});

test('superseding initialization aborts both unfinished lists and early traffic requests', async () => {
  let generation = 'old';
  const stale = [];
  const gate = Promise.withResolvers();
  api.defaults.adapter = async ({ url, signal }) => {
    const name = generation;
    if (url === '/api/utils/env') return success({ backend: 'test' });
    if (url === '/api/settings') return success({ appearanceSetting: { isSimpleMode: true } });
    if (url === '/api/subs') return success([sub(name)]);
    if (name === 'old' && (url === '/api/wholeFiles' || url === '/api/sub/flow/old')) {
      stale.push(signal);
      await gate.promise;
    }
    if (url === '/api/wholeFiles') return success([{ name }]);
    if (url.startsWith('/api/sub/flow/')) return success(usage(20));
    return success([]);
  };

  const old = initStores(false, true, false);
  await setImmediate();
  generation = 'new';
  const current = initStores(false, true, false);
  gate.resolve();
  await Promise.all([old, current]);
  assert.equal(stale.length, 2);
  assert.ok(stale.every(signal => signal.aborted));
  assert.equal(store.files[0].name, 'new');
  assert.deepEqual(Object.keys(store.flows), [sub('new').url]);
});

test('failed subscriptions leave other list results available without querying stale traffic', async () => {
  const calls = [];
  store.subs = [sub('old')];
  api.defaults.adapter = async ({ url }) => {
    calls.push(url);
    if (url === '/api/utils/env') return success({ backend: 'test' });
    if (url === '/api/settings') return success({ appearanceSetting: { isSimpleMode: true } });
    if (url === '/api/subs') return { data: { status: 'failed' } };
    if (url === '/api/collections') return success([{ name: 'collection' }]);
    return success([]);
  };
  await initStores(false, true, false);
  assert.equal(store.collections[0].name, 'collection');
  assert.equal(calls.some(url => url.startsWith('/api/sub/flow/')), false);
  assert.equal(await store.fetchSubsData(), false);
  api.defaults.adapter = async () => success([]);
  assert.equal(await store.fetchSubsData(), true);
});

test('switching backends isolates matching names and URLs, including pending cache writes', async () => {
  const global = useGlobalStore();
  const original = global.ishostApi;
  const other = 'https://example.invalid/another-path';
  const calls = [];
  const sameUrl = sub('shared');
  const sameName = sub('different-url');
  api.defaults.adapter = async ({ baseURL, url }) => {
    if (url === '/api/utils/env') return success({ backend: 'test' });
    if (url === '/api/settings') {
      if (baseURL === other) return { data: { status: 'failed' } };
      return success({ githubUser: 'first-profile', appearanceSetting: { isSimpleMode: true } });
    }
    if (url === '/api/subs') return success([sameUrl, {
      ...sameName, url: baseURL === other ? 'https://example.invalid/new' : sameName.url,
    }]);
    if (url.startsWith('/api/sub/flow/')) {
      calls.push(baseURL);
      return success(usage(baseURL === other ? 60 : 10));
    }
    return success([]);
  };
  try {
    await initStores(false, true, false);
    assert.equal(useSettingsStore().githubUser, 'first-profile');
    assert.equal(store.flows[sameUrl.url].data.usage.download, 10);
    window.location.pathname = '/settings/api';
    await global.setHostAPI(other);
    assert.equal(useSettingsStore().githubUser, '');
    assert.equal(store.flows[sameUrl.url], undefined);
    assert.equal(store.flows[store.subs[1].url], undefined);
    window.location.pathname = '/subs';
    await store.fetchFlows(undefined, { missingOnly: true });
    assert.deepEqual(calls, [original, original, other, other]);
    assert.equal(store.flows[sameUrl.url].data.usage.download, 60);
    pageHide();
    assert.doesNotMatch(storage.get(cacheKey), /example|another-path/);
    window.location.pathname = '/settings/api';
    await global.setHostAPI(original);
    assert.equal(store.flows[sameUrl.url].data.usage.download, 10);
    assert.equal(store.flows[sameUrl.url].cached, true);
  } finally {
    window.location.pathname = '/subs';
    await global.setHostAPI(original, { skipInit: true });
  }
});

test('a timed-out flow finishes loading, retains good values and can be retried', async () => {
  const [missing, known] = ['missing', 'known'].map(sub);
  store.subs = [missing, known];
  store.flows[known.url] = success(usage(15)).data;
  api.defaults.adapter = async config => {
    throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED', config });
  };
  await store.fetchFlows();
  // App.vue uses key presence to tell whether the list has finished loading.
  assert.ok(missing.url in store.flows);
  assert.equal(store.flows[known.url].data.usage.download, 15);

  api.defaults.adapter = async () => ({ status: 502, data: '<html>Bad gateway</html>' });
  await store.fetchFlows();
  assert.equal(store.flows[known.url].data.usage.download, 15);
  const retries = [];
  api.defaults.adapter = async ({ url }) => {
    retries.push(url);
    return success(usage(50));
  };
  await store.fetchFlows(undefined, { missingOnly: true });
  assert.deepEqual(retries, ['/api/sub/flow/missing']);
  assert.equal(store.flows[missing.url].data.usage.download, 50);
});

const { getFrontendRequestConcurrency, setRequestBackend } =
  await server.ssrLoadModule('/src/utils/requestConcurrency.ts');

test('automatic concurrency respects proxy apps, data saving and explicit limits', t => {
  const connection = { effectiveType: '4g', saveData: false };
  Object.defineProperty(navigator, 'connection', { value: connection, configurable: true });
  t.after(() => {
    delete navigator.connection;
    setRequestBackend();
  });
  setRequestBackend('Surge');
  assert.equal(getFrontendRequestConcurrency(), 3);
  setRequestBackend('Node');
  assert.equal(getFrontendRequestConcurrency(), 6);
  connection.saveData = true;
  assert.equal(getFrontendRequestConcurrency(), 3);
  connection.saveData = false;
  connection.effectiveType = '2g';
  assert.equal(getFrontendRequestConcurrency(), 3);
  storage.set('concurrency', '2');
  assert.equal(getFrontendRequestConcurrency(), 2);
  connection.effectiveType = '4g';
  assert.equal(getFrontendRequestConcurrency(), 2);
});

test('Node batches reduce parallelism on overload without skipping queued subscriptions', async t => {
  setRequestBackend('Node');
  t.after(() => setRequestBackend());
  const gate = Promise.withResolvers();
  const calls = new Set();
  let active = 0;
  let peak = 0;
  let laterPeak = 0;
  api.defaults.adapter = async ({ url }) => {
    calls.add(url);
    peak = Math.max(peak, ++active);
    const firstWave = calls.size <= 6;
    if (firstWave) await gate.promise;
    else {
      laterPeak = Math.max(laterPeak, active);
      await setImmediate();
    }
    active--;
    return firstWave ? { status: 429, data: {} } : success(usage(42));
  };
  store.subs = Array.from({ length: 100 }, (_, i) => sub(String(i)));
  const batch = store.fetchFlows();
  await setImmediate();
  gate.resolve();
  await batch;
  assert.equal(peak, 6);
  assert.equal(laterPeak, 3);
  assert.equal(calls.size, 100);
  assert.equal(Object.keys(store.flows).length, 100);
});

test('manual refresh waits for backend cache invalidation while lists load in parallel', async () => {
  const gate = Promise.withResolvers();
  const calls = [];
  api.defaults.adapter = async ({ url }) => {
    calls.push(url);
    if (url === '/api/utils/env') return success({ backend: 'test' });
    if (url === '/api/settings') return success({ appearanceSetting: { isSimpleMode: true } });
    if (url === '/api/subs') return success([sub('A')]);
    if (url === '/api/utils/refresh') await gate.promise;
    if (url === '/api/sub/flow/A') return success(usage(40));
    return success([]);
  };
  const refresh = initStores(false, true, true);
  await setImmediate();
  try {
    assert.equal(store.subs[0].name, 'A');
    assert.ok(calls.includes('/api/utils/refresh'));
    assert.ok(calls.includes('/api/artifacts'));
    assert.equal(calls.includes('/api/sub/flow/A'), false);
  } finally {
    gate.resolve();
    await refresh;
  }
  assert.equal(store.flows[sub('A').url].data.usage.download, 40);
});

test('successive cache flushes reuse validated entries and merge changes from another tab', async t => {
  const originalParse = JSON.parse;
  let parses = 0;
  t.mock.method(JSON, 'parse', (raw, ...args) => {
    if (raw === storage.get(cacheKey)) parses++;
    return originalParse(raw, ...args);
  });
  api.defaults.adapter = async () => success(usage(100));
  for (const name of ['A', 'B', 'C']) {
    await store.fetchFlows([sub(name)]);
    pageHide();
  }
  assert.equal(parses, 0);
  const cache = originalParse(storage.get(cacheKey));
  const name = Object.keys(cache).find(k => k.endsWith(':A'));
  cache[name].at = Date.now() + 10;
  cache[name].data.data.usage.download = 200;
  storage.set(cacheKey, JSON.stringify(cache));
  await store.fetchFlows([sub('A')]);
  pageHide();
  assert.equal(parses, 1);
  assert.equal(originalParse(storage.get(cacheKey))[name].data.data.usage.download, 200);
  const before = writes;
  await store.fetchFlows([{ ...sub('hidden'), url: 'https://example.invalid/hidden#noFlow' }]);
  pageHide();
  assert.equal(writes, before);
});
