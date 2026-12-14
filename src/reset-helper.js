'use strict';

// This helper is started with ELECTRON_RUN_AS_NODE by the main process during
// a full reset. It waits for the app to exit, then removes only the
// CloudGameHub data directory. It must never touch the program directory,
// shortcuts, or external game files.
const fs = require('node:fs');
const path = require('node:path');

const [pidText, rootArg] = process.argv.slice(2);
const pid = Number(pidText);
const root = typeof rootArg === 'string' ? path.resolve(rootArg) : '';
const reportFile = process.env.CGH_PROBE_RESET_REPORT || '';

function report(value) {
  if (!reportFile) return;
  try { fs.appendFileSync(reportFile, JSON.stringify(value) + '\n'); } catch {}
}

function fail(message) {
  report({ ok: false, error: message, root, at: Date.now() });
  process.exit(1);
}

function alive() {
  try { process.kill(pid, 0); return true; }
  catch { return false; }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  if (!Number.isInteger(pid) || pid <= 0) return fail('无效的主进程 PID');
  if (!root || !path.isAbsolute(root)) return fail('数据目录不是绝对路径');
  if (path.dirname(root) === root) return fail('拒绝删除磁盘根目录');
  if (path.basename(root) !== 'CloudGameHub' && process.env.CGH_PROBE !== '1') {
    return fail('数据目录名称不符合预期');
  }

  const waitUntil = Date.now() + 30000;
  while (Date.now() < waitUntil && alive()) await sleep(100);
  if (alive()) return fail('主进程未在限期内退出');

  let success = false;
  let lastError = '';
  for (let i = 0; i < 60; i++) {
    try {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
      if (!fs.existsSync(root)) { success = true; break; }
    } catch (error) {
      lastError = error.message || String(error);
    }
    await sleep(200);
  }
  report({ ok: success, root, at: Date.now(), ...(success ? {} : { error: lastError || '目录仍存在' }) });
  try { fs.rmSync(__filename, { force: true }); } catch {}
  process.exit(success ? 0 : 1);
})();
