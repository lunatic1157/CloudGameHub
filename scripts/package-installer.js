'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const repo = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const appDir = path.join(repo, 'app', 'CloudGameHub-win32-x64');
const issFile = path.join(repo, 'installer', 'CloudGameHub.iss');
const setupFile = path.join(repo, 'dist', `CloudGameHub-${pkg.version}-setup.exe`);

function findIscc() {
  const candidates = [
    process.env.INNO_SETUP,
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 6\\ISCC.exe'
  ].filter(Boolean);
  for (const candidate of candidates) if (fs.existsSync(candidate)) return candidate;
  return null;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function run() {
  if (process.platform !== 'win32') throw new Error('The installer build requires Inno Setup on Windows.');
  if (!fs.existsSync(path.join(appDir, 'CloudGameHub.exe'))) {
    throw new Error('Missing packaged app folder. Run "npm run package" first (it creates app/CloudGameHub-win32-x64).');
  }
  const iscc = findIscc();
  if (!iscc) {
    throw new Error('ISCC.exe not found. Install Inno Setup 6 or set the INNO_SETUP environment variable to its full path.');
  }
  const compiled = spawnSync(iscc, ['/Qp', `/DAppVersion=${pkg.version}`, issFile], { stdio: 'inherit', windowsHide: true });
  if (compiled.status !== 0) throw new Error(`Inno Setup failed with exit code ${compiled.status}`);
  if (!fs.existsSync(setupFile)) throw new Error('Inno Setup finished but the expected setup file is missing: ' + setupFile);

  // Keep one checksum file that covers every artifact produced for this version.
  const sums = path.join(repo, 'dist', 'SHA256SUMS.txt');
  const lines = [];
  const zipFile = path.join(repo, 'dist', `CloudGameHub-${pkg.version}-win-x64.zip`);
  if (fs.existsSync(zipFile)) lines.push(`${sha256(zipFile)}  ${path.basename(zipFile)}`);
  lines.push(`${sha256(setupFile)}  ${path.basename(setupFile)}`);
  fs.writeFileSync(sums, lines.join('\n') + '\n');

  const auditFile = path.join(repo, 'dist', 'package-audit.json');
  if (fs.existsSync(auditFile)) {
    const audit = JSON.parse(fs.readFileSync(auditFile, 'utf8'));
    audit.installer = { file: path.basename(setupFile), sha256: sha256(setupFile), innoSetup: true };
    fs.writeFileSync(auditFile, JSON.stringify(audit, null, 2));
  }

  console.log('Installer:', setupFile);
  console.log('SHA256:', sha256(setupFile));
  console.log('Checksums:', sums);
}

try { run(); } catch (error) { console.error(error.message); process.exitCode = 1; }
