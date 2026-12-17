const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { capture } = require('./ui-probe');

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function run(api) {
  const { launcher, root } = api;
  const checks = [];
  const samples = [];
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };

  async function inspect(label, modal, baselineColors = null, expectedDomTheme = null) {
    const image = await capture(launcher, path.join(root, label + '.png'));
    const { width, height } = image.getSize();
    const bitmap = image.toBitmap();
    const metrics = await launcher.webContents.executeJavaScript(`(() => {
      const bar = document.getElementById('titlebar').getBoundingClientRect();
      return {
        width: innerWidth,
        height: innerHeight,
        bar: bar.height,
        domTheme: document.documentElement.dataset.theme || '',
        overlay: navigator.windowControlsOverlay.getTitlebarAreaRect().toJSON()
      };
    })()`);
    const scale = width / metrics.width;
    // Capture includes the native buttons. Sample both sides of their boundary,
    // away from glyphs, hover targets, rounded corners and dialog shadow.
    const pixel = (x, y) => {
      const at = (Math.round(y) * width + Math.round(x)) * 4;
      return [...bitmap.subarray(at, at + 3)];
    };
    const left = modal ? 200 * scale : width * 0.5;
    const right = width - 120 * scale;
    const colors = { html: pixel(left, 15 * scale), native: pixel(right, 15 * scale) };
    if (expectedDomTheme) {
      check(label + ': DOM theme matches ' + expectedDomTheme, metrics.domTheme === expectedDomTheme);
    }
    check(label + ': native buttons match titlebar background', colors.html.every((v, i) => Math.abs(v - colors.native[i]) <= 1));
    const edgeRows = [];
    for (let y = Math.round(35 * scale); y < Math.round(43 * scale); y++) {
      edgeRows.push({ y, html: pixel(left, y), native: pixel(right, y) });
    }
    check(label + ': native and HTML bottom edges are level', edgeRows.every(row => row.html.every((v, i) => Math.abs(v - row.native[i]) <= 1)));
    if (modal) {
      check(label + ': titlebar is visibly dimmed', colors.native.every(v => v < 220));
      if (baselineColors) {
        const darker = colors.native.every((v, i) => v < baselineColors.native[i]);
        check(label + ': modal titlebar is darker than resting theme', darker);
      }
    }
    samples.push({ label, width, height, scale, metrics, colors, edgeRows });
    return colors;
  }

  const lightRestored = await inspect('01-restored', false, null, 'light');
  await launcher.webContents.executeJavaScript("document.getElementById('add').click()");
  await pause(200);
  await inspect('02-import', true, lightRestored, 'light');
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=editor]').click()");
  await pause(200);
  await inspect('03-dialog-closed', false, null, 'light');
  launcher.maximize();
  await pause(400);
  await inspect('04-maximized', false, null, 'light');
  await launcher.webContents.executeJavaScript("document.getElementById('settings').click()");
  await pause(200);
  await inspect('05-maximized-settings', true, lightRestored, 'light');
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=preferences]').click()");
  await pause(200);
  launcher.unmaximize();
  launcher.setSize(900, 600);
  await pause(400);
  await inspect('06-restored-small', false, null, 'light');
  launcher.setSize(1280, 850);
  await pause(300);

  // Switch to dark + neutral ink and verify window overlay, modal composite and maximized alignment.
  await launcher.webContents.executeJavaScript("window.hub.command('settings', { theme: { mode: 'dark', accent: 'ink' } })");
  await pause(250);
  const darkRestored = await inspect('07-dark-restored', false, null, 'dark');
  await launcher.webContents.executeJavaScript("document.getElementById('settings').click()");
  await pause(200);
  await inspect('08-dark-settings', true, darkRestored, 'dark');
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=preferences]').click()");
  await pause(200);
  launcher.maximize();
  await pause(400);
  await inspect('09-dark-maximized', false, null, 'dark');
  launcher.unmaximize();
  launcher.setSize(1280, 850);
  await pause(300);

  // Switch to dark + pink and light + blue to cover subtle shell tint + modal composite.
  await launcher.webContents.executeJavaScript("window.hub.command('settings', { theme: { mode: 'dark', accent: 'pink' } })");
  await pause(250);
  const darkPinkRestored = await inspect('10-dark-pink-restored', false, null, 'dark');
  await launcher.webContents.executeJavaScript("document.getElementById('settings').click()");
  await pause(200);
  await inspect('11-dark-pink-settings', true, darkPinkRestored, 'dark');
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=preferences]').click()");
  await pause(200);

  await launcher.webContents.executeJavaScript("window.hub.command('settings', { theme: { mode: 'light', accent: 'blue' } })");
  await pause(250);
  const lightBlueRestored = await inspect('12-light-blue-restored', false, null, 'light');
  await launcher.webContents.executeJavaScript("document.getElementById('settings').click()");
  await pause(200);
  await inspect('13-light-blue-settings', true, lightBlueRestored, 'light');
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=preferences]').click()");
  await pause(200);

  fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify({
    status: 'PASS',
    checks,
    samples,
    limits: 'Synthetic empty launcher only; own-window capture includes native controls across light, dark and tinted themes. No user account data.'
  }, null, 2));
}

module.exports = { run };
