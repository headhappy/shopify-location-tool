// Keep the Render web service warm during an open workstation session.
// This is deliberately independent of label queues, forms and Shopify API calls.
(() => {
  const INTERVAL_MS = 10 * 60 * 1000;
  const RETRY_MS = 60 * 1000;
  const TIMEOUT_MS = 90 * 1000;
  let nextPing = Date.now() + INTERVAL_MS;
  let inFlight = false;
  let timer;
  let paused = false;

  async function check() {
    if (paused || inFlight || Date.now() < nextPing || navigator.onLine === false) return;
    inFlight = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let ok = false;
    try {
      const response = await fetch('/health', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal
      });
      // Verify the app response, rather than counting Render's loading page as healthy.
      ok = response.ok && (await response.json()).ok === true;
    } catch {
      // An offline workstation or a cold start must never interrupt label work.
    } finally {
      clearTimeout(timeout);
      nextPing = Date.now() + (ok ? INTERVAL_MS : RETRY_MS);
      inFlight = false;
    }
  }

  function start() {
    paused = false;
    if (timer === undefined) timer = setInterval(check, 30 * 1000);
    void check();
  }

  function stop() {
    paused = true;
    clearInterval(timer);
    timer = undefined;
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void check();
  });
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  window.addEventListener('pageshow', start);
  window.addEventListener('pagehide', stop);
  start();
})();
