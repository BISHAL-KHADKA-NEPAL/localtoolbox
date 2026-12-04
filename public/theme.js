/*
 * Theme controller — external script (CSP: `script-src 'self'`, no inline).
 *
 *  1. Restores the saved theme before first paint (no flash of the wrong theme).
 *  2. Works with NO saved choice — falls back to `prefers-color-scheme`.
 *  3. Never throws. `localStorage` can be unavailable (private mode, blocked
 *     cookies, disabled storage), so every access is wrapped in try/catch.
 *
 * Contract with the markup:
 *   <html data-theme="light|dark">  — explicit user choice (absent = follow OS)
 *   <html data-theme-state="...">    — resolved theme, used to pick the icon
 *   [data-theme-toggle]              — button wired up here
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'lt-theme';
  var root = document.documentElement;

  function readStoredTheme() {
    try {
      var value = window.localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch (err) {
      // Storage unavailable (private mode / blocked cookies) — use the OS setting.
      return null;
    }
  }

  function writeStoredTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (err) {
      // Storage unavailable — the theme still applies for this page view.
    }
  }

  function systemTheme() {
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch (err) {
      return 'light';
    }
  }

  function explicitTheme() {
    var value = root.getAttribute('data-theme');
    return value === 'light' || value === 'dark' ? value : null;
  }

  function effectiveTheme() {
    return explicitTheme() || systemTheme();
  }

  function syncButtons() {
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    var theme = effectiveTheme();
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      buttons[i].setAttribute(
        'aria-label',
        theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
      );
    }
  }

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-theme-state', theme);
    syncButtons();
  }

  function toggleTheme() {
    var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    apply(next);
    writeStoredTheme(next);
    return next;
  }

  // 1. Restore the saved choice. With no saved choice the attribute stays
  //    absent so the CSS media query keeps following the operating system.
  var stored = readStoredTheme();
  if (stored) {
    apply(stored);
  } else {
    root.setAttribute('data-theme-state', systemTheme());
  }

  // 2. Follow live OS changes while the user has made no explicit choice.
  try {
    var media = window.matchMedia('(prefers-color-scheme: dark)');
    var onSystemChange = function () {
      if (!explicitTheme()) {
        root.setAttribute('data-theme-state', systemTheme());
        syncButtons();
      }
    };
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onSystemChange);
    } else if (typeof media.addListener === 'function') {
      media.addListener(onSystemChange);
    }
  } catch (err) {
    // matchMedia unavailable — the CSS media query still applies.
  }

  // 3. Wire the toggle buttons.
  function wire() {
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () {
        toggleTheme();
      });
    }
    syncButtons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }

  // Small public surface for other scripts (kept namespaced).
  window.LocalToolboxTheme = {
    toggle: toggleTheme,
    get: effectiveTheme,
  };
})();
