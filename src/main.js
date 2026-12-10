'use strict';
const { app, BrowserWindow, WebContentsView, session, ipcMain, Menu, dialog, shell, powerSaveBlocker, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Store, effectiveSingleSession, compareVersions } = require('./model');
const { fetchIcon, readLocalIcon } = require('./icons');

// Test-only roots and HTTP endpoints cannot be enabled in a distributed build.
const probe = !app.isPackaged && process.env.CGH_PROBE === '1';
const root = probe ? process.env.CGH_PROBE_ROOT : path.join(app.getPath('appData'), 'CloudGameHub');
if (!root || !path.isAbsolute(root)) throw new Error('Invalid data root');
if (probe) process.on('uncaughtException', error => {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'failure.txt'), error.stack);
  app.exit(1);
});
app.setPath('userData', root);
app.setPath('sessionData', path.join(root, 'browser'));
app.setPath('crashDumps', path.join(root, 'crashes'));
app.setAppUserModelId('org.cloudgamehub.desktop');

const uiFile = path.join(__dirname, 'ui', 'index.html');
const preload = path.join(__dirname, 'preload.js');
const BAR_HEIGHT = 40, RAIL_WIDTH = 64;
const RELEASES_PAGE = 'https://github.com/lunatic1157/CloudGameHub/releases';
const RELEASES_API = 'https://api.github.com/repos/lunatic1157/CloudGameHub/releases?per_page=10';
const chrome = {
  titleBarStyle: 'hidden',
  titleBarOverlay: { color: '#f7f7f5', symbolColor: '#242424', height: BAR_HEIGHT - 1 },
  icon: path.join(__dirname, 'ui', 'assets', 'cloud.ico'),
  backgroundColor: '#f7f7f5'
};
const secure = {
  nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, devTools: false,
  disableHtmlFullscreenWindowResize: true
};

let launcher, store, selected = null, overlay = false, quitting = false, blocker;
const drafts = new Map(), games = new Map(), gameSessions = new Map();
const iconRequests = new Set();
let notice = '';

function say(message) { notice = message; publish(); }
function allowedNavigation(value) {
  try { const u = new URL(value); return u.protocol === 'https:' || (probe && u.protocol === 'http:' && u.hostname === '127.0.0.1'); }
  catch { return false; }
}
function live(win) { return win && !win.isDestroyed(); }
function originOf(url) { try { return new URL(url).origin; } catch { return ''; } }
function runningHostFor(gameId) {
  for (const h of games.values()) if (h.record.game.id === gameId) return h;
  return null;
}
function focusHost(host) {
  if (!host || !live(host.win)) return;
  host.win.show();
  host.win.restore();
  host.win.focus();
}

function syncWindowControls(win, modal = false) {
  if (!live(win)) return;
  // Windows' restored non-client frame starts one DIP above the HTML client.
  // Match the 40-DIP HTML bar; maximized windows have no such inset.
  win.setTitleBarOverlay({
    height: BAR_HEIGHT - (win.isMaximized() ? 0 : 1),
    // Same composite as dialog::backdrop: rgb(22 22 22 / 20%) over #f7f7f5.
    color: modal ? '#cacac8' : '#f7f7f5',
    symbolColor: '#242424'
  });
}

function snapshot(host) {
  if (host) {
    return {
      gameWindow: true,
      name: host.record.game.name,
      fullscreen: host.win.isFullScreen(),
      notice: 'F11 切换全屏 · Ctrl+Shift+L 返回启动器 · Alt+F4 关闭此窗口'
    };
  }
  const currentGame = store.data.games.find(g => g.id === selected);
  const record = drafts.get(selected);
  const running = currentGame && effectiveSingleSession(currentGame) ? runningHostFor(currentGame.id) : null;
  let pageStatus = record?.status || '';
  if (!record && running) pageStatus = '已在独立窗口中运行';
  else if (!record && currentGame) pageStatus = '游戏窗口已关闭';
  return {
    games: store.data.games.map(g => ({ ...g, exclusiveSession: effectiveSingleSession(g) })),
    settings: store.data.settings,
    selected,
    hasDraft: Boolean(record),
    pageStatus,
    pageOrigin: record ? originOf(record.view.webContents.getURL()) : '',
    windows: [...games.values()].map(h => ({ id: h.id, gameId: h.record.game.id, name: h.record.game.name })),
    canCreateShortcut: process.platform === 'win32',
    notice,
    version: app.getVersion()
  };
}

function publish() {
  if (live(launcher) && store) launcher.webContents.send('hub:state', snapshot());
  for (const h of games.values()) if (live(h.win)) h.win.webContents.send('hub:state', snapshot(h));
}

function layout() {
  if (live(launcher)) {
    syncWindowControls(launcher, overlay);
    const { width: w, height: h } = launcher.contentView.getBounds();
    for (const r of drafts.values()) {
      r.view.setVisible(r.game.id === selected && !overlay);
      r.view.setBounds({ x: RAIL_WIDTH, y: BAR_HEIGHT, width: Math.max(0, w - RAIL_WIDTH), height: Math.max(0, h - BAR_HEIGHT) });
    }
  }
  for (const h of games.values()) {
    if (!live(h.win)) continue;
    syncWindowControls(h.win);
    const { width: w, height } = h.win.contentView.getBounds();
    const top = h.win.isFullScreen() ? 0 : BAR_HEIGHT;
    h.record.view.setBounds({ x: 0, y: top, width: w, height: Math.max(0, height - top) });
    h.record.view.setVisible(true);
  }
}

async function updateIcon(record, candidates) {
  const current = store.data.games.find(g => g.id === record.game.id);
  if (!current || current.iconSource === 'custom') return;
  const contents = record.view.webContents;
  if (!contents || contents.isDestroyed() || originOf(contents.getURL()) !== originOf(current.url)) return;
  for (const url of candidates.slice(0, 4)) {
    const key = current.id + '|' + url;
    if (iconRequests.has(key)) continue;
    iconRequests.add(key);
    const icon = await fetchIcon(record.session, url, allowedNavigation, message => {
      if (probe) fs.appendFileSync(path.join(root, 'icon-fetch-errors.txt'), message + '\n');
    });
    if (icon) {
      if (store.setIcon(current.id, current.url, icon)) {
        record.game.icon = icon;
        delete record.game.iconSource;
        publish();
      }
      return;
    }
  }
}

function showLauncher() { if (live(launcher)) { launcher.show(); launcher.restore(); launcher.focus(); } }

function bindKeys(wc, owner) {
  // Keep menu accelerators out of gameplay without suppressing DOM keyboard
  // events. Browser commands belong to the application menu, which is removed.
  wc.setIgnoreMenuShortcuts(true);
  wc.on('before-input-event', (event, input) => {
    const win = owner();
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      if (live(win)) win.setFullScreen(!win.isFullScreen());
      return;
    }
    if (input.control && input.shift && input.key.toLowerCase() === 'l') {
      event.preventDefault();
      showLauncher();
      return;
    }
    // All remaining keys reach the official page, including Ctrl combinations.
  });
}

function createSession(gameId) {
  if (!/^[a-f0-9-]{36}$/.test(gameId)) throw new Error('无效的游戏会话标识');
  if (gameSessions.has(gameId)) return gameSessions.get(gameId);
  // One stable persistent session per imported game. All of that game's pages share it.
  const ses = session.fromPartition(`persist:cgh-game-${gameId}`);
  ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    const origin = originOf(requestingOrigin || '');
    return ['fullscreen', 'pointerLock', 'sanitized-clipboard-write'].includes(permission) && allowedNavigation(origin);
  });
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = details.requestingUrl || details.securityOrigin || wc.getURL();
    if (!allowedNavigation(url)) return callback(false);
    if (['fullscreen', 'pointerLock', 'sanitized-clipboard-write'].includes(permission)) return callback(true);
    if (!['media', 'clipboard-read', 'clipboard-sanitized-write'].includes(permission)) return callback(false);
    dialog.showMessageBox({
      type: 'question', buttons: ['拒绝', '允许此次请求'], defaultId: 0, cancelId: 0,
      title: '官网权限请求', message: `${originOf(url)} 请求 ${permission}`, detail: '仅在你正操作官网相应功能时允许。'
    }).then(r => callback(r.response === 1), () => callback(false));
  });
  ses.on('will-download', event => {
    event.preventDefault();
    say('已阻止文件下载。本客户端仅承载网页云游戏；请通过系统浏览器下载文件。');
  });
  gameSessions.set(gameId, ses);
  return ses;
}

async function flushSessions() {
  await Promise.all([...gameSessions.values()].map(async ses => {
    ses.flushStorageData();
    await ses.cookies.flushStore();
  }));
}

function wireRemote(wc, record, popupWindow = null) {
  bindKeys(wc, () => popupWindow || record.owner);
  const guard = (event, url) => {
    url = event.url || url;
    if (allowedNavigation(url) || url === 'about:blank') return;
    event.preventDefault();
    say('官网请求了外部协议或非 HTTPS 导航，已拦截。可使用“浏览器”按钮完成外部操作。');
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.on('will-frame-navigate', guard);
  wc.setWindowOpenHandler(details => {
    if (!allowedNavigation(details.url) && details.url !== 'about:blank') {
      say('已拦截外部协议弹窗；此认证方式需另行适配。');
      return { action: 'deny' };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 1000, height: 760, autoHideMenuBar: true, title: '官方网页 · 登录 / 认证 / 服务',
        webPreferences: { ...secure, session: record.session, backgroundThrottling: false }
      }
    };
  });
  wc.on('did-create-window', child => {
    child.setMenu(null);
    record.popups.add(child);
    wireRemote(child.webContents, record, child);
    child.on('closed', () => record.popups.delete(child));
  });
  wc.on('enter-html-full-screen', () => {
    // A request from the embedded official page transfers the exact live page first.
    if (popupWindow) popupWindow.setFullScreen(true);
    else if (record.owner === launcher && drafts.get(record.game.id) === record) launchRecord(record, true);
    else if (live(record.owner)) record.owner.setFullScreen(true);
  });
  // Esc may leave HTML fullscreen / pointer lock. Keep the desktop window's
  // fullscreen state independent, so gameplay Esc never makes it windowed.
  // Only F11 / the explicit window control toggles desktop fullscreen.
  wc.on('context-menu', (_e, params) => {
    const template = [];
    if (params.isEditable) template.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
    else if (params.selectionText) template.push({ role: 'copy' });
    if (template.length) Menu.buildFromTemplate(template).popup({ window: record.owner });
  });
}

function makeDraft(game) {
  const ses = createSession(game.id);
  const view = new WebContentsView({ webPreferences: { ...secure, session: ses, backgroundThrottling: false } });
  const record = {
    id: randomUUID(), game: { ...game }, session: ses, view, popups: new Set(),
    owner: launcher, status: '正在加载官方页面…', favicons: []
  };
  wireRemote(view.webContents, record);
  view.setBackgroundColor('#fafaf9');
  view.webContents.on('page-favicon-updated', (_event, urls) => {
    record.favicons = Array.isArray(urls) ? urls.slice(0, 4) : [];
    updateIcon(record, record.favicons).catch(() => {});
  });
  view.webContents.on('did-finish-load', () => {
    record.status = '页面已加载';
    publish();
    // Existing entries gain icons as soon as their official page is opened.
    const timer = setTimeout(() => {
      const contents = view.webContents;
      const latest = store.data.games.find(g => g.id === game.id);
      if (contents && !contents.isDestroyed() && latest && !latest.icon && latest.iconSource !== 'custom') {
        updateIcon(record, [new URL('/favicon.ico', latest.url).href]).catch(() => {});
      }
    }, 1200);
    timer.unref();
  });
  view.webContents.on('did-fail-load', (_e, code, _desc, _url, main) => {
    if (main && code !== -3) { record.status = `页面加载失败 (${code}) · 可重试`; publish(); }
  });
  view.webContents.on('render-process-gone', () => { record.status = '网页进程已退出 · 可重试'; publish(); });
  view.webContents.on('did-navigate', publish);
  view.webContents.on('did-navigate-in-page', publish);
  launcher.contentView.addChildView(view);
  drafts.set(game.id, record);
  layout();
  view.webContents.loadURL(game.url).catch(() => {});
  return record;
}

function select(id) {
  const game = store.data.games.find(g => g.id === id);
  if (!game) throw new Error('未找到游戏');
  selected = id;
  let r = drafts.get(id) || null;
  if (!r && !(effectiveSingleSession(game) && runningHostFor(id))) {
    r = makeDraft(game);
  }
  layout();
  publish();
  return r;
}

function dispose(record) {
  for (const popup of record.popups) if (live(popup)) popup.destroy();
  if (!record.view.webContents.isDestroyed()) record.view.webContents.close();
  // Keep the game's persistent session for its other pages and the next launch.
}

function launchRecord(record, forceFullscreen = false) {
  if (drafts.get(record.game.id) !== record) throw new Error('此页面已转入游戏窗口');
  const latestGame = store.data.games.find(g => g.id === record.game.id) || record.game;
  const exclusive = effectiveSingleSession(latestGame);
  if (exclusive) {
    const existingHost = runningHostFor(latestGame.id);
    if (existingHost) {
      focusHost(existingHost);
      notice = '当前网页已在独立窗口中运行，已为你切换至对应窗口。';
      publish();
      return existingHost;
    }
  }
  record.game = { ...latestGame };
  const id = randomUUID();
  const win = new BrowserWindow({
    ...chrome, width: 1280, height: 800, minWidth: 640, minHeight: 400, show: false,
    title: `${record.game.name} · CloudGameHub`, autoHideMenuBar: true,
    webPreferences: { ...secure, preload }
  });
  const host = { id, win, record, reloadOnClose: false };
  win.setMenu(null);
  games.set(id, host);
  launcher.contentView.removeChildView(record.view);
  drafts.delete(record.game.id);
  record.owner = win;
  win.contentView.addChildView(record.view); // same view, same WebContents, same session, no navigation
  win.loadFile(uiFile, { query: { game: '1' } });
  bindKeys(win.webContents, () => win);
  for (const event of ['resize', 'resized', 'maximize', 'unmaximize']) win.on(event, layout);
  win.on('enter-full-screen', () => { layout(); publish(); });
  win.on('leave-full-screen', () => { layout(); publish(); });
  win.on('closed', () => {
    games.delete(id);
    dispose(record);
    if (!games.size && blocker !== undefined && powerSaveBlocker.isStarted(blocker)) {
      powerSaveBlocker.stop(blocker);
      blocker = undefined;
    }
    if (host.reloadOnClose && !quitting && live(launcher)) {
      const stillThere = store.data.games.find(g => g.id === record.game.id);
      if (stillThere && !drafts.has(stillThere.id) && !runningHostFor(stillThere.id)) {
        selected = stillThere.id;
        makeDraft(stillThere);
      }
    }
    if (live(launcher) && !launcher.isVisible()) showLauncher();
    layout();
    publish();
  });
  if (blocker === undefined) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (selected === record.game.id && !exclusive) makeDraft(record.game);
  notice = '当前网页已转入独立窗口；登录状态保存在本机，可在官网手动切换账号。';
  layout();
  publish();
  win.show();
  if (forceFullscreen || store.data.settings.fullscreen) win.setFullScreen(true);
  record.view.webContents.focus();
  return host;
}

async function createShortcut(payload = {}) {
  if (process.platform !== 'win32') throw new Error('仅 Windows 支持创建快捷方式');
  if (!app.isPackaged && !probe) throw new Error('开发模式不创建快捷方式，请使用打包版本执行此操作');
  const target = payload?.target === 'startMenu' ? 'startMenu' : 'desktop';
  let dir;
  if (probe) {
    dir = target === 'startMenu' ? path.join(root, 'shortcuts', 'start-menu') : path.join(root, 'shortcuts');
    fs.mkdirSync(dir, { recursive: true });
  } else {
    dir = target === 'startMenu'
      ? path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
      : app.getPath('desktop');
  }
  if (!dir || !fs.existsSync(dir)) {
    throw new Error(`找不到目标目录：${dir || '(空)'}。桌面可能已被 OneDrive 重定向或路径不可用。`);
  }
  const shortcutPath = path.join(dir, 'CloudGameHub.lnk');
  if (fs.existsSync(shortcutPath)) {
    let overwrite = false;
    if (probe && typeof payload?.overwrite === 'boolean') {
      overwrite = payload.overwrite;
    } else {
      const answer = await dialog.showMessageBox(launcher, {
        type: 'question',
        buttons: ['取消', '覆盖'],
        defaultId: 0,
        cancelId: 0,
        title: '覆盖快捷方式',
        message: '快捷方式已存在，是否覆盖？',
        detail: shortcutPath
      });
      overwrite = answer.response === 1;
    }
    if (!overwrite) return { canceled: true, path: shortcutPath };
  }
  let written = false;
  try {
    written = shell.writeShortcutLink(shortcutPath, 'create', {
      target: process.execPath,
      cwd: path.dirname(process.execPath),
      icon: process.execPath,
      iconIndex: 0,
      description: 'CloudGameHub',
      appUserModelId: 'org.cloudgamehub.desktop'
    });
  } catch (error) {
    throw new Error(`无法创建快捷方式（${shortcutPath}）：${error.message}。请检查目录权限或确认桌面未被 OneDrive/安全软件限制写入。`);
  }
  if (!written) {
    throw new Error(`无法创建快捷方式（${shortcutPath}）。请检查目录权限或确认桌面未被 OneDrive/安全软件限制写入。`);
  }
  return { created: true, path: shortcutPath };
}

async function checkUpdate(urlOverride = '') {
  // The override exists only so the isolated probe can point at a local fixture.
  const endpoint = probe && typeof urlOverride === 'string' && urlOverride.startsWith('http')
    ? urlOverride
    : probe && process.env.CGH_UPDATE_URL ? process.env.CGH_UPDATE_URL : RELEASES_API;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await net.fetch(endpoint, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CloudGameHub' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`检查更新失败（HTTP ${response.status}），可手动前往 GitHub Releases 查看。`);
    const list = await response.json();
    if (!Array.isArray(list)) throw new Error('更新接口返回格式异常，请稍后重试。');
    const release = list.find(item => item && item.draft !== true && typeof item.tag_name === 'string');
    if (!release) throw new Error('暂未找到已发布的版本信息。');
    const current = app.getVersion();
    const latest = release.tag_name.trim().replace(/^v/i, '');
    const url = typeof release.html_url === 'string' && release.html_url.startsWith(RELEASES_PAGE)
      ? release.html_url
      : RELEASES_PAGE;
    const hasUpdate = compareVersions(current, latest) < 0;
    return { current, latest, url, hasUpdate, publishedAt: typeof release.published_at === 'string' ? release.published_at : '' };
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('检查更新超时（6 秒），请检查网络或手动前往 GitHub Releases 查看。');
    if (error.message && (error.message.includes('检查更新') || error.message.includes('更新接口') || error.message.includes('暂未找到'))) throw error;
    throw new Error('无法连接到 GitHub 检查更新，请检查网络或手动前往 GitHub Releases 查看。');
  } finally {
    clearTimeout(timer);
  }
}

function registerIPC() {
  ipcMain.handle('hub:command', async (event, command, payload) => {
    try {
      const host = [...games.values()].find(h => h.win.webContents === event.sender);
      const isLauncher = live(launcher) && event.sender === launcher.webContents;
      if ((!host && !isLauncher) || event.senderFrame !== event.sender.mainFrame || !event.senderFrame.url.startsWith('file:')) {
        throw new Error('拒绝非本地界面调用');
      }
      if (command === 'state') return { ok: true, data: snapshot(host) };
      if (command === 'showLauncher') { showLauncher(); return { ok: true }; }
      if (host) {
        if (command === 'fullscreen') host.win.setFullScreen(!host.win.isFullScreen());
        else if (command === 'closeSelf') host.win.close();
        else throw new Error('游戏窗口不支持该操作');
      } else {
        switch (command) {
          case 'overlay': overlay = payload === true; layout(); break;
          case 'select': {
            const game = store.data.games.find(g => g.id === payload);
            if (!game) throw new Error('未找到游戏');
            const running = effectiveSingleSession(game) ? runningHostFor(game.id) : null;
            select(payload);
            if (running) {
              focusHost(running);
              notice = '当前网页已在独立窗口中运行，已为你切换至对应窗口。';
            }
            break;
          }
          case 'saveGame': {
            const existing = payload?.id ? store.data.games.find(g => g.id === payload.id) : null;
            const prevUrl = existing?.url;
            const saved = store.upsert(payload);
            const exclusive = effectiveSingleSession(saved);
            const running = runningHostFor(saved.id);
            for (const h of games.values()) {
              if (h.record.game.id === saved.id) {
                h.record.game = { ...saved };
                if (live(h.win)) h.win.setTitle(`${saved.name} · CloudGameHub`);
              }
            }
            if (existing) {
              const urlChanged = prevUrl !== saved.url;
              const draft = drafts.get(saved.id);
              if (draft) {
                if (urlChanged || (exclusive && running)) {
                  launcher.contentView.removeChildView(draft.view);
                  drafts.delete(saved.id);
                  dispose(draft);
                } else {
                  draft.game = { ...saved };
                }
              }
              if (urlChanged && exclusive && running) {
                selected = saved.id;
                notice = '网址已保存，将在关闭游戏窗口后生效。';
                layout();
              } else {
                select(saved.id);
              }
            } else {
              select(saved.id);
            }
            break;
          }
          case 'removeGame': {
            if (!store.data.games.some(g => g.id === payload)) throw new Error('游戏不存在');
            const r = drafts.get(payload);
            if (r) { launcher.contentView.removeChildView(r.view); drafts.delete(payload); dispose(r); }
            store.data.games = store.data.games.filter(g => g.id !== payload);
            store.save();
            if (selected === payload) {
              selected = null;
              if (store.data.games.length) select(store.data.games[0].id);
            }
            break;
          }
          case 'pickIcon': {
            if (payload?.id && !store.data.games.some(g => g.id === payload.id)) throw new Error('游戏不存在');
            const picked = await dialog.showOpenDialog(launcher, {
              title: '选择游戏图标',
              properties: ['openFile'],
              filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp', 'ico'] }]
            });
            if (picked.canceled || !picked.filePaths.length) return { ok: true, data: { canceled: true } };
            const data = readLocalIcon(picked.filePaths[0]);
            return { ok: true, data: { data } };
          }
          case 'setIcon': {
            const updated = store.setCustomIcon(payload?.id, payload?.icon);
            const draft = drafts.get(updated.id);
            if (draft) { draft.game.icon = updated.icon; draft.game.iconSource = 'custom'; }
            for (const h of games.values()) {
              if (h.record.game.id === updated.id) { h.record.game.icon = updated.icon; h.record.game.iconSource = 'custom'; }
            }
            break;
          }
          case 'restoreIcon': {
            const id = payload?.id;
            const updated = store.restoreIcon(id);
            for (const key of [...iconRequests]) {
              if (key.startsWith(id + '|')) iconRequests.delete(key);
            }
            const draft = drafts.get(id);
            if (draft) { delete draft.game.icon; delete draft.game.iconSource; }
            for (const h of games.values()) {
              if (h.record.game.id === id) { delete h.record.game.icon; delete h.record.game.iconSource; }
            }
            const activeRecord = draft || runningHostFor(id)?.record;
            if (activeRecord) {
              const candidates = [...(activeRecord.favicons || []), new URL('/favicon.ico', updated.url).href];
              updateIcon(activeRecord, candidates).catch(() => {});
            }
            break;
          }
          case 'reorder': {
            store.reorder(payload?.ids);
            break;
          }
          case 'loadDraft': {
            const id = payload?.id || selected;
            const game = store.data.games.find(g => g.id === id);
            if (!game) throw new Error('未找到游戏');
            if (effectiveSingleSession(game) && runningHostFor(id)) {
              throw new Error('该游戏正在独立窗口中运行，请先关闭窗口。');
            }
            selected = id;
            if (!drafts.has(id)) makeDraft(game);
            layout();
            break;
          }
          case 'closeAndLoad': {
            const id = payload?.id || selected;
            const game = store.data.games.find(g => g.id === id);
            if (!game) throw new Error('未找到游戏');
            const running = runningHostFor(id);
            if (running && live(running.win)) {
              running.reloadOnClose = true;
              running.win.close();
            } else {
              selected = id;
              if (!drafts.has(id)) makeDraft(game);
              layout();
            }
            break;
          }
          case 'settings': store.data.settings.fullscreen = payload?.fullscreen === true; store.save(); break;
          case 'launch': {
            const game = store.data.games.find(g => g.id === selected);
            if (!game) throw new Error('请先导入并选择游戏');
            if (effectiveSingleSession(game)) {
              const running = runningHostFor(game.id);
              if (running) {
                focusHost(running);
                notice = '当前网页已在独立窗口中运行，已为你切换至对应窗口。';
                break;
              }
            }
            const r = drafts.get(selected);
            if (!r) throw new Error('请先载入官方网页');
            launchRecord(r);
            break;
          }
          case 'retry': {
            const game = store.data.games.find(g => g.id === selected);
            if (game && effectiveSingleSession(game) && runningHostFor(game.id)) {
              throw new Error('该游戏正在独立窗口中运行，请先关闭游戏窗口后再重新载入。');
            }
            const r = drafts.get(selected);
            if (!r) break;
            const answer = await dialog.showMessageBox(launcher, {
              type: 'warning', buttons: ['取消', '重新载入'], defaultId: 0, cancelId: 0,
              message: '重新载入当前官网？',
              detail: '当前页面、排队或串流可能中断。已转出的游戏窗口不受本次载入影响。'
            });
            if (answer.response === 1 && !r.view.webContents.isDestroyed()) r.view.webContents.reload();
            break;
          }
          case 'external': {
            const g = store.data.games.find(item => item.id === selected);
            if (!g) break;
            const answer = await dialog.showMessageBox(launcher, {
              buttons: ['取消', '打开系统浏览器'], defaultId: 0, cancelId: 0,
              message: '在系统浏览器打开导入的官网？',
              detail: `${g.url}\n浏览器需要单独登录，不迁移客户端会话。`
            });
            if (answer.response === 1) await shell.openExternal(g.url);
            break;
          }
          case 'focusWindow': { focusHost(games.get(payload)); break; }
          case 'closeWindow': games.get(payload)?.win.close(); break;
          case 'createShortcut': {
            const data = await createShortcut(payload);
            return { ok: true, data };
          }
          case 'checkUpdate': {
            const data = await checkUpdate();
            return { ok: true, data };
          }
          case 'openReleases': {
            const rawUrl = typeof payload?.url === 'string' ? payload.url : '';
            let safeUrl = RELEASES_PAGE;
            try {
              const candidate = new URL(rawUrl);
              // Compare parsed parts, not a string prefix: a prefix check would
              // accept https://github.com/...@evil.example (userinfo spoof).
              if (candidate.protocol === 'https:' && candidate.hostname === 'github.com' &&
                candidate.pathname.startsWith('/lunatic1157/CloudGameHub/releases')) safeUrl = candidate.href;
            } catch {}
            await shell.openExternal(safeUrl);
            return { ok: true };
          }
          default: throw new Error('未知操作');
        }
      }
      publish();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
}

async function start() {
  try { store = new Store(root, probe); }
  catch (e) {
    dialog.showErrorBox('无法读取配置', `${e.message}\n配置位置：${path.join(root, 'catalog.json')}\n原文件未被覆盖。`);
    app.quit();
    return;
  }
  Menu.setApplicationMenu(null);
  launcher = new BrowserWindow({
    ...chrome, width: 1280, height: 850, minWidth: 800, minHeight: 520, title: 'CloudGameHub',
    autoHideMenuBar: true, webPreferences: { ...secure, preload }
  });
  launcher.setMenu(null);
  registerIPC();
  for (const event of ['resize', 'resized', 'maximize', 'unmaximize']) launcher.on(event, layout);
  launcher.on('close', event => {
    if (!quitting && games.size) { event.preventDefault(); launcher.hide(); }
    else { for (const r of drafts.values()) dispose(r); drafts.clear(); }
  });
  launcher.on('closed', () => { launcher = null; });
  await launcher.loadFile(uiFile);
  launcher.show();
  if (store.data.games.length) select(store.data.games[0].id);
  publish();
  if (probe) {
    const api = {
      app, store, select, drafts, games, launchRecord, launcher, publish, layout,
      root, createSession, flushSessions, createShortcut, checkUpdate, readLocalIcon
    };
    try { await require('../tests/electron-probe').run(api); }
    catch (e) { fs.writeFileSync(path.join(root, 'failure.txt'), e.stack); process.exitCode = 1; }
    finally { quitting = true; app.quit(); }
  }
}

let flushingSessions = false, sessionsFlushed = false;
app.on('before-quit', event => {
  quitting = true;
  if (sessionsFlushed || !gameSessions.size) return;
  event.preventDefault();
  if (flushingSessions) return;
  flushingSessions = true;
  flushSessions().catch(() => {
    dialog.showErrorBox('保存官网状态失败', '无法写入部分登录资料。请检查用户数据目录的磁盘空间和读写权限。');
  }).finally(() => { sessionsFlushed = true; app.quit(); });
});
app.on('window-all-closed', () => app.quit());
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showLauncher);
  app.whenReady().then(start).catch(e => { dialog.showErrorBox('启动失败', e.message); app.quit(); });
}
