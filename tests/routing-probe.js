'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { fixture } = require('./fixture');
const { Store } = require('../src/model');

const APP_ROOT = path.resolve(__dirname, '..');
const ICON_DATA = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../src/ui/assets/cloud.png')).toString('base64');

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(check, ms = 15000, label = 'condition') {
  const end = Date.now() + ms;
  let lastError;
  while (Date.now() < end) {
    try { if (await check()) return; }
    catch (error) { lastError = error; }
    await pause(80);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return null; }
}

function writeJson(file, value) {
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2));
  fs.renameSync(temp, file);
}

function resetControl(root) {
  for (const name of ['routing-command.json', 'routing-response.json', 'routing-ready.json']) {
    try { fs.rmSync(path.join(root, name), { force: true }); } catch {}
  }
}

function findHost(api, hostId) {
  const host = hostId ? [...api.games.values()].find(h => h.id === hostId) : [...api.games.values()][0];
  if (!host) throw new Error('没有找到探针 host');
  return host;
}

async function readUi(api) {
  try {
    if (!api.launcher || api.launcher.isDestroyed()) return null;
    return await api.launcher.webContents.executeJavaScript(`(() => {
      const ph = document.getElementById('placeholder');
      const fb = document.getElementById('feedback');
      const sd = document.getElementById('shortcut-dialog');
      const checked = document.querySelector('input[name="shortcut-mode"]:checked');
      const sr = sd ? sd.getBoundingClientRect() : null;
      return {
        placeholderHidden: ph ? ph.hidden : null,
        placeholderName: document.getElementById('placeholder-name')?.textContent || '',
        placeholderStatus: document.getElementById('placeholder-status')?.textContent || '',
        placeholderDetail: document.getElementById('placeholder-detail')?.textContent || '',
        feedbackOpen: fb ? fb.open : false,
        feedbackText: document.getElementById('feedback-message')?.textContent || '',
        shortcutOpen: sd ? sd.open : false,
        shortcutTitle: document.getElementById('shortcut-title')?.textContent || '',
        shortcutGame: document.getElementById('shortcut-game')?.textContent || '',
        shortcutChecked: checked ? checked.value : '',
        shortcutError: document.getElementById('shortcut-error')?.textContent || '',
        shortcutBox: sr ? { x: sr.x, y: sr.y, width: sr.width, height: sr.height } : null
      };
    })()`);
  } catch { return null; }
}

async function describe(api) {
  const snap = api.snapshot();
  const ui = await readUi(api);
  return {
    pid: process.pid,
    launcherVisible: api.launcher && !api.launcher.isDestroyed() ? api.launcher.isVisible() : false,
    launcherMinimized: api.launcher && !api.launcher.isDestroyed() ? api.launcher.isMinimized() : false,
    launcherContent: api.launcher && !api.launcher.isDestroyed() ? api.launcher.contentView.getBounds() : null,
    launcherMode: api.getLauncherMode(),
    railMenuOpen: api.isRailMenuOpen(),
    selected: snap.selected,
    hasDraft: snap.hasDraft,
    pageStatus: snap.pageStatus,
    gameCount: snap.games.length,
    powerBlocker: api.getPowerSaveBlockerState ? api.getPowerSaveBlockerState() : null,
    windows: snap.windows,
    drafts: [...api.drafts.entries()].map(([gameId, record]) => ({
      gameId, webContentsId: record.view.webContents.id, url: record.view.webContents.getURL(),
      bounds: record.view.getBounds(), visible: record.view.getVisible()
    })),
    hosts: [...api.games.values()].map(h => ({
      id: h.id,
      gameId: h.record.game.id,
      webContentsId: h.record.view.webContents.id,
      url: h.record.view.webContents.getURL(),
      visible: h.win.isVisible(),
      focused: h.win.isFocused(),
      minimized: h.win.isMinimized(),
      content: h.win.contentView.getBounds(),
      view: h.record.view.getBounds(),
      viewVisible: h.record.view.getVisible()
    })),
    ...(ui || {})
  };
}

async function handleHostCommand(api, command) {
  switch (command.action) {
    case 'state': return describe(api);
    case 'command': {
      const code = `window.hub.command(${JSON.stringify(command.name)}, ${JSON.stringify(command.payload ?? null)})`;
      return api.launcher.webContents.executeJavaScript(code);
    }
    case 'evalLauncher': return api.launcher.webContents.executeJavaScript(command.code);
    case 'evalHost': {
      const h = findHost(api, command.hostId);
      return h.record.view.webContents.executeJavaScript(command.code);
    }
    case 'shortcut': {
      const result = await api.createShortcut(command.payload);
      if (result.created) result.link = require('electron').shell.readShortcutLink(result.path);
      return result;
    }
    case 'shortcutWriteMode': {
      if (command.direct === true) process.env.CGH_PROBE_SHORTCUT_DIRECT = '1';
      else delete process.env.CGH_PROBE_SHORTCUT_DIRECT;
      if (command.failStaging === true) process.env.CGH_PROBE_SHORTCUT_FAIL_STAGING = '1';
      else delete process.env.CGH_PROBE_SHORTCUT_FAIL_STAGING;
      if (command.failDirect === true) process.env.CGH_PROBE_SHORTCUT_FAIL_DIRECT = '1';
      else delete process.env.CGH_PROBE_SHORTCUT_FAIL_DIRECT;
      return {
        direct: process.env.CGH_PROBE_SHORTCUT_DIRECT === '1',
        failStaging: process.env.CGH_PROBE_SHORTCUT_FAIL_STAGING === '1',
        failDirect: process.env.CGH_PROBE_SHORTCUT_FAIL_DIRECT === '1'
      };
    }
    case 'readShortcut': return require('electron').shell.readShortcutLink(command.shortcutPath);
    case 'capture': {
      const image = await api.launcher.webContents.capturePage();
      const file = path.join(api.root, command.fileName || 'capture.png');
      fs.writeFileSync(file, image.toPNG());
      return { path: file, size: image.getSize() };
    }
    case 'captureWindow': {
      const { desktopCapturer, screen } = require('electron');
      api.launcher.show();
      api.launcher.focus();
      await pause(500);
      const [width, height] = api.launcher.getSize();
      const scale = screen.getDisplayMatching(api.launcher.getBounds()).scaleFactor;
      const sources = await desktopCapturer.getSources({
        types: ['window'], thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) }
      });
      const own = sources.find(s => s.id === api.launcher.getMediaSourceId());
      if (!own || own.thumbnail.isEmpty()) throw new Error('own-window capture unavailable');
      const file = path.join(api.root, command.fileName || 'window-capture.png');
      fs.writeFileSync(file, own.thumbnail.toPNG());
      return { path: file, size: own.thumbnail.getSize() };
    }
    case 'captureHostWindow': {
      const { desktopCapturer, screen } = require('electron');
      const h = findHost(api, command.hostId);
      await pause(500);
      const [width, height] = h.win.getSize();
      const scale = screen.getDisplayMatching(h.win.getBounds()).scaleFactor;
      const sources = await desktopCapturer.getSources({
        types: ['window'], thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) }
      });
      const own = sources.find(s => s.id === h.win.getMediaSourceId());
      if (!own || own.thumbnail.isEmpty()) throw new Error('own-host-window capture unavailable');
      const file = path.join(api.root, command.fileName || 'host-window-capture.png');
      fs.writeFileSync(file, own.thumbnail.toPNG());
      return { path: file, size: own.thumbnail.getSize() };
    }
    case 'minimizeLauncher': {
      api.launcher.minimize();
      return { minimized: api.launcher.isMinimized() };
    }
    case 'restoreLauncher': {
      api.launcher.restore();
      return { minimized: api.launcher.isMinimized() };
    }
    case 'resizeLauncher': {
      api.launcher.setSize(command.width, command.height);
      return { content: api.launcher.contentView.getBounds() };
    }
    case 'minimizeHost': {
      const h = findHost(api, command.hostId);
      h.win.minimize();
      return { minimized: h.win.isMinimized() };
    }
    case 'evalDraft': {
      const draft = api.drafts.get(command.gameId);
      if (!draft) throw new Error('draft not found: ' + command.gameId);
      return draft.view.webContents.executeJavaScript(command.code);
    }
    case 'closeRailMenu': api.closeRailMenu(); return { closed: true };
    case 'key': {
      const h = findHost(api, command.hostId);
      h.win.focus();
      const wc = h.record.view.webContents;
      wc.focus();
      wc.sendInputEvent({ type: 'keyDown', keyCode: command.key, modifiers: command.modifiers || [] });
      wc.sendInputEvent({ type: 'keyUp', keyCode: command.key, modifiers: command.modifiers || [] });
      return { sent: true };
    }
    case 'closeLauncher': {
      api.launcher.close();
      return { closing: true };
    }
    case 'closeHost': {
      const h = findHost(api, command.hostId);
      setTimeout(() => { try { h.win.close(); } catch {} }, 120);
      return { scheduled: true, hostId: h.id };
    }
    case 'quit': {
      setTimeout(() => { try { api.app.quit(); } catch {} }, 100);
      return { scheduled: true };
    }
    case 'setCookie': {
      const h = findHost(api, command.hostId);
      await h.record.session.cookies.set({
        url: h.record.view.webContents.getURL() || h.record.game.url,
        name: command.name,
        value: command.value,
        expirationDate: Math.floor(Date.now() / 1000) + 3600
      });
      return { set: true };
    }
    case 'getCookies': {
      const ses = api.createSession(command.gameId);
      return await ses.cookies.get({ name: command.name });
    }
    case 'queueArgv': {
      const { parseLaunchArgs } = require('../src/launch-routing');
      api.queueLaunchRoute(parseLaunchArgs(command.argv), 'hot');
      return { queued: true };
    }
    default: throw new Error(`未知的 host 探针命令：${command.action}`);
  }
}

// Runs inside the Electron main process (reached from electron-probe.js when
// CGH_PROBE_MODE=routing). It stays alive for the external orchestrator below.
async function host(api) {
  const root = api.root;
  const commandFile = path.join(root, 'routing-command.json');
  const responseFile = path.join(root, 'routing-response.json');
  const readyFile = path.join(root, 'routing-ready.json');
  writeJson(readyFile, await describe(api));
  let seen = 0;
  for (;;) {
    await pause(30);
    const command = readJson(commandFile);
    if (!command || command.id === seen) continue;
    seen = command.id;
    let response;
    try {
      response = { id: command.id, ok: true, data: await handleHostCommand(api, command) };
    } catch (error) {
      response = { id: command.id, ok: false, error: error.stack || String(error) };
    }
    try { writeJson(responseFile, response); } catch {}
  }
}

function spawnProbe(root, args, extraEnv = {}) {
  const env = { ...process.env, CGH_PROBE: '1', CGH_PROBE_ROOT: root, CGH_PROBE_MODE: 'routing', CGH_PROBE_SKIP_NOTICE: '1', ...extraEnv };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require('electron'), ['.', ...args], {
    cwd: APP_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
  });
  child._log = '';
  const append = chunk => {
    child._log += chunk.toString();
    if (child._log.length > 200000) child._log = child._log.slice(-100000);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  child.on('exit', (code, signal) => {
    child._exit = { code, signal };
    append(`\n[exit code=${code} signal=${signal}]\n`);
  });
  return child;
}

function waitExit(child, timeout = 15000) {
  if (child.exitCode !== null) return Promise.resolve(child.exitCode);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.removeListener('exit', onExit);
      reject(new Error(`等待进程退出超时。日志：\n${child._log}`));
    }, timeout);
    const onExit = code => { clearTimeout(timer); resolve(code); };
    child.once('exit', onExit);
  });
}

async function stopChild(child) {
  try { fs.writeFileSync(path.join(child._root, 'host.log'), child._log); } catch {}
  if (!child || child.exitCode !== null) return;
  try { child.kill(); } catch {}
  try { await waitExit(child, 5000); } catch {}
}

let commandSequence = 0;
async function hostCommand(child, root, action, extra = {}) {
  const id = ++commandSequence;
  writeJson(path.join(root, 'routing-command.json'), { id, action, ...extra });
  const responseFile = path.join(root, 'routing-response.json');
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const response = readJson(responseFile);
    if (response && response.id === id) {
      if (!response.ok) throw new Error(response.error);
      return response.data;
    }
    if (child.exitCode !== null) {
      throw new Error(`host 在响应 ${action} 前退出（code=${child.exitCode}）。日志：\n${child._log}`);
    }
    await pause(30);
  }
  throw new Error(`host 命令超时：${action}。日志：\n${child._log}`);
}

async function waitState(child, root, predicate, timeout = 15000, label = 'state') {
  let last;
  await until(async () => {
    last = await hostCommand(child, root, 'state');
    return predicate(last);
  }, timeout, label);
  return last;
}

async function readyFor(root, child, timeout = 15000) {
  await until(() => child.exitCode === null && !!readJson(path.join(root, 'routing-ready.json')), timeout, 'routing host ready');
  return readJson(path.join(root, 'routing-ready.json'));
}

function normalizePath(value) {
  return value ? path.resolve(value).toLowerCase() : '';
}

function samePath(a, b) {
  return normalizePath(a) === normalizePath(b);
}

function check(args, name, condition) {
  assert.ok(condition, name);
  args.checks.push(name);
}

function newRoot(runRoot, label) {
  const dir = path.join(runRoot, label);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function watchDirectory(dir) {
  const names = [];
  const watcher = fs.watch(dir, (_eventType, filename) => {
    if (filename) names.push(String(filename));
  });
  return { names, close: () => watcher.close() };
}

function isTemporaryLinkName(name) {
  return name.startsWith('.cgh-') ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.lnk$/i.test(name);
}

function isFinalLinkName(name) {
  return /^CloudGameHub - .+\.lnk$/.test(name);
}

async function scenarioNormalAndShortcuts(runRoot, args) {
  const root = newRoot(runRoot, 'normal');
  const fa = await fixture();
  const fb = await fixture();
  resetControl(root);
  const store = new Store(root, true);
  const a0 = store.upsert({ name: '静默测试 甲', url: fa.url, singleSession: true });
  store.setIcon(a0.id, a0.url, ICON_DATA);
  const b0 = store.upsert({ name: '普通 乙', url: fb.url, singleSession: false });
  const A = store.data.games.find(g => g.id === a0.id);
  const B = store.data.games.find(g => g.id === b0.id);
  const desktopDir = path.join(root, 'shortcuts');
  const startMenuDir = path.join(desktopDir, 'start-menu');
  const stagingDir = path.join(root, 'shortcut-staging');
  let desktopWatch, startMenuWatch;
  const child = spawnProbe(root, []);
  child._root = root;
  try {
    let st = await readyFor(root, child);
    fs.mkdirSync(startMenuDir, { recursive: true });
    desktopWatch = watchDirectory(desktopDir);
    startMenuWatch = watchDirectory(startMenuDir);
    check(args, 'normal cold start: launcher visible and first game selected', st.launcherVisible && st.launcherMode === 'visible' && st.selected === A.id);
    check(args, 'normal cold start: only the first game has a draft', st.drafts.length === 1 && st.drafts[0].gameId === A.id && st.hosts.length === 0);
    await until(() => fa.loads() >= 1, 10000, 'first draft fixture load');

    // Renderer's own dialog flow. Native Menu.popup cannot be clicked by the probe; the callback below starts at the dialog.
    await hostCommand(child, root, 'evalLauncher', { code: `openShortcutDialog(${JSON.stringify(A.id)}, 'desktop')` });
    st = await waitState(child, root, value => value.shortcutOpen === true, 8000, 'shortcut dialog open');
    check(args, 'shortcut dialog has desktop title, game name and default locate mode',
      st.shortcutTitle === '创建桌面快捷方式' && st.shortcutGame === A.name && st.shortcutChecked === 'locate');
    check(args, 'shortcut dialog is laid out visibly', st.shortcutBox && st.shortcutBox.width > 300 && st.shortcutBox.height > 200);
    args.screenshots.push(await hostCommand(child, root, 'captureWindow', { fileName: 'shortcut-dialog.png' }));
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('shortcut-form').requestSubmit(); true" });
    st = await waitState(child, root, value => value.feedbackOpen === true, 12000, 'shortcut success feedback');
    check(args, 'renderer shortcut dialog submits and shows success feedback',
      st.feedbackText.includes('已创建快捷方式') && st.feedbackText.includes('定位到启动器') && st.feedbackText.includes(root));
    const desktopA = path.join(root, 'shortcuts', 'CloudGameHub - 静默测试 甲.lnk');
    check(args, 'UI-created desktop shortcut exists at the sanitized expected path', fs.existsSync(desktopA));
    await hostCommand(child, root, 'evalLauncher', { code: "closeDialog('feedback')" });
    await waitState(child, root, value => value.feedbackOpen === false && value.shortcutOpen === false, 8000, 'feedback closed');
    await pause(120);
    check(args, 'shortcut staging is outside both visible shortcut destination directories',
      fs.existsSync(stagingDir) && samePath(path.dirname(stagingDir), root) &&
      !normalizePath(stagingDir).startsWith(normalizePath(desktopDir) + path.sep));
    check(args, 'desktop watcher observed only the final name while the first shortcut was created',
      desktopWatch.names.includes(path.basename(desktopA)) && !desktopWatch.names.some(isTemporaryLinkName));
    check(args, 'the first shortcut is moved out of staging with no temporary .lnk left there',
      fs.readdirSync(stagingDir).filter(isTemporaryLinkName).length === 0);

    // Exercise the real contextmenu -> IPC -> native popup path. The OS menu cannot
    // be clicked by this probe, so it is captured and dismissed through Menu.closePopup.
    const selectedBeforeMenu = (await hostCommand(child, root, 'state')).selected;
    const dispatchMenu = `(() => {
      const item = document.querySelectorAll('.game-item')[1];
      const r = item.getBoundingClientRect();
      item.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, view: window, button: 2, buttons: 2,
        clientX: Math.round(r.right + 4), clientY: Math.round(r.top + r.height / 2)
      }));
      return item.dataset.id;
    })()`;
    const menuTarget = await hostCommand(child, root, 'evalLauncher', { code: dispatchMenu });
    st = await waitState(child, root, value => value.railMenuOpen === true, 5000, 'native rail menu open');
    check(args, 'contextmenu on an unselected game opens the native rail menu without selecting or loading it',
      st.selected === selectedBeforeMenu && !st.drafts.some(d => d.gameId === menuTarget) && fb.loads() === 0);
    await hostCommand(child, root, 'closeRailMenu');
    st = await waitState(child, root, value => value.railMenuOpen === false, 5000, 'native rail menu closed');
    check(args, 'dismissing the native rail menu keeps the previous selection and page state',
      st.selected === selectedBeforeMenu && st.drafts.length === 1 && fb.loads() === 0);

    const exe = require('electron');
    let link = await hostCommand(child, root, 'readShortcut', { shortcutPath: desktopA });
    args.linkEvidence.push({ file: path.basename(desktopA), link });
    check(args, 'UI-created shortcut carries target, cwd, locate args and its own game AUMID',
      samePath(link.target, exe) && samePath(link.cwd, path.dirname(exe)) && link.args === `--game=${A.id}` &&
      link.appUserModelId === `org.cloudgamehub.desktop.v2.game.${A.id}`);
    const icoPath = path.join(root, 'shortcut-icons', A.id + '.ico');
    check(args, 'game icon is packaged to a PNG-in-ICO with the UTF-16 PNG header', fs.existsSync(icoPath) &&
      samePath(link.icon, icoPath) && fs.readFileSync(icoPath).subarray(0, 6).equals(Buffer.from([0, 0, 1, 0, 1, 0])));

    async function make(payload) {
      const res = await hostCommand(child, root, 'shortcut', { payload });
      if (res.created && res.link) args.linkEvidence.push({ file: path.basename(res.path), link: res.link });
      return res;
    }
    let res = await make({ target: 'startMenu', gameId: A.id, mode: 'locate' });
    check(args, 'start menu locate shortcut written with correct args', res.created && fs.existsSync(res.path) &&
      res.link.args === `--game=${A.id}` && path.dirname(res.path) === path.join(root, 'shortcuts', 'start-menu'));
    res = await make({ target: 'desktop', gameId: A.id, mode: 'silent', overwrite: 'replace' });
    check(args, 'desktop overwrite replaces the mode and keeps the same readable file', res.created && fs.existsSync(desktopA) &&
      res.link.args === `--game=${A.id} --play --silent` && res.path === desktopA);
    res = await make({ target: 'desktop', gameId: B.id, mode: 'silent' });
    check(args, 'iconless ordinary game falls back to the app EXE icon without blocking',
      res.created && res.iconFallback === true && res.link.args === `--game=${B.id} --play --silent` &&
      samePath(res.link.icon, exe));
    res = await make({ target: 'startMenu', gameId: B.id, mode: 'locate' });
    check(args, 'ordinary game locate shortcut is created', res.created && res.link.args === `--game=${B.id}` &&
      path.basename(res.path) === 'CloudGameHub - 普通 乙.lnk');

    const iconDir = path.dirname(icoPath);
    fs.renameSync(iconDir, iconDir + '-saved');
    fs.writeFileSync(iconDir, 'not a directory');
    res = await make({ target: 'startMenu', gameId: A.id, mode: 'silent', overwrite: 'replace' });
    check(args, 'an icon write failure still creates a working shortcut and falls back to the EXE icon',
      res.created && res.iconFallback === true && res.link.args === `--game=${A.id} --play --silent` &&
      samePath(res.link.icon, exe));

    const beforeCancel = fs.readFileSync(desktopA);
    res = await make({ target: 'desktop', gameId: A.id, mode: 'locate', overwrite: 'cancel' });
    check(args, 'cancelled overwrite reports canceled and leaves the original lnk untouched',
      res.canceled === true && fs.readFileSync(desktopA).equals(beforeCancel));
    res = await make({ target: 'desktop', gameId: A.id, mode: 'locate', overwrite: 'keepBoth' });
    check(args, 'keep both creates a stable short-id filename and leaves the original installed',
      res.created && res.path !== desktopA && path.basename(res.path) === `CloudGameHub - 静默测试 甲 (${A.id.slice(0, 6)}).lnk` &&
      fs.existsSync(res.path) && fs.readFileSync(desktopA).equals(beforeCancel));

    await pause(120);
    const watchedNames = [...desktopWatch.names, ...startMenuWatch.names];
    args.watchEvents = { desktop: [...desktopWatch.names], startMenu: [...startMenuWatch.names] };
    check(args, 'throughout normal shortcut writes desktop and start menu watchers saw only final-form names',
      watchedNames.length > 0 && !watchedNames.some(isTemporaryLinkName) &&
      desktopWatch.names.every(name => name === 'start-menu' || isFinalLinkName(name)) &&
      startMenuWatch.names.length > 0 && startMenuWatch.names.every(isFinalLinkName));
    check(args, 'the watcher observed desktop and start menu items including the collision name and iconless item',
      desktopWatch.names.includes('CloudGameHub - 普通 乙.lnk') && desktopWatch.names.includes(path.basename(res.path)) &&
      startMenuWatch.names.includes('CloudGameHub - 普通 乙.lnk') && startMenuWatch.names.includes(path.basename(desktopA)));
    check(args, 'successful shortcut operations leave no temporary .lnk in destinations or staging',
      !fs.readdirSync(desktopDir).concat(fs.readdirSync(startMenuDir)).some(isTemporaryLinkName) &&
      fs.readdirSync(stagingDir).filter(isTemporaryLinkName).length === 0);

    // Probe-only fault injection: validation error must clean only the staging file and leave the old link intact.
    const beforeStagedFailure = fs.readFileSync(desktopA);
    await hostCommand(child, root, 'shortcutWriteMode', { failStaging: true });
    let stagedFailureReported = false;
    try { await make({ target: 'desktop', gameId: A.id, mode: 'silent', overwrite: 'replace' }); }
    catch (error) { stagedFailureReported = /无法创建快捷方式/.test(error.message); }
    await hostCommand(child, root, 'shortcutWriteMode', {});
    check(args, 'injected staging validation failure is reported and leaves no temporary .lnk in staging',
      stagedFailureReported && fs.readdirSync(stagingDir).filter(isTemporaryLinkName).length === 0);
    check(args, 'injected staging validation failure leaves the existing shortcut bytes untouched',
      fs.readFileSync(desktopA).equals(beforeStagedFailure));

    // Probe-only direct mode covers the fallback used when no same-volume staging location exists.
    await hostCommand(child, root, 'shortcutWriteMode', { direct: true });
    const beforeDirectOverwrite = fs.readFileSync(desktopA);
    res = await make({ target: 'desktop', gameId: A.id, mode: 'locate', overwrite: 'replace' });
    check(args, 'fallback overwrites an existing shortcut at the final path when no same-volume staging exists',
      res.created && res.link.args === `--game=${A.id}` && !fs.readFileSync(desktopA).equals(beforeDirectOverwrite));

    const beforeDirectFailure = fs.readFileSync(desktopA);
    await hostCommand(child, root, 'shortcutWriteMode', { direct: true, failDirect: true });
    let directFailureReported = false;
    try { await make({ target: 'desktop', gameId: A.id, mode: 'silent', overwrite: 'replace' }); }
    catch (error) { directFailureReported = /无法创建快捷方式/.test(error.message); }
    await hostCommand(child, root, 'shortcutWriteMode', {});
    check(args, 'injected direct fallback failure is reported and restores the old shortcut bytes',
      directFailureReported && fs.readFileSync(desktopA).equals(beforeDirectFailure));

    const desktopB = path.join(desktopDir, 'CloudGameHub - 普通 乙.lnk');
    fs.rmSync(desktopB);
    await hostCommand(child, root, 'shortcutWriteMode', { direct: true });
    res = await make({ target: 'desktop', gameId: B.id, mode: 'locate' });
    await hostCommand(child, root, 'shortcutWriteMode', {});
    check(args, 'fallback creates a missing shortcut at its final path',
      res.created && res.link.args === `--game=${B.id}` && fs.existsSync(desktopB));
    await pause(120);
    const watchedAfterFallback = [...desktopWatch.names, ...startMenuWatch.names];
    check(args, 'direct fallback and injected failures never emit a temporary shortcut name in destination watchers',
      !watchedAfterFallback.some(isTemporaryLinkName) &&
      desktopWatch.names.every(name => name === 'start-menu' || isFinalLinkName(name)) &&
      startMenuWatch.names.every(isFinalLinkName));
    args.watchEvents = { desktop: [...desktopWatch.names], startMenu: [...startMenuWatch.names] };

    // Hot silent for an existing draft: move the same live view, no reload, no replacement draft.
    st = await hostCommand(child, root, 'state');
    const draftBefore = st.drafts.find(d => d.gameId === A.id).webContentsId;
    const loadsBefore = fa.loads();
    let second = spawnProbe(root, [`--game=${A.id}`, '--play', '--silent']);
    await waitExit(second, 10000);
    st = await waitState(child, root, value => value.hosts.length === 1, 12000, 'hot silent host');
    check(args, 'hot silent reuses the existing draft webContents and does not load a second page',
      st.hosts[0].webContentsId === draftBefore && fa.loads() === loadsBefore && !st.drafts.some(d => d.gameId === A.id) &&
      st.launcherVisible === true && st.selected === A.id && st.hasDraft === false);
    check(args, 'launcher remains visible with a running placeholder after silent transfer',
      st.placeholderHidden === false && st.placeholderStatus.includes('独立窗口'));
    args.screenshots.push(await hostCommand(child, root, 'capture', { fileName: 'running-placeholder.png' }));

    second = spawnProbe(root, [`--game=${A.id}`, '--play', '--silent']);
    await waitExit(second, 10000);
    await pause(700);
    st = await hostCommand(child, root, 'state');
    check(args, 'second instance for an already running host only focuses the existing window',
      st.hosts.length === 1 && st.hosts[0].webContentsId === draftBefore && fa.loads() === loadsBefore);

    await hostCommand(child, root, 'closeLauncher');
    st = await waitState(child, root, value => value.launcherVisible === false && value.launcherMode === 'hidden-for-game', 5000, 'launcher hidden for game');
    second = spawnProbe(root, [`--game=${A.id}`]);
    await waitExit(second, 10000);
    await pause(700);
    st = await hostCommand(child, root, 'state');
    check(args, 'locate with an existing host focuses it without showing a hidden launcher',
      st.hosts.length === 1 && st.hosts[0].webContentsId === draftBefore && st.launcherVisible === false && fa.loads() === loadsBefore);

    await hostCommand(child, root, 'key', { hostId: st.hosts[0].id, key: 'L', modifiers: ['control', 'shift'] });
    st = await waitState(child, root, value => value.launcherVisible === true, 8000, 'Ctrl+Shift+L reveals launcher');
    check(args, 'Ctrl+Shift+L reveals the launcher from the live shortcut window with the placeholder',
      st.launcherMode === 'visible' && st.selected === A.id && st.hasDraft === false && st.placeholderHidden === false);

    await hostCommand(child, root, 'command', { name: 'select', payload: B.id });
    await until(() => fb.loads() >= 1, 10000, 'ordinary draft fixture load');
    st = await waitState(child, root, value => value.drafts.some(d => d.gameId === B.id), 8000, 'ordinary draft created by explicit select');
    const ordinaryDraftWc = st.drafts.find(d => d.gameId === B.id).webContentsId;
    const ordinaryLoads = fb.loads();
    second = spawnProbe(root, [`--game=${B.id}`, '--play', '--silent']);
    await waitExit(second, 10000);
    st = await waitState(child, root, value => value.hosts.length === 2, 12000, 'ordinary hot silent host');
    check(args, 'hot silent for an ordinary game moves the existing draft without creating a replacement draft or reloading',
      st.drafts.length === 0 && st.hosts.some(h => h.gameId === B.id && h.webContentsId === ordinaryDraftWc) &&
      fb.loads() === ordinaryLoads && st.selected === B.id && st.hasDraft === false && st.placeholderHidden === false);

    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    desktopWatch?.close();
    startMenuWatch?.close();
    await stopChild(child);
    fa.close(); fb.close();
  }
}

async function scenarioColdSilentAndReveal(runRoot, args) {
  const root = newRoot(runRoot, 'cold-silent');
  const fa = await fixture();
  resetControl(root);
  const store = new Store(root, true);
  const a0 = store.upsert({ name: '冷却静默 甲', url: fa.url, singleSession: true });
  const A = store.data.games.find(g => g.id === a0.id);
  const child = spawnProbe(root, [`--game=${A.id}`, '--play', '--silent']);
  child._root = root;
  try {
    let st = await readyFor(root, child);
    check(args, 'cold silent starts with hidden launcher, no selection and no draft',
      st.launcherVisible === false && st.launcherMode === 'never-shown' && st.selected === null && st.drafts.length === 0 && st.hosts.length === 1);
    await until(() => fa.loads() === 1, 10000, 'single silent fixture load');
    const wcId = st.hosts[0].webContentsId;
    let second = spawnProbe(root, [`--game=${A.id}`, '--play', '--silent']);
    await waitExit(second, 10000);
    await pause(700);
    st = await hostCommand(child, root, 'state');
    check(args, 'duplicate cold silent second instance neither reloads nor opens a second window',
      st.hosts.length === 1 && st.hosts[0].webContentsId === wcId && fa.loads() === 1 && st.launcherVisible === false);

    await hostCommand(child, root, 'key', { hostId: st.hosts[0].id, key: 'L', modifiers: ['control', 'shift'] });
    st = await waitState(child, root, value => value.launcherVisible === true, 8000, 'reveal after cold silent');
    check(args, 'Ctrl+Shift+L reveals cold-silent launcher with the running game as passive placeholder and no second load',
      st.launcherMode === 'visible' && st.selected === A.id && st.hasDraft === false && st.placeholderHidden === false &&
      st.placeholderName === A.name && fa.loads() === 1);

    await hostCommand(child, root, 'closeLauncher');
    await waitState(child, root, value => value.launcherVisible === false && value.launcherMode === 'hidden-for-game', 5000, 'hidden after closing launcher');
    await hostCommand(child, root, 'closeHost');
    st = await waitState(child, root, value => value.hosts.length === 0 && value.launcherVisible === true, 10000, 'hidden launcher returns after closing game');
    check(args, '0.2.0 behavior kept: closing a game while launcher is hidden-for-game brings it back',
      st.launcherMode === 'visible' && st.hosts.length === 0 && st.launcherVisible === true);
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    await stopChild(child);
    fa.close();
  }
}

async function scenarioSilentExitAndFlush(runRoot, args) {
  const root = newRoot(runRoot, 'silent-exit');
  const fa = await fixture();
  resetControl(root);
  const store = new Store(root, true);
  const a0 = store.upsert({ name: '退出测试 甲', url: fa.url, singleSession: true });
  const A = store.data.games.find(g => g.id === a0.id);
  let child = spawnProbe(root, [`--game=${A.id}`, '--play', '--silent']);
  child._root = root;
  try {
    let st = await readyFor(root, child);
    await until(() => fa.loads() >= 1, 10000, 'silent exit fixture load');
    await hostCommand(child, root, 'setCookie', { hostId: st.hosts[0].id, name: 'cghprobe', value: 'persisted' });
    await hostCommand(child, root, 'closeHost', { hostId: st.hosts[0].id });
    const code = await waitExit(child, 20000);
    check(args, 'closing the only host of a never-shown silent session exits the whole app with code 0', code === 0);
    await pause(250);
    check(args, 'the hidden launcher is gone after the silent session exits', child.exitCode === 0);

    // A fresh process (normal start) should see the persistent cookie; this also proves the old process is not holding the profile.
    resetControl(root);
    child = spawnProbe(root, []);
    child._root = root;
    await readyFor(root, child);
    const cookies = await hostCommand(child, root, 'getCookies', { gameId: A.id, name: 'cghprobe' });
    check(args, 'the session cookie written in the silent session survives after flush and restart',
      Array.isArray(cookies) && cookies.some(c => c.name === 'cghprobe' && c.value === 'persisted'));
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    await stopChild(child);
    fa.close();
  }
}

async function scenarioOrdinarySilentReveal(runRoot, args) {
  const root = newRoot(runRoot, 'ordinary-silent');
  const fb = await fixture();
  resetControl(root);
  const store = new Store(root, true);
  const b0 = store.upsert({ name: '普通游戏 乙', url: fb.url, singleSession: false });
  const B = store.data.games.find(g => g.id === b0.id);
  const child = spawnProbe(root, [`--game=${B.id}`, '--play', '--silent'], { CGH_PROBE_DISMISS_ROUTE_ERROR: '1' });
  child._root = root;
  try {
    let st = await readyFor(root, child);
    await until(() => fb.loads() === 1, 10000, 'ordinary silent single load');
    check(args, 'ordinary non-single-session game cold silent loads once with no launcher draft or replacement',
      st.drafts.length === 0 && st.hosts.length === 1 && st.launcherVisible === false && fb.loads() === 1);
    const second = spawnProbe(root, []);
    await waitExit(second, 10000);
    st = await waitState(child, root, value => value.launcherVisible === true, 8000, 'normal no-arg wake reveals ordinary silent');
    check(args, 'no-arg hot wake from silent shows a passive running placeholder and does not auto-create a second page',
      st.selected === B.id && st.hasDraft === false && st.placeholderHidden === false &&
      st.placeholderDetail.includes('没有重复加载') && fb.loads() === 1);
    const launch = await hostCommand(child, root, 'command', { name: 'launch', payload: null });
    check(args, 'launcher start button focuses the running host when no draft exists', launch.ok === true);
    st = await hostCommand(child, root, 'state');
    check(args, 'focusing the existing ordinary host did not add a draft or reload the page',
      st.drafts.length === 0 && st.hosts.length === 1 && fb.loads() === 1);
    await hostCommand(child, root, 'queueArgv', { argv: ['--game=00000000-0000-4000-8000-000000000000'] });
    await hostCommand(child, root, 'queueArgv', { argv: ['--game=bad', '--play', '--silent'] });
    await pause(700);
    st = await hostCommand(child, root, 'state');
    check(args, 'hot missing and malformed targets keep the existing state, selection and loaded pages',
      st.launcherVisible === true && st.selected === B.id && st.hosts.length === 1 &&
      st.drafts.length === 0 && fb.loads() === 1);
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    await stopChild(child);
    fb.close();
  }
}

async function scenarioInvalidCold(runRoot, args) {
  const root = newRoot(runRoot, 'invalid-cold');
  const fa = await fixture();
  resetControl(root);
  const store = new Store(root, true);
  store.upsert({ name: '不应打开 甲', url: fa.url, singleSession: true });
  const child = spawnProbe(root, ['--game=00000000-0000-4000-8000-000000000000', '--play', '--silent'], { CGH_PROBE_DISMISS_ROUTE_ERROR: '1' });
  child._root = root;
  try {
    const code = await waitExit(child, 15000);
    check(args, 'invalid target id cold start exits instead of leaving an invisible process', code === 0);
    check(args, 'invalid target id cold start never loads any official page', fa.loads() === 0);
    check(args, 'invalid target id cold start never runs the ordinary first-game selection', !fs.existsSync(path.join(root, 'routing-ready.json')));
    fs.writeFileSync(path.join(root, 'invalid-host.log'), child._log);
  } finally {
    await stopChild(child);
    fa.close();
  }
}

async function scenarioMultiSilentClose(runRoot, args) {
  const root = newRoot(runRoot, 'multi-silent');
  const fa = await fixture();
  const fb = await fixture();
  resetControl(root);
  const store = new Store(root, true);
  const a0 = store.upsert({ name: '多窗甲', url: fa.url, singleSession: true });
  const b0 = store.upsert({ name: '多窗乙', url: fb.url, singleSession: false });
  const A = store.data.games.find(g => g.id === a0.id);
  const B = store.data.games.find(g => g.id === b0.id);
  const child = spawnProbe(root, [`--game=${A.id}`, '--play', '--silent']);
  child._root = root;
  try {
    let st = await readyFor(root, child);
    const second = spawnProbe(root, [`--game=${B.id}`, '--play', '--silent']);
    await waitExit(second, 10000);
    st = await waitState(child, root, value => value.hosts.length === 2, 12000, 'two silent hosts');
    check(args, 'two different silent shortcut requests open two hosts while the launcher stays hidden',
      st.hosts.length === 2 && st.launcherVisible === false && st.launcherMode === 'never-shown' && st.drafts.length === 0);
    const hostA = st.hosts.find(h => h.gameId === A.id);
    const hostB = st.hosts.find(h => h.gameId === B.id);
    const wcB = hostB.webContentsId;
    await hostCommand(child, root, 'closeHost', { hostId: hostA.id });
    st = await waitState(child, root, value => value.hosts.length === 1, 8000, 'one of two silent hosts closed');
    await pause(300);
    check(args, 'closing one of two never-shown silent hosts neither quits nor reveals the launcher',
      st.launcherVisible === false && st.launcherMode === 'never-shown' && st.hosts.length === 1 &&
      st.hosts[0].gameId === B.id && st.hosts[0].webContentsId === wcB && child.exitCode === null);
    await hostCommand(child, root, 'closeHost', { hostId: hostB.id });
    assert.equal(await waitExit(child, 20000), 0);
    check(args, 'closing the last remaining silent host exits cleanly with code 0', child.exitCode === 0);
  } finally {
    await stopChild(child);
    fa.close(); fb.close();
  }
}

async function scenarioF014RestoreLayout(runRoot, args) {
  const root = newRoot(runRoot, 'f014-restore');
  const fa = await fixture();
  const fb = await fixture();
  resetControl(root);
  const store = new Store(root, true);
  const a0 = store.upsert({ name: '唤醒白屏甲', url: fa.url, singleSession: false });
  const b0 = store.upsert({ name: '唤醒白屏乙', url: fb.url, singleSession: false });
  const A = store.data.games.find(g => g.id === a0.id);
  const B = store.data.games.find(g => g.id === b0.id);
  const child = spawnProbe(root, []);
  child._root = root;
  const near = (a, b) => Math.abs(a - b) <= 1;
  const draftFits = (draft, content) => Boolean(draft && draft.visible && content &&
    draft.bounds.x === 64 && draft.bounds.y === 40 &&
    near(draft.bounds.width, content.width - 64) && near(draft.bounds.height, content.height - 40));
  const hostFits = (host, top) => Boolean(host && host.viewVisible && host.content.width > 0 && host.content.height > 0 &&
    host.view.x === 0 && host.view.y === top && near(host.view.width, host.content.width) &&
    near(host.view.height, host.content.height - top));
  const evalDraft = async (gameId, code) => hostCommand(child, root, 'evalDraft', { gameId, code });
  const draftReady = async gameId => {
    await until(async () => {
      try { return await evalDraft(gameId, "document.readyState === 'complete'"); } catch { return false; }
    }, 15000, `F-014 draft ${gameId} ready`);
  };

  try {
    let st = await readyFor(root, child);
    await until(() => fa.loads() >= 1, 10000, 'F-014 A draft fixture load');
    await draftReady(A.id);
    st = await waitState(child, root, value => value.selected === A.id && value.drafts.some(d => d.gameId === A.id), 8000, 'F-014 initial draft');
    const initial = st.drafts.find(d => d.gameId === A.id);
    const initialContent = st.launcherContent;
    const initialNonce = await evalDraft(A.id, 'nonce');
    check(args, 'F-014 setup: launcher draft fills the client area before minimize', draftFits(initial, initialContent));
    check(args, '防息屏: launcher-only startup has no display-sleep blocker',
      st.powerBlocker && st.powerBlocker.type === 'prevent-display-sleep' && st.powerBlocker.started === false);

    await hostCommand(child, root, 'minimizeLauncher');
    st = await waitState(child, root, value => value.launcherMinimized === true, 5000, 'F-014 launcher minimized');
    const minimized = st.drafts.find(d => d.gameId === A.id);
    check(args, 'F-014 minimize: a minimized launcher reports 0×0 content while the draft keeps its last valid bounds',
      st.launcherContent.width === 0 && st.launcherContent.height === 0 &&
      minimized.bounds.width > 0 && minimized.bounds.height > 0);

    const second = spawnProbe(root, [`--game=${A.id}`]);
    await waitExit(second, 10000);
    st = await waitState(child, root, value => value.launcherMinimized === false && value.launcherVisible === true && value.selected === A.id,
      8000, 'F-014 locate restores minimized launcher');
    const restored = st.drafts.find(d => d.gameId === A.id);
    check(args, 'F-014: locating the same game shortcut after minimize restores a nonzero, correctly sized draft view',
      draftFits(restored, st.launcherContent));
    check(args, 'F-014: shortcut restore keeps the same live WebContents and fixture DOM (no reload/recreate)',
      restored.webContentsId === initial.webContentsId && (await evalDraft(A.id, 'nonce')) === initialNonce);
    args.screenshots.push(await hostCommand(child, root, 'captureWindow', { fileName: 'f014-launcher-restored.png' }));

    await hostCommand(child, root, 'minimizeLauncher');
    await waitState(child, root, value => value.launcherMinimized === true, 5000, 'F-014 minimized for plain restore');
    await hostCommand(child, root, 'restoreLauncher');
    st = await waitState(child, root, value => value.launcherMinimized === false && value.launcherVisible === true, 5000, 'F-014 plain restore');
    check(args, 'F-014 control: ordinary restore without a shortcut still lays out the draft',
      draftFits(st.drafts.find(d => d.gameId === A.id), st.launcherContent));

    await hostCommand(child, root, 'minimizeLauncher');
    await waitState(child, root, value => value.launcherMinimized === true, 5000, 'F-014 minimized before other-game shortcut');
    const other = spawnProbe(root, [`--game=${B.id}`]);
    await waitExit(other, 10000);
    st = await waitState(child, root, value => value.launcherMinimized === false && value.launcherVisible === true &&
      value.selected === B.id && value.drafts.some(d => d.gameId === B.id), 8000, 'F-014 other game located after minimize');
    await draftReady(B.id);
    st = await hostCommand(child, root, 'state');
    check(args, 'F-014: a different game shortcut received while minimized creates a new draft that gets valid bounds after restore',
      draftFits(st.drafts.find(d => d.gameId === B.id), st.launcherContent));
    check(args, 'F-014: the previous game draft stays hidden with its live nonce and nonzero bounds',
      st.drafts.some(d => d.gameId === A.id && d.visible === false && d.bounds.width > 0 &&
        d.bounds.height > 0) && (await evalDraft(A.id, 'nonce')) === initialNonce);

    const beforeHost = await hostCommand(child, root, 'state');
    const launched = await hostCommand(child, root, 'command', { name: 'launch', payload: null });
    check(args, 'F-014 host setup: launcher launch command opens the independent host', launched.ok === true);
    st = await waitState(child, root, value => value.hosts.length === 1 && value.hosts[0].gameId === B.id, 12000, 'F-014 host opened');
    await pause(300);
    const hostId = st.hosts[0].id;
    const hostNonce = await hostCommand(child, root, 'evalHost', { hostId, code: 'nonce' });
    check(args, '防息屏: the first host starts the display-sleep blocker instead of app-suspension',
      st.powerBlocker && st.powerBlocker.type === 'prevent-display-sleep' && st.powerBlocker.started === true);
    check(args, '防息屏: blocker was stopped before any host existed', beforeHost.powerBlocker.started === false);

    await hostCommand(child, root, 'minimizeHost', { hostId });
    st = await waitState(child, root, value => value.hosts[0].minimized === true, 5000, 'F-014 host minimized');
    const hostBeforeResize = st.hosts[0];
    check(args, 'F-014 host: a minimized host keeps its last valid (nonzero) view bounds',
      hostBeforeResize.view.width > 0 && hostBeforeResize.view.height > 0);
    await hostCommand(child, root, 'resizeLauncher', { width: 1100, height: 760 });
    st = await waitState(child, root, value => value.hosts[0].minimized === true &&
      near(value.launcherContent.width, 1100) && near(value.launcherContent.height, 760), 5000, 'F-014 launcher resized');
    check(args, 'F-014 host: a layout triggered by resizing another window must not wipe a minimized host to 0×0',
      st.hosts[0].view.width === hostBeforeResize.view.width && st.hosts[0].view.height === hostBeforeResize.view.height &&
      st.hosts[0].view.width > 0 && st.hosts[0].view.height > 0);

    const third = spawnProbe(root, [`--game=${B.id}`]);
    await waitExit(third, 10000);
    st = await waitState(child, root, value => value.hosts[0].minimized === false && value.hosts[0].visible === true,
      8000, 'F-014 locate shortcut restores minimized host');
    const restoredHost = st.hosts[0];
    check(args, 'F-014 host: the locate shortcut restores a correctly sized nonzero game view',
      hostFits(restoredHost, 40) && restoredHost.webContentsId === hostBeforeResize.webContentsId);
    check(args, 'F-014 host: restore keeps the live game WebContents and DOM state (no reload)',
      (await hostCommand(child, root, 'evalHost', { hostId, code: 'nonce' })) === hostNonce);
    args.screenshots.push(await hostCommand(child, root, 'captureHostWindow', { hostId, fileName: 'f014-host-restored.png' }));

    await hostCommand(child, root, 'closeHost', { hostId });
    st = await waitState(child, root, value => value.hosts.length === 0 && value.powerBlocker.started === false,
      10000, 'F-014 closing last host stops blocker');
    check(args, '防息屏: closing the last host stops the display-sleep blocker', st.powerBlocker.started === false);
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    await stopChild(child);
    fa.close();
    fb.close();
  }
}

async function run() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runRoot = path.resolve(APP_ROOT, 'output', `routing-${stamp}`);
  fs.mkdirSync(runRoot, { recursive: true });
  const args = { checks: [], linkEvidence: [], screenshots: [], watchEvents: null };
  const scenarios = [
    scenarioNormalAndShortcuts,
    scenarioColdSilentAndReveal,
    scenarioSilentExitAndFlush,
    scenarioOrdinarySilentReveal,
    scenarioInvalidCold,
    scenarioMultiSilentClose,
    scenarioF014RestoreLayout
  ];
  try {
    for (const scenario of scenarios) {
      await scenario(runRoot, args);
      fs.writeFileSync(path.join(runRoot, 'progress.json'), JSON.stringify({ checks: args.checks.length, last: args.checks.at(-1) }, null, 2));
    }
    const report = { status: 'PASS', checks: args.checks, links: args.linkEvidence, screenshots: args.screenshots, watchEvents: args.watchEvents, limits: [
      'The native context menu is opened and dismissed through the real contextmenu -> IPC -> Menu.popup path, but its menu item clicks are not automated.',
      'Local HTTP fixtures only; no official site login, queue or streaming acceptance is claimed.'
    ] };
    fs.writeFileSync(path.join(runRoot, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    console.log('Evidence:', runRoot);
  } catch (error) {
    fs.writeFileSync(path.join(runRoot, 'failure.txt'), error.stack || String(error));
    console.error(error.stack || error);
    console.error('Evidence:', runRoot);
    process.exitCode = 1;
  }
}

if (require.main === module) run();

module.exports = { host };
