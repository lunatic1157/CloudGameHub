const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  Store,
  validUrl,
  defaultSingleSession,
  effectiveSingleSession,
  compareVersions
} = require('../src/model');
const { NOTICE_VERSION, acceptedNoticeVersion, noticeNeeded } = require('../src/notice');

const sampleIcon = () =>
  'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../src/ui/assets/cloud.png')).toString('base64');

test('blank catalog, import/edit/remove and display settings survive restart', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-store-'));
  try {
    const s = new Store(root);
    assert.deepEqual(s.data.games, []);
    s.upsert({ name: '测试游戏', url: 'https://example.com/cloud' });
    const id = s.data.games[0].id;
    s.upsert({ id, name: '改名', url: 'https://example.com/play' });
    s.data.settings.fullscreen = true;
    s.save();
    const next = new Store(root);
    assert.equal(next.data.games.length, 1);
    assert.equal(next.data.games[0].id, id);
    assert.equal(next.data.games[0].name, '改名');
    assert.equal(next.data.settings.fullscreen, true);
    next.data.games = [];
    next.save();
    assert.equal(new Store(root).data.games.length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('reject non-HTTPS, embedded credentials, dangerous protocols and invalid config without overwriting', () => {
  for (const url of ['file:///C:/Windows', 'javascript:alert(1)', 'http://example.com', 'https://a:b@example.com']) {
    assert.throws(() => validUrl(url));
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-corrupt-'));
  const file = path.join(root, 'catalog.json');
  try {
    fs.writeFileSync(file, '{bad');
    assert.throws(() => new Store(root));
    assert.equal(fs.readFileSync(file, 'utf8'), '{bad');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('favicon cache survives restart and name edits but cannot cross website origins', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-icons-'));
  try {
    const s = new Store(root);
    s.upsert({ name: '图标测试', url: 'https://example.com/cloud' });
    const game = s.data.games[0];
    const icon = sampleIcon();
    assert.equal(s.setIcon(game.id, game.url, icon), true);
    assert.equal(new Store(root).data.games[0].icon, icon);
    assert.equal(s.setIcon(game.id, game.url, 'https://bad.example/icon.png'), false);
    assert.equal(s.setIcon(game.id, 'https://other.example/', icon), false);
    s.upsert({ id: game.id, name: '改名', url: 'https://example.com/changed' });
    assert.equal(s.data.games[0].icon, icon);
    s.upsert({ id: game.id, name: '换网站', url: 'https://other.example/' });
    assert.equal(s.data.games[0].icon, undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('custom icon resists auto favicon overwrite and edits, and can be restored', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-custom-icon-'));
  try {
    const s = new Store(root);
    const game = s.upsert({ name: '自定义图标测试', url: 'https://example.com/cloud' });
    const custom = sampleIcon();
    const otherPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    s.setCustomIcon(game.id, custom);
    assert.equal(s.data.games[0].iconSource, 'custom');
    assert.equal(s.setIcon(game.id, game.url, otherPng), false);
    assert.equal(s.data.games[0].icon, custom);

    s.upsert({ id: game.id, name: '重命名', url: 'https://other.example/cloud' });
    const reloaded = new Store(root);
    assert.equal(reloaded.data.games[0].icon, custom);
    assert.equal(reloaded.data.games[0].iconSource, 'custom');
    assert.equal(reloaded.setIcon(game.id, 'https://other.example/cloud', otherPng), false);

    reloaded.restoreIcon(game.id);
    assert.equal(reloaded.data.games[0].icon, undefined);
    assert.equal(reloaded.data.games[0].iconSource, undefined);
    assert.equal(reloaded.setIcon(game.id, 'https://other.example/cloud', otherPng), true);
    assert.equal(reloaded.data.games[0].icon, otherPng);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('reorder validates exact id set and persists order without mutating game ids', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-reorder-'));
  try {
    const s = new Store(root);
    const a = s.upsert({ name: 'A', url: 'https://a.example/cloud' });
    const b = s.upsert({ name: 'B', url: 'https://b.example/cloud' });
    const c = s.upsert({ name: 'C', url: 'https://c.example/cloud' });
    assert.equal(s.reorder([a.id, b.id, c.id]), false);
    assert.equal(s.reorder([c.id, a.id, b.id]), true);
    assert.deepEqual(new Store(root).data.games.map(g => g.id), [c.id, a.id, b.id]);
    assert.throws(() => s.reorder([a.id, b.id]));
    assert.throws(() => s.reorder([a.id, a.id, b.id]));
    assert.throws(() => s.reorder([a.id, b.id, '00000000-0000-0000-0000-000000000000']));
    assert.throws(() => s.reorder('bad'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('singleSession auto-detects mc.kurogames.com, supports explicit overrides, and reads legacy catalog', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-single-'));
  try {
    assert.equal(defaultSingleSession('https://mc.kurogames.com/cloud/'), true);
    assert.equal(defaultSingleSession('https://example.com/cloud/'), false);

    // Legacy v0.1.1 catalog without iconSource or singleSession
    const legacyId = '11111111-1111-4111-8111-111111111111';
    fs.writeFileSync(path.join(root, 'catalog.json'), JSON.stringify({
      schemaVersion: 1,
      games: [{ id: legacyId, name: '云鸣潮', url: 'https://mc.kurogames.com/cloud/' }],
      settings: { fullscreen: false }
    }));
    const s = new Store(root);
    assert.equal(s.data.games[0].singleSession, undefined);
    assert.equal(effectiveSingleSession(s.data.games[0]), true);

    s.upsert({ id: legacyId, name: '云鸣潮', url: 'https://mc.kurogames.com/cloud/', singleSession: false });
    assert.equal(new Store(root).data.games[0].singleSession, false);
    assert.equal(effectiveSingleSession(new Store(root).data.games[0]), false);

    const other = s.upsert({ name: '其他云游', url: 'https://other.example/play', singleSession: true });
    assert.equal(effectiveSingleSession(other), true);
    s.upsert({ id: other.id, name: '其他云游', url: 'https://other.example/play', singleSession: null });
    assert.equal(new Store(root).data.games[1].singleSession, undefined);
    assert.equal(effectiveSingleSession(new Store(root).data.games[1]), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('compareVersions compares numeric segments, v prefix, and prerelease suffixes accurately', () => {
  assert.equal(compareVersions('0.1.1', '0.2.0'), -1);
  assert.equal(compareVersions('0.10.0', '0.9.0'), 1);
  assert.equal(compareVersions('v0.2.0', '0.2.0'), 0);
  assert.equal(compareVersions('V0.2', '0.2.0'), 0);
  assert.equal(compareVersions('0.2.0-beta.1', '0.2.0'), -1);
  assert.equal(compareVersions('0.2.0', '0.2.0-beta.1'), 1);
  assert.equal(compareVersions('0.2.0-beta.2', '0.2.0-beta.10'), -1);
  assert.equal(compareVersions('v0.2.0-rc.1', '0.2.0-beta.9'), 1);
});

test('notice acceptance version defaults safely for legacy settings and persists after acceptance', () => {
  assert.equal(NOTICE_VERSION, 1);
  assert.equal(acceptedNoticeVersion(undefined), 0);
  assert.equal(acceptedNoticeVersion({ noticeAcceptedVersion: -1 }), 0);
  assert.equal(acceptedNoticeVersion({ noticeAcceptedVersion: 1.5 }), 0);
  assert.equal(acceptedNoticeVersion({ noticeAcceptedVersion: '1' }), 0);
  assert.equal(noticeNeeded({}), true);
  assert.equal(noticeNeeded({ noticeAcceptedVersion: NOTICE_VERSION }), false);
  assert.equal(noticeNeeded({ noticeAcceptedVersion: NOTICE_VERSION + 3 }), false);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-notice-'));
  const freshRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cgh-notice-fresh-'));
  try {
    const legacyId = '33333333-3333-4333-8333-333333333333';
    fs.writeFileSync(path.join(root, 'catalog.json'), JSON.stringify({
      schemaVersion: 1,
      games: [{ id: legacyId, name: '旧版游戏', url: 'https://example.com/cloud' }],
      settings: { fullscreen: true }
    }));
    const store = new Store(root);
    assert.equal(store.data.settings.fullscreen, true);
    assert.equal(store.data.settings.noticeAcceptedVersion, 0);
    assert.equal(store.data.games.length, 1);
    assert.equal(store.data.games[0].id, legacyId);
    store.data.settings.noticeAcceptedVersion = NOTICE_VERSION;
    store.save();
    const reloaded = new Store(root);
    assert.equal(reloaded.data.settings.noticeAcceptedVersion, NOTICE_VERSION);
    assert.equal(reloaded.data.settings.fullscreen, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8')).schemaVersion, 1);

    const fresh = new Store(freshRoot);
    assert.equal(fresh.data.settings.noticeAcceptedVersion, 0);
    assert.equal(noticeNeeded(fresh.data.settings), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(freshRoot, { recursive: true, force: true });
  }
});
