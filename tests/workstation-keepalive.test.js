import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../public/workstation-keepalive.js', import.meta.url), 'utf8');

test('workstation pings health after ten minutes, retries, and pauses', async () => {
  let now = 0, timer, calls = 0, fail = false;
  const windowEvents = {}, documentEvents = {};
  const navigator = { onLine: true };
  runInNewContext(script, {
    Date: { now: () => now },
    navigator,
    window: { addEventListener: (name, fn) => { windowEvents[name] = fn; } },
    document: { hidden: false, addEventListener: (name, fn) => { documentEvents[name] = fn; } },
    fetch: async (url, options) => {
      assert.equal(url, '/health');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.method, 'GET');
      calls++;
      if (fail) throw new Error('offline');
      return { ok: true, json: async () => ({ ok: true }) };
    },
    setInterval: fn => { timer = fn; return 1; },
    clearInterval: () => { timer = undefined; },
    setTimeout: () => 1,
    clearTimeout: () => {},
    AbortController
  });
  assert.equal(calls, 0);
  now = 599999;
  await timer();
  assert.equal(calls, 0);
  now = 600000;
  await timer();
  assert.equal(calls, 1);
  await windowEvents.focus();
  assert.equal(calls, 1);
  now = 1200000;
  fail = true;
  await timer();
  assert.equal(calls, 2);
  now = 1259999;
  await timer();
  assert.equal(calls, 2);
  now = 1260000;
  fail = false;
  await timer();
  assert.equal(calls, 3);
  now = 1860000;
  navigator.onLine = false;
  await timer();
  assert.equal(calls, 3);
  navigator.onLine = true;
  await windowEvents.online();
  assert.equal(calls, 4);
  windowEvents.pagehide();
  assert.equal(timer, undefined);
  now = 2460000;
  await windowEvents.focus();
  assert.equal(calls, 4);
  windowEvents.pageshow();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 5);
  assert.ok(timer);
});

test('all four workstation pages load the same defer script exactly once', () => {
  for (const filename of ['index.html','batch-scan.html','location-viewer.html','label-station.html']) {
    const html = readFileSync(new URL('../public/' + filename, import.meta.url), 'utf8');
    assert.equal((html.match(/<script src="\/workstation-keepalive\.js\?v=1" defer><\/script>/g) || []).length, 1, filename);
  }
});
