import assert from 'node:assert/strict';
import { test } from 'node:test';
import vue from '@vitejs/plugin-vue';
import { createServer } from 'vite';
import { h } from 'vue';
import { renderToString } from 'vue/server-renderer';

test('tab indicator uses visible flex slots without a DOM measurement', async t => {
  const server = await createServer({
    configFile: false,
    plugins: [vue()],
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  t.after(() => server.close());
  const { default: Capsule } = await server.ssrLoadModule('/src/components/TabBarCapsule.vue');
  const render = (activeIndex, tabCount) => renderToString(h(Capsule, { activeIndex, tabCount }));

  assert.match(await render(4, 5), /width:20%;transform:translate3d\(400%, 0, 0\)/);
  assert.match(await render(1, 2), /width:50%;transform:translate3d\(100%, 0, 0\)/);
  assert.match(await render(-1, 3), /is-hidden/);
});
