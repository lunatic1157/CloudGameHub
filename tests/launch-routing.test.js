const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeGameId,
  parseLaunchArgs,
  buildShortcutArgs,
  cleanShortcutGameName,
  shortcutFileName
} = require('../src/launch-routing');
const { pngDataUrlToIcoBuffer } = require('../src/icons');
const { RELEASES_PAGE, safeReleasesUrl } = require('../src/updater');

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

test('argv parser recognises normal, locate and silent forms', () => {
  assert.deepEqual(parseLaunchArgs([]), { kind: 'normal' });
  assert.deepEqual(parseLaunchArgs(['C:\\CloudGameHub\\CloudGameHub.exe', '--disable-gpu', 'some-file']), { kind: 'normal' });
  assert.deepEqual(parseLaunchArgs(['--game=' + ID]), { kind: 'game', gameId: ID, mode: 'locate' });
  assert.deepEqual(parseLaunchArgs(['--disable-gpu', '--game=' + ID.toUpperCase()]), { kind: 'game', gameId: ID, mode: 'locate' });
  assert.deepEqual(parseLaunchArgs(['--silent', '--game=  ' + ID.toUpperCase() + '  ', '--play']), { kind: 'game', gameId: ID, mode: 'silent' });
  assert.deepEqual(parseLaunchArgs(['--game=' + ID, '--play', '--silent', '--play', '--game=' + ID]), { kind: 'game', gameId: ID, mode: 'silent' });
});

test('argv parser rejects malformed flags rather than falling back to another game', () => {
  const cases = [
    ['--play'],
    ['--silent'],
    ['--play', '--silent'],
    ['--game'],
    ['--game='],
    ['--game=not-a-uuid'],
    ['--game=' + ID + ' --play --silent'],
    ['--game=' + ID, '--play'],
    ['--game=' + ID, '--silent'],
    ['--game=' + ID, '--game=' + OTHER]
  ];
  for (const argv of cases) {
    const result = parseLaunchArgs(argv);
    assert.equal(result.kind, 'invalid', argv.join(' '));
    assert.equal(typeof result.reason, 'string');
    assert.equal(result.gameId, undefined);
  }
  assert.equal(normalizeGameId(ID + ' '), ID);
  assert.equal(normalizeGameId('not a uuid'), '');
  assert.equal(normalizeGameId(null), '');
});

test('shortcut args are built only from a validated id and a known mode', () => {
  assert.equal(buildShortcutArgs(ID, 'locate'), `--game=${ID}`);
  assert.equal(buildShortcutArgs(ID.toUpperCase(), 'silent'), `--game=${ID} --play --silent`);
  assert.throws(() => buildShortcutArgs('bad', 'locate'));
  assert.throws(() => buildShortcutArgs(ID, 'other'));
  assert.throws(() => buildShortcutArgs(ID, 'play'));
});

test('shortcut filenames are safe, readable and have collision suffixes', () => {
  assert.equal(cleanShortcutGameName('  A:B/C*D?E"F<G>H|I\\J  '), 'A B C D E F G H I J');
  assert.equal(cleanShortcutGameName('云·鸣潮\n\t 测试...  '), '云·鸣潮 测试');
  assert.equal(cleanShortcutGameName('... .'), '游戏');
  assert.equal(cleanShortcutGameName('a'.repeat(60)), 'a'.repeat(48));
  assert.equal(cleanShortcutGameName('a'.repeat(47) + '😀'), 'a'.repeat(47));
  assert.equal(cleanShortcutGameName('.hidden'), '.hidden');
  assert.equal(shortcutFileName(' 原神 '), 'CloudGameHub - 原神.lnk');
  assert.equal(shortcutFileName('原神', 'abcdef'), 'CloudGameHub - 原神 (abcdef).lnk');
  assert.equal(shortcutFileName('原神', 'abcdef-2'), 'CloudGameHub - 原神 (abcdef-2).lnk');
  assert.equal(shortcutFileName(''), 'CloudGameHub - 游戏.lnk');
});

test('PNG data URLs become a single-frame 32-bit ICO without altering the PNG', () => {
  const png = fs.readFileSync(path.join(__dirname, '../src/ui/assets/cloud.png'));
  const dataUrl = 'data:image/png;base64,' + png.toString('base64');
  const ico = pngDataUrlToIcoBuffer(dataUrl);
  assert.equal(ico.length, png.length + 22);
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 1);
  assert.equal(ico.readUInt8(6), 0); // 256 is encoded as zero in ICONDIRENTRY.
  assert.equal(ico.readUInt8(7), 0);
  assert.equal(ico.readUInt16LE(10), 1);
  assert.equal(ico.readUInt16LE(12), 32);
  assert.equal(ico.readUInt32LE(14), png.length);
  assert.equal(ico.readUInt32LE(18), 22);
  assert.deepEqual(ico.subarray(22), png);

  const onePixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const tiny = pngDataUrlToIcoBuffer(onePixel);
  assert.equal(tiny.readUInt8(6), 1);
  assert.equal(tiny.readUInt8(7), 1);
});

test('PNG to ICO rejects wrong prefixes, bad data, bad signatures and oversized frames', () => {
  assert.throws(() => pngDataUrlToIcoBuffer('data:image/jpeg;base64,AAAA'));
  assert.throws(() => pngDataUrlToIcoBuffer('data:image/png;base64,@@@@'));
  assert.throws(() => pngDataUrlToIcoBuffer('data:image/png;base64,' + Buffer.from('not a png').toString('base64')));

  const png = Buffer.from(fs.readFileSync(path.join(__dirname, '../src/ui/assets/cloud.png')));
  png[0] = 0;
  assert.throws(() => pngDataUrlToIcoBuffer('data:image/png;base64,' + png.toString('base64')));

  const tooWide = Buffer.from(fs.readFileSync(path.join(__dirname, '../src/ui/assets/cloud.png')));
  tooWide.writeUInt32BE(300, 16);
  assert.throws(() => pngDataUrlToIcoBuffer('data:image/png;base64,' + tooWide.toString('base64')), /1–256/);
});

test('safeReleasesUrl rejects userinfo spoofing, prefix spoofing and non-HTTPS URLs', () => {
  assert.equal(
    safeReleasesUrl('https://github.com/lunatic1157/CloudGameHub/releases/tag/v0.3.2'),
    'https://github.com/lunatic1157/CloudGameHub/releases/tag/v0.3.2'
  );
  assert.equal(safeReleasesUrl(RELEASES_PAGE), RELEASES_PAGE);
  for (const bad of [
    '',
    null,
    'http://github.com/lunatic1157/CloudGameHub/releases',
    'https://github.com/lunatic1157/CloudGameHub/releases@evil.example',
    'https://user:pass@github.com/lunatic1157/CloudGameHub/releases',
    'https://github.com/lunatic1157/CloudGameHub/releases-phish',
    'javascript:alert(1)'
  ]) {
    assert.equal(safeReleasesUrl(bad), RELEASES_PAGE);
  }
});
