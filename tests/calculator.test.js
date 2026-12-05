import { CalculationError, evaluate } from '../js/lib/calculator.js';
import { describe, equal, matches, seededRandom } from './harness.js';

const answer = (text, width = 32) => evaluate(text, width).exact;

/** The CalculationError an expression gives, or null if it has an answer. */
function errorFrom(text, width = 32) {
  try {
    evaluate(text, width);
    return null;
  } catch (error) {
    if (error instanceof CalculationError) return error;
    throw error;
  }
}

describe('Calculator', (test) => {
  test('follows C for order and division', () => {
    for (const [text, value] of [
      ['0x7f20 + 0x1c8', 0x80e8n],
      ['(0x1234 >> 4) & 0xff', 0x23n],
      ['1 << 4 + 1', 32n],
      ['1 | 2 ^ 3 & 2', 1n],
      ['10 - 4 - 3', 3n],
      ['-7 / 2', -3n],
      ['-7 % 2', -1n],
      ['~0', -1n],
      ['- -5', 5n],
      ['64 * 1024 - 1;', 65535n],
      ['6 × 7 =', 42n],
      ['1,024 * 2', 2048n],
    ]) {
      equal(answer(text), value, text);
    }
  });

  test('agrees with JavaScript on thousands of random expressions', () => {
    // JavaScript's BigInt operators have the same precedence as C's.
    const random = seededRandom(3);
    const operators = ['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>'];

    const randomExpression = (depth) => {
      if (depth === 0 || random(4) === 0) return String(random(2) ? random(20) : random(60000));
      const left = randomExpression(depth - 1);
      const right = randomExpression(depth - 1);
      const expression = `${left} ${operators[random(operators.length)]} ${right}`;
      return [`(${expression})`, `~(${expression})`, expression, expression][random(4)];
    };

    let compared = 0;
    for (let i = 0; i < 6000; i++) {
      const text = randomExpression(3);
      if (errorFrom(text, 64)) continue; // divided by 0, or shifted too far
      const expected = new Function(`return ${text.replace(/\d+/g, '$&n')}`)();
      equal(answer(text, 64), expected, text);
      compared++;
    }
    equal(compared > 2000, true, `only ${compared} could be compared`);
  });

  test('also works out what unsigned C code would get', () => {
    equal(evaluate('0xffffffff + 1', 32), { exact: 0x100000000n, wrapped: 0n });
    equal(evaluate('0 - 1', 8), { exact: -1n, wrapped: 255n });
    equal(evaluate('~0xff >> 4', 32), { exact: -16n, wrapped: 0xffffff0n });
    equal(evaluate('1 / (255 + 1)', 8), { exact: 0n, wrapped: null }); // C divides by 0
  });

  test('knows when someone is still typing', () => {
    for (const text of ['', '5 +', '(5 + 3', '0x', '-']) {
      equal(errorFrom(text).incomplete, true, text);
    }
  });

  test('explains what is wrong', () => {
    for (const [text, message] of [
      ['010 + 1', /octal/],
      ['7f20 + 1', /write 0x7f20/],
      ['12 34', /missing before the second/],
      ['5 + * 3', /missing before \*/],
      ['()', /nothing inside/],
      ['5)', /without a \(/],
      ['a && b', /&& isn't supported/],
      ['1 < 2', /< isn't supported/],
      ['size * 2', /not size/],
      ['5 / 0', /divide by 0/],
      ['1 << 32', /shift by 0 to 31/],
      ['1'.repeat(3000), /too long/],
      ['constructor', /not constructor/],
    ]) {
      const error = errorFrom(text);
      matches(error.message, message);
      equal(error.incomplete, false, text);
    }
    equal(errorFrom('300 + 1', 8).tooWide, 300n);
  });

  test('copes with deep nesting', () => {
    equal(answer(`${'('.repeat(900)}5${')'.repeat(900)}`), 5n);
    equal(answer(`${'-'.repeat(1900)}5`), 5n);
  });
});
