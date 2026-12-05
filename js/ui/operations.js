// The Bit operations panel and the mask builder under it.

import {
  TOOL_WIDTHS,
  countOnes,
  maxValue,
  parseToWidth,
  toBinaryGroups,
  widthFor,
} from '../lib/numbers.js';
import { OPERATIONS, largestAmount, parseMask } from '../lib/operations.js';
import { loadPanel, onFormatChange, savePanel } from '../state.js';
import { openInConverter } from './converter.js';
import {
  byId,
  connectChoices,
  copyText,
  formatFullHex,
  formatHex,
  on,
  plural,
  showToast,
} from './dom.js';

const SAVED_FIELDS = ['first-number', 'second-number', 'amount', 'mask-ranges'];
const AMOUNT_LABELS = {
  shift: 'Places to shift',
  rotate: 'Places to rotate',
  bit: 'Bit number',
};

let operation = 'and';
let width = 32;
let result = null;
let markOperation;
let markWidth;

const takes = () => OPERATIONS[operation].takes;

function saveOperations() {
  const fields = SAVED_FIELDS.map((id) => [id, byId(id).value]);
  savePanel('operations', { operation, width, fields: Object.fromEntries(fields) });
}

function loadOperations() {
  const saved = loadPanel('operations');
  for (const id of SAVED_FIELDS) {
    const text = saved.fields?.[id];
    if (typeof text === 'string') byId(id).value = text;
  }
  if (Object.hasOwn(OPERATIONS, saved.operation)) operation = saved.operation;
  if (TOOL_WIDTHS.includes(saved.width)) width = saved.width;
}

// ---------- Reading the fields ----------

function readAmount() {
  const text = byId('amount').value.trim();
  const largest = largestAmount(operation, width);
  if (!/^\d+$/.test(text) || Number(text) > largest) {
    return { error: `Enter a whole number from 0 to ${largest}.` };
  }
  return { value: BigInt(text) };
}

/** Both operands, or the first problem with them. Also marks the fields at fault. */
function readOperands() {
  const first = parseToWidth(byId('first-number').value, width);
  const second = takes() === 'number' ? parseToWidth(byId('second-number').value, width) : {};
  const amount = largestAmount(operation, width) === null ? {} : readAmount();

  for (const [id, { error }] of [
    ['first-number', first],
    ['second-number', second],
    ['amount', amount],
  ]) {
    byId(id).setAttribute('aria-invalid', Boolean(error));
  }

  if (first.error) return { error: `First number: ${first.error}` };
  if (second.error) return { error: `Second number: ${second.error}` };
  if (amount.error) return { error: amount.error };
  return { first: first.value, second: second.value ?? amount.value };
}

// ---------- Drawing ----------

function drawFields() {
  const largest = largestAmount(operation, width);
  byId('second-number-field').hidden = takes() !== 'number';
  byId('amount-field').hidden = largest === null;
  byId('nothing-field').hidden = takes() !== 'nothing';
  if (largest !== null) {
    byId('amount-label').textContent = `${AMOUNT_LABELS[takes()]} (0 to ${largest})`;
  }
}

/** The result in binary, with the bits that differ from `before` marked. */
function markChanges(value, before) {
  const digits = toBinaryGroups(value, width);
  const oldDigits = toBinaryGroups(before, width);
  return Array.from(digits, (digit, i) =>
    digit === oldDigits[i] ? digit : `<mark>${digit}</mark>`,
  ).join('');
}

function drawResult(first, second) {
  const rows = [['First', toBinaryGroups(first, width)]];
  if (takes() === 'number') {
    rows.push([operation.toUpperCase(), toBinaryGroups(second, width)]);
  }
  rows.push(['Result', markChanges(result, first)]);

  const changed = countOnes(first ^ result);
  const summary = changed
    ? `${plural(changed, 'bit')} changed, shown highlighted.`
    : 'Nothing changed this time.';

  byId('operation-output').innerHTML = `
    <strong>0x${formatHex(result)}</strong>
    <p>${result} in decimal</p>
    <div class="sum">
      ${rows.map(([name, bits]) => `<div><span>${name}</span><b>${bits}</b></div>`).join('')}
    </div>
    <p>${OPERATIONS[operation].about} ${summary}</p>`;
}

function drawOperations() {
  saveOperations();
  markWidth(width);
  markOperation(operation);
  drawFields();

  const { first, second, error } = readOperands();
  if (error) {
    result = null;
    byId('operation-output').innerHTML = `<p class="error">${error}</p>`;
    return;
  }
  result = OPERATIONS[operation].apply(first, second, width);
  drawResult(first, second);
}

function drawMask() {
  saveOperations();
  const mask = parseMask(byId('mask-ranges').value);
  byId('mask-ranges').setAttribute('aria-invalid', mask === null);
  byId('mask-output').classList.toggle('error', mask === null);

  if (mask === null) {
    byId('mask-output').textContent = 'Enter a range like 11:4, or several like 15:12, 3.';
    return;
  }
  const bits = widthFor(mask, width, TOOL_WIDTHS);
  const inverted = formatFullHex(mask ^ maxValue(bits), bits);
  byId('mask-output').textContent =
    `Mask 0x${formatHex(mask)}, inverted at ${bits} bits 0x${inverted}`;
}

function drawAll() {
  drawOperations();
  drawMask();
}

/** A number too big for the width moves on to a width that holds it. */
function widenForField(id) {
  const fits = (bits) => !parseToWidth(byId(id).value, bits).error;
  width = TOOL_WIDTHS.find((bits) => bits >= width && fits(bits)) ?? width;
  drawAll();
}

// ---------- Setting up ----------

/** Run `action` with the result, or explain that there isn't one. */
const withResult = (verb, action) => (event) => {
  if (result === null) showToast(`There's no result to ${verb} yet.`);
  else action(event);
};

export function setUpOperations() {
  loadOperations();

  markOperation = connectChoices('data-operation', (chosen) => {
    operation = chosen;
    drawOperations();
  });
  markWidth = connectChoices('data-operation-width', (chosen) => {
    width = Number(chosen);
    drawAll();
  });

  for (const id of ['first-number', 'second-number']) {
    on(id, 'input', () => widenForField(id));
  }
  on('amount', 'input', drawOperations);
  on('mask-ranges', 'input', drawMask);

  on(
    'copy-result',
    'click',
    withResult('copy', (event) => copyText(`0x${formatHex(result)}`, event.currentTarget)),
  );
  on('open-result', 'click', withResult('open', () => openInConverter(result, width)));
  on(
    'reuse-result',
    'click',
    withResult('use', () => {
      byId('first-number').value = `0x${formatHex(result)}`;
      drawOperations();
    }),
  );

  on('copy-mask', 'click', (event) => {
    const mask = parseMask(byId('mask-ranges').value);
    if (mask !== null) copyText(`0x${formatHex(mask)}`, event.currentTarget);
  });
  on('use-mask', 'click', () => {
    const mask = parseMask(byId('mask-ranges').value);
    if (mask === null) return;
    byId('second-number').value = `0x${formatHex(mask)}`;
    if (takes() !== 'number') operation = 'and';
    widenForField('second-number');
    showToast('Mask added to the operation');
  });

  onFormatChange(drawAll);
  drawAll();
}
