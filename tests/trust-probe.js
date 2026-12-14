'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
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
    try { if (await check()) return; } catch (error) { lastError = error; }
    await pause(80);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function writeJson(file, value) {
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2));
  fs.renameSync(temp, file);
}

function readJsonLines(file) {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  } catch { return []; }
}

function newRoot(runRoot, label) {
  const dir = path.join(runRoot, label);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function check(args, name, condition) {
  assert.ok(condition, name);
  args.checks.push(name);
}

function createStore(root, games, accepted = true) {
  const store = new Store(root, true);
  for (const game of games) {
    const created = store.upsert(game);
    if (game.artificialIcon) store.setIcon(created.id, created.url, ICON_DATA);
  }
  store.data.settings.noticeAcceptedVersion = accepted ? 1 : 0;
  store.save();
  return store;
}

function stripNoticeVersion(root) {
  const file = path.join(root, 'catalog.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete raw.settings.noticeAcceptedVersion;
  fs.writeFileSync(file, JSON.stringify(raw, null, 2));
  return raw;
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
      const pref = document.getElementById('preferences');
      const dc = document.getElementById('data-confirm');
      const fb = document.getElementById('feedback');
      const root = document.getElementById('data-root');
      return {
        settingsOpen: !!(pref && pref.open),
        dataRootText: root ? root.textContent : '',
        dataConfirmOpen: !!(dc && dc.open),
        dataConfirmText: dc ? dc.innerText : '',
        dataConfirmTitle: document.getElementById('data-confirm-title')?.textContent || '',
        dataConfirmStep: document.getElementById('data-confirm-step')?.textContent || '',
        dataConfirmNext: document.getElementById('data-confirm-next')?.textContent || '',
        dataConfirmError: document.getElementById('data-confirm-error')?.textContent || '',
        feedbackOpen: !!(fb && fb.open),
        feedbackText: document.getElementById('feedback-message')?.textContent || ''
      };
    })()`);
  } catch { return null; }
}

async function describe(api) {
  const snap = api.snapshot();
  const ui = await readUi(api);
  const nw = typeof api.getNoticeWindow === 'function' ? api.getNoticeWindow() : null;
  return {
    pid: process.pid,
    launcherVisible: api.launcher && !api.launcher.isDestroyed() ? api.launcher.isVisible() : false,
    launcherMode: api.getLauncherMode(),
    selected: snap.selected,
    hasDraft: snap.hasDraft,
    pageStatus: snap.pageStatus,
    gameCount: snap.games.length,
    games: snap.games.map(g => ({ id: g.id, name: g.name, hasIcon: !!g.icon })),
    settings: snap.settings,
    dataPath: snap.dataPath,
    busy: api.getDataOperationBusy(),
    windows: snap.windows,
    drafts: [...api.drafts.entries()].map(([gameId, record]) => ({
      gameId, webContentsId: record.view.webContents.id, url: record.view.webContents.getURL()
    })),
    hosts: [...api.games.values()].map(h => ({
      id: h.id, gameId: h.record.game.id, webContentsId: h.record.view.webContents.id,
      url: h.record.view.webContents.getURL(), visible: h.win.isVisible()
    })),
    notice: nw && !nw.isDestroyed() ? { title: nw.getTitle(), url: nw.webContents.getURL(), visible: nw.isVisible() } : null,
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
    case 'evalDraft': {
      const record = api.drafts.get(command.gameId);
      if (!record) throw new Error('没有找到 draft: ' + command.gameId);
      return record.view.webContents.executeJavaScript(command.code);
    }
    case 'evalNotice': {
      const win = api.getNoticeWindow();
      if (!win || win.isDestroyed()) throw new Error('说明窗口未打开');
      return win.webContents.executeJavaScript(command.code);
    }
    case 'captureWindow': {
      const { desktopCapturer, screen } = require('electron');
      const win = command.target === 'notice' ? api.getNoticeWindow() : api.launcher;
      if (!win || win.isDestroyed()) throw new Error('窗口不存在，无法截图');
      win.show();
      win.focus();
      await pause(300);
      const [width, height] = win.getSize();
      const scale = screen.getDisplayMatching(win.getBounds()).scaleFactor;
      const sources = await desktopCapturer.getSources({
        types: ['window'], thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) }
      });
      const own = sources.find(s => s.id === win.getMediaSourceId());
      if (!own || own.thumbnail.isEmpty()) throw new Error('窗口截图不可用');
      const file = command.fileName && path.isAbsolute(command.fileName)
        ? command.fileName
        : path.join(api.root, command.fileName || 'window-capture.png');
      fs.writeFileSync(file, own.thumbnail.toPNG());
      return file;
    }
    case 'setCookie': {
      const ses = api.createSession(command.gameId);
      const game = api.store.data.games.find(g => g.id === command.gameId);
      const url = command.url || (game ? game.url : '');
      if (!url) throw new Error('缺少 cookie URL');
      await ses.cookies.set({
        url, name: command.name, value: command.value,
        expirationDate: Math.floor(Date.now() / 1000) + 3600
      });
      return { set: true };
    }
    case 'getCookies': {
      const ses = api.createSession(command.gameId);
      const cookies = await ses.cookies.get({});
      return cookies.filter(c => !command.name || c.name === command.name).map(c => ({ name: c.name, value: c.value }));
    }
    case 'quit': {
      setTimeout(() => { try { api.app.quit(); } catch {} }, 100);
      return { scheduled: true };
    }
    default: throw new Error('未知的 trust host 命令：' + command.action);
  }
}

// Runs inside Electron's main process after startup has completed (CGH_PROBE_MODE=trust).
async function host(api) {
  const root = api.root;
  const commandFile = path.join(root, 'trust-command.json');
  const responseFile = path.join(root, 'trust-response.json');
  const readyFile = path.join(root, 'trust-ready.json');
  writeJson(readyFile, await describe(api));
  let seen = 0;
  for (;;) {
    await pause(30);
    const command = readJson(commandFile);
    if (!command || command.id === seen) continue;
    seen = command.id;
    let response;
    try { response = { id: command.id, ok: true, data: await handleHostCommand(api, command) }; }
    catch (error) { response = { id: command.id, ok: false, error: error.stack || String(error) }; }
    try { writeJson(responseFile, response); } catch {}
  }
}

function spawnTrust(root, args = [], extraEnv = {}) {
  const env = { ...process.env, CGH_PROBE: '1', CGH_PROBE_ROOT: root, CGH_PROBE_MODE: 'trust', ...extraEnv };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.CGH_PROBE_SKIP_NOTICE;
  const child = spawn(require('electron'), ['.', ...args], {
    cwd: APP_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
  });
  child._root = root;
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
  if (!child) return;
  try { fs.writeFileSync(path.join(child._root, 'host.log'), child._log || ''); } catch {}
  if (child.exitCode !== null) return;
  try { child.kill(); } catch {}
  try { await waitExit(child, 5000); } catch {}
}

let commandSequence = 0;
async function hostCommand(child, root, action, extra = {}) {
  const id = ++commandSequence;
  writeJson(path.join(root, 'trust-command.json'), { id, action, ...extra });
  const responseFile = path.join(root, 'trust-response.json');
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

async function waitTrustReady(root, child, timeout = 15000) {
  await until(() => child.exitCode === null && !!readJson(path.join(root, 'trust-ready.json')), timeout, 'trust host ready');
  return readJson(path.join(root, 'trust-ready.json'));
}

async function waitNoticeReady(controlDir, child, timeout = 15000) {
  const file = path.join(controlDir, 'notice-probe-ready.json');
  await until(() => child.exitCode === null && !!readJson(file), timeout, 'notice gate ready');
  return readJson(file);
}

async function openSettings(child, root) {
  await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('settings').click(); true" });
  return await waitState(child, root, value => value.settingsOpen === true, 8000, 'settings open');
}

function samePath(a, b) {
  return a && b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

async function scenarioNoticeAccept(runRoot, args) {
  const root = newRoot(runRoot, 'notice-accept');
  const fa = await fixture();
  const store = new Store(root, true);
  const a = store.upsert({ name: '说明门控 甲', url: fa.url });
  store.save();
  stripNoticeVersion(root);
  const control = path.join(runRoot, 'notice-accept-control');
  fs.mkdirSync(control, { recursive: true });
  const shot = path.join(runRoot, 'notice-gate.png');
  let child = spawnTrust(root, [], { CGH_PROBE_NOTICE_CONTROL: control, CGH_PROBE_NOTICE_SHOT: shot });
  try {
    const gate = await waitNoticeReady(control, child);
    check(args, 'legacy settings show the notice gate before any official page is loaded',
      gate.mode === 'gate' && gate.launcherVisible === false && gate.drafts === 0 && gate.hosts === 0 && fa.loads() === 0);
    await until(() => fs.existsSync(shot), 5000, 'gate screenshot');
    args.screenshots.push(shot);
    fs.writeFileSync(path.join(control, 'notice-probe-action.txt'), 'accept');
    let st = await waitTrustReady(root, child);
    check(args, 'accepting the notice saves version 1 and continues the normal route',
      st.settings.noticeAcceptedVersion === 1 && st.selected === a.id && st.launcherVisible === true &&
      st.notice === null && st.drafts.some(d => d.gameId === a.id));
    await until(() => fa.loads() >= 1, 10000, 'game load after notice accept');
    const saved = JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8'));
    check(args, 'notice acceptance is persisted in catalog.json without changing schemaVersion',
      saved.settings.noticeAcceptedVersion === 1 && saved.schemaVersion === 1);

    const shown = await hostCommand(child, root, 'command', { name: 'showNotice', payload: null });
    check(args, 'settings can request the read-only notice window', shown.ok === true);
    st = await waitState(child, root, value => !!value.notice && value.notice.url.includes('mode=review'), 8000, 'review notice window');
    check(args, 'review notice window shows the same title and does not change the acceptance value',
      st.notice.title.includes('使用前说明') && st.settings.noticeAcceptedVersion === 1);
    const reviewShot = path.join(runRoot, 'notice-review.png');
    await hostCommand(child, root, 'captureWindow', { target: 'notice', fileName: reviewShot });
    args.screenshots.push(reviewShot);
    await hostCommand(child, root, 'evalNotice', { code: "document.getElementById('notice-close').click(); true" });
    st = await waitState(child, root, value => value.notice === null, 8000, 'review notice closed');
    check(args, 'closing the review window leaves the accepted notice version untouched', st.settings.noticeAcceptedVersion === 1);

    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);

    const child2 = spawnTrust(root, []);
    try {
      const second = await waitTrustReady(root, child2);
      check(args, 'a second launch after acceptance does not show the notice again',
        second.notice === null && second.settings.noticeAcceptedVersion === 1 && second.selected === a.id);
      await hostCommand(child2, root, 'quit');
      assert.equal(await waitExit(child2, 15000), 0);
    } finally { await stopChild(child2); }
  } finally {
    await stopChild(child);
    fa.close();
  }
}

async function scenarioNoticeDecline(runRoot, args) {
  const root = newRoot(runRoot, 'notice-decline');
  const fa = await fixture();
  const store = new Store(root, true);
  store.upsert({ name: '拒绝测试 甲', url: fa.url });
  store.save();
  stripNoticeVersion(root);
  const control = path.join(runRoot, 'notice-decline-control');
  fs.mkdirSync(control, { recursive: true });
  let child = spawnTrust(root, [], { CGH_PROBE_NOTICE_CONTROL: control });
  try {
    const gate = await waitNoticeReady(control, child);
    check(args, 'decline scenario starts at the gate with zero official page loads',
      gate.mode === 'gate' && fa.loads() === 0);
    fs.writeFileSync(path.join(control, 'notice-probe-action.txt'), 'decline');
    assert.equal(await waitExit(child, 15000), 0);
    check(args, 'declining the notice exits without loading an official page', fa.loads() === 0);
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8'));
    check(args, 'declining does not record notice acceptance', (raw.settings.noticeAcceptedVersion || 0) === 0);
    check(args, 'declined gate never reaches the post-startup probe host', !fs.existsSync(path.join(root, 'trust-ready.json')));

    const control2 = path.join(runRoot, 'notice-decline-control-2');
    fs.mkdirSync(control2, { recursive: true });
    child = spawnTrust(root, [], { CGH_PROBE_NOTICE_CONTROL: control2 });
    const again = await waitNoticeReady(control2, child);
    check(args, 'the notice is shown again after a declined launch', again.mode === 'gate' && fa.loads() === 0);
    fs.writeFileSync(path.join(control2, 'notice-probe-action.txt'), 'accept');
    const st = await waitTrustReady(root, child);
    check(args, 'accepting after a previous decline records version 1', st.settings.noticeAcceptedVersion === 1 && st.selected !== null);
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    await stopChild(child);
    fa.close();
  }
}

async function scenarioNoticeSilentQueued(runRoot, args) {
  const root = newRoot(runRoot, 'notice-silent');
  const fa = await fixture();
  const fb = await fixture();
  const store = createStore(root, [
    { name: '静默门控 甲', url: fa.url, singleSession: true },
    { name: '静默门控 乙', url: fb.url, singleSession: false }
  ], false);
  stripNoticeVersion(root);
  const [A, B] = store.data.games;
  const control = path.join(runRoot, 'notice-silent-control');
  fs.mkdirSync(control, { recursive: true });
  const child = spawnTrust(root, [`--game=${A.id}`, '--play', '--silent'], { CGH_PROBE_NOTICE_CONTROL: control });
  try {
    const gate = await waitNoticeReady(control, child);
    check(args, 'silent shortcut still opens the independent notice gate without showing the launcher or loading pages',
      gate.mode === 'gate' && gate.launcherVisible === false && gate.drafts === 0 && gate.hosts === 0 &&
      fa.loads() === 0 && fb.loads() === 0);

    const second = spawnTrust(root, [`--game=${B.id}`], { CGH_PROBE_NOTICE_CONTROL: control });
    await waitExit(second, 10000);
    await pause(500);
    check(args, 'a second-instance request during the gate waits instead of bypassing it',
      fa.loads() === 0 && fb.loads() === 0 && !fs.existsSync(path.join(root, 'trust-ready.json')));
    fs.writeFileSync(path.join(control, 'notice-probe-action.txt'), 'accept');

    const st = await waitState(child, root,
      value => value.settings.noticeAcceptedVersion === 1 && value.hosts.length === 1 &&
        value.drafts.some(d => d.gameId === B.id) && value.launcherVisible === true,
      15000, 'queued route after notice accept');
    check(args, 'after acceptance the silent cold route and the queued locate request run in order',
      st.selected === B.id && st.hosts.length === 1 && st.hosts[0].gameId === A.id &&
      st.drafts.some(d => d.gameId === B.id) && st.notice === null);
    await until(() => fa.loads() === 1 && fb.loads() === 1, 10000, 'exactly one load per accepted request');
    check(args, 'no page loaded before acceptance and both accepted requests load once', fa.loads() === 1 && fb.loads() === 1);
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    await stopChild(child);
    fa.close(); fb.close();
  }
}

async function scenarioDataSectionAndClear(runRoot, args) {
  const root = newRoot(runRoot, 'data-clear');
  const fa = await fixture();
  const fb = await fixture();
  const store = createStore(root, [
    { name: '清理测试 甲', url: fa.url, singleSession: true, artificialIcon: true },
    { name: '清理测试 乙', url: fb.url, singleSession: false }
  ], true);
  const [A, B] = store.data.games;
  const orphanId = '99999999-9999-4999-8999-999999999999';
  const openRecord = path.join(runRoot, 'data-clear-open-record.jsonl');
  const outside = path.join(runRoot, 'outside-sentinel-data-clear.txt');
  fs.writeFileSync(outside, 'keep');
  fs.mkdirSync(path.join(root, 'shortcut-icons'), { recursive: true });
  fs.writeFileSync(path.join(root, 'shortcut-icons', A.id + '.ico'), 'icon sentinel');
  let child = spawnTrust(root, [], { CGH_PROBE_OPEN_RECORD: openRecord });
  try {
    let st = await waitTrustReady(root, child);
    check(args, 'accepted host exposes dataPath and keeps its normal startup route',
      st.dataPath === root && st.settings.noticeAcceptedVersion === 1 && st.selected === A.id && st.drafts.length === 1);
    st = await openSettings(child, root);
    check(args, 'settings show the real data path and safety/data controls',
      st.dataRootText === root && st.settingsOpen === true);
    const settingsShot = path.join(runRoot, 'safety-data-settings.png');
    await hostCommand(child, root, 'captureWindow', { target: 'launcher', fileName: settingsShot });
    args.screenshots.push(settingsShot);
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('open-data-dir').click(); true" });
    await until(() => readJsonLines(openRecord).some(e => e.kind === 'data-directory' && samePath(e.path, root)),
      5000, 'open data directory probe record');
    check(args, 'open data directory asks the shell for the app data root', true);

    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('clear-login-data').click(); true" });
    st = await waitState(child, root, value => value.dataConfirmOpen === true, 5000, 'clear confirmation open');
    check(args, 'clear confirmation first lists the scope and keeps the game list',
      st.dataConfirmTitle === '清除登录与缓存？' && st.dataConfirmText.includes('登录态、Cookie') &&
      st.dataConfirmText.includes('保留：游戏列表') && st.dataConfirmNext === '继续');
    const clearConfirmShot = path.join(runRoot, 'clear-login-confirm.png');
    await hostCommand(child, root, 'captureWindow', { target: 'launcher', fileName: clearConfirmShot });
    args.screenshots.push(clearConfirmShot);
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('data-confirm-next').click(); true" });
    st = await waitState(child, root, value => value.dataConfirmStep.includes('再次确认') &&
      value.dataConfirmNext === '确认清除登录与缓存', 5000, 'clear confirmation second step');
    check(args, 'clear action requires a distinct second confirmation', true);
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('data-confirm-cancel').click(); true" });
    st = await waitState(child, root, value => value.dataConfirmOpen === false && value.settingsOpen === true, 5000, 'clear confirmation cancelled');
    check(args, 'cancelling clear confirmation leaves settings open and changes nothing', st.settings.noticeAcceptedVersion === 1 && st.gameCount === 2);

    await hostCommand(child, root, 'setCookie', { gameId: A.id, name: 'cgh_cookie', value: 'A' });
    await hostCommand(child, root, 'setCookie', { gameId: B.id, name: 'cgh_cookie', value: 'B' });
    await hostCommand(child, root, 'setCookie', { gameId: orphanId, name: 'cgh_cookie', value: 'orphan', url: fa.url });
    check(args, 'orphan game partition cookie is seeded before clearing',
      (await hostCommand(child, root, 'getCookies', { gameId: orphanId, name: 'cgh_cookie' })).length === 1);
    await until(() => fa.loads() >= 1, 10000, 'first draft load for storage seed');
    const before = await hostCommand(child, root, 'evalDraft', {
      gameId: A.id,
      code: "(async()=>{localStorage.setItem('cghLocal','keep-me'); document.cookie='cgh_js=1; path=/'; await window.dbWrite('idx'); return {local:localStorage.getItem('cghLocal'),db:await dbRead(),cookie:document.cookie};})()"
    });
    check(args, 'fixture stores cookie, localStorage and IndexedDB before clearing',
      before.local === 'keep-me' && before.db === 'idx' && before.cookie.includes('cgh_js=1'));
    check(args, 'cookies seeded for both games before clearing',
      (await hostCommand(child, root, 'getCookies', { gameId: A.id, name: 'cgh_cookie' })).length === 1 &&
      (await hostCommand(child, root, 'getCookies', { gameId: B.id, name: 'cgh_cookie' })).length === 1);
    await hostCommand(child, root, 'evalLauncher', { code: "document.querySelector('[data-close=preferences]').click(); true" });
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);

    child = spawnTrust(root, [], { CGH_PROBE_OPEN_RECORD: openRecord, CGH_PROBE_DATA_DELAY: '1500' });
    st = await waitTrustReady(root, child);
    check(args, 'after restart the persisted cookies are still present for the two catalog games',
      (await hostCommand(child, root, 'getCookies', { gameId: A.id, name: 'cgh_cookie' })).length === 1 &&
      (await hostCommand(child, root, 'getCookies', { gameId: B.id, name: 'cgh_cookie' })).length === 1);
    await until(() => fa.loads() >= 2, 10000, 'A loaded after restart');
    // Accessing the orphan's cookies is intentionally deferred until after clearing so the
    // directory scan (not the in-memory map) has to discover cgh-game-<orphan>.
    await openSettings(child, root);
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('clear-login-data').click(); true" });
    await waitState(child, root, value => value.dataConfirmOpen === true, 5000, 'clear confirmation reopened');
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('data-confirm-next').click(); true" });
    await waitState(child, root, value => value.dataConfirmStep.includes('再次确认'), 5000, 'clear confirmation step 2 again');
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('data-confirm-next').click(); true" });
    st = await waitState(child, root, value => value.busy === true, 5000, 'clear data operation busy');
    const queued = spawnTrust(root, [`--game=${B.id}`, '--play', '--silent']);
    await waitExit(queued, 10000);
    const duringClear = await hostCommand(child, root, 'state');
    check(args, 'a second-instance request during clear waits instead of opening a page mid-operation',
      duringClear.busy === true && !duringClear.hosts.some(h => h.gameId === B.id));
    st = await waitState(child, root, value => value.feedbackOpen === true && value.busy === false, 25000, 'clear login success feedback');
    check(args, 'clear login closes dialogs and reports that login/cache were cleared while the list remains',
      st.feedbackText.includes('已清除所有游戏的登录与缓存') && st.feedbackText.includes('游戏列表和设置已保留') &&
      st.settingsOpen === false && st.gameCount === 2 && st.selected === A.id && st.hasDraft === true && st.settings.noticeAcceptedVersion === 1);
    check(args, 'clear login keeps catalog games and external sentinel/outside files',
      JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8')).games.length === 2 && fs.existsSync(outside) &&
      fs.existsSync(path.join(root, 'shortcut-icons', A.id + '.ico')));

    await until(() => fa.loads() >= 3, 12000, 'A reloaded after clear');
    st = await waitState(child, root, value => value.hosts.some(h => h.gameId === B.id), 12000, 'queued silent route after clear');
    check(args, 'the request queued during clear runs after cleaning without changing the restored selection',
      st.selected === A.id && st.hasDraft === true && st.hosts.some(h => h.gameId === B.id) &&
      st.drafts.some(d => d.gameId === A.id));
    await until(async () => {
      try { return await hostCommand(child, root, 'evalDraft', { gameId: A.id, code: "typeof dbRead==='function' && document.readyState!=='loading'" }) === true; }
      catch { return false; }
    }, 10000, 'reloaded fixture ready');
    const after = await hostCommand(child, root, 'evalDraft', {
      gameId: A.id,
      code: "(async()=>({local:localStorage.getItem('cghLocal'),db:await dbRead(),cookie:document.cookie}))()"
    });
    check(args, 'after clear the reloaded page has no localStorage, IndexedDB or JS cookie from before',
      after.local === null && after.db === '' && !after.cookie.includes('cgh_js=1'));
    const cookiesA = await hostCommand(child, root, 'getCookies', { gameId: A.id });
    const cookiesB = await hostCommand(child, root, 'getCookies', { gameId: B.id });
    const cookiesOrphan = await hostCommand(child, root, 'getCookies', { gameId: orphanId });
    check(args, 'session API reports cookies cleared for both catalog games and the orphan game partition',
      cookiesA.length === 0 && cookiesB.length === 0 && cookiesOrphan.length === 0);
    await hostCommand(child, root, 'quit');
    assert.equal(await waitExit(child, 15000), 0);
  } finally {
    await stopChild(child);
    fa.close(); fb.close();
  }
}

async function scenarioFullReset(runRoot, args) {
  const root = newRoot(runRoot, 'full-reset');
  const fa = await fixture();
  const store = createStore(root, [{ name: '完全重置 甲', url: fa.url, singleSession: true, artificialIcon: true }], true);
  const [A] = store.data.games;
  const openRecord = path.join(runRoot, 'reset-open-record.jsonl');
  const helperReport = path.join(runRoot, 'reset-helper-report.jsonl');
  const outside = path.join(runRoot, 'outside-sentinel-reset.txt');
  fs.writeFileSync(outside, 'keep');
  fs.mkdirSync(path.join(root, 'shortcut-icons'), { recursive: true });
  fs.writeFileSync(path.join(root, 'shortcut-icons', 'sentinel.ico'), 'delete with data root');
  fs.writeFileSync(path.join(root, 'root-sentinel.txt'), 'delete with data root');
  const electronPath = require('electron');
  const electronStat = fs.statSync(electronPath);
  const child = spawnTrust(root, [], { CGH_PROBE_OPEN_RECORD: openRecord, CGH_PROBE_RESET_REPORT: helperReport });
  try {
    let st = await waitTrustReady(root, child);
    await until(() => fa.loads() >= 1, 10000, 'reset fixture load');
    await openSettings(child, root);
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('reset-all-data').click(); true" });
    st = await waitState(child, root, value => value.dataConfirmOpen === true, 5000, 'reset confirmation open');
    check(args, 'reset confirmation lists both deleted and preserved scopes',
      st.dataConfirmTitle === '完全重置 CloudGameHub？' && st.dataConfirmText.includes('全部登录资料') &&
      st.dataConfirmText.includes('不会删除：程序文件') && st.dataConfirmText.includes('请自行删除程序文件夹'));
    const resetConfirmShot = path.join(runRoot, 'full-reset-confirm.png');
    await hostCommand(child, root, 'captureWindow', { target: 'launcher', fileName: resetConfirmShot });
    args.screenshots.push(resetConfirmShot);
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('data-confirm-next').click(); true" });
    st = await waitState(child, root, value => value.dataConfirmStep.includes('再次确认') &&
      value.dataConfirmNext === '确认完全重置', 5000, 'reset confirmation second step');
    check(args, 'reset requires its own distinct second confirmation', true);
    await hostCommand(child, root, 'evalLauncher', { code: "document.getElementById('data-confirm-next').click(); true" });

    assert.equal(await waitExit(child, 20000), 0);
    await until(() => !fs.existsSync(root), 30000, 'reset helper deletes the data root after exit');
    check(args, 'full reset leaves the data root deleted after the app exits', !fs.existsSync(root));
    check(args, 'full reset never touches the program executable or an external sentinel',
      fs.existsSync(electronPath) && fs.statSync(electronPath).size === electronStat.size && fs.existsSync(outside));
    const opens = readJsonLines(openRecord);
    check(args, 'full reset records that the program directory was requested to open',
      opens.some(e => e.kind === 'program-directory' && samePath(e.path, path.dirname(electronPath))));
    const reports = readJsonLines(helperReport);
    check(args, 'the helper reports successful deletion of the isolated data root',
      reports.some(e => e.ok === true && samePath(e.root, root)));

    const control = path.join(runRoot, 'full-reset-after-control');
    fs.mkdirSync(control, { recursive: true });
    const fresh = spawnTrust(root, [], { CGH_PROBE_NOTICE_CONTROL: control });
    try {
      const gate = await waitNoticeReady(control, fresh);
      check(args, 'after a full reset the next launch is a fresh first run with the notice gate again',
        gate.mode === 'gate' && gate.hosts === 0 && gate.drafts === 0 && gate.launcherVisible === false);
      fs.writeFileSync(path.join(control, 'notice-probe-action.txt'), 'decline');
      assert.equal(await waitExit(fresh, 15000), 0);
    } finally { await stopChild(fresh); }
  } finally {
    await stopChild(child);
    fa.close();
  }
}

async function run() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runRoot = path.resolve(APP_ROOT, 'output', `trust-${stamp}`);
  fs.mkdirSync(runRoot, { recursive: true });
  const args = { checks: [], screenshots: [] };
  const scenarios = [
    scenarioNoticeAccept,
    scenarioNoticeDecline,
    scenarioNoticeSilentQueued,
    scenarioDataSectionAndClear,
    scenarioFullReset
  ];
  try {
    for (const scenario of scenarios) {
      await scenario(runRoot, args);
      fs.writeFileSync(path.join(runRoot, 'progress.json'), JSON.stringify({ checks: args.checks.length, last: args.checks.at(-1) }, null, 2));
    }
    const report = { status: 'PASS', checks: args.checks, screenshots: args.screenshots, limits: [
      'Explorer opening is recorded in probe mode rather than launched.',
      'Local HTTP fixtures only; real official login and manual packaged-app behavior are not claimed.'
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
