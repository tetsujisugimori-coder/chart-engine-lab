import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.CHART_RESEARCH_PLAYWRIGHT || 'playwright');
const sources = new Map(await Promise.all([
  ['/', 'event-order.html', 'text/html'],
  ['/event-order.js', 'event-order.js', 'text/javascript'],
].map(async ([path, file, type]) => [
  path,
  { data: await readFile(new URL(file, import.meta.url)), type },
])));
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const source = sources.get(pathname);
  if (!source) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': `${source.type}; charset=utf-8` }).end(source.data);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/`;
const phases = ['NONE', 'stale-first-value', 'move-on-invalid'];
const requested = process.argv.slice(2);
const engines = { chromium, webkit };
const results = [];

async function snapshot(page) {
  return page.evaluate(() => new Promise((resolve) => {
    // Wait across two frame callbacks so a callback queued by render has run.
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.snapshot())));
  }));
}

function checkTrace(events) {
  const nonInitial = events.slice(events.findIndex(({ name }) => name === 'focus'));
  const input = nonInitial.findIndex(({ name }) => name === 'input');
  const render = nonInitial.findIndex(({ name }) => name === 'render');
  const mutation = nonInitial.findIndex(({ name }) => name === 'mutation');
  const frame = nonInitial.findIndex(({ name, text }) => name === 'frame' && text === 'a=-7, b=20');
  const invalidInput = nonInitial.findLastIndex(({ name }) => name === 'input');
  const move = nonInitial.findIndex(({ name }) => name === 'move');
  const blocked = nonInitial.findIndex(({ name }) => name === 'blocked');
  assert.ok(input > 0 && render > input && mutation > render && frame > mutation);
  assert.ok(invalidInput > frame && move > invalidInput && blocked > move);
  assert.ok(events.every(({ time }, index) => index === 0 || time >= events[index - 1].time));
}

function state({ events, ...current }) {
  return current;
}

async function exercise(browser, fault, observe) {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  try {
    const url = new URL(base);
    if (observe) url.searchParams.set('observe', 'on');
    if (fault !== 'NONE') url.searchParams.set('fault', fault);
    await page.goto(url.href);
    const input = page.getByRole('textbox', { name: '系列先頭値' });
    const startedEdit = performance.now();
    await input.fill('-7');
    const edited = await snapshot(page);
    const finishedEdit = performance.now();
    await input.fill('invalid');
    await page.getByRole('button', { name: '先頭項目を下へ移動' }).click();
    const moved = await snapshot(page);
    const finishedMove = performance.now();
    assert.deepEqual(pageErrors, []);
    return {
      edited,
      moved,
      editElapsedMs: finishedEdit - startedEdit,
      invalidMoveElapsedMs: finishedMove - finishedEdit,
    };
  } finally {
    await page.close();
  }
}

try {
  const names = requested.length === 0 ? Object.keys(engines) : requested;
  for (const name of names) {
    assert.ok(Object.hasOwn(engines, name), `Unknown browser: ${name}`);
    let browser;
    try {
      const executablePath = name === 'chromium' ? process.env.CHART_RESEARCH_CHROMIUM_EXECUTABLE : undefined;
      browser = await engines[name].launch({ executablePath });
      for (const fault of phases) {
        const plain = await exercise(browser, fault, false);
        const instrumented = await exercise(browser, fault, true);
        assert.deepEqual(state(plain.edited), state(instrumented.edited));
        assert.deepEqual(state(plain.moved), state(instrumented.moved));
        assert.equal(plain.moved.events.length, 0);
        const expectedValue = fault === 'stale-first-value' ? 10 : -7;
        assert.deepEqual(state(instrumented.edited), {
          ids: ['a', 'b'], values: [expectedValue, 20], svg: `a=${expectedValue}, b=20`, invalid: false,
        });
        assert.deepEqual(state(instrumented.moved), fault === 'move-on-invalid' ? {
          ids: ['b', 'a'], values: [20, expectedValue], svg: `b=20, a=${expectedValue}`, invalid: true,
        } : {
          ids: ['a', 'b'], values: [expectedValue, 20], svg: `a=${expectedValue}, b=20`, invalid: true,
        });
        if (fault === 'NONE') checkTrace(instrumented.moved.events);
        results.push({ name, version: browser.version(), fault, result: 'PASS', plain, instrumented });
      }
    } catch (error) {
      process.exitCode = 1;
      results.push({ name, result: browser ? 'FAIL' : 'BLOCKED', error: String(error) });
    } finally {
      await browser?.close();
    }
  }
} finally {
  console.log(JSON.stringify({ node: process.version, results }, null, 2));
  server.close();
}
