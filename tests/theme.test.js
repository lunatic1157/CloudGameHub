'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../src/model');
const {
  ACCENT_PRESETS,
  DEFAULT_CUSTOM_COLOR,
  defaultThemeSettings,
  normalizeHexColor,
  normalizeThemeSettings,
  contrastRatio,
  resolveTheme
} = require('../src/theme');

test('theme settings normalize legacy, missing and malformed values safely', () => {
  assert.deepEqual(defaultThemeSettings(), { mode: 'light', accent: 'ink', custom: DEFAULT_CUSTOM_COLOR });
  assert.deepEqual(normalizeThemeSettings(null), defaultThemeSettings());
  assert.deepEqual(normalizeThemeSettings({ mode: 'neon', accent: 'rainbow', custom: 'red' }), defaultThemeSettings());
  assert.equal(normalizeHexColor('  #AABBCC  '), '#aabbcc');
  assert.equal(normalizeHexColor('#123'), DEFAULT_CUSTOM_COLOR);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-theme-store-'));
  try {
    const id = '44444444-4444-4444-8444-444444444444';
    fs.writeFileSync(path.join(root, 'catalog.json'), JSON.stringify({
      schemaVersion: 1,
      games: [{ id, name: '旧版配置', url: 'https://example.com/cloud' }],
      settings: { fullscreen: true, noticeAcceptedVersion: 1 }
    }));
    const store = new Store(root);
    assert.deepEqual(store.data.settings.theme, defaultThemeSettings());
    store.data.settings.theme = normalizeThemeSettings({ mode: 'dark', accent: 'custom', custom: '#336699' });
    store.save();
    const reloaded = new Store(root);
    assert.deepEqual(reloaded.data.settings.theme, { mode: 'dark', accent: 'custom', custom: '#336699' });
    assert.equal(reloaded.data.settings.fullscreen, true);
    assert.equal(reloaded.data.settings.noticeAcceptedVersion, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8')).schemaVersion, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('resolveTheme handles light, dark, system, modal composites and neutral content discipline', () => {
  const lightInk = resolveTheme({ mode: 'light', accent: 'ink' });
  assert.equal(lightInk.resolvedMode, 'light');
  assert.equal(lightInk.chrome.backgroundColor, '#f7f7f5');
  assert.equal(lightInk.chrome.overlayModalColor, '#cacac8');
  assert.equal(lightInk.chrome.symbolColor, '#242424');

  const darkInk = resolveTheme({ mode: 'dark', accent: 'ink' });
  assert.equal(darkInk.resolvedMode, 'dark');
  assert.equal(darkInk.chrome.backgroundColor, '#1b1b19');
  assert.equal(darkInk.chrome.overlayModalColor, '#0e0e0d');
  assert.equal(darkInk.chrome.symbolColor, '#eeeeec');

  assert.equal(resolveTheme({ mode: 'system', accent: 'ink' }, { systemDark: false }).resolvedMode, 'light');
  assert.equal(resolveTheme({ mode: 'system', accent: 'ink' }, { systemDark: true }).resolvedMode, 'dark');

  const lightPink = resolveTheme({ mode: 'light', accent: 'pink' });
  assert.notEqual(lightPink.tokens['--bg-window'], lightInk.tokens['--bg-window']);
  assert.notEqual(lightPink.tokens['--bg-sidebar'], lightInk.tokens['--bg-sidebar']);
  assert.equal(lightPink.tokens['--bg-content'], lightInk.tokens['--bg-content']);
  assert.equal(lightPink.tokens['--bg-dialog'], lightInk.tokens['--bg-dialog']);
});

test('all presets and extreme custom colors satisfy WCAG contrast thresholds', () => {
  for (const mode of ['light', 'dark']) {
    for (const accent of Object.keys(ACCENT_PRESETS)) {
      const theme = resolveTheme({ mode, accent });
      assert.ok(contrastRatio(theme.tokens['--accent'], theme.tokens['--on-accent']) >= 4.5, `${mode}/${accent} text contrast`);
      assert.ok(contrastRatio(theme.tokens['--accent'], theme.tokens['--bg-sidebar']) >= 3.0, `${mode}/${accent} sidebar contrast`);
    }
    for (const custom of ['#ffffff', '#000000', '#fff8dc', '#ff00aa', '#808080', '#00ff00', '#123456']) {
      const theme = resolveTheme({ mode, accent: 'custom', custom });
      assert.ok(contrastRatio(theme.tokens['--accent'], theme.tokens['--on-accent']) >= 4.5, `${mode}/${custom} text contrast`);
      assert.ok(contrastRatio(theme.tokens['--accent'], theme.tokens['--bg-sidebar']) >= 3.0, `${mode}/${custom} sidebar contrast`);
    }
  }
});
