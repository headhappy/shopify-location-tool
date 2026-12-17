import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';

// One random pilot pass. Keep the code and the customer ID out of the bundle.
// The last 26 digest bytes recognise the pass. The first six mask the ID.
// This identifies a customer for the basket only. Anyone can copy a printed pass.
const pilot = {
  shopId: 32530726956,
  verifier: '2040934644d39711c25618c50a4d7b7bb6fda6838af51b2ecb92',
  maskedId: 66623487193041,
};

export function customerForPass(raw, shopId, record = pilot) {
  if (shopId !== record.shopId || typeof raw !== 'string') return null;
  const code = raw.trim();
  if (!/^HH[0-9]{32}$/.test(code)) return null;
  const digest = sha256(Uint8Array.from(code, ch => ch.charCodeAt(0)));
  if (bytesToHex(digest.subarray(6)) !== record.verifier) return null;
  const mask = Number.parseInt(bytesToHex(digest.subarray(0, 6)), 16);
  const id = (record.maskedId - mask + 2 ** 48) % 2 ** 48;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
