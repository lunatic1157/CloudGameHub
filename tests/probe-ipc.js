'use strict';

const fs = require('node:fs');
const path = require('node:path');

const TRANSIENT_LOCK_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(check, ms = 15000, label = 'condition') {
  const end = Date.now() + ms;
  let lastError;
  while (Date.now() < end) {
    try {
      if (await check()) return;
    } catch (error) {
      lastError = error;
    }
    await pause(80);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

async function writeJson(file, value) {
  const temp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  const payload = JSON.stringify(value, null, 2);
  let lastError;
  try {
    fs.writeFileSync(temp, payload);
    // On Windows the polling reader in the peer process can briefly hold the target.
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        fs.renameSync(temp, file);
        return;
      } catch (error) {
        lastError = error;
        if (!TRANSIENT_LOCK_CODES.has(error?.code) || attempt === 19) throw error;
        await pause(15);
      }
    }
  } catch (error) {
    try { fs.rmSync(temp, { force: true }); } catch {}
    throw lastError || error;
  }
}

function createProbeIpc({ prefix, describe, handleCommand }) {
  const commandName = `${prefix}-command.json`;
  const responseName = `${prefix}-response.json`;
  const readyName = `${prefix}-ready.json`;
  let commandSequence = 0;

  function resetControl(root) {
    for (const name of [commandName, responseName, readyName]) {
      try { fs.rmSync(path.join(root, name), { force: true }); } catch {}
    }
  }

  async function host(api) {
    const root = api.root;
    const commandFile = path.join(root, commandName);
    const responseFile = path.join(root, responseName);
    const readyFile = path.join(root, readyName);
    await writeJson(readyFile, await describe(api));
    let seen = 0;
    for (;;) {
      await pause(30);
      const command = readJson(commandFile);
      if (!command || command.id === seen) continue;
      let response;
      try {
        response = { id: command.id, ok: true, data: await handleCommand(api, command) };
      } catch (error) {
        response = { id: command.id, ok: false, error: error.stack || String(error) };
      }
      // Only mark the command handled after the response is safely on disk.
      await writeJson(responseFile, response);
      seen = command.id;
    }
  }

  async function hostCommand(child, root, action, extra = {}) {
    const id = ++commandSequence;
    await writeJson(path.join(root, commandName), { id, action, ...extra });
    const responseFile = path.join(root, responseName);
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

  async function waitReady(root, child, timeout = 15000, label = `${prefix} host ready`) {
    await until(() => child.exitCode === null && !!readJson(path.join(root, readyName)), timeout, label);
    return readJson(path.join(root, readyName));
  }

  return { resetControl, host, hostCommand, waitState, waitReady };
}

module.exports = { pause, until, readJson, writeJson, createProbeIpc };
