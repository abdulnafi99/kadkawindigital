import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const indexPath = path.join(__dirname, 'index.html');
const driveGalleryPath = path.join(__dirname, 'drive-gallery.js');
const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');

const app = express();
const port = Number(process.env.PORT) || 3000;
const host = '0.0.0.0';

app.disable('x-powered-by');

app.get(['/', '/index.html'], (_req, res) => {
  res.sendFile(indexPath);
});

app.get('/drive-gallery.js', (_req, res) => {
  res.type('application/javascript; charset=utf-8');
  res.sendFile(driveGalleryPath);
});

app.get('/api/auth-config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const raw = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
    const safeConfig = {
      projectId: raw.projectId || '',
      appId: raw.appId || '',
      apiKey: raw.apiKey || '',
      authDomain: raw.authDomain || '',
      storageBucket: raw.storageBucket || '',
      messagingSenderId: raw.messagingSenderId || '',
      oAuthClientId: raw.oAuthClientId || ''
    };
    if (!safeConfig.apiKey || !safeConfig.authDomain || !safeConfig.projectId) {
      return res.status(500).json({ error: 'Konfigurasi Google Sign-In tidak lengkap.' });
    }
    return res.json(safeConfig);
  } catch {
    return res.status(500).json({ error: 'Konfigurasi Google Sign-In tidak ditemui.' });
  }
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use((req, res) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).send('Not found');
});

app.listen(port, host, () => {
  console.log(`Server listening at http://${host}:${port}`);
});
