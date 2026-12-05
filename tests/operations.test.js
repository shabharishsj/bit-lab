import { OPERATIONS, largestAmount, parseMask } from '../js/lib/operations.js';
import { describe, equal, seededRandom } from './harness.js';

// The slow and obvious way to do each operation, on an array of bits with the
// highest first.
const zeros = (count) => Array(count).fill(0);
const replaceBit = (bits, position, change) =>
  bits.map((bit, i) => (i === bits.length - 1 - position ? change(bit) : bit));

const BIT_BY_BIT = {
  and: (a, b) => a.map((bit, i) => (bit && b[i] ? 1 : 0)),
  or: (a, b) => a.map((bit, i) => (bit || b[i] ? 1 : 0)),
  xor: (a, b) => a.map((bit, i) => (bit !== b[i] ? 1 : 0)),
  not: (a) => a.map((bit) => 1 - bit),
  shl: (a, places) => [...a, ...zeros(places)].slice(places),
  shr: (a, places) => [...zeros(places), ...a].slice(0, a.length),
  sar: (a, places) => [...zeros(places).fill(a[0]), ...a].slice(0, a.length),
  rol: (a, places) => [...a.slice(places), ...a.slice(0, places)],
  ror: (a, places) => [...a.slice(a.length - places), ...a.slice(0, a.length - places)],
  set: (a, position) => replaceBit(a, position, () => 1),
  clear: (a, position) => replaceBit(a, position, () => 0),
  flip: (a, position) => replaceBit(a, position, (bit) => 1 - bit),
};

const toNumber = (bits) => BigInt(`0b${bits.join('')}`);

describe('Bit operations', (test) => {
  test('every operation has a slow version to compare with', () => {
    equal(Object.keys(BIT_BY_BIT), Object.keys(OPERATIONS));
  });

  for (const name of Object.keys(OPERATIONS)) {
    test(`${name} gives the same as working bit by bit`, () => {
      const random = seededRandom(4);
      for (const width of [8, 16, 32, 64]) {
        const randomBits = () => Array.from({ length: width }, () => random(2));
        const largest = largestAmount(name, width);
        const rounds = largest === null ? 50 : largest + 1; // every possible amount

        for (let round = 0; round < rounds; round++) {
          const first = randomBits();
          const second = largest === null ? randomBits() : round;
          const secondValue = largest === null ? toNumber(second) : BigInt(round);
          equal(
            OPERATIONS[name].apply(toNumber(first), secondValue, width),
            toNumber(BIT_BY_BIT[name](first, second)),
            `${first.join('')} ${name} ${secondValue} at ${width} bits`,
          );
        }
      }
    });
  }

  test('builds masks from ranges', () => {
    for (const [text, mask] of [
      ['11:4', 0xff0n],
      ['4:11', 0xff0n],
      ['[7-0]', 0xffn],
      ['15:12, 3', 0xf008n],
      ['63:0', 0xffffffffffffffffn],
      ['0', 1n],
      ['64', null],
      ['5:', null],
      ['a', null],
      ['', null],
    ]) {
      equal(parseMask(text), mask, text);
    }
  });
});
