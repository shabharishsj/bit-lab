// What the page knows, how it's saved, and how the panels hear about changes.

import { WIDTHS, maxValue } from './lib/numbers.js';

const STORAGE_KEY = 'bit-lab';
const MAX_RECENT = 12;
const MAX_UNDO = 100;

const THEMES = ['light', 'night', 'funky'];
export const DUMP_FORMATS = ['auto', 'plain'];

export const state = {
  value: 0x12345678n, // null when there's no number
  width: 32,
  chosenWidth: 32, // what the person picked; `width` goes past it only when it has to
  signed: false,
  prefix: true,
  uppercase: false,
  theme: null, // null follows the device
  dumpFormat: 'auto',
  recent: [], // newest first, each { value, width, signed }
};

// ---------- Saving between visits ----------

const packNumber = ({ value, width, signed }) => ({
  value: `0x${value.toString(16)}`,
  width,
  signed,
});

/** Saved data may be old or edited by hand, so nothing in it is trusted. */
function unpackNumber(saved) {
  if (!WIDTHS.includes(saved?.width)) return null;
  if (typeof saved.value !== 'string' || !/^0x[0-9a-f]{1,32}$/.test(saved.value)) return null;
  const value = BigInt(saved.value);
  if (value > maxValue(saved.width)) return null;
  return { value, width: saved.width, signed: Boolean(saved.signed) };
}

/** Returns whether there was a number to bring back. */
export function loadSettings() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
  if (!saved) return false;

  for (const option of ['signed', 'prefix', 'uppercase']) {
    if (typeof saved[option] === 'boolean') state[option] = saved[option];
  }
  if (THEMES.includes(saved.theme)) state.theme = saved.theme;
  if (DUMP_FORMATS.includes(saved.dumpFormat)) state.dumpFormat = saved.dumpFormat;
  if (WIDTHS.includes(saved.chosenWidth)) state.chosenWidth = state.width = saved.chosenWidth;
  if (Array.isArray(saved.recent)) {
    state.recent = saved.recent.map(unpackNumber).filter(Boolean).slice(0, MAX_RECENT);
  }

  if (saved.number === null) {
    state.value = null;
    return true;
  }
  const number = unpackNumber(saved.number);
  if (number) {
    state.value = number.value;
    state.width = number.width;
  }
  return Boolean(number);
}

export function saveSettings() {
  const { signed, prefix, uppercase, theme, dumpFormat, chosenWidth } = state;
  const settings = {
    signed,
    prefix,
    uppercase,
    theme,
    dumpFormat,
    chosenWidth,
    number: state.value === null ? null : packNumber(state),
    recent: state.recent.map(packNumber),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be full or turned off. The page still works without it.
  }
}

// ---------- Saving within one tab ----------
//
// What's typed in the other tools survives a refresh, but goes when the tab closes.

function readSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    return session && typeof session === 'object' ? session : {};
  } catch {
    return {};
  }
}

export const loadPanel = (name) => readSession()[name] ?? {};

export function savePanel(name, contents) {
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...readSession(), [name]: contents }),
    );
  } catch {
    // As above.
  }
}

// ---------- The number and its history ----------

const numberListeners = [];
const formatListeners = [];

/** Called with the id of the field being typed in, if any, so it can be left alone. */
export const onNumberChange = (listener) => numberListeners.push(listener);

/** Called when a display option, such as uppercase hex, changes. */
export const onFormatChange = (listener) => formatListeners.push(listener);

const history = [];
let current = null;
let typingIn = null;

const snapshot = () => ({
  value: state.value,
  width: state.width,
  chosenWidth: state.chosenWidth,
  signed: state.signed,
});

const isSameSnapshot = (a, b) => Object.keys(a).every((key) => a[key] === b[key]);

/** One step per change, but a single step for everything typed in a field before leaving it. */
function recordHistory(source) {
  const next = snapshot();
  if (current && !isSameSnapshot(current, next)) {
    if (!source || source !== typingIn) {
      history.push(current);
      if (history.length > MAX_UNDO) history.shift();
    }
    typingIn = source;

    // Typing back to where it started leaves nothing to undo.
    if (history.length && isSameSnapshot(history.at(-1), next)) {
      history.pop();
      typingIn = null;
    }
  }
  current = next;
}

function publishNumber(source) {
  for (const listener of numberListeners) listener(source);
  saveSettings();
}

/** Change the number. `source` is the id of the field it's being typed in. */
export function updateNumber(changes, source = null) {
  Object.assign(state, changes);
  recordHistory(source);
  publishNumber(source);
}

export const canUndo = () => history.length > 0;

export function undo() {
  if (!canUndo()) return false;
  current = history.pop();
  typingIn = null;
  Object.assign(state, current);
  publishNumber(null);
  return true;
}

export function endTyping() {
  typingIn = null;
}

export function setOption(name, isOn) {
  state[name] = isOn;
  updateNumber({});
  for (const listener of formatListeners) listener();
}

// ---------- Recent numbers ----------

export function addRecent() {
  if (state.value === null) return false;
  const { value, width, signed } = state;
  const isSame = (other) =>
    other.value === value && other.width === width && other.signed === signed;
  const others = state.recent.filter((other) => !isSame(other));
  state.recent = [{ value, width, signed }, ...others].slice(0, MAX_RECENT);
  saveSettings();
  return true;
}

export function clearRecent() {
  state.recent = [];
  saveSettings();
}
