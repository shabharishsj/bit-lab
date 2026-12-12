import { byteToHex } from '../js/lib/bytes.js';
import {
  MAX_BYTES,
  formatDump,
  formatPlainHex,
  parseDump,
  parsePlainHex,
  swapGroups,
} from '../js/lib/hexdump.js';
import { DUMP_EXAMPLES } from './dump-examples.js';
import { DUMP_LAYOUTS } from './dump-layouts.js';
import { describe, equal, seededRandom } from './harness.js';

const toHex = (bytes) => bytes.map(byteToHex).join('');

/** Each run of bytes as "offset:bytes". */
const summarize = ({ segments }) =>
  segments.map(({ offset, bytes }) => `${offset.toString(16)}:${toHex(bytes)}`);

describe('Hex dumps', (test) => {
  for (const { from, text, expected } of DUMP_EXAMPLES) {
    test(`reads ${from}`, () => {
      const dump = parseDump(text);
      equal(summarize(dump), expected);
      equal(dump.partialLines, []);
      equal(dump.wrongChecksums, []);
    });
  }

  for (const [name, layout] of Object.entries(DUMP_LAYOUTS)) {
    test(`reads random bytes laid out like ${name}`, () => {
      const random = seededRandom(8);
      const kinds = [
        () => random(256),
        () => 32 + random(95), // any text
        () => '0123456789abcdef dead'.charCodeAt(random(21)), // text that looks like hex
        () => [0, 0, 0, 255, 32, 45, 58, 124, 42, 62][random(10)], // what dumps are drawn with
      ];
      for (let i = 0; i < 300; i++) {
        // From 17 bytes up, because the base of a lone short line's offset can't be known.
        const bytes = Array.from({ length: 17 + random(60) }, kinds[random(4)]);
        const start = layout.startsAtZero ? 0 : random(40) * 16;
        const text = layout.write(bytes, start);

        const offset = ((layout.base ?? 0) + start).toString(16);
        const digits = (layout.startsWith ?? '') + toHex(bytes) + (layout.adds ?? '');
        equal(summarize(parseDump(text)), [`${offset}:${digits}`], text);
      }
    });
  }

  test('says when offsets are not in hex', () => {
    const rows = ['48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00', '61 64'];
    const baseOf = (offsets) =>
      parseDump(rows.map((row, i) => `${offsets[i]} ${row}`).join('\n')).offsetBase;
    equal(baseOf(['0000000', '0000010']), 16);
    equal(baseOf(['0000000', '0000016']), 10);
    equal(baseOf(['0000000', '0000020']), 8);
  });

  test('leaves a long repeat as a gap, so what follows can be seen', () => {
    const zeros = Array(8).fill('0000').join(' ');
    const dump = parseDump(`00000000: ${zeros}\n*\n00100000: 656e 64`);
    equal(summarize(dump), [`0:${'00'.repeat(16)}`, '100000:656e64']);
    equal(dump.repeatedBytes, 0);
  });

  test('checks the checksums in firmware files', () => {
    equal(parseDump(':0400000048656C6C77\n:0400040048656C6C00').wrongChecksums, [2]);
    equal(parseDump('S10801106164646564F4\nS1080110616464656400').wrongChecksums, [2]);
  });

  test('finds nothing in ordinary writing', () => {
    const lines = ['Hello there, how are you?', 'Error: size 1000 at line 12', 'a = b + c;'];
    for (const text of lines) {
      equal(summarize(parseDump(text)), [], text);
    }
  });

  test('never fails on junk', () => {
    const random = seededRandom(9);
    const marks = [...':*\n \t|-`{}[],\'"<>+%│┊'];
    const pieces = [...marks, '0x', '\\x', '  ', 'S1', 'db', '48', '0010', 'deadbeef', 'h', 'é', '9'];
    for (let i = 0; i < 5000; i++) {
      const text = Array.from({ length: random(40) }, () => pieces[random(pieces.length)]).join('');
      const { segments, byteCount } = parseDump(text);
      equal(segments.reduce((total, { bytes }) => total + bytes.length, 0), byteCount, text);
    }
  });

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
