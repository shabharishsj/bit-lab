// A number read as a count of bytes, from KB up to EB. A kilobyte here is
// 1024 bytes, as in memory sizes and file offsets. A full 64-bit number is 16 EB.

export const UNITS = [
  { name: 'KB', bytes: 1n << 10n },
  { name: 'MB', bytes: 1n << 20n },
  { name: 'GB', bytes: 1n << 30n },
  { name: 'TB', bytes: 1n << 40n },
  { name: 'PB', bytes: 1n << 50n },
  { name: 'EB', bytes: 1n << 60n },
];

const DECIMALS = 3;
const SCALE = 10n ** BigInt(DECIMALS);

/** 1234567 becomes "1,234,567". */
export const withCommas = (value) => value.toString().replace(/\B(?=(\d{3})+$)/g, ',');

/** "1 byte", "4,096 bytes". */
export const formatBytes = (bytes) => `${withCommas(bytes)} ${bytes === 1n ? 'byte' : 'bytes'}`;

/**
 * `bytes` in a unit, to at most three decimals. Returns { text, isExact },
 * where `isExact` is false when the decimals were rounded.
 */
export function inUnit(bytes, unitBytes) {
  const thousandths = bytes * SCALE;
  const isExact = thousandths % unitBytes === 0n;
  const rounded = (thousandths * 2n + unitBytes) / (2n * unitBytes); // half rounds up

  const whole = rounded / SCALE;
  const decimals = (rounded % SCALE).toString().padStart(DECIMALS, '0').replace(/0+$/, '');
  return { text: withCommas(whole) + (decimals ? `.${decimals}` : ''), isExact };
}

/** The largest unit that holds at least one whole of itself, or bytes. */
export function formatSize(bytes) {
  const unit = UNITS.findLast(({ bytes: unitBytes }) => bytes >= unitBytes);
  if (!unit) return formatBytes(bytes);
  const { text, isExact } = inUnit(bytes, unit.bytes);
  return `${isExact ? '' : '≈'}${text} ${unit.name}`;
}

/**
 * The size in its best unit and the units on either side, such as
 * "2,048 GB, 2 TB, ≈0.002 PB". Sizes under 1 KB show only KB.
 */
export function formatNearbyUnits(bytes) {
  const best = Math.max(0, UNITS.findLastIndex(({ bytes: unitBytes }) => bytes >= unitBytes));
  return UNITS.slice(Math.max(0, best - 1), best + 2)
    .map(({ name, bytes: unitBytes }) => ({ name, ...inUnit(bytes, unitBytes) }))
    .filter(({ text }, i) => i === 0 || text !== '0')
    .map(({ name, text, isExact }) => `${isExact ? '' : '≈'}${text} ${name}`);
}

/**
 * Read sizes such as "4 KB", "1.5mb", "2 T" or "4,096". Returns a count of
 * bytes, or null if the text isn't a size or isn't a whole number of bytes.
 */
export function parseSize(text) {
  const match = text
    .trim()
    .match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*([kmgtpe]i?b?|bytes?|b)?$/i);
  if (!match) return null;

  const [, whole, decimals = '', unitText = 'b'] = match;
  const letter = unitText[0].toLowerCase();
  const unit = UNITS.find(({ name }) => name[0].toLowerCase() === letter);
  const unitBytes = letter === 'b' ? 1n : unit.bytes;

  const scale = 10n ** BigInt(decimals.length);
  const scaledBytes = BigInt(whole.replace(/,/g, '') + decimals) * unitBytes;
  return scaledBytes % scale === 0n ? scaledBytes / scale : null;
}
