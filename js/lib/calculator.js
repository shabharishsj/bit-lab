// A small integer calculator with C's operators and precedence.
//
// Every step is worked out twice. `exact` is the true answer, which may go below
// zero or past the chosen width. `wrapped` keeps only `width` bits after each
// step, as unsigned C code would, and is null once that has no answer.

import { maxValue, toUnsigned } from './numbers.js';

const MAX_LENGTH = 2000;
const MAX_BITS = 128;

const OPERATORS = {
  '|': { precedence: 1, apply: (a, b) => a | b },
  '^': { precedence: 2, apply: (a, b) => a ^ b },
  '&': { precedence: 3, apply: (a, b) => a & b },
  '<<': { precedence: 4, apply: (a, b) => a << b, isShift: true },
  '>>': { precedence: 4, apply: (a, b) => a >> b, isShift: true },
  '+': { precedence: 5, apply: (a, b) => a + b },
  '-': { precedence: 5, apply: (a, b) => a - b },
  '*': { precedence: 6, apply: (a, b) => a * b },
  '/': { precedence: 6, apply: (a, b) => a / b, isDivision: true },
  '%': { precedence: 6, apply: (a, b) => a % b, isDivision: true },
};

const UNARY = {
  '+': (value) => value,
  '-': (value) => -value,
  '~': (value) => ~value,
};

// A number or name, possibly with dots and commas in it, then << and >>, then
// any other single character.
const TOKEN = /[\p{L}\p{N}_][\p{L}\p{N}_.]*(?:,[\p{L}\p{N}_]+)*|<<|>>|\S/gu;
const STARTS_WORD = /^[\p{L}\p{N}_]/u;
const UNSUPPORTED = /&&|\|\||\*\*|>>>|\/[/*]|[=!<>]=|(?<!<)<(?!<)|(?<!>)>(?!>)/;

export class CalculationError extends Error {
  /**
   * `incomplete` means the person is probably still typing.
   * `tooWide` is a number that would fit if the width were larger.
   */
  constructor(message, { incomplete = false, tooWide = null } = {}) {
    super(message);
    this.incomplete = incomplete;
    this.tooWide = tooWide;
  }
}

function parseLiteral(text) {
  const plain = text.replace(/_/g, '');

  const literal = plain.match(
    /^(0x[0-9a-f]+|0b[01]+|0o[0-7]+|0+|[1-9]\d*)[ul]{0,3}$/i,
  );
  if (literal) return BigInt(literal[1].toLowerCase());
  if (/^[1-9]\d{0,2}(,\d{3})+$/.test(plain)) return BigInt(plain.replace(/,/g, ''));

  if (/^0\d+[ul]*$/i.test(plain)) {
    throw new CalculationError(
      `${text} starts with 0, which means octal in C. Remove the 0, or write 0o for octal.`,
    );
  }
  if (/^[0-9a-f]+$/i.test(plain)) {
    throw new CalculationError(`If ${text} is hex, write 0x${text}.`);
  }
  throw new CalculationError(
    /^\d/.test(plain)
      ? `${text} isn't a valid number.`
      : `Only numbers work here, not ${text}.`,
  );
}

/** Symbols people paste from documents, and endings such as ";" or "=". */
const normalize = (text) =>
  text
    .replace(/[×∗]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/[\s;=]+$/, '');

function tokenize(source, width) {
  if (source.length > MAX_LENGTH) {
    throw new CalculationError(`That's too long. Use up to ${MAX_LENGTH} characters.`);
  }
  const unsupported = source.match(UNSUPPORTED);
  if (unsupported) throw new CalculationError(`${unsupported[0]} isn't supported here.`);

  return Array.from(source.matchAll(TOKEN), ([text]) => {
    if (!STARTS_WORD.test(text)) {
      if (OPERATORS[text] || '~()'.includes(text)) return text;
      throw new CalculationError(`${text} isn't supported here.`);
    }
    if (/^0[xbo]$/i.test(text) && source.endsWith(text)) {
      throw new CalculationError('Finish the number to see the answer.', { incomplete: true });
    }
    const value = parseLiteral(text);
    if (value > maxValue(width)) {
      throw new CalculationError(`${text} needs more than ${width} bits.`, { tooWide: value });
    }
    return value;
  });
}

function applyOperator(symbol, left, right, width) {
  const { apply, isShift, isDivision } = OPERATORS[symbol];

  if (isDivision && right.exact === 0n) {
    throw new CalculationError("You can't divide by 0.");
  }
  if (isShift && (right.exact < 0n || right.exact >= BigInt(width))) {
    throw new CalculationError(`At ${width} bits you can shift by 0 to ${width - 1} places.`);
  }

  const exact = apply(left.exact, right.exact);
  if (exact > maxValue(MAX_BITS) || exact < -maxValue(MAX_BITS)) {
    throw new CalculationError(`A step needs more than ${MAX_BITS} bits.`);
  }

  // The wrapped operand can be zero or too large even when the exact one isn't.
  const hasWrapped =
    left.wrapped !== null &&
    right.wrapped !== null &&
    !(isDivision && right.wrapped === 0n) &&
    !(isShift && right.wrapped >= BigInt(width));

  return {
    exact,
    wrapped: hasWrapped ? toUnsigned(apply(left.wrapped, right.wrapped), width) : null,
  };
}

/**
 * Work out an expression such as "(0x1234 >> 4) & 0xff".
 * Returns { exact, wrapped } or throws a CalculationError.
 */
export function evaluate(text, width) {
  const tokens = tokenize(normalize(text), width);
  let position = 0;

  function parseOperand() {
    const token = tokens[position++];

    if (token === undefined) {
      const message =
        position > 1
          ? 'Add a number to see the answer.'
          : 'Type a calculation, such as 0x7f20 + 0x1c8.';
      throw new CalculationError(message, { incomplete: true });
    }
    if (typeof token === 'bigint') return { exact: token, wrapped: token };

    if (token === '(') {
      const inside = parseExpression(1);
      if (tokens[position] === undefined) {
        throw new CalculationError('Close the bracket to see the answer.', { incomplete: true });
      }
      position++;
      return inside;
    }
    if (token === ')') {
      if (tokens[position - 2] === '(') {
        throw new CalculationError("There's nothing inside the brackets.");
      }
      throw new CalculationError(
        position > 1
          ? 'A number is missing before ).'
          : "There's a ) without a ( before it.",
      );
    }

    const unary = UNARY[token];
    if (!unary) throw new CalculationError(`A number is missing before ${token}.`);
    const { exact, wrapped } = parseOperand();
    return {
      exact: unary(exact),
      wrapped: wrapped === null ? null : toUnsigned(unary(wrapped), width),
    };
  }

  // Precedence climbing: take operators that bind at least as tightly as `minimum`.
  function parseExpression(minimum) {
    let left = parseOperand();
    for (;;) {
      const token = tokens[position];
      if (token === undefined || token === ')') return left;

      const operator = OPERATORS[token];
      if (!operator) {
        const next = typeof token === 'bigint' ? 'the second of two numbers' : token;
        throw new CalculationError(`Something like + is missing before ${next}.`);
      }
      if (operator.precedence < minimum) return left;

      position++;
      const right = parseExpression(operator.precedence + 1);
      left = applyOperator(token, left, right, width);
    }
  }

  const answer = parseExpression(1);
  if (position < tokens.length) {
    throw new CalculationError("There's a ) without a ( before it.");
  }
  return answer;
}
