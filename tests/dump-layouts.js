// Writes bytes the way real tools do, so the reader can be tested on random data
// and not only on the fixed examples.

import { byteToHex, isPrintable } from '../js/lib/bytes.js';

const ROW = 16;

const toText = (bytes, filler = '.') =>
  bytes.map((byte) => (isPrintable(byte) ? String.fromCharCode(byte) : filler)).join('');

const groupBy = (bytes, size) =>
  Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) =>
    bytes.slice(i * size, (i + 1) * size).map(byteToHex).join(''),
  );

const toPairs = (bytes) => groupBy(bytes, 1).join(' ');

const hexOffset = (digits) => (offset) => offset.toString(16).padStart(digits, '0');

/** One line for every 16 bytes. */
const layOut = (bytes, start, writeRow) =>
  Array.from({ length: Math.ceil(bytes.length / ROW) }, (_, i) =>
    writeRow(bytes.slice(i * ROW, (i + 1) * ROW), start + i * ROW),
  );

/** Offset, values and text with fixed widths, which is how most tools do it. */
const columns =
  ({ offset, group = 1, gap = '  ', text = toText, middle = ' ' }) =>
  (bytes, start) =>
    layOut(bytes, start, (row, at) => {
      const values = groupBy(row, group);
      const half = ROW / group / 2;
      const left = values.slice(0, half).join(' ');
      const right = values.slice(half).join(' ');
      const width = (ROW / group) * (group * 2 + 1) + middle.length - 2;
      const body = right ? left + middle + right : left;
      return `${offset(at)}${body.padEnd(width)}${gap}${text(row)}`;
    }).join('\n');

const address = hexOffset(8);

/**
 * Each layout is a function from bytes and the offset of the first one to text.
 * The ones that can't show where they start have `startsAtZero`.
 */
export const DUMP_LAYOUTS = {
  xxd: { write: columns({ offset: (at) => `${address(at)}: `, group: 2 }) },
  'xxd -g1': { write: columns({ offset: (at) => `${address(at)}: ` }) },
  'xxd -g4': { write: columns({ offset: (at) => `${address(at)}: `, group: 4 }) },
  'hexdump -C': {
    write: (bytes, start) => {
      const write = columns({
        offset: (at) => `${address(at)}  `,
        middle: '  ',
        text: (row) => `|${toText(row)}|`,
      });
      return `${write(bytes, start)}\n${address(start + bytes.length)}`;
    },
  },
  'od -t x1, in octal': {
    write: (bytes, start) => {
      const offset = (at) => at.toString(8).padStart(7, '0');
      const rows = layOut(bytes, start, (row, at) => `${offset(at)} ${toPairs(row)}`);
      return [...rows, offset(start + bytes.length)].join('\n');
    },
  },
  'od -A d, in decimal': {
    write: (bytes, start) => {
      const offset = (at) => String(at).padStart(7, '0');
      const rows = layOut(bytes, start, (row, at) => `${offset(at)} ${toPairs(row)}`);
      return [...rows, offset(start + bytes.length)].join('\n');
    },
  },
  openssl: {
    write: columns({ offset: (at) => `${hexOffset(4)(at)} - `, middle: '-', gap: '   ' }),
  },
  WinDbg: {
    write: columns({ offset: (at) => `00007ff6\`${address(at)}  `, middle: '-' }),
    base: 0x7ff600000000,
  },
  'PowerShell Format-Hex': {
    write: (bytes, start) => {
      const heading = `           ${toPairs(Array.from({ length: ROW }, (_, i) => i))}`;
      return `${heading}\n\n${columns({ offset: (at) => `${address(at)}   ` })(bytes, start)}`;
    },
  },
  certutil: {
    write: columns({ offset: (at) => `${hexOffset(4)(at)}\t`, middle: '  ', gap: '   ' }),
  },
  Wireshark: { write: columns({ offset: (at) => `${hexOffset(4)(at)}   `, gap: '   ' }) },
  IDA: { write: columns({ offset: (at) => `.text:${address(at)}  `, middle: '  ' }) },
  'the kernel log': {
    write: columns({ offset: (at) => `[   12.345678] feed: ${address(at)}: ` }),
  },
  Netty: {
    write: (bytes, start) =>
      layOut(
        bytes,
        start,
        (row, at) =>
          `|${address(at)}| ${toPairs(row).padEnd(48)}|${toText(row).padEnd(ROW)}|`,
      ).join('\n'),
  },
  'objdump -s': {
    write: (bytes, start) =>
      `Contents of section .data:\n${columns({
        offset: (at) => ` ${hexOffset(4)(at)} `,
        group: 4,
      })(bytes, start)}`,
  },
  'gdb x/xb': {
    write: (bytes, start) =>
      layOut(bytes, start, (row, at) => {
        const values = groupBy(row, 1).map((value) => `0x${value}`);
        return [`0x${address(at)} <data+${at}>:`, ...values].join('\t');
      }).join('\n'),
  },
  'a C array': {
    write: (bytes) => {
      const values = groupBy(bytes, 1).map((value) => `0x${value}`);
      return `const uint8_t data[] = {\n  ${values.join(', ')}, 0x00\n};`;
    },
    startsAtZero: true,
    adds: '00',
  },
  'a Python bytes string': {
    write: (bytes) =>
      `b'\\x00${bytes
        .map((byte) => {
          const character = String.fromCharCode(byte);
          if (character === "'" || character === '\\') return `\\${character}`;
          return isPrintable(byte) ? character : `\\x${byteToHex(byte)}`;
        })
        .join('')}'`,
    startsAtZero: true,
    startsWith: '00',
  },
  'bytes with no offsets': {
    write: (bytes) => layOut(bytes, 0, toPairs).join('\n'),
    startsAtZero: true,
  },
  'pairs with dashes': {
    write: (bytes) => groupBy(bytes, 1).join('-'),
    startsAtZero: true,
  },
};
