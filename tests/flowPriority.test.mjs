import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('scrolling and filtering promote pending rows once while retaining FIFO fallback', async t => {
  let notify;
  const observed = new Set();
  globalThis.IntersectionObserver = class {
    constructor(callback) { notify = callback; }
    observe(el) { observed.add(el); }
    unobserve(el) { observed.delete(el); }
  };
  t.after(() => { delete globalThis.IntersectionObserver; });
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  t.after(() => server.close());
  const { createFlowPicker, vFlowPriority } = await server.ssrLoadModule('/src/utils/flowPriority.ts');
  const requests = new Map(Array.from({ length: 1000 }, (_, i) => [String(i), i]));
  const next = createFlowPicker(requests);
  const row = {};
  const other = {};
  vFlowPriority.mounted(row, { value: '999' });
  vFlowPriority.mounted(other, { value: '120' });
  assert.equal(next(), 0);
  notify([{ target: row, isIntersecting: true }]);
  assert.equal(next(), 999);
  assert.equal(next(), 1);
  vFlowPriority.updated(row, { value: '450' });
  assert.equal(next(), 450);
  notify([{ target: other, isIntersecting: true }, { target: row, isIntersecting: false }]);
  assert.equal(next(), 120);
  vFlowPriority.updated(other, { value: '750' });
  vFlowPriority.beforeUnmount(other);
  notify([{ target: other, isIntersecting: true }]);
  assert.equal(next(), 2);
  vFlowPriority.beforeUnmount(row);
  assert.equal(observed.size, 0);
  const rest = [];
  while (requests.size) rest.push(next());
  assert.deepEqual(rest, Array.from({ length: 997 }, (_, i) => i + 3).filter(i => ![120, 450, 999].includes(i)));
});
