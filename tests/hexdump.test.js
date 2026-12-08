import { byteToHex } from '../js/lib/bytes.js';
import {
  MAX_BYTES,
  formatDump,
  formatPlainHex,
  parseDump,
  parsePlainHex,
  swapGroups,
} from '../js/lib/hexdump.js';
import { describe, equal, seededRandom } from './harness.js';

const toHex = (bytes) => bytes.map(byteToHex).join('');

/** Each run of bytes as "offset:bytes". */
const summarize = ({ segments }) =>
  segments.map(({ offset, bytes }) => `${offset.toString(16)}:${toHex(bytes)}`);

const HELLO = '48656c6c6f2c20776f726c6421000000'; // "Hello, world!" and three zeros

const EXAMPLES = [
  {
    from: 'xxd',
    text: '00000000: 4865 6c6c 6f2c 2077 6f72 6c64 2100 0000  Hello, world!...',
    expected: [`0:${HELLO}`],
  },
  {
    from: 'hexdump -C, with its closing offset',
    text:
      '00000010  48 65 6c 6c 6f 2c 20 77  6f 72 6c 64 21 00 00 00  |Hello, world!...|\n' +
      '00000020',
    expected: [`10:${HELLO}`],
  },
  {
    from: 'tcpdump',
    text: '\t0x0000:  4500 003c 1c46 4000 4006 b1e6 ac10 0a63  E..<.F@.@......c',
    expected: ['0:4500003c1c4640004006b1e6ac100a63'],
  },
  {
    from: 'gdb, with symbols',
    text: '0x7ffe10 <buffer>:\t0x12345678\t0x00000001\n0x7ffe18 <buffer+8>:\t0x00000002',
    expected: ['7ffe10:123456780000000100000002'],
  },
  {
    from: 'pairs of address and value',
    text: '0x1000 0x12\n0x1004 0x34',
    expected: ['1000:0000001200000034'],
  },
  {
    from: 'a log, with a time in front',
    text: '[  12.5] 0010: 48 65 6c',
    expected: ['10:48656c'],
  },
  {
    from: 'plain values with no offsets',
    text: '4865 6c6c\n6f21',
    expected: ['0:48656c6c6f21'],
  },
  {
    from: 'a dump with a gap in it',
    text: '0000: 4142\n0100: 4344',
    expected: ['0:4142', '100:4344'],
  },
];

describe('Hex dumps', (test) => {
  for (const { from, text, expected } of EXAMPLES) {
    test(`reads ${from}`, () => equal(summarize(parseDump(text)), expected));
  }

  test("doesn't take a text column for data", () => {
    // Here the text is made of hex digits itself.
    equal(summarize(parseDump('0000: 6465 6164 6265 6566  deadbeef')), ['0:6465616462656566']);
    equal(summarize(parseDump('0000: 6164 6465 6400 0000  added...')), ['0:6164646564000000']);
  });

  test('reports lines it skipped or only read in part', () => {
    const dump = parseDump('0000: 1234 567 89ab\nrubbish here');
    equal(summarize(dump), ['0:1234']);
    equal(dump.partialLines, [1]);
    equal(dump.skippedLines, [2]);
  });

  test('reads plain hex, whatever is between the values', () => {
    equal(summarize(parsePlainHex('48 65, 6c;6c\n0x6f')), ['0:48656c6c6f']);
    equal(summarize(parsePlainHex('00:1a:2b 3c-4d')), ['0:001a2b3c4d']);

    const dump = parsePlainHex('1 zz 22');
    equal(summarize(dump), ['0:0122']);
    equal(dump.paddedCount, 1);
    equal(dump.ignored, ['zz']);
  });

  test('stops at the size limit, and says so', () => {
    for (const [count, truncated] of [
      [MAX_BYTES, false],
      [MAX_BYTES + 1, true],
    ]) {
      const dump = parsePlainHex('41 '.repeat(count));
      equal([dump.byteCount, dump.truncated], [MAX_BYTES, truncated]);
    }
  });

  test('reads back everything it writes', () => {
    const random = seededRandom(5);
    for (let i = 0; i < 1500; i++) {
      const bytes = Array.from({ length: 1 + random(60) }, () => random(256));
      const valueBytes = [1, 2, 4, 8][random(4)];
      const offset = BigInt([0, 16, 0x10000, 2 ** 33][random(4)]);

      const dump = formatDump([{ offset, bytes }], { valueBytes, withOffsets: true });
      equal(summarize(parseDump(dump)), [`${offset.toString(16)}:${toHex(bytes)}`], dump);

      const atStart = [{ offset: 0n, bytes }];
      const bare = formatDump(atStart, { valueBytes, withOffsets: false });
      equal(summarize(parseDump(bare)), [`0:${toHex(bytes)}`], bare);

      const plain = formatPlainHex(atStart, { valueBytes, multiline: random(2) === 1 });
      equal(summarize(parsePlainHex(plain)), [`0:${toHex(bytes)}`], plain);
    }
  });

  test('swaps whole groups only', () => {
    equal(swapGroups([1, 2, 3, 4, 5], 2), [2, 1, 4, 3, 5]);
    equal(swapGroups([1, 2, 3, 4, 5], 4), [4, 3, 2, 1, 5]);
    equal(swapGroups([1, 2, 3], 0), [1, 2, 3]);
  });
});
