import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const publicFiles = ['index.html', 'firebase-rsvp.js'];
const jsFilesToCheck = [
  'server.js',
  'firebase-rsvp.js',
  'api/firebase-config.js',
  'scripts/build-vercel.mjs'
];

for (const relPath of jsFilesToCheck) {
  const fullPath = path.join(rootDir, relPath);
  if (fs.existsSync(fullPath)) {
    execFileSync(process.execPath, ['--check', fullPath], { stdio: 'inherit' });
  }
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

for (const fileName of publicFiles) {
  const src = path.join(rootDir, fileName);
  const dest = path.join(distDir, fileName);
  fs.copyFileSync(src, dest);
}

const assetsSrc = path.join(rootDir, 'public', 'assets', 'aistudio');
if (fs.existsSync(assetsSrc)) {
  const assetsDest = path.join(distDir, 'assets', 'aistudio');
  fs.mkdirSync(assetsDest, { recursive: true });
  fs.cpSync(assetsSrc, assetsDest, { recursive: true });
}

console.log(`Built Vercel output in dist/: ${publicFiles.join(', ')}, assets/aistudio/`);
