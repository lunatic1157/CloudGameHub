'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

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
function defaults() { return { schemaVersion: 1, games: [], settings: { fullscreen: false } }; }
function validIcon(value) {
  return typeof value === 'string' && value.length <= 350000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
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
        return { id: g.id, ...gameInput(g, testMode), ...(validIcon(g.icon) ? {icon:g.icon} : {}) };
      });
      this.data.settings.fullscreen = raw.settings?.fullscreen === true;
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
      const keepIcon = new URL(previous.url).origin === new URL(fields.url).origin && validIcon(previous.icon);
      this.data.games[index] = { id: input.id, ...fields, ...(keepIcon ? {icon:previous.icon} : {}) };
    } else {
      if (this.data.games.length >= 100) throw new Error('最多导入 100 个条目');
      this.data.games.push({ id: randomUUID(), ...fields });
    }
    this.save(); return this.data.games.at(-1);
  }
  setIcon(id, pageUrl, icon) {
    const game=this.data.games.find(g=>g.id===id);
    if (!game || new URL(game.url).origin !== new URL(pageUrl).origin || !validIcon(icon) || game.icon===icon) return false;
    game.icon=icon;this.save();return true;
  }
}
function blockedShortcut(input) {
  const key = input.key.toLowerCase();
  if (['f5', 'f12', 'browserback', 'browserforward'].includes(key)) return true;
  if (input.alt && ['left', 'right', 'home'].includes(key)) return true;
  if (!input.control && !input.meta) return false;
  return ['r', 'l', 'n', 't', 'w', 'p', 's', 'o', 'f', 'h', 'j', 'u', '+', '-', '=', '0', 'add', 'subtract'].includes(key)
    || (!!input.shift && ['i', 'j', 'c'].includes(key));
}
module.exports = { Store, validUrl, gameInput, blockedShortcut, validIcon };
