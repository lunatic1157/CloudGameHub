'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { acceptedNoticeVersion } = require('./notice');
const { defaultThemeSettings, normalizeThemeSettings } = require('./theme');

const SINGLE_SESSION_HOSTS = new Set(['mc.kurogames.com']);

function validUrl(value, testMode = false) {
  const u = new URL(String(value).trim());
  if (u.username || u.password || u.href.length > 4096) throw new Error('网址不能包含用户名或密码，且不能超过 4096 字符');
  if (u.protocol !== 'https:' && !(testMode && u.protocol === 'http:' && u.hostname === '127.0.0.1')) {
    throw new Error('请输入完整的 HTTPS 官方网页云游戏网址');
  }
  return u.href;
}

function gameInput(input, testMode = false) {
  const name = String(input?.name || '').trim();
  if (!name || name.length > 60) throw new Error('游戏名称需为 1–60 个字符');
  return { name, url: validUrl(input?.url, testMode) };
}

function defaults() {
  return {
    schemaVersion: 1,
    games: [],
    settings: { fullscreen: false, noticeAcceptedVersion: 0, theme: defaultThemeSettings() }
  };
}

function validIcon(value) {
  return typeof value === 'string' && value.length <= 350000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function defaultSingleSession(url) {
  try { return SINGLE_SESSION_HOSTS.has(new URL(String(url)).hostname.toLowerCase()); }
  catch { return false; }
}

function effectiveSingleSession(game) {
  if (typeof game?.singleSession === 'boolean') return game.singleSession;
  return defaultSingleSession(game?.url);
}

function parseVersion(value) {
  const clean = String(value || '').trim().replace(/^v/i, '').split('+')[0];
  const dash = clean.indexOf('-');
  const coreText = dash >= 0 ? clean.slice(0, dash) : clean;
  const preText = dash >= 0 ? clean.slice(dash + 1) : '';
  const core = coreText.split('.').map(part => {
    if (!/^\d+$/.test(part)) throw new Error(`无效版本号：${value}`);
    return Number(part);
  });
  const pre = preText ? preText.split('.') : [];
  return { core, pre };
}

function compareVersions(a, b) {
  const va = parseVersion(a), vb = parseVersion(b);
  const len = Math.max(va.core.length, vb.core.length);
  for (let i = 0; i < len; i++) {
    const na = va.core[i] || 0, nb = vb.core[i] || 0;
    if (na !== nb) return na < nb ? -1 : 1;
  }
  if (!va.pre.length && !vb.pre.length) return 0;
  if (!va.pre.length) return 1;
  if (!vb.pre.length) return -1;
  const plen = Math.max(va.pre.length, vb.pre.length);
  for (let i = 0; i < plen; i++) {
    const pa = va.pre[i], pb = vb.pre[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;
    if (pa === pb) continue;
    const numA = /^\d+$/.test(pa), numB = /^\d+$/.test(pb);
    if (numA && numB) return Number(pa) < Number(pb) ? -1 : 1;
    if (numA !== numB) return numA ? -1 : 1;
    return pa < pb ? -1 : 1;
  }
  return 0;
}

class Store {
  constructor(root, testMode = false) {
    this.root = root; this.testMode = testMode; this.file = path.join(root, 'catalog.json');
    fs.mkdirSync(root, { recursive: true });
    this.data = defaults();
    if (fs.existsSync(this.file)) {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw.schemaVersion !== 1 || !Array.isArray(raw.games)) throw new Error('配置版本或格式无效，请保留原文件后恢复配置');
      const ids = new Set();
      this.data.games = raw.games.map(g => {
        if (!/^[a-f0-9-]{36}$/.test(g.id) || ids.has(g.id)) throw new Error('配置中游戏 ID 无效或重复');
        ids.add(g.id);
        const icon = validIcon(g.icon) ? g.icon : undefined;
        const iconSource = icon && g.iconSource === 'custom' ? 'custom' : undefined;
        const singleSession = typeof g.singleSession === 'boolean' ? g.singleSession : undefined;
        return {
          id: g.id,
          ...gameInput(g, testMode),
          ...(icon ? { icon } : {}),
          ...(iconSource ? { iconSource } : {}),
          ...(singleSession !== undefined ? { singleSession } : {})
        };
      });
      this.data.settings.fullscreen = raw.settings?.fullscreen === true;
      this.data.settings.noticeAcceptedVersion = acceptedNoticeVersion(raw.settings);
      this.data.settings.theme = normalizeThemeSettings(raw.settings?.theme);
    }
  }

  save() {
    const temp = this.file + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(this.data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temp, this.file);
  }

  upsert(input) {
    const fields = gameInput(input, this.testMode);
    if (input.id) {
      const index = this.data.games.findIndex(g => g.id === input.id);
      if (index < 0) throw new Error('游戏已被移除');
      const previous = this.data.games[index];
      const isCustom = previous.iconSource === 'custom' && validIcon(previous.icon);
      const keepAuto = !isCustom && new URL(previous.url).origin === new URL(fields.url).origin && validIcon(previous.icon);
      let singleSession;
      if (typeof input.singleSession === 'boolean') singleSession = input.singleSession;
      else if (input.singleSession === null) singleSession = undefined;
      else if (typeof previous.singleSession === 'boolean') singleSession = previous.singleSession;
      this.data.games[index] = {
        id: input.id,
        ...fields,
        ...(isCustom ? { icon: previous.icon, iconSource: 'custom' } : keepAuto ? { icon: previous.icon } : {}),
        ...(singleSession !== undefined ? { singleSession } : {})
      };
      this.save();
      return this.data.games[index];
    }
    if (this.data.games.length >= 100) throw new Error('最多导入 100 个条目');
    const created = {
      id: randomUUID(),
      ...fields,
      ...(typeof input.singleSession === 'boolean' ? { singleSession: input.singleSession } : {})
    };
    this.data.games.push(created);
    this.save();
    return created;
  }

  setIcon(id, pageUrl, icon) {
    const game = this.data.games.find(g => g.id === id);
    if (!game || game.iconSource === 'custom' || new URL(game.url).origin !== new URL(pageUrl).origin || !validIcon(icon) || game.icon === icon) {
      return false;
    }
    game.icon = icon;
    delete game.iconSource;
    this.save();
    return true;
  }

  setCustomIcon(id, icon) {
    const game = this.data.games.find(g => g.id === id);
    if (!game) throw new Error('游戏不存在');
    if (!validIcon(icon)) throw new Error('图标格式无效或超出大小限制');
    game.icon = icon;
    game.iconSource = 'custom';
    this.save();
    return game;
  }

  restoreIcon(id) {
    const game = this.data.games.find(g => g.id === id);
    if (!game) throw new Error('游戏不存在');
    delete game.icon;
    delete game.iconSource;
    this.save();
    return game;
  }

  reorder(ids) {
    if (!Array.isArray(ids) || ids.length !== this.data.games.length) throw new Error('排序参数无效');
    const byId = new Map(this.data.games.map(g => [g.id, g]));
    const seen = new Set();
    const next = [];
    for (const id of ids) {
      if (typeof id !== 'string' || seen.has(id) || !byId.has(id)) throw new Error('排序参数无效');
      seen.add(id);
      next.push(byId.get(id));
    }
    const unchanged = next.every((g, i) => g.id === this.data.games[i].id);
    if (unchanged) return false;
    this.data.games = next;
    this.save();
    return true;
  }
}

module.exports = {
  Store,
  validUrl,
  gameInput,
  validIcon,
  defaultSingleSession,
  effectiveSingleSession,
  compareVersions
};
