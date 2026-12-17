import {customerForPass} from './pass.mjs';

/** @typedef {import('@shopify/ui-extensions/pos.home.modal.render').Api} POS */

/** @param {POS} pos */
export function listenForPass(pos, report, finish, resolve = customerForPass) {
  const {scanner, cart, session} = pos;
  if (!scanner?.scannerData?.current) {
    report('unavailable');
    return () => {};
  }
  let active = true;
  let busy = false;
  let subscribing = true;

  async function scan(event) {
    // Subscribing can immediately replay the last scan from a previous basket.
    if (!active || subscribing || busy || !event?.data) return;
    if (event.source === 'camera') {
      try { scanner.hideCameraScanner(); } catch { /* Already closed. */ }
    }
    const id = resolve(event.data, session.currentSession.shopId);
    if (!id) return report('unknown');
    const basket = cart.current.value;
    if (!basket || basket.editable === false) {
      busy = true;
      return report('locked');
    }
    if (basket.customer) {
      busy = true;
      return report(basket.customer.id === id ? 'already' : 'occupied');
    }
    // The deals tile includes the customer in its basket fingerprint. Never
    // trigger its stale-discount removal by changing a quoted basket.
    if (basket.properties?._headhappy_deal_v2 || basket.properties?._headhappy_pos_deal_v1) {
      busy = true;
      return report('deal');
    }

    busy = true;
    report('adding');
    let timeout;
    try {
      await Promise.race([
        cart.setCustomer({id}),
        new Promise(done => { timeout = setTimeout(done, 7000); }),
      ]);
      // setCustomer can resolve before Shopify publishes the updated basket.
      for (let i = 0; active && !cart.current.value?.customer && i < 30; i++) {
        await new Promise(done => setTimeout(done, 100));
      }
    } catch {
      // Check the actual basket even if Shopify interrupted the request.
    } finally {
      clearTimeout(timeout);
    }
    if (!active) return;
    if (cart.current.value?.customer?.id === id) {
      finish();
    } else {
      // Do not automatically re-try an ambiguous native write.
      report('unconfirmed');
    }
  }

  const off = scanner.scannerData.current.subscribe(scan);
  subscribing = false;
  return () => {
    active = false;
    off();
  };
}
