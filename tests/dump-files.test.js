import { findDumpText } from '../js/lib/dump-files.js';
import { describe, equal } from './harness.js';

const DUMP = '00000000: 4865 6c6c 6f2c 2077 6f72 6c64 2100 0000  Hello, world!...\n';
const encode = (text) => new TextEncoder().encode(text);
const encodeUtf16 = (text) =>
  new Uint8Array([0xff, 0xfe, ...Array.from(text).flatMap((letter) => [letter.charCodeAt(0), 0])]);

describe('Files', (test) => {
  test('finds a dump saved as text', () => {
    equal(findDumpText(encode(DUMP)), DUMP);
    equal(findDumpText(encodeUtf16(DUMP)), DUMP);
  });

  test('leaves other files as bytes', () => {
    const files = [
      encode('Dear all,\nThe cafe was added to the list.\nSee you there.\n'),
      new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0]),
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]),
    ];
    for (const bytes of files) equal(findDumpText(bytes), null);
  });

  test('reads a dump that was cut off in the middle of a letter', () => {
    const bytes = encode(`${DUMP}é`);
    equal(findDumpText(bytes.slice(0, -1)), DUMP);
  });
});
