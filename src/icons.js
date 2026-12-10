'use strict';
const { app, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { validIcon } = require('./model');

const MAX_REMOTE_BYTES = 1024 * 1024;
const MAX_LOCAL_BYTES = 4 * 1024 * 1024;

function decodeImageBuffer(buffer, sourcePath = '') {
  let icon = nativeImage.createFromBuffer(buffer);
  // On Windows, ICO decoding is supported by createFromPath, not createFromBuffer.
  if (icon.isEmpty() && sourcePath) icon = nativeImage.createFromPath(sourcePath);
  if (icon.isEmpty() && buffer.length >= 6 && buffer.readUInt32LE(0) === 0x00010000) {
    const work = path.join(app.getPath('userData'), 'icon-work');
    fs.mkdirSync(work, { recursive: true });
    const file = path.join(work, randomUUID() + '.ico');
    try {
      fs.writeFileSync(file, buffer);
      icon = nativeImage.createFromPath(file);
    } finally {
      try { fs.unlinkSync(file); } catch {}
    }
  }
  return icon;
}

async function fetchIcon(ses, url, allowed, debug = () => {}) {
  if (!allowed(url)) return null;
  const parsed = new URL(url);
  if (parsed.username || parsed.password || url.length > 4096) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    // No third-party favicon lookup service and no account cookies in icon requests.
    let current = url, response;
    for (let redirects = 0; redirects <= 3; redirects++) {
      const target = new URL(current);
      if (!allowed(current) || target.username || target.password) return null;
      response = await ses.fetch(current, { credentials: 'omit', redirect: 'manual', signal: controller.signal });
      const location = response.headers.get('location');
      if ([301, 302, 303, 307, 308].includes(response.status) && location) {
        current = new URL(location, current).href;
        continue;
      }
      break;
    }
    if (!response.ok || Number(response.headers.get('content-length')) > MAX_REMOTE_BYTES) {
      debug('HTTP ' + response.status);
      return null;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_REMOTE_BYTES) { controller.abort(); return null; }
      chunks.push(Buffer.from(chunk));
    }
    const buffer = Buffer.concat(chunks);
    const icon = decodeImageBuffer(buffer);
    if (icon.isEmpty()) { debug('Image decoder returned empty'); return null; }
    const data = icon.resize({ width: 64, height: 64, quality: 'best' }).toDataURL();
    return validIcon(data) ? data : null;
  } catch (error) {
    debug(error.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function readLocalIcon(filePath) {
  if (typeof filePath !== 'string' || !filePath) throw new Error('未选择图片文件');
  let stat;
  try { stat = fs.statSync(filePath); }
  catch { throw new Error('无法读取所选图片文件'); }
  if (!stat.isFile()) throw new Error('请选择有效的图片文件');
  if (stat.size <= 0) throw new Error('所选图片文件为空');
  if (stat.size > MAX_LOCAL_BYTES) throw new Error('图片文件过大，请选择不超过 4 MB 的图片');
  const buffer = fs.readFileSync(filePath);
  const icon = decodeImageBuffer(buffer, filePath);
  if (icon.isEmpty()) throw new Error('无法识别该图片，请选择有效的 PNG、JPG、WebP 或 ICO 文件');
  const data = icon.resize({ width: 64, height: 64, quality: 'best' }).toDataURL();
  if (!validIcon(data)) throw new Error('图标转换后超出大小限制，请换一张图片');
  return data;
}

module.exports = { fetchIcon, readLocalIcon };
