// Tools write the same thing in many ways. This rewrites each line of a dump
// into one of two simple forms, "offset: values" or just "values", and drops
// lines that only decorate, such as borders and headings.

/** Lines with nothing in them to read. They're dropped without a mention. */
const DECORATION = [
  /^```/, // the edges of a Markdown code block
  /^[\s+\-=_|│┌┐└┘├┤┬┴┼─]+$/, // borders of a drawn table
  /^[0-9a-f]+\s+<[^>]*>:$/i, // objdump's function names: 0000000000401000 <main>:
  /^\d+:\d+(:\w+)?>/, // a WinDbg prompt, whose commands (db, dd) look like hex
];

/**
 * Rewrites, tried in order. Every one that matches is applied. A line has no
 * spaces around it by the time it gets here.
 */
const REWRITES = [
  // ---------- In front of the offset ----------

  // An email quote: > 0000: 48 65
  { pattern: /^(?:>\s*)+/, replacement: '' },
  // A date or time: 2024-01-02 10:11:12.123 or [10:11:12]
  { pattern: /^\[?\d{4}-\d{2}-\d{2}[T\s]+(?=\d{1,2}:)/, replacement: '' },
  { pattern: /^\[?\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?Z?\]?\s+/, replacement: '' },

  // ---------- Offsets ----------

  // A drawn table, as in hexyl and Netty: |00000000| 48 65 6c |Hel|
  {
    pattern: /^[|│]\s*([0-9a-f]{4,16})\s*[|│]([^|│]*)(?:[|│].*)?$/i,
    replacement: readTableRow,
  },
  // gdb: 0x7ffe10 <buffer+16>:
  { pattern: /^(0x[0-9a-f]+)\s*<[^>]*>:/i, replacement: '$1:' },
  // Mainframes: +0010
  { pattern: /^\+([0-9a-f]{1,16})\s+/i, replacement: '$1: ' },
  // WinDbg and z/OS split long addresses: 00007ff6`1a2b3c40 or 00000001_0000a000
  { pattern: /^([0-9a-f]{1,8})[_`]([0-9a-f]{8})\.?\s+/i, replacement: '$1$2: ' },
  // z/OS: 0000a000.
  { pattern: /^([0-9a-f]{4,16})\.\s+/i, replacement: '$1: ' },
  // openssl: 0010 - 48 65
  { pattern: /^([0-9a-f]{4,16})\s+-\s+(?=[0-9a-f]{2})/i, replacement: '$1: ' },
  // readelf: 0x00002000 48656c6c
  { pattern: /^0x([0-9a-f]{4,16})\s+(?=[0-9a-f]{2,8}\s)/i, replacement: '$1: ' },
  // DOS debug has a segment, then the offset: 0B3F:0100 48 65
  { pattern: /^[0-9a-f]{4}:([0-9a-f]{4})\s+(?=[0-9a-f]{2}[\s-])/i, replacement: '$1: ' },
  // IDA has a section name, then the address: .text:00401000 48 65
  {
    pattern: /^[.$@\w]*[g-z_.$@][.$@\w]*:([0-9a-f]{4,16})\s+(?=[0-9a-f]{2})/i,
    replacement: '$1: ',
  },

  // ---------- Around the values, or between them ----------

  // objdump -d puts each instruction after a tab: 401001:\t48 89 e5 \tmov %rsp,%rbp
  { pattern: /^([0-9a-f]+:)\t((?:[0-9a-f]{2,8} )+)\s*\t.*$/i, replacement: '$1 $2' },
  // Node.js: <Buffer 48 65 6c>
  { pattern: /^.*<Buffer((?: [0-9a-f]{2})+)[^>]*>.*$/i, replacement: '$1' },
  // SQL: x'4865'
  { pattern: /^x'([0-9a-f]+)'$/i, replacement: '$1' },
  // WinDbg's 64-bit values: 00000000`00000001
  { pattern: /([0-9a-f]{8})`(?=[0-9a-f]{8}(\s|$))/gi, replacement: '$1' },
  // A URL: %48%65
  { pattern: /^(?:%[0-9a-f]{2})+$/i, replacement: (line) => line.replaceAll('%', ' ') },
  // Pairs joined up: 48:65:6c or 48-65-6c
  { pattern: /^(?:[0-9a-f]{2}[:-])+[0-9a-f]{2}[:-]?$/i, replacement: splitPairs },
  // Assembly: db 48h, 65h or .byte $48,$65
  {
    pattern: /^(?:\S+\s+)?\.?(?:d[bwdq]|dc\.[bwl]|byte|word|long|quad)\s+(.*)$/i,
    replacement: readAssembly,
  },
  // Source code: 0x48, 0x65, /* He */
  { pattern: /^.*0x.*$/i, replacement: removeComments },
];

function readTableRow(_, offset, values) {
  return `${offset}: ${values.replaceAll('┊', ' ')}`;
}

/** "48:65" on its own is as likely an offset and a byte, so it takes three pairs or dashes. */
function splitPairs(line) {
  const isOffset = /^[0-9a-f]{2}:[0-9a-f]{2}$/i.test(line);
  return isOffset ? line : line.replace(/[:-]/g, ' ');
}

/** "db 48h, 0C0h" or ".byte $48,$65". Without a mark the values are decimal, so they're left. */
function readAssembly(line, list) {
  const values = list.replace(/;.*$/, '').split(',').map((value) => value.trim());
  const digits = values.map(
    (value) => value.match(/^(?:\$|&h)([0-9a-f]+)$|^([0-9][0-9a-f]*)h$/i)?.slice(1).join('') ?? '',
  );
  if (!digits.every(Boolean)) return line;
  // A value that starts with a letter gets an extra 0: 0C0h.
  return digits.map((value) => (value.length % 2 ? value.replace(/^0/, '') : value)).join(' ');
}

function removeComments(line) {
  return line.replace(/\/\*.*?\*\//g, ' ').replace(/\s\/\/.*$/, '');
}

/** Returns the line in its simple form, or null if it's only decoration. */
export function tidyLine(line) {
  let tidied = line.trim();
  for (const { pattern, replacement } of REWRITES) {
    tidied = tidied.replace(pattern, replacement).trim();
  }
  return DECORATION.some((pattern) => pattern.test(tidied)) ? null : tidied;
}

/**
 * Is this a heading that numbers the columns, such as "00 01 02 03" or
 * "Offset(h) 0 1 2 3"? Data can count up too, so this only means something in a
 * dump where the other lines have offsets and this one doesn't.
 */
export function numbersColumns(line) {
  const numbers = line
    .replace(/^(offset|address|addr)(\(\w\))?/i, '')
    .split(/[\s+|]+/)
    .filter(Boolean);

  let count = 0;
  const step = parseInt(numbers[1], 16);
  while (/^[0-9a-f]{1,2}$/i.test(numbers[count]) && parseInt(numbers[count], 16) === count * step) {
    count++;
  }
  return count >= 4 && step > 0;
}
