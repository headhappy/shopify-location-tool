import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../public/workstation-keepalive.js', import.meta.url), 'utf8');

test('workstation pings health after ten minutes, retries, and pauses', async () => {
  const base = Date.parse('2026-12-27T10:00:00Z');
  let now = base, timer, calls = 0, fail = false;
  const windowEvents = {}, documentEvents = {};
  const navigator = { onLine: true };
  runInNewContext(script, {
    Date: class extends Date { static now() { return now; } },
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
  now = base + 599999;
  await timer();
  assert.equal(calls, 0);
  now = base + 600000;
  await timer();
  assert.equal(calls, 1);
  await windowEvents.focus();
  assert.equal(calls, 1);
  now = base + 1200000;
  fail = true;
  await timer();
  assert.equal(calls, 2);
  now = base + 1259999;
  await timer();
  assert.equal(calls, 2);
  now = base + 1260000;
  fail = false;
  await timer();
  assert.equal(calls, 3);
  now = base + 1860000;
  navigator.onLine = false;
  await timer();
  assert.equal(calls, 3);
  navigator.onLine = true;
  await windowEvents.online();
  assert.equal(calls, 4);
  windowEvents.pagehide();
  assert.equal(timer, undefined);
  now = base + 2460000;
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
    assert.equal((html.match(/<script src="\/workstation-keepalive\.js\?v=2" defer><\/script>/g) || []).length, 1, filename);
  }
});

test('overnight restriction is based on UK time in winter and summer', async () => {
  for (const [day, utcOpeningHour] of [['2026-12-27', 9], ['2026-07-01', 8]]) {
    const midnight = Date.parse(day + 'T00:00:00Z');
    const open = midnight + utcOpeningHour * 3600000;
    const close = open + 12 * 3600000;
    let now = open - 60 * 1000, timer, calls = 0, fail = false;
    const events = {}, docEvents = {};
    runInNewContext(script, {
      Date: class extends Date { static now() { return now; } },
      navigator: { onLine: true },
      window: { addEventListener: (name, fn) => { events[name] = fn; } },
      document: { hidden: false, addEventListener: (name, fn) => { docEvents[name] = fn; } },
      fetch: async () => {
        calls++;
        if (fail) throw new Error('network');
        return { ok: true, json: async () => ({ ok: true }) };
      },
      setInterval: fn => { timer = fn; return 1; },
      clearInterval: () => { timer = undefined; },
      setTimeout: () => 1,
      clearTimeout: () => {},
      AbortController
    });
    await events.focus();
    assert.equal(calls, 0, 'before UK 09:00');
    now = open;
    await timer();
    assert.equal(calls, 1, 'resume at UK 09:00');
    now = close - 60000;
    fail = true;
    await timer();
    assert.equal(calls, 2, 'still permitted before UK 21:00');
    now = close;
    fail = false;
    await timer();
    await events.focus();
    await events.online();
    docEvents.visibilitychange();
    assert.equal(calls, 2, 'no retries at UK 21:00, even on focus/online');
    now = close + 60 * 60000;
    await timer();
    assert.equal(calls, 2, 'overnight blocked');
    now = open + 24 * 3600000;
    await timer();
    assert.equal(calls, 3, 'next UK morning resumes');
  }
});
