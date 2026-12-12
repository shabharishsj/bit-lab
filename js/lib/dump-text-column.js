// Most dumps repeat their bytes as text on the right. That text has to go, but
// it can look like hex itself ("added" or "face"), so it's only removed when it
// matches the bytes before it.

export const isHexBytes = (text) => /^(0x)?([0-9a-f]{2})+$/i.test(text);
export const hexToBytes = (digits) =>
  (digits.match(/../g) ?? []).map((pair) => parseInt(pair, 16));
export const withoutPrefix = (text) => text.replace(/^0x/i, '');
export const splitValues = (text) => text.split(/[\s,]+/).filter(Boolean);

// Letters and digits in EBCDIC, the encoding in mainframe dumps. It's only used
// to spot their text column.
const EBCDIC = new Map();
for (const [start, characters] of [
  [0x81, 'abcdefghi'],
  [0x91, 'jklmnopqr'],
  [0xa2, 'stuvwxyz'],
  [0xc1, 'ABCDEFGHI'],
  [0xd1, 'JKLMNOPQR'],
  [0xe2, 'STUVWXYZ'],
  [0xf0, '0123456789'],
]) {
  [...characters].forEach((character, i) => EBCDIC.set(start + i, character));
}

const isLetterOrDigit = (character = '') => /[0-9a-z]/i.test(character);

/** Is `text` how these values look as characters? Their bytes may be in either order. */
export function isTextOf(text, values) {
  const groups = values.map((value) => hexToBytes(withoutPrefix(value)));
  const inOrder = groups.flat();
  const reversed = groups.flatMap((group) => group.slice().reverse());

  // Bytes that can't be shown may be any filler, but never a letter or digit.
  const matchesAscii = (byte, i) =>
    byte > 32 && byte < 127
      ? text[i] === String.fromCharCode(byte)
      : !isLetterOrDigit(text[i]);
  const matchesEbcdic = (byte, i) =>
    EBCDIC.has(byte) ? text[i] === EBCDIC.get(byte) : !isLetterOrDigit(text[i]);

  return [inOrder, reversed].some(
    (bytes) =>
      text.length <= bytes.length &&
      (bytes.every(matchesAscii) || bytes.every(matchesEbcdic)),
  );
}

export function removeTextColumn(line) {
  for (const gap of line.matchAll(/\s{2,}/g)) {
    const values = splitValues(line.slice(0, gap.index));
    if (!values.every(isHexBytes)) break;
    if (!values.length) continue;

    // The text can begin with spaces of its own, so try every start in the gap.
    const gapEnd = gap.index + gap[0].length;
    for (let start = gap.index + 1; start <= gapEnd; start++) {
      if (isTextOf(line.slice(start), values)) return line.slice(0, gap.index);
    }
  }
  return line.replace(/\s+(\|.{0,40}\||>.{0,40}<|\*.{0,40}\*)$/, '');
}
