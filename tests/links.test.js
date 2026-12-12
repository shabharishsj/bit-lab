import { readLinkHash, writeLinkHash } from '../js/lib/links.js';
import { describe, equal } from './harness.js';

describe('Links', (test) => {
  test('carries a number there and back', () => {
    for (const number of [
      { value: 0n, width: 8, signed: false },
      { value: 0x12345678n, width: 32, signed: false },
      { value: 0xffn, width: 8, signed: true },
      { value: 2n ** 128n - 1n, width: 128, signed: false },
    ]) {
      equal(readLinkHash(writeLinkHash(number)), number);
    }
    equal(
      writeLinkHash({ value: 0x12345678n, width: 32, signed: false }),
      '#value=0x12345678&bits=32',
    );
  });

  test("ignores links that don't hold a valid number", () => {
    for (const hash of [
      '',
      '#hex-dump',
      '#value=0x12',
      '#value=12&bits=8',
      '#value=0x100&bits=8',
      '#value=0x1&bits=7',
      '#value=<b>&bits=8',
    ]) {
      equal(readLinkHash(hash), null);
    }
  });
});
