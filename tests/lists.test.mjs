import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createRenderer, ref } from 'vue';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, ws: false },
});
after(() => server.close());
const { listItemMatchesSearch, shouldSearchListRemark } = await server.ssrLoadModule('/src/utils/listSearch.ts');
const { useFilteredDraggableList } = await server.ssrLoadModule('/src/hooks/useFilteredDraggableList.ts');
const { useListSwipe } = await server.ssrLoadModule('/src/hooks/useListSwipe.ts');

test('search handles legacy labels, excludes hidden remarks and skips unused fields', () => {
  const item = { name: 'raw', 'display-name': ' Test ', tag: 'A, b', remark: 'other' };
  assert.ok(listItemMatchesSearch(item, 'TEST'));
  assert.ok(listItemMatchesSearch(item, 'B'));
  assert.equal(listItemMatchesSearch(item, 'a, b'), false);
  assert.equal(listItemMatchesSearch(item, 'raw'), false);
  assert.equal(listItemMatchesSearch(item, 'other', {
    includeRemark: shouldSearchListRemark({ isSimpleMode: true }),
  }), false);
  assert.equal(listItemMatchesSearch({ tag: [null, 7, ' A '] }, '7'), false);
  assert.ok(listItemMatchesSearch({ tag: [null, 7, ' A '] }, 'a'));
  assert.ok(listItemMatchesSearch({ ...item, get tag() { assert.fail('already matched'); } }, 'test'));
});

test('filtering and sorting use the full source even when most cards are off screen', () => {
  const source = ref(Array.from({ length: 500 }, (_, id) => ({ id, name: id % 5 ? 'hidden' : 'match' })));
  const query = ref('match');
  const visible = useFilteredDraggableList(source, item => listItemMatchesSearch(item, query.value));
  assert.equal(visible.value.length, 100);
  visible.value = [...visible.value].reverse();
  query.value = '';
  assert.equal(visible.value.length, 500);
  assert.ok(visible.value.every(({ id }, index) => id === (index % 5 ? index : 495 - index)));
});

test('swipe menus respond to rapid toggles and remove the outside listener on unmount', async t => {
  const listeners = new Set();
  globalThis.document = {
    addEventListener: (name, handler) => listeners.add(handler),
    removeEventListener: (name, handler) => listeners.delete(handler),
  };
  t.after(() => { delete globalThis.document; });

  // Exercise the real Vue cleanup hook without requiring a browser.
  const renderer = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
  });
  let controls;
  let previews = 0;
  const app = renderer.createApp({
    setup() {
      controls = useListSwipe(() => previews++);
      return () => null;
    },
  });
  app.mount({});
  const { swipe, actionsReady, toggleSwipe, swipeEvents, handleContentClick } = controls;
  assert.equal(actionsReady.value, false);
  let expanded = false;
  const directions = [];
  const inside = {};
  swipe.value = {
    $el: {
      contains: el => el === inside,
      toggleAttribute: (name, value) => { expanded = value; },
    },
    open(direction) {
      directions.push(direction);
      swipeEvents.onOpen();
    },
    close: swipeEvents.onClose,
  };
  handleContentClick({ stopPropagation() {} });
  assert.equal(previews, 1);
  await Promise.all([toggleSwipe(false), toggleSwipe(false)]);
  assert.equal(actionsReady.value, true);
  assert.equal(expanded, false);
  assert.equal(listeners.size, 0);
  handleContentClick({ stopPropagation() {} });
  assert.equal(previews, 1);
  await toggleSwipe(true);
  assert.equal(expanded, true);
  assert.deepEqual(directions, ['left', 'right']);
  listeners.forEach(fn => fn({ target: inside }));
  assert.equal(listeners.size, 1);
  listeners.forEach(fn => fn({ target: {} }));
  assert.equal(listeners.size, 0);
  await toggleSwipe(true);
  app.unmount();
  assert.equal(listeners.size, 0);
});
