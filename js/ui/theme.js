// Switching themes. A small script in index.html sets the first one before the
// page is painted, so this only has to handle changes.

import { saveSettings, state } from '../state.js';
import { connectChoices, resizeFields } from './dom.js';

const deviceIsDark = matchMedia('(prefers-color-scheme: dark)');

export function setUpTheme() {
  const root = document.documentElement;

  const markTheme = connectChoices('data-theme-choice', (theme) => {
    state.theme = theme;
    drawTheme();
    saveSettings();
  });

  function drawTheme() {
    root.classList.add('no-transitions'); // change everything at once, with no fading
    root.dataset.theme = state.theme ?? (deviceIsDark.matches ? 'night' : 'light');
    markTheme(root.dataset.theme);
    resizeFields();
    root.classList.remove('no-transitions');
  }

  deviceIsDark.addEventListener('change', drawTheme);
  drawTheme();
}
