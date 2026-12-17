'use strict';

const THEME_MODES = new Set(['light', 'dark', 'system']);
const ACCENT_KEYS = new Set(['ink', 'pink', 'blue', 'sage', 'amber', 'custom']);
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const DEFAULT_CUSTOM_COLOR = '#d45b87';

const ACCENT_PRESETS = Object.freeze({
  ink: { label: '墨黑', light: '#262625', dark: '#e6e6e2' },
  pink: { label: '樱粉', light: '#ba3b6a', dark: '#ea85a9' },
  blue: { label: '晴蓝', light: '#2965b8', dark: '#73a7ee' },
  sage: { label: '青苔', light: '#2c6f52', dark: '#6ebc9a' },
  amber: { label: '琥珀', light: '#935210', dark: '#e1a158' }
});

const LIGHT_BASE = Object.freeze({
  bgWindow: '#f7f7f5',
  bgSidebar: '#f2f2ef',
  bgContent: '#fafaf9',
  bgSurface: '#fdfdfc',
  bgSurfaceHover: '#eaeae7',
  bgSurfaceActive: '#dfdfdb',
  bgDialog: '#fafaf8',
  bgInput: '#ffffff',
  border: '#dfdfdb',
  borderStrong: '#c9c9c5',
  divider: '#e4e4e1',
  inputBorder: '#dcdcd6',
  ink: '#242424',
  ink2: '#52524d',
  muted: '#70706b',
  placeholder: '#999991',
  danger: '#6d2b21',
  dangerBorder: '#d7bdb4',
  dangerBg: '#f3e4df',
  backdropRgb: [22, 22, 22],
  backdropAlpha: 0.2,
  backdropCss: 'rgb(22 22 22 / 20%)',
  shadow: '0 18px 70px rgb(0 0 0 / 13%)',
  dragShadow: '0 10px 24px rgb(0 0 0 / 16%)',
  badgeBg: '#333330',
  badgeFg: '#fafaf7'
});

const DARK_BASE = Object.freeze({
  bgWindow: '#1b1b19',
  bgSidebar: '#141413',
  bgContent: '#232320',
  bgSurface: '#2a2a27',
  bgSurfaceHover: '#33332f',
  bgSurfaceActive: '#3c3c37',
  bgDialog: '#222220',
  bgInput: '#181816',
  border: '#363632',
  borderStrong: '#4d4d47',
  divider: '#2e2e2a',
  inputBorder: '#3b3b36',
  ink: '#eeeeec',
  ink2: '#b6b6b0',
  muted: '#9b9b95',
  placeholder: '#70706a',
  danger: '#f09a8e',
  dangerBorder: '#6b3b34',
  dangerBg: '#382220',
  backdropRgb: [0, 0, 0],
  backdropAlpha: 0.48,
  backdropCss: 'rgb(0 0 0 / 48%)',
  shadow: '0 18px 70px rgb(0 0 0 / 55%)',
  dragShadow: '0 10px 24px rgb(0 0 0 / 45%)',
  badgeBg: '#d8d8d2',
  badgeFg: '#1a1a18'
});

function defaultThemeSettings() {
  return { mode: 'light', accent: 'ink', custom: DEFAULT_CUSTOM_COLOR };
}

function normalizeHexColor(value, fallback = DEFAULT_CUSTOM_COLOR) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function normalizeThemeSettings(raw) {
  const defaults = defaultThemeSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const mode = typeof raw.mode === 'string' && THEME_MODES.has(raw.mode) ? raw.mode : defaults.mode;
  const accent = typeof raw.accent === 'string' && ACCENT_KEYS.has(raw.accent) ? raw.accent : defaults.accent;
  const custom = normalizeHexColor(raw.custom, defaults.custom);
  return { mode, accent, custom };
}

function hexToRgb(hex) {
  const clean = normalizeHexColor(hex, '#000000').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHex([r, g, b]) {
  const clampByte = n => Math.max(0, Math.min(255, Math.round(n)));
  return '#' + [r, g, b].map(n => clampByte(n).toString(16).padStart(2, '0')).join('');
}

function mixHex(baseHex, tintHex, weight) {
  const a = hexToRgb(baseHex);
  const b = hexToRgb(tintHex);
  return rgbToHex([
    a[0] * (1 - weight) + b[0] * weight,
    a[1] * (1 - weight) + b[1] * weight,
    a[2] * (1 - weight) + b[2] * weight
  ]);
}

function compositeOver(fgRgb, alpha, bgHex) {
  const bg = hexToRgb(bgHex);
  return rgbToHex([
    fgRgb[0] * alpha + bg[0] * (1 - alpha),
    fgRgb[1] * alpha + bg[1] * (1 - alpha),
    fgRgb[2] * alpha + bg[2] * (1 - alpha)
  ]);
}

function relativeLuminance(hex) {
  const channels = hexToRgb(hex).map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(hexA, hexB) {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHsl([r, g, b]) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
  ];
}

function pickOnAccent(accentHex) {
  const lightText = '#fafaf8';
  const darkText = '#181817';
  const cLight = contrastRatio(accentHex, lightText);
  const cDark = contrastRatio(accentHex, darkText);
  return cLight >= cDark ? lightText : darkText;
}

/**
 * Clamp arbitrary user-supplied accent colors so primary button text always
 * achieves >= 4.5:1 WCAG contrast and the color remains legible on the shell.
 */
function clampCustomAccent(hex, dark) {
  const [h, sRaw, lRaw] = rgbToHsl(hexToRgb(hex));
  const s = Math.min(sRaw, dark ? 0.72 : 0.78);
  let l = dark ? Math.max(0.56, Math.min(0.76, lRaw)) : Math.max(0.28, Math.min(0.56, lRaw));
  let candidate = rgbToHex(hslToRgb([h, s, l]));
  const targetRef = dark ? DARK_BASE.bgSidebar : LIGHT_BASE.bgSidebar;

  // Nudge lightness away from the mid-gray WCAG dead zone so both button text
  // (>= 4.5:1) and sidebar visibility (>= 3.0:1) hold for any hue/saturation.
  for (let step = 0; step < 50; step++) {
    const fg = pickOnAccent(candidate);
    const tintedSidebar = mixHex(targetRef, candidate, dark ? 0.07 : 0.06);
    if (contrastRatio(candidate, fg) >= 4.5 && contrastRatio(candidate, tintedSidebar) >= 3.05) {
      return candidate;
    }
    l = dark ? Math.min(0.92, l + 0.015) : Math.max(0.14, l - 0.015);
    candidate = rgbToHex(hslToRgb([h, s, l]));
  }
  return candidate;
}

/**
 * Resolve persisted theme settings + OS dark state into one authoritative object
 * consumed by both BrowserWindow/titleBarOverlay and renderer CSS variables.
 */
function resolveTheme(rawSettings, { systemDark = false } = {}) {
  const settings = normalizeThemeSettings(rawSettings?.theme || rawSettings);
  const resolvedMode = settings.mode === 'system' ? (systemDark ? 'dark' : 'light') : settings.mode;
  const isDark = resolvedMode === 'dark';
  const base = isDark ? DARK_BASE : LIGHT_BASE;
  const isCustom = settings.accent === 'custom';
  const isNeutral = settings.accent === 'ink';

  let accent;
  if (isCustom) {
    accent = clampCustomAccent(settings.custom, isDark);
  } else {
    const preset = ACCENT_PRESETS[settings.accent] || ACCENT_PRESETS.ink;
    accent = isDark ? preset.dark : preset.light;
  }

  const onAccent = pickOnAccent(accent);
  const accentHover = mixHex(accent, isDark ? '#ffffff' : '#000000', isDark ? 0.14 : 0.12);
  const accentActive = mixHex(accent, isDark ? '#ffffff' : '#000000', isDark ? 0.24 : 0.22);

  // Colored accents add a restrained 4-7% shell tint on window/sidebar only;
  // content area, dialog bodies and text remain neutral.
  const bgWindow = isNeutral ? base.bgWindow : mixHex(base.bgWindow, accent, isDark ? 0.05 : 0.04);
  const bgSidebar = isNeutral ? base.bgSidebar : mixHex(base.bgSidebar, accent, isDark ? 0.07 : 0.06);
  const bgContent = base.bgContent;
  const accentSoft = isNeutral
    ? (isDark ? '#2a2a27' : '#e2e2dd')
    : mixHex(bgSidebar, accent, isDark ? 0.2 : 0.14);
  const accentBorder = isNeutral
    ? (isDark ? '#575750' : '#b8b8b2')
    : mixHex(bgSidebar, accent, isDark ? 0.52 : 0.44);
  const focusRing = isNeutral ? (isDark ? '#a8a8a0' : '#565652') : accent;

  const overlayModalColor = compositeOver(base.backdropRgb, base.backdropAlpha, bgWindow);

  const tokens = {
    '--bg': bgWindow,
    '--bg-window': bgWindow,
    '--bg-sidebar': bgSidebar,
    '--bg-content': bgContent,
    '--bg-surface': base.bgSurface,
    '--bg-surface-hover': base.bgSurfaceHover,
    '--bg-surface-active': base.bgSurfaceActive,
    '--bg-dialog': base.bgDialog,
    '--bg-input': base.bgInput,
    '--border': base.border,
    '--border-strong': base.borderStrong,
    '--line': base.divider,
    '--divider': base.divider,
    '--input-border': base.inputBorder,
    '--ink': base.ink,
    '--ink-2': base.ink2,
    '--muted': base.muted,
    '--placeholder': base.placeholder,
    '--accent': accent,
    '--on-accent': onAccent,
    '--accent-hover': accentHover,
    '--accent-active': accentActive,
    '--accent-soft': accentSoft,
    '--accent-border': accentBorder,
    '--focus-ring': focusRing,
    '--backdrop': base.backdropCss,
    '--dialog-shadow': base.shadow,
    '--drag-shadow': base.dragShadow,
    '--badge-bg': base.badgeBg,
    '--badge-fg': base.badgeFg,
    '--danger': base.danger,
    '--danger-border': base.dangerBorder,
    '--danger-bg': base.dangerBg
  };

  return {
    settings,
    resolvedMode,
    isDark,
    tokens,
    chrome: {
      backgroundColor: bgWindow,
      overlayColor: bgWindow,
      overlayModalColor,
      symbolColor: base.ink,
      contentViewBg: isDark ? bgSidebar : bgContent
    }
  };
}

module.exports = {
  ACCENT_PRESETS,
  DEFAULT_CUSTOM_COLOR,
  defaultThemeSettings,
  normalizeHexColor,
  normalizeThemeSettings,
  relativeLuminance,
  contrastRatio,
  resolveTheme
};
