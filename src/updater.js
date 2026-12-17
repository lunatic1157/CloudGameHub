'use strict';

const RELEASES_PAGE = 'https://github.com/lunatic1157/CloudGameHub/releases';
const RELEASES_API = 'https://api.github.com/repos/lunatic1157/CloudGameHub/releases?per_page=10';
const RELEASES_PATH = '/lunatic1157/CloudGameHub/releases';

/**
 * Validate a GitHub Releases URL by parsed URL parts so userinfo or host-prefix
 * spoofing cannot bypass the check. Falls back to the canonical releases page.
 */
function safeReleasesUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return RELEASES_PAGE;
  try {
    const candidate = new URL(rawUrl);
    if (
      candidate.protocol === 'https:' &&
      candidate.hostname === 'github.com' &&
      !candidate.username &&
      !candidate.password &&
      (candidate.pathname === RELEASES_PATH || candidate.pathname.startsWith(RELEASES_PATH + '/'))
    ) {
      return candidate.href;
    }
  } catch {}
  return RELEASES_PAGE;
}

/**
 * Create the manual update checker bound to Electron's app/net primitives.
 */
function createUpdater({ app, net, compareVersions, probe }) {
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
      const url = safeReleasesUrl(release.html_url);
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

  return { checkUpdate, safeReleasesUrl };
}

module.exports = { RELEASES_PAGE, RELEASES_API, safeReleasesUrl, createUpdater };
