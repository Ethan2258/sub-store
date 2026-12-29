// Optional headless Chromium benchmark. See README for the isolated Playwright
// setup. All requests are intercepted and every run starts with empty storage.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const origin = 'http://localhost:3103';
const scrollTest = process.argv.includes('--scroll');
const count = scrollTest ? 300 : 200;
const subs = Array.from({ length: count }, (_, index) => ({
  name: `demo-${index}`,
  displayName: `订阅 ${String(index + 1).padStart(4, '0')}`,
  source: 'remote',
  url: `https://example.invalid/${index}`,
  tag: [index % 5 === 0 ? '组 A' : '组 B'],
  remark: `备注 ${index}`,
}));

const responses = {
  '/api/subs': subs,
  '/api/utils/env': { backend: 'Node', version: '2.25.0', feature: { share: true, archive: true } },
  '/api/settings': { appearanceSetting: { isSimpleMode: true, subProgressStyle: 'background' } },
  '/api/tokens': [],
  '/api/collections': [],
  '/api/artifacts': [],
  '/api/wholeFiles': [],
};
const usage = {
  usage: { upload: 12345220, download: 14311520350 },
  total: 55221882099,
  expires: 2111364000,
  remainingDays: 20,
};

// Visit each row, reverse direction, and compare the retained controls and
// live JS heap. Collect garbage only after scrolling, outside the timed run.
async function measureScroll(page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  const result = {};
  for (const [direction, step] of [['bottom', 170], ['top', -170]]) {
    await page.evaluate(async step => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const end = step > 0 ? document.documentElement.scrollHeight - innerHeight : 0;
      for (let i = 0; i < 500 && Math.abs(scrollY - end) > 1; i++) {
        window.scrollBy({ top: step, behavior: 'instant' });
        await frame();
      }
      await frame();
      await frame();
    }, step);
    const rows = page.locator('.draggable-item');
    assert.equal(await rows.count(), count);
    const row = step > 0 ? rows.last() : rows.first();
    await row.locator('.sub-item-name').waitFor({ timeout: 5000 });
    assert.equal(await row.locator('.sub-item-name').textContent(), subs.at(step > 0 ? -1 : 0).displayName);
    assert.ok(await row.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.bottom >= 0 && rect.top < innerHeight;
    }));
    await session.send('HeapProfiler.collectGarbage');
    const { metrics } = await session.send('Performance.getMetrics');
    result[direction + 'Cards'] = await page.locator('.sub-item-wrapper').count();
    result[direction + 'HeapBytes'] = metrics.find(m => m.name === 'JSHeapUsedSize').value;
  }
  await session.detach();
  return result;
}

async function measure(browser, dir) {
  const page = await browser.newPage({
    ...devices['iPhone 13'],
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const key = url.pathname;
    if (key.startsWith('/api/')) {
      const data = key.startsWith('/api/sub/flow/') ? usage : responses[key];
      if (data === undefined) return route.abort();
      return route.fulfill({ json: { status: 'success', data } });
    }
    const file = path.join(dir, key === '/subs' ? 'index.html' : key);
    if (!file.startsWith(dir + path.sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    localStorage.setItem('hostAPI', JSON.stringify({ current: 'mock', apis: [{ name: 'mock', url: location.origin }] }));
    performance.setResourceTimingBufferSize(1000);
    const stats = window.listStats = { firstCardMs: 0, longTasks: 0, cacheWrites: 0 };
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'subFlowCache:v1' || key === 'subFlowCache:v2') stats.cacheWrites++;
      return write.call(this, key, value);
    };
    new PerformanceObserver(list => {
      stats.longTasks += list.getEntries().length;
    }).observe({ type: 'longtask', buffered: true });
    requestAnimationFrame(function check() {
      if (document.querySelector('.sub-item-wrapper')) stats.firstCardMs = Math.round(performance.now());
      else requestAnimationFrame(check);
    });
  });

  await page.goto(origin + '/subs', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(n => performance.getEntriesByType('resource')
    .filter(entry => entry.name.includes('/api/sub/flow/')).length >= n, count, { timeout: 120000 });

  const result = await page.evaluate(async () => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    // Wait for both the Vue patch and the next paint opportunity.
    await frame();
    await frame();
    const trafficMs = Math.round(performance.now());
    const cards = document.querySelectorAll('.sub-item-wrapper').length;
    const { firstCardMs, longTasks } = window.listStats;
    await new Promise(resolve => setTimeout(resolve, 500)); // allow pending cache writes
    const { cacheWrites } = window.listStats;
    document.querySelector('.navBar-left-icon--search').click();
    await frame();
    const search = document.querySelector('.nav-search-input');
    const update = async value => {
      search.value = value;
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await frame();
      await frame();
      return document.querySelectorAll('.draggable-item').length;
    };
    const hits = await update('订阅 0001');
    await frame();
    const start = performance.now();
    const restored = await update('');
    const clearMs = Math.round(performance.now() - start);
    return { hits, restored, firstCardMs, trafficMs, cards, longTasks, cacheWrites, clearMs };
  });
  assert.equal(result.hits, 1);
  assert.equal(result.restored, count);
  if (scrollTest) Object.assign(result, await measureScroll(page));
  const last = page.locator('.draggable-item').last();
  await last.scrollIntoViewIfNeeded();
  await last.locator('.sub-item-name').waitFor();
  assert.equal(await last.locator('.sub-item-name').textContent(), subs.at(-1).displayName);
  assert.deepEqual(errors, []);
  await page.close();
  return result;
}

async function run() {
  const builds = process.argv.slice(2).filter(arg => arg !== '--scroll');
  if (!builds.length) builds.push('dist');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    console.log('Chromium', browser.version(), 'subscriptions', count);
    const runs = builds.map(() => []);
    for (let round = 1; round <= 3; round++) {
      for (const [index, build] of builds.entries()) {
        const result = await measure(browser, path.resolve(build));
        runs[index].push(result);
        console.log(JSON.stringify({ build, round, ...result }));
      }
    }
    for (const [index, results] of runs.entries()) {
      const medians = Object.fromEntries(Object.keys(results[0]).map(key =>
        [key, results.map(row => row[key]).sort((a, b) => a - b)[1]],
      ));
      console.log(JSON.stringify({ build: builds[index], medians }));
    }
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
