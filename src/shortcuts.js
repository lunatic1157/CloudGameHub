'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { pngDataUrlToIcoBuffer } = require('./icons');
const {
  normalizeGameId,
  parseLaunchArgs,
  buildShortcutArgs,
  cleanShortcutGameName,
  shortcutFileName
} = require('./launch-routing');

const TRANSIENT_LOCK_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function writeFileWithLockRetry(filePath, data) {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      fs.writeFileSync(filePath, data);
      return;
    } catch (error) {
      lastError = error;
      if (!TRANSIENT_LOCK_CODES.has(error?.code) || attempt === 7) throw error;
      await pause(30);
    }
  }
  throw lastError;
}

/**
 * Create the Windows shortcut writer bound to the app's data root and store.
 */
function createShortcutManager({ app, dialog, shell, root, getStore, getLauncher, probe, appUserModelId }) {
  function writeShortcutIcon(game) {
    if (!game.icon) return { icon: process.execPath, iconFallback: true };
    const dir = path.join(root, 'shortcut-icons');
    const target = path.join(dir, game.id + '.ico');
    let temp = '';
    try {
      const data = pngDataUrlToIcoBuffer(game.icon);
      fs.mkdirSync(dir, { recursive: true });
      temp = path.join(dir, `${game.id}.${randomUUID()}.tmp`);
      fs.writeFileSync(temp, data);
      fs.renameSync(temp, target);
      return { icon: target, iconFallback: false };
    } catch {
      if (temp) {
        try { fs.rmSync(temp, { force: true }); } catch {}
      }
      return { icon: process.execPath, iconFallback: true };
    }
  }

  function shortcutStagingDirectory(targetDir) {
    const targetDevice = fs.statSync(targetDir).dev;
    if (probe && process.env.CGH_PROBE_SHORTCUT_DIRECT === '1') return '';
    for (const candidate of [
      path.join(root, 'shortcut-staging'),
      path.join(os.tmpdir(), 'CloudGameHub-shortcut-staging')
    ]) {
      try {
        fs.mkdirSync(candidate, { recursive: true });
        if (fs.statSync(candidate).dev === targetDevice) return candidate;
      } catch {}
    }
    return '';
  }

  function shortcutWasWritten(written, details, gameId, mode) {
    const writtenArgs = parseLaunchArgs(String(written.args || '').split(/\s+/));
    return written.target === details.target && writtenArgs.kind === 'game' &&
      writtenArgs.gameId === gameId && writtenArgs.mode === mode;
  }

  function ensureShortcutEnvironment() {
    if (process.platform !== 'win32') throw new Error('仅 Windows 支持创建快捷方式');
    if (!app.isPackaged && !probe) throw new Error('开发模式不创建快捷方式，请使用打包版本执行此操作');
  }

  function writeAndVerifyGameLink(linkPath, linkMode, details, gameId, mode) {
    if (!shell.writeShortcutLink(linkPath, linkMode, details)) {
      throw new Error('Windows 未确认写入成功');
    }
    let written;
    try { written = shell.readShortcutLink(linkPath); }
    catch (error) { throw new Error(`写入后无法读回：${error.message}`); }
    if (!shortcutWasWritten(written, details, gameId, mode)) {
      throw new Error('写入后的快捷方式参数与预期不一致');
    }
  }

  async function writeShortcutDirectly(shortcutPath, details, gameId, mode) {
    let previous = null;
    let existed = false;
    try {
      previous = fs.readFileSync(shortcutPath);
      existed = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      writeAndVerifyGameLink(shortcutPath, existed ? 'replace' : 'create', details, gameId, mode);
      if (probe && process.env.CGH_PROBE_SHORTCUT_FAIL_DIRECT === '1') {
        throw new Error('探针注入：直接写入校验失败');
      }
    } catch (error) {
      if (existed) {
        // Explorer or AV scanners may briefly lock the newly written .lnk; retry before failing.
        try { await writeFileWithLockRetry(shortcutPath, previous); }
        catch (restoreError) { error.message += `；恢复旧快捷方式失败：${restoreError.message}`; }
      } else {
        try { fs.rmSync(shortcutPath, { force: true }); } catch {}
      }
      throw error;
    }
  }

  function resolveTargetDirectory(target) {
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
    return dir;
  }

  async function createGameShortcut(payload = {}) {
    ensureShortcutEnvironment();
    if (payload.target !== 'desktop' && payload.target !== 'startMenu') throw new Error('无效的快捷方式位置');
    if (payload.mode !== 'locate' && payload.mode !== 'silent') throw new Error('无效的快捷方式模式');
    const store = getStore();
    const gameId = normalizeGameId(payload.gameId);
    const game = gameId ? store.data.games.find(g => g.id === gameId) : null;
    if (!game) throw new Error('游戏不存在，可能已从列表移除');

    const target = payload.target;
    const dir = resolveTargetDirectory(target);
    const modeLabel = payload.mode === 'silent' ? '静默直玩' : '定位到启动器';
    let fileName = shortcutFileName(game.name);
    let shortcutPath = path.join(dir, fileName);

    if (fs.existsSync(shortcutPath)) {
      let decision = '';
      if (probe && ['replace', 'keepBoth', 'cancel'].includes(payload.overwrite)) {
        decision = payload.overwrite;
      } else if (probe && typeof payload.overwrite === 'boolean') {
        decision = payload.overwrite ? 'replace' : 'cancel';
      } else {
        const answer = await dialog.showMessageBox(getLauncher(), {
          type: 'question',
          buttons: ['取消', '覆盖', '保留两者'],
          defaultId: 0,
          cancelId: 0,
          title: '覆盖快捷方式',
          message: `同名快捷方式已存在：${fileName}`,
          detail: `${shortcutPath}\n\n覆盖会用新的“${modeLabel}”快捷方式替换这个文件；选择“保留两者”会另存为带短 ID 的新文件名。`
        });
        decision = ['cancel', 'replace', 'keepBoth'][answer.response] || 'cancel';
      }
      if (decision === 'cancel') return { canceled: true, path: shortcutPath };
      if (decision === 'keepBoth') {
        const stem = game.id.slice(0, 6);
        for (let n = 1; n <= 99; n++) {
          const discriminator = n === 1 ? stem : `${stem}-${n}`;
          fileName = shortcutFileName(game.name, discriminator);
          shortcutPath = path.join(dir, fileName);
          if (!fs.existsSync(shortcutPath)) break;
          if (n === 99) throw new Error('同名快捷方式过多，请先清理目标目录后重试');
        }
      }
    }

    const icon = writeShortcutIcon(game);
    const details = {
      target: process.execPath,
      cwd: path.dirname(process.execPath),
      args: buildShortcutArgs(game.id, payload.mode),
      description: `CloudGameHub - ${cleanShortcutGameName(game.name)}`,
      icon: icon.icon,
      iconIndex: 0,
      appUserModelId: `${appUserModelId}.game.${game.id}`
    };
    const stagingDir = shortcutStagingDirectory(dir);
    if (!stagingDir) {
      try {
        // A desktop redirected to another volume cannot be renamed into from the
        // data directory. Write the final name directly as a last-resort fallback.
        await writeShortcutDirectly(shortcutPath, details, game.id, payload.mode);
      } catch (error) {
        throw new Error(`无法创建快捷方式“${fileName}”（${shortcutPath}）：${error.message}。请检查目标目录写入权限、系统“受控文件夹访问”或安全软件拦截后重试。`);
      }
    } else {
      // Keep the temporary .lnk out of the directory Explorer is showing. Once
      // validated there, the same-volume rename makes only the final name visible.
      const tempLink = path.join(stagingDir, `${randomUUID()}.lnk`);
      try {
        writeAndVerifyGameLink(tempLink, 'create', details, game.id, payload.mode);
        if (probe && process.env.CGH_PROBE_SHORTCUT_FAIL_STAGING === '1') {
          throw new Error('探针注入：暂存校验失败');
        }
        fs.renameSync(tempLink, shortcutPath);
      } catch (error) {
        try { fs.rmSync(tempLink, { force: true }); } catch {}
        throw new Error(`无法创建快捷方式“${fileName}”（${shortcutPath}）：${error.message}。请检查目标目录写入权限、系统“受控文件夹访问”或安全软件拦截后重试。`);
      }
    }
    return { created: true, path: shortcutPath, fileName, mode: payload.mode, iconFallback: icon.iconFallback };
  }

  async function createShortcut(payload = {}) {
    if (payload && Object.prototype.hasOwnProperty.call(payload, 'gameId')) return createGameShortcut(payload);
    ensureShortcutEnvironment();
    const target = payload?.target === 'startMenu' ? 'startMenu' : 'desktop';
    const dir = resolveTargetDirectory(target);
    const shortcutPath = path.join(dir, 'CloudGameHub.lnk');
    if (fs.existsSync(shortcutPath)) {
      let overwrite = false;
      if (probe && typeof payload?.overwrite === 'boolean') {
        overwrite = payload.overwrite;
      } else {
        const answer = await dialog.showMessageBox(getLauncher(), {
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
        appUserModelId: appUserModelId
      });
    } catch (error) {
      throw new Error(`无法创建快捷方式（${shortcutPath}）：${error.message}。请检查目录权限或确认桌面未被 OneDrive/安全软件限制写入。`);
    }
    if (!written) {
      throw new Error(`无法创建快捷方式（${shortcutPath}）。请检查目录权限或确认桌面未被 OneDrive/安全软件限制写入。`);
    }
    return { created: true, path: shortcutPath };
  }

  return { createShortcut };
}

module.exports = { createShortcutManager };
