import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {customerForPass} from '../extensions/scan-customer/src/pass.mjs';
import {listenForPass} from '../extensions/scan-customer/src/scan.mjs';

// Synthetic pass only. No live code or real customer in the tests.
const sample = 'HH' + '01234567'.repeat(4);
const digest = createHash('sha256').update(sample).digest();
const shopId = 42;
const id = 1234567890123;
const record = {
  shopId, verifier: digest.subarray(6).toString('hex'),
  maskedId: (id + digest.readUIntBE(0, 6)) % 2 ** 48,
};
const resolve = (raw, shop) => customerForPass(raw, shop, record);

test('only the issued pass in the right shop resolves to a numeric customer', () => {
  assert.equal(resolve(sample + '\r\n', shopId), id);
  assert.equal(resolve(sample, 43), null);
  assert.equal(customerForPass(sample, shopId), null);
  for (const code of [null, '', id, String(id), 'someone@example.org', '4828228432', sample.slice(0,-1)+'8']) {
    assert.equal(resolve(code, shopId), null);
  }
});

function till(basket = {}, write) {
  let scan, unsubscribed = false, hidden = 0;
  const statuses = [], calls = [];
  const pos = {
    session: {currentSession: {shopId}},
    scanner: {
      hideCameraScanner: () => { hidden++; },
      scannerData: {current: {subscribe(callback) {
        scan = callback;
        callback({data:sample});
        return () => { unsubscribed = true; };
      }}},
    },
    cart: {
      current: {value:basket},
      async setCustomer(customer) {
        calls.push(customer);
        if (write) return write(customer);
        basket.customer = customer;
      },
    },
  };
  const stop = listenForPass(pos, s => statuses.push(s), () => statuses.push('confirmed'), resolve);
  return {calls, statuses, stop, unsubscribed: () => unsubscribed, hidden: () => hidden,
    scan: (data=sample,source='external') => scan({data,source})};
}

test('ignores replay, lets staff retry a product scan, adds once and cleans up', async () => {
  const basket = {lineItems:[{quantity:2}]};
  const t = till(basket);
  assert.deepEqual(t.statuses, []);
  await t.scan('12345678');
  await Promise.all([t.scan(sample,'camera'), t.scan()]);
  t.stop();
  await t.scan();
  assert.deepEqual(t.statuses, ['unknown','adding','confirmed']);
  assert.deepEqual(t.calls,[{id}]);
  assert.equal(t.hidden(),1);
  assert.equal(t.unsubscribed(),true);
  assert.deepEqual(basket,{lineItems:[{quantity:2}], customer:{id}});
});

test('preserves a different customer, same customer and locked baskets', async () => {
  for (const [basket,status] of [[{customer:{id:5}},'occupied'],[{customer:{id}},'already'],[{editable:false},'locked']]) {
    const t = till(basket);
    await t.scan();
    await t.scan();
    assert.deepEqual(t.statuses,[status]);
    assert.deepEqual(t.calls,[]);
  }
});

test('leaves current and legacy Head Happy deals alone', async () => {
  for (const key of ['_headhappy_deal_v2','_headhappy_pos_deal_v1']) {
    const t = till({properties:{[key]:'active'}});
    await t.scan();
    assert.deepEqual(t.statuses,['deal']);
    assert.deepEqual(t.calls,[]);
  }
});

test('waits for the actual basket and confirms only a match', async () => {
  const basket = {};
  const t = till(basket, customer => { setTimeout(() => basket.customer = customer, 20); });
  await t.scan();
  assert.deepEqual(t.statuses, ['adding','confirmed']);
  const other = {};
  const changed = till(other, () => { other.customer = {id:3}; });
  await changed.scan();
  assert.deepEqual(changed.statuses, ['adding','unconfirmed']);
});

test('never reports success after a failed request or retries a pending write', async () => {
  const t = till({}, async () => { throw Error('failed'); });
  await t.scan();
  await t.scan();
  assert.deepEqual(t.statuses, ['adding','unconfirmed']);
  assert.equal(t.calls.length,1);
});

test('never reacts after closing and handles a missing scanner', async () => {
  const t = till();
  t.stop();
  await t.scan();
  assert.deepEqual(t.calls,[]);
  const reports = [];
  listenForPass({}, s => reports.push(s), assert.fail)();
  assert.deepEqual(reports, ['unavailable']);
});
