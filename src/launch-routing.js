'use strict';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BAD_NAME_CHARS = /[\u0000-\u001f<>:"/\\|?*]+/g;
const GAME_NAME_LIMIT = 48;
const SHORTCUT_PREFIX = 'CloudGameHub - ';

function normalizeGameId(value) {
  if (typeof value !== 'string') return '';
  const id = value.trim().toLowerCase();
  return UUID_RE.test(id) ? id : '';
}

// Parse only the three flags this app owns. Positional arguments and Chromium's
// own switches are ignored; any malformed use of our flags is rejected so a
// broken shortcut can never fall back to selecting the first catalog entry.
function parseLaunchArgs(argv) {
  const tokens = (Array.isArray(argv) ? argv : []).map(value => String(value));
  const gameTokens = tokens.filter(token => token === '--game' || token.startsWith('--game='));
  const hasPlay = tokens.includes('--play');
  const hasSilent = tokens.includes('--silent');

  if (!gameTokens.length) {
    if (hasPlay || hasSilent) return { kind: 'invalid', reason: 'missing-game' };
    return { kind: 'normal' };
  }

  let gameId = '';
  for (const token of gameTokens) {
    if (!token.startsWith('--game=')) return { kind: 'invalid', reason: 'malformed-game-flag' };
    const normalized = normalizeGameId(token.slice('--game='.length));
    if (!normalized) return { kind: 'invalid', reason: 'invalid-game-id' };
    if (gameId && normalized !== gameId) return { kind: 'invalid', reason: 'conflicting-games' };
    gameId = normalized;
  }

  if (hasPlay !== hasSilent) return { kind: 'invalid', reason: 'incomplete-silent-flags' };
  return { kind: 'game', gameId, mode: hasPlay ? 'silent' : 'locate' };
}

function buildShortcutArgs(gameId, mode) {
  const normalized = normalizeGameId(gameId);
  if (!normalized) throw new Error('无效的游戏标识');
  if (mode === 'locate') return `--game=${normalized}`;
  if (mode === 'silent') return `--game=${normalized} --play --silent`;
  throw new Error('无效的快捷方式模式');
}

function cleanShortcutGameName(name) {
  let clean = String(name ?? '')
    .replace(BAD_NAME_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  if (clean.length > GAME_NAME_LIMIT) {
    clean = clean.slice(0, GAME_NAME_LIMIT);
    // Do not leave half of a surrogate pair at the truncation point.
    if (/[\uD800-\uDBFF]$/.test(clean)) clean = clean.slice(0, -1);
    clean = clean.replace(/[. ]+$/g, '');
  }
  return clean || '游戏';
}

// discriminator is an already-safe suffix such as the short game id or
// "<short id>-2". It is never derived from the display name.
function shortcutFileName(name, discriminator = '') {
  const suffix = discriminator === '' ? '' : ` (${String(discriminator).replace(/[^0-9a-zA-Z-]/g, '')})`;
  return `${SHORTCUT_PREFIX}${cleanShortcutGameName(name)}${suffix}.lnk`;
}

module.exports = {
  normalizeGameId,
  parseLaunchArgs,
  buildShortcutArgs,
  cleanShortcutGameName,
  shortcutFileName
};
