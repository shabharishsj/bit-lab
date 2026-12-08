// The Calculate panel.

import { CalculationError, evaluate } from '../lib/calculator.js';
import {
  TOOL_WIDTHS,
  WIDTHS,
  maxValue,
  minSigned,
  toBinaryGroups,
  toUnsigned,
  widthFor,
} from '../lib/numbers.js';
import { loadPanel, onFormatChange, savePanel } from '../state.js';
import { openInConverter } from './converter.js';
import {
  byId,
  connectChoices,
  copyText,
  escapeHtml,
  formatHex,
  on,
  onEnter,
  resizeFields,
} from './dom.js';

let width = 32;
let result = null; // { value, width }
let markWidth;

const input = () => byId('calculator-input');

/** Run the calculation. Returns { answer, resultWidth } or { error }. */
function calculate() {
  try {
    const answer = evaluate(input().value, width);
    const resultWidth = WIDTHS.find(
      (bits) =>
        bits >= width && answer.exact <= maxValue(bits) && answer.exact >= minSigned(bits),
    );
    if (!resultWidth) throw new CalculationError('The answer needs more than 128 bits.');
    return { answer, resultWidth };
  } catch (error) {
    if (error instanceof CalculationError) return { error };
    throw error;
  }
}

/** Explain when C would give a different answer, or none. */
function describeWrapping({ wrapped }, value, resultWidth) {
  const wrappedAnswer =
    wrapped === null ? 'there is no answer' : `the answer is 0x${formatHex(wrapped)}`;

  if (resultWidth > width) {
    return (
      `This doesn't fit in ${width} bits, so it's shown at ${resultWidth}. ` +
      `If every step keeps only ${width} bits, ${wrappedAnswer}.`
    );
  }
  if (wrapped !== value) {
    return (
      `A step goes below 0 or past ${width} bits. ` +
      `If every step keeps only ${width} unsigned bits, ${wrappedAnswer}.`
    );
  }
  return '';
}

function drawAnswer(answer, resultWidth) {
  const value = toUnsigned(answer.exact, resultWidth);
  result = { value, width: resultWidth };

  const rows = [['Decimal', answer.exact]];
  if (answer.exact < 0n) rows.push(['Unsigned', value]);
  rows.push(['Binary', toBinaryGroups(value, resultWidth)]);

  const note = describeWrapping(answer, value, resultWidth);
  byId('calculator-output').innerHTML = `
    <strong>0x${formatHex(value)}</strong>
    <dl class="result-rows">
      ${rows.map(([name, text]) => `<dt>${name}</dt><dd>${text}</dd>`).join('')}
    </dl>
    ${note && `<p class="error">${note}</p>`}`;
}

function drawCalculator() {
  savePanel('calculator', { text: input().value, width });
  markWidth(width);

  const { answer, resultWidth, error } = calculate();
  input().setAttribute('aria-invalid', Boolean(error) && !error.incomplete);
  byId('copy-calculation').disabled = Boolean(error);
  byId('open-calculation').disabled = Boolean(error);
  resizeFields();

  if (error) {
    result = null;
    const className = error.incomplete ? '' : ' class="error"';
    byId('calculator-output').innerHTML = `<p${className}>${escapeHtml(error.message)}</p>`;
    return;
  }
  drawAnswer(answer, resultWidth);
}

/** A number too big for the width moves on to a width that holds it. */
function widenForInput() {
  for (;;) {
    const tooWide = calculate().error?.tooWide;
    const wider = tooWide && widthFor(tooWide, width + 1, TOOL_WIDTHS);
    if (!wider) return;
    width = wider;
  }
}

// ---------- Symbol buttons and examples ----------

/** Insert text the way typing does, so Ctrl+Z still works. */
function typeText(text, start, end) {
  const field = input();
  field.focus({ preventScroll: true });
  field.setSelectionRange(start, end);
  if (!document.execCommand('insertText', false, text)) {
    field.setRangeText(text, start, end, 'end');
    field.dispatchEvent(new Event('input'));
  }
}

function typeSymbol(symbol) {
  const { value, selectionStart: start, selectionEnd: end } = input();
  const selected = value.slice(start, end);

  // Brackets go around what's selected, and so does ~.
  if (symbol === '()' || (symbol === '~' && selected)) {
    typeText(`${symbol === '~' ? '~' : ''}(${selected})`, start, end);
    if (!selected) input().setSelectionRange(start + 1, start + 1);
    return;
  }
  if (symbol === '~') {
    typeText(symbol, end, end);
    return;
  }

  // The others go after it, with one space on each side.
  const needsSpace = end > 0 && !/\s$/.test(value.slice(0, end));
  const spacesAfter = value.slice(end).match(/^\s*/)[0].length;
  typeText(`${needsSpace ? ' ' : ''}${symbol} `, end, end + spacesAfter);
}

// ---------- Setting up ----------

export function setUpCalculator() {
  const saved = loadPanel('calculator');
  if (typeof saved.text === 'string') input().value = saved.text;
  if (TOOL_WIDTHS.includes(saved.width)) width = saved.width;
  input().setSelectionRange(input().value.length, input().value.length);

  markWidth = connectChoices('data-calculator-width', (chosen) => {
    width = Number(chosen);
    drawCalculator();
  });

  input().addEventListener('input', () => {
    widenForInput();
    drawCalculator();
  });
  onEnter(input(), () => input().select());

  on('calculator-symbols', 'click', (event) => {
    const button = event.target.closest('[data-symbol]');
    if (button) typeSymbol(button.dataset.symbol);
  });
  on('calculator-examples', 'click', (event) => {
    const button = event.target.closest('[data-example]');
    if (!button) return;
    typeText(button.dataset.example, 0, input().value.length);
    input().blur();
  });

  on('copy-calculation', 'click', (event) =>
    copyText(`0x${formatHex(result.value)}`, event.currentTarget),
  );
  on('open-calculation', 'click', () => openInConverter(result.value, result.width));

  onFormatChange(drawCalculator);
  drawCalculator();
}
