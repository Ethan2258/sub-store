// Browser integration test against a local, delayed HTTP backend.
// Usage: node scripts/benchmark-flow.cjs [baseline/dist] dist
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const count = Number(process.env.FLOW_COUNT || 300);
const delay = Number(process.env.FLOW_DELAY || 50);
const rounds = Number(process.env.FLOW_ROUNDS || 3);
const subscriptions = Array.from({ length: count }, (_, i) => ({
  name: 'demo-' + i, source: 'remote', url: 'https://example.invalid/' + i,
}));
const data = {
  '/api/subs': subscriptions,
  '/api/utils/env': { backend: 'Node', version: '2.25.0', feature: {} },
  '/api/settings': { appearanceSetting: { isSimpleMode: true, subProgressStyle: 'background' } },
  '/api/collections': [], '/api/artifacts': [], '/api/wholeFiles': [], '/api/tokens': [],
};
const flow = { total: 1e10, usage: { upload: 1e8, download: 2e9 }, remainingDays: 10 };
const types = {
  '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

async function measure(browser, build) {
  const root = path.resolve(build);
  const page = await browser.newPage({
    ...devices['iPhone 13'], deviceScaleFactor: 1, locale: 'zh-CN',
    serviceWorkers: 'block', reducedMotion: 'no-preference',
  });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const names = [];
  let active = 0;
  let peak = 0;
  const server = http.createServer((req, res) => {
    const key = new URL(req.url, 'http://localhost').pathname;
    const respond = payload => {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ status: 'success', data: payload }));
    };
    if (key.startsWith('/api/sub/flow/')) {
      names.push(key.split('/').at(-1));
      peak = Math.max(peak, ++active);
      return setTimeout(() => { active--; respond(flow); }, delay);
    }
    if (Object.hasOwn(data, key)) return respond(data[key]);
    const file = path.join(root, key === '/subs' ? 'index.html' : key);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'",
    });
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await page.addInitScript(({ count, limit }) => {
      performance.setResourceTimingBufferSize(count + 500);
      localStorage.setItem('hostAPI', JSON.stringify({ current: 'test', apis: [{ name: 'test', url: location.origin }] }));
      if (limit) localStorage.setItem('concurrency', limit);
      window.flowCount = 0;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (entry.name.includes('/api/sub/flow/')) window.flowCount++;
        }
      }).observe({ type: 'resource', buffered: true });
    }, { count, limit: process.env.FLOW_LIMIT });
    await page.goto('http://127.0.0.1:' + server.address().port + '/subs', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.flowCount >= 3 && document.querySelector('.flow-fill'));
    const result = await page.evaluate(async count => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const cards = document.querySelectorAll('.draggable-item');
      const last = cards[cards.length - 1];
      const start = performance.now();
      last.scrollIntoView({ block: 'center', behavior: 'instant' });
      let visibleMs = null;
      while (performance.now() - start < 120000) {
        await frame();
        if (visibleMs === null && last.querySelector('.flow-fill')) visibleMs = Math.round(performance.now() - start);
        if (visibleMs !== null && window.flowCount >= count) break;
      }
      await frame();
      const entries = performance.getEntriesByType('resource').filter(e => e.name.includes('/api/sub/flow/'));
      const batchMs = Math.round(Math.max(...entries.map(e => e.responseEnd)) - Math.min(...entries.map(e => e.startTime)));
      return { visibleMs, batchMs, responses: entries.length, last: last.querySelector('.sub-item-name')?.textContent };
    }, count);
    assert.equal(result.responses, count);
    assert.equal(result.last, subscriptions.at(-1).name);
    assert.notEqual(result.visibleMs, null);
    assert.equal(names.length, count);
    assert.equal(new Set(names).size, count);
    assert.deepEqual(errors, []);
    return { visibleMs: result.visibleMs, batchMs: result.batchMs, lastRequestedAt: names.indexOf(result.last) + 1, peak };
  } finally {
    await page.close();
    server.close();
  }
}

async function run() {
  const builds = process.argv.slice(2);
  if (!builds.length) builds.push('dist');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    console.log('Chromium', browser.version(), { count, delay, rounds });
    const runs = builds.map(() => []);
    for (let round = 1; round <= rounds; round++) {
      const order = [...builds.entries()];
      for (const [index, build] of round % 2 ? order : order.reverse()) {
        const result = await measure(browser, build);
        runs[index].push(result);
        console.log(JSON.stringify({ build, round, ...result }));
      }
    }
    for (const [index, results] of runs.entries()) {
      const medians = Object.fromEntries(Object.keys(results[0]).map(key =>
        [key, results.map(row => row[key]).sort((a, b) => a - b)[Math.floor(rounds / 2)]],
      ));
      console.log(JSON.stringify({ build: builds[index], medians }));
    }
  } finally {
    await browser.close();
  }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
