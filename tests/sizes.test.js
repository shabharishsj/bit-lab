import { formatBytes, formatNearbyUnits, formatSize, parseSize } from '../js/lib/sizes.js';
import { describe, equal, seededRandom } from './harness.js';

const KB = 1024n;
const MB = KB * KB;
const GB = MB * KB;
const TB = GB * KB;
const PB = TB * KB;
const EB = PB * KB;

describe('Sizes', (test) => {
  test('shows bytes in the largest unit that fits', () => {
    for (const [bytes, text] of [
      [0n, '0 bytes'],
      [1n, '1 byte'],
      [1023n, '1,023 bytes'],
      [1000n, '1,000 bytes'],
      [KB, '1 KB'],
      [1536n, '1.5 KB'],
      [1025n, '≈1.001 KB'],
      [MB - 1n, '≈1,023.999 KB'],
      [MB + MB / 2n, '1.5 MB'],
      [4n * GB, '4 GB'],
      [1024n * GB, '1 TB'],
      [3n * PB, '3 PB'],
      [2n ** 64n, '16 EB'],
      [2n ** 64n - 1n, '≈16 EB'],
      [2n ** 128n - 1n, '≈295,147,905,179,352,825,856 EB'], // EB is the largest unit
    ]) {
      equal(formatSize(bytes), text, String(bytes));
    }
  });

  test('shows the best unit and the units on either side', () => {
    for (const [bytes, units] of [
      [0n, ['0 KB']],
      [1n, ['≈0.001 KB']],
      [4n * KB, ['4 KB', '≈0.004 MB']],
      [MB, ['1,024 KB', '1 MB', '≈0.001 GB']],
      [2n * TB, ['2,048 GB', '2 TB', '≈0.002 PB']],
      [2n ** 64n, ['16,384 PB', '16 EB']],
    ]) {
      equal(formatNearbyUnits(bytes), units, String(bytes));
    }
  });

  test('reads sizes written in many ways', () => {
    for (const [text, bytes] of [
      ['4096', 4096n],
      ['4,096', 4096n],
      ['4 KB', 4n * KB],
      ['4kb', 4n * KB],
      ['4 K', 4n * KB],
      ['4 KiB', 4n * KB],
      ['1.5 MB', MB + MB / 2n],
      ['0.5 GB', GB / 2n],
      ['2 g', 2n * GB],
      ['2 TB', 2n * TB],
      ['1.25 tib', TB + TB / 4n],
      ['3 P', 3n * PB],
      ['16 EB', 2n ** 64n],
      ['1e', EB],
      ['12 bytes', 12n],
      ['1 byte', 1n],
      ['7 B', 7n],
    ]) {
      equal(parseSize(text), bytes, text);
    }
  });

  test("refuses what isn't a whole number of bytes, or isn't a size", () => {
    const notSizes = ['', 'KB', '1.3 KB', '0.1 B', '-4 KB', '4 ZB', '4 KBs', '1,00 KB', '1e5'];
    for (const text of notSizes) {
      equal(parseSize(text), null, text);
    }
  });

  test('reads back everything it writes', () => {
    const random = seededRandom(7);
    for (let i = 0; i < 3000; i++) {
      // Up to about 2^70, to reach every unit.
      const bytes = BigInt(random(2 ** 30)) * BigInt(1 + random(4096)) << BigInt(random(29));
      const text = formatSize(bytes);
      if (!text.startsWith('≈')) equal(parseSize(text), bytes, text);
      equal(parseSize(formatBytes(bytes)), bytes);
    }
  });
});
