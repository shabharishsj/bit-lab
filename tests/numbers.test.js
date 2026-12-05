import { byteToHex } from '../js/lib/bytes.js';
import {
  countOnes,
  extractBits,
  fitNumber,
  groupDigits,
  maxValue,
  parseAnyNumber,
  parseNumber,
  parseToWidth,
  swapBytes,
  toBytes,
  widthFor,
} from '../js/lib/numbers.js';
import { describe, equal, matches, seededRandom } from './harness.js';

describe('Numbers', (test) => {
  test('reads each base, with separators, prefixes and C suffixes', () => {
    for (const [text, base, value, usedBase] of [
      ['ff', 16, 255n, 16],
      ['12_34 ab', 16, 0x1234abn, 16],
      ['0xFFul', 16, 255n, 16],
      ['1,000,000', 10, 1000000n, 10],
      ['00012', 10, 12n, 10],
      ['+7', 10, 7n, 10],
      ['-5', 10, -5n, 10],
      ['0x1f', 10, 31n, 16],
      ['0b11', 10, 3n, 2],
      ['0o17', 10, 15n, 8],
      ['0000 1111', 2, 15n, 2],
      ['0b1010', 16, 0xb1010n, 16], // b is a hex digit
    ]) {
      equal(parseNumber(text, base), { value, base: usedBase }, `${text} in base ${base}`);
    }
  });

  test('tells unfinished numbers from wrong ones', () => {
    for (const text of ['', ' ', '0x', '-']) {
      equal(parseNumber(text, 16), { incomplete: true }, text);
    }
    for (const [text, base] of [
      ['xyz', 16],
      ['12.5', 10],
      ['ff', 10],
      ['1e5', 10],
      ['102', 2],
    ]) {
      matches(parseNumber(text, base).error, /isn't a valid/);
    }
  });

  test('guesses the base of pasted text', () => {
    for (const [text, value] of [
      ['500', 500n],
      ['deadbeef', 0xdeadbeefn],
      ['0b101', 5n],
      ['1 000', 1000n],
      ['12 34 56 78', 0x12345678n], // pairs are bytes
    ]) {
      equal(parseAnyNumber(text).value, value, text);
    }
  });

  test('checks that a number fits a width', () => {
    equal(parseToWidth('255', 8), { value: 255n });
    equal(parseToWidth('-128', 8), { value: 128n });
    equal(parseToWidth('-1', 32), { value: 0xffffffffn });
    matches(parseToWidth('256', 8).error, /more than 8 bits/);
    matches(parseToWidth('-129', 8).error, /more than 8 bits/);
  });

  test('grows past the chosen width only when it has to', () => {
    const fit = (number, options) =>
      fitNumber(number, { base: 10, signed: false, minimum: 32, ...options });

    equal(fit(5n), { value: 5n, width: 32, signed: false });
    equal(fit(2n ** 32n), { value: 2n ** 32n, width: 64, signed: false });
    equal(fit(-(2n ** 31n)), { value: 2n ** 31n, width: 32, signed: true });
    equal(fit(-(2n ** 31n) - 1n).width, 64);
    equal(fit(2n ** 31n, { signed: true }).width, 64);
    equal(fit(2n ** 31n, { signed: true, base: 16 }).width, 32); // hex is raw bits
    equal(fit(2n ** 63n, { signed: true }), { value: 2n ** 63n, width: 64, signed: false });
    equal(fit(2n ** 128n - 1n).width, 128);
    equal(fit(2n ** 128n), null);
    equal(fit(-(2n ** 127n) - 1n), null);
  });

  test('swaps bytes', () => {
    equal(swapBytes(0x12345678n, 32), 0x78563412n);
    equal(swapBytes(1n, 16), 0x100n);

    const random = seededRandom(1);
    for (let i = 0; i < 500; i++) {
      const width = [8, 16, 32, 64, 128][random(5)];
      let value = 0n;
      for (let bit = 0; bit < width; bit++) value = (value << 1n) | BigInt(random(2));
      const reversed = toBytes(value, width).reverse().map(byteToHex).join('');
      equal(swapBytes(value, width), BigInt(`0x${reversed}`));
    }
  });

  test('reads, counts and groups bits', () => {
    equal(extractBits(0xabcd1234n, 15, 8), 0x12n);
    equal(extractBits(0xffn, 3, 3), 1n);
    equal(countOnes(0n), 0);
    equal(countOnes(maxValue(128)), 128);
    equal(groupDigits('10110'), '1 0110');
    equal(groupDigits('1111'), '1111');
    equal(widthFor(256n, 8), 16);
    equal(widthFor(1n, 64), 64);
  });
});
