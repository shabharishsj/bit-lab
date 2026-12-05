import {
  parseEditableText,
  replaceHiddenBytes,
  splitRuns,
  toEditableText,
  toPlainText,
} from '../js/lib/dump-text.js';
import { describe, equal, seededRandom } from './harness.js';

const bytesOf = (text) => Array.from(text, (character) => character.charCodeAt(0));

describe('Dump text', (test) => {
  test('keeps every byte through text and back', () => {
    const everyByte = Array.from({ length: 256 }, (_, i) => i);
    equal(parseEditableText(toEditableText(everyByte)).bytes, everyByte);

    const random = seededRandom(6);
    for (let i = 0; i < 1000; i++) {
      const bytes = Array.from({ length: random(50) }, () =>
        random(2) ? random(256) : [9, 10, 13, 65][random(4)],
      );
      equal(parseEditableText(toEditableText(bytes)).bytes, bytes);
    }
  });

  test('keeps the bytes around an edit', () => {
    const text = toEditableText([0x41, 0x00, 0xff, 0x42]);
    equal(parseEditableText(`${text}!`).bytes, [0x41, 0x00, 0xff, 0x42, 0x21]);
    equal(parseEditableText(text.replace('A', 'XY')).bytes, [0x58, 0x59, 0x00, 0xff, 0x42]);
  });

  test("refuses what isn't ASCII", () => {
    for (const text of ['café', '“quoted”', '·', '\x01', '😀']) {
      equal(parseEditableText(text), null, text);
    }
  });

  test('shows a newline only at the end of some text', () => {
    equal(toPlainText(bytesOf('one\r\ntwo\n')), 'one\ntwo\n');
    equal(toPlainText([0, 10, 65]), '..A');
    equal(replaceHiddenBytes(toEditableText([65, 0, 66]), '.'), 'A.B');
  });

  test('cuts runs at words, and where text starts or ends', () => {
    const runs = splitRuns([65, 66, 67, 0, 0, 68], 2);
    equal(
      runs.map(({ start, end, text }) => `${start}-${end} ${text}`),
      ['0-2 AB', '2-3 C', '3-4 ·', '4-5 ·', '5-6 D'],
    );
  });
});
