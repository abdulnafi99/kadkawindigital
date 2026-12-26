import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const indexPath = path.join(__dirname, 'index.html');
const firebaseRsvpPath = path.join(__dirname, 'firebase-rsvp.js');
const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');

function loadPublicFirebaseConfig() {
  const raw = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
  return {
    apiKey: raw.apiKey,
    authDomain: raw.authDomain,
    projectId: raw.projectId,
    storageBucket: raw.storageBucket,
    messagingSenderId: raw.messagingSenderId,
    appId: raw.appId,
    firestoreDatabaseId: raw.firestoreDatabaseId
  };
}

const app = express();
const port = Number(process.env.PORT) || 3000;
const host = '0.0.0.0';

app.disable('x-powered-by');

app.get(['/', '/index.html'], (_req, res) => {
  res.sendFile(indexPath);
});

app.get('/firebase-rsvp.js', (_req, res) => {
  res.type('application/javascript; charset=utf-8');
  res.sendFile(firebaseRsvpPath);
});

app.use('/assets/aistudio', express.static(path.join(__dirname, 'public', 'assets', 'aistudio')));

app.get('/api/firebase-config', (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(loadPublicFirebaseConfig());
  } catch (err) {
    console.error('Failed to load Firebase public config:', err);
    res.status(500).json({ error: 'Firebase configuration unavailable' });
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
