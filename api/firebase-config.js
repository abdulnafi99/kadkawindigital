import fs from 'node:fs';
import path from 'node:path';

function loadConfigFromFile() {
  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    new URL('../firebase-applet-config.json', import.meta.url)
  ];

  for (const candidate of candidates) {
    try {
      const content = fs.readFileSync(candidate, 'utf8');
      return JSON.parse(content);
    } catch {
      // Try next candidate path.
    }
  }
  return null;
}

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const fileConfig = loadConfigFromFile() || {};
  const publicConfig = {
    apiKey: process.env.FIREBASE_API_KEY || fileConfig.apiKey || '',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || fileConfig.authDomain || '',
    projectId: process.env.FIREBASE_PROJECT_ID || fileConfig.projectId || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || fileConfig.storageBucket || '',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || fileConfig.messagingSenderId || '',
    appId: process.env.FIREBASE_APP_ID || fileConfig.appId || '',
    firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || fileConfig.firestoreDatabaseId || ''
  };

  if (!publicConfig.apiKey || !publicConfig.projectId || !publicConfig.firestoreDatabaseId) {
    return res.status(500).json({ error: 'Firebase configuration unavailable' });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json(publicConfig);
}
