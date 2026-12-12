// The whole page, used the way a person would, in a hidden frame.

import { describe, equal, matches } from './harness.js';

const STORAGE_KEY = 'bit-lab';

async function openPage() {
  const frame = document.createElement('iframe');
  frame.src = '../index.html';
  document.body.append(frame);
  await new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));

  const page = frame.contentDocument;
  return {
    find: (selector) => page.querySelector(selector),
    findAll: (selector) => Array.from(page.querySelectorAll(selector)),
    click: (selector) => page.querySelector(selector).click(),
    valueOf: (id) => page.getElementById(id).value,
    textOf: (id) => page.getElementById(id).textContent.trim(),
    type: (id, text) => {
      page.getElementById(id).value = text;
      page.getElementById(id).dispatchEvent(new Event('input'));
    },
    /** Try `check` until it's true, for things that take a moment. */
    waitFor: async (check) => {
      for (let i = 0; i < 100 && !check(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    },
    dropFile: (name, data) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([data], name));
      page.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
    },
    openHash: (hash) => {
      frame.contentWindow.location.hash = hash;
    },
    address: () => frame.contentWindow.location.hash,
    leaveField: () => page.dispatchEvent(new Event('focusin')),
    close: () => frame.remove(),
  };
}

/** Run a test on a fresh page, then put the person's own settings back. */
const withPage =
  (run, { settings } = {}) =>
  async () => {
    const storages = [localStorage, sessionStorage];
    const before = storages.map((storage) => storage.getItem(STORAGE_KEY));
    for (const storage of storages) storage.removeItem(STORAGE_KEY);
    if (settings !== undefined) localStorage.setItem(STORAGE_KEY, settings);

    const page = await openPage();
    try {
      await run(page);
    } finally {
      page.close();
      storages.forEach((storage, i) => {
        if (before[i] === null) storage.removeItem(STORAGE_KEY);
        else storage.setItem(STORAGE_KEY, before[i]);
      });
    }
  };

const BROKEN_SETTINGS = {
  'cut off': '{"theme":',
  empty: 'null',
  'not an object': '7',
  'full of wrong values': JSON.stringify({
    theme: 'x',
    chosenWidth: 7,
    number: { value: 5 },
    recent: [1, null, { value: '0x100', width: 8 }],
  }),
};

describe('Page', (test) => {
  test(
    'shows a number every way at once',
    withPage(({ type, valueOf, textOf, findAll }) => {
      type('hex-input', '0xc0a80164');
      equal(valueOf('decimal-input'), '3232235876');
      equal(valueOf('binary-input'), '0b1100 0000 1010 1000 0000 0001 0110 0100');
      equal(valueOf('little-endian-input'), '0x6401a8c0');
      equal(valueOf('ipv4-input'), '192.168.1.100');
      equal(valueOf('ipv6-input'), '::c0a8:164');
      equal(valueOf('mac-input'), '00:00:c0:a8:01:64');
      equal(
        findAll('[data-bit]').map((bit) => bit.textContent).join(''),
        '11000000101010000000000101100100',
      );
      equal(textOf('bit-count'), '9 bits set to 1. Highest is bit 31, lowest is bit 2.');
    }),
  );

  test(
    'reads a number from any field',
    withPage(({ type, valueOf }) => {
      for (const [id, text] of [
        ['decimal-input', '1234'],
        ['binary-input', '10011010010'],
        ['little-endian-input', 'd2040000'],
        ['ipv4-input', '0.0.4.210'],
        ['ipv6-input', '::4d2'],
        ['mac-input', '00:00:00:00:04:d2'],
      ]) {
        type('hex-input', '0');
        type(id, text);
        equal(valueOf('hex-input'), '0x4d2', id);
      }
    }),
  );

  test(
    "changes the little endian width, but never to one the number doesn't fit",
    withPage(({ type, click, valueOf, textOf }) => {
      type('hex-input', '0x1234');
      const shown = () => [textOf('little-endian-width'), valueOf('little-endian-input')];
      click('#little-endian-width');
      equal(shown(), ['at 64 bits', '0x3412000000000000']);
      click('#little-endian-width');
      click('#little-endian-width'); // 128 bits, then back to 16, since 8 is too small
      equal(shown(), ['at 16 bits', '0x3412']);
      equal(valueOf('hex-input'), '0x1234');

      type('hex-input', '0x123456789'); // needs 64 bits, so only 64 and 128 are offered
      for (let i = 0; i < 3; i++) click('#little-endian-width');
      equal(textOf('little-endian-width'), 'at 128 bits');
      equal(valueOf('hex-input'), '0x123456789');
    }),
  );

  test(
    'reads and shows sizes',
    withPage(({ type, valueOf, textOf }) => {
      type('size-input', '1.5 MB');
      equal(valueOf('hex-input'), '0x180000');
      equal(textOf('size-note'), '1,572,864 bytes: 1,536 KB, 1.5 MB, ≈0.001 GB');

      type('hex-input', '0x401');
      equal(valueOf('size-input'), '≈1.001 KB');

      type('size-input', '1.3 KB');
      equal(textOf('size-note'), 'Type a size, such as 4 KB or 1.5 TB, in whole bytes');
    }),
  );

  test(
    'says what is wrong, and clears the other fields',
    withPage(({ type, valueOf, textOf, find }) => {
      type('hex-input', 'xyz');
      equal(find('#hex-input').getAttribute('aria-invalid'), 'true');
      equal(valueOf('decimal-input'), '');
      equal(textOf('converter-message'), "That isn't a valid hex number.");
    }),
  );

  test(
    'undoes typing in one step, and clicks one at a time',
    withPage(({ type, click, valueOf, leaveField }) => {
      type('hex-input', '0xaa');
      leaveField();
      for (const text of ['1', '12', '123']) type('hex-input', text);
      leaveField();
      click('[data-bit="3"]');
      equal(valueOf('hex-input'), '0x12b');
      click('[data-undo]');
      equal(valueOf('hex-input'), '0x123');
      click('[data-undo]');
      equal(valueOf('hex-input'), '0xaa');
    }),
  );

  test(
    'warns when a smaller width cuts a number',
    withPage(({ type, click, valueOf, textOf }) => {
      type('hex-input', '0x12345678');
      click('[data-width="16"]');
      equal(valueOf('hex-input'), '0x5678');
      matches(textOf('converter-message'), /only its lowest 16 bits/);
    }),
  );

  test(
    'calculates, and opens the answer in the converter',
    withPage(({ type, click, valueOf, find }) => {
      type('calculator-input', '0xffffffff + 1');
      equal(find('#calculator-output strong').textContent, '0x100000000');
      click('#open-calculation');
      equal(valueOf('hex-input'), '0x100000000');
    }),
  );

  test(
    'uses a mask in an operation',
    withPage(({ type, click, valueOf, find }) => {
      type('first-number', '0x1234');
      type('mask-ranges', '11:4');
      click('#use-mask');
      equal(valueOf('second-number'), '0xff0');
      equal(find('#operation-output strong').textContent, '0x230');
    }),
  );

  test(
    'changes the hex when the text is edited, and can undo that',
    withPage(({ type, click, valueOf, find }) => {
      const original = '0000: 4865 6c6c 6f00';
      type('dump-input', original);
      const box = find('#dump-text textarea');
      box.value = box.value.replace('Hello', 'Jelly!');
      box.dispatchEvent(new Event('input', { bubbles: true }));
      equal(valueOf('dump-input'), '0000: 4a65 6c6c 7921 00');
      click('#undo-text-edits');
      equal(valueOf('dump-input'), original);
    }),
  );

  test(
    'shows HTML in a dump as text',
    withPage(({ type, find, textOf }) => {
      type('dump-input', '0000: 3c69 6d67 3e');
      equal(find('#word-table img, #dump-text img'), null);
      matches(textOf('dump-text'), /<img>/);
    }),
  );

  test(
    'shows the number in the header of every theme',
    withPage(({ type, click, find, findAll, valueOf }) => {
      const litUp = (selector) =>
        findAll(selector)
          .map((element) => (element.classList.contains('on') ? '1' : '0'))
          .join('');

      type('hex-input', '0xa5');
      equal(litUp('#flowers > g'), '10100101');
      equal(litUp('#windows rect'), '00000000000000000000000010100101');

      click('#clear-number');
      equal(find('#city').classList.contains('cat-asleep'), true);
      click('[data-cat="7"]');
      equal(valueOf('hex-input'), '0x80');
    }),
  );

  test(
    'keeps everything in place when the theme changes',
    withPage(({ click, findAll }) => {
      const measure = () =>
        findAll('body *:not(.header-art *)').map((element) => {
          const { left, top, width, height } = element.getBoundingClientRect();
          return [left, top, width, height].map(Math.round).join(' ');
        });

      click('[data-theme-choice="light"]');
      const inLight = measure();
      for (const theme of ['night', 'funky']) {
        click(`[data-theme-choice="${theme}"]`);
        equal(measure(), inLight, theme);
      }
    }),
  );

  test(
    'brings the number, theme and tools back after a refresh',
    withPage(async ({ type, click }) => {
      type('hex-input', '0xbeef');
      click('[data-theme-choice="funky"]');
      type('calculator-input', '2 * 21');
      click('[data-operation="ror"]');

      const refreshed = await openPage();
      try {
        equal(refreshed.valueOf('hex-input'), '0xbeef');
        equal(refreshed.find('html').dataset.theme, 'funky');
        equal(refreshed.find('#calculator-output strong').textContent, '0x2a');
        equal(
          refreshed.find('[data-operation="ror"]').getAttribute('aria-pressed'),
          'true',
        );
      } finally {
        refreshed.close();
      }
    }),
  );

  test(
    'opens a long file and draws only the rows in view',
    withPage(async ({ find, findAll, click, dropFile, textOf, valueOf, waitFor }) => {
      const bytes = new Uint8Array(100_000);
      bytes.set([0x78, 0x56, 0x34, 0x12], bytes.length - 4);
      dropFile('firmware.bin', bytes);
      await waitFor(() => !find('#open-file').hidden);
      equal(textOf('open-file-name'), 'firmware.bin');
      equal(findAll('#word-table tr').length < 200, true);

      find('#word-table').scrollTop = find('#word-table').scrollHeight;
      await waitFor(() => find('[data-word="78563412"]'));
      click('[data-word="78563412"]');
      equal(valueOf('hex-input'), '0x78563412');

      click('#close-file');
      equal(find('#open-file').hidden, true);
      matches(find('#dump-input').value, /^0000: 4865/);
    }),
  );

  test(
    'puts a short file in the input, where it can be edited',
    withPage(async ({ valueOf, dropFile, waitFor }) => {
      dropFile('note.bin', new Uint8Array([0x48, 0x69, 0, 1]));
      await waitFor(() => valueOf('dump-input').includes('4869'));
      matches(valueOf('dump-input'), /^0+: 4869 0001$/);
    }),
  );

  test(
    'opens a number from a link',
    withPage(async ({ openHash, address, waitFor, valueOf, find }) => {
      openHash('#value=0xfe&bits=8&signed=1');
      await waitFor(() => valueOf('hex-input') === '0xfe');
      equal(valueOf('decimal-input'), '-2');
      equal(find('[data-width="8"]').getAttribute('aria-pressed'), 'true');
      equal(address(), '');
    }),
  );

  for (const [problem, settings] of Object.entries(BROKEN_SETTINGS)) {
    test(
      `starts normally when the saved settings are ${problem}`,
      withPage(
        ({ valueOf, findAll }) => {
          equal(valueOf('hex-input'), '0x12345678');
          equal(findAll('#recent-list button').length, 0);
        },
        { settings },
      ),
    );
  }
});
