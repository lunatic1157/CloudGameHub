'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function readInitialTheme() {
  const prefix = '--cgh-theme=';
  const arg = process.argv.find(item => typeof item === 'string' && item.startsWith(prefix));
  if (!arg) return null;
  try {
    return JSON.parse(Buffer.from(arg.slice(prefix.length), 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

const initialTheme = readInitialTheme();

function applyThemeToDocument(theme) {
  if (!theme || typeof theme !== 'object' || !document?.documentElement) return;
  const root = document.documentElement;
  root.dataset.theme = theme.resolvedMode === 'dark' ? 'dark' : 'light';
  if (theme.tokens && typeof theme.tokens === 'object') {
    for (const [key, value] of Object.entries(theme.tokens)) {
      root.style.setProperty(key, value);
    }
  }
  const custom = theme.settings?.custom;
  if (typeof custom === 'string') root.style.setProperty('--custom-preview', custom);
}

if (initialTheme) {
  if (document.documentElement) applyThemeToDocument(initialTheme);
  else window.addEventListener('DOMContentLoaded', () => applyThemeToDocument(initialTheme), { once: true });
}

contextBridge.exposeInMainWorld('hub', {
  initialTheme,
  applyTheme: applyThemeToDocument,
  command: (name, payload) => ipcRenderer.invoke('hub:command', name, payload),
  onState: listener => { ipcRenderer.on('hub:state', (_event, data) => listener(data)); }
});
