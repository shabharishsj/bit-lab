// Small helpers shared by every panel.

import { byteToHex } from '../lib/bytes.js';
import { state } from '../state.js';

export const byId = (id) => document.getElementById(id);
export const findAll = (selector) => document.querySelectorAll(selector);
export const on = (id, type, listener) => byId(id).addEventListener(type, listener);

export const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

// ---------- Hex in the case the person chose ----------

export const applyCase = (text) => (state.uppercase ? text.toUpperCase() : text);

export const formatHex = (value) => applyCase(value.toString(16));

export const formatFullHex = (value, width) =>
  applyCase(value.toString(16).padStart(Math.ceil(width / 4), '0'));

export const formatByte = (byte) => applyCase(byteToHex(byte));

// ---------- Rows of buttons where one is chosen ----------

/**
 * Connect the buttons that have this data attribute. `choose` gets the value of
 * the one clicked. Returns a function that marks the button for a value.
 */
export function connectChoices(attribute, choose) {
  const buttons = findAll(`[${attribute}]`);
  for (const button of buttons) {
    button.addEventListener('click', () => choose(button.getAttribute(attribute)));
  }
  return (chosen) => {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', button.getAttribute(attribute) === String(chosen));
    }
  };
}

// ---------- Messages and copying ----------

let toastTimer;

export function showToast(text) {
  byId('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    byId('toast').textContent = '';
  }, 2600);
}

/** For browsers and pages where the clipboard API isn't allowed. */
function copyWithSelection(text) {
  const previousFocus = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.style.cssText = 'position: fixed; opacity: 0';
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    // Reported below.
  }
  field.remove();
  previousFocus?.focus?.({ preventScroll: true });
  return copied;
}

export async function copyText(text, button) {
  let copied;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    copied = copyWithSelection(text);
  }

  if (!copied) {
    showToast('Your browser blocked copying. Select the text and copy it by hand.');
    return false;
  }
  showToast(`Copied ${text.length > 70 ? `${text.length} characters` : text}`);
  if (button) {
    button.classList.add('copied');
    setTimeout(() => button.classList.remove('copied'), 900);
  }
  return true;
}

// ---------- Fields ----------

/** Make the fields marked data-autosize exactly as tall as their text. */
export function resizeFields() {
  for (const field of findAll('[data-autosize]')) {
    const borders = field.offsetHeight - field.clientHeight;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight + borders}px`;
  }
}

export function onEnter(field, listener) {
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    listener();
  });
}
