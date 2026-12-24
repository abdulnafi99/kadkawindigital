import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';

const SCOPES = ['https://www.googleapis.com/auth/drive.file'];
const FOLDER_NAME = 'Gambar-kawin';
const FILE_PREFIX = 'Gambar-kawin';
const TARGET_FOLDER_ID = '17Hc9tGj31nYYWZOl4UX_DK6ROIYH-UkW';
const TARGET_FOLDER_URL = `https://drive.google.com/drive/folders/${TARGET_FOLDER_ID}`;
const DRIVE_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbz28huVAmWgcd90-J9WPSXrh-LVXO6KyQu74SNsENyIBSAB4cAONaxmdNKIkMEJFNqO/exec';
const POLAROID_APP_URL = 'https://walimatul-urus-polaroid.vercel.app/?' + new URLSearchParams({
  couple: 'Qilah & Syamim',
  date: '2027-05-01',
  drive: TARGET_FOLDER_URL,
  hook: DRIVE_WEBHOOK_URL
}).toString();
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,description,createdTime,mimeType,webViewLink,appProperties';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SAFE_DRIVE_ID = /^[a-zA-Z0-9_-]+$/;

// In-memory auth & gallery state (never persisted in localStorage/sessionStorage)
let auth = null;
let provider = null;
let isSigningIn = false;
let cachedAccessToken = null;
let currentUser = null;
let driveFolderId = TARGET_FOLDER_ID;
let isCheckingAuth = true;
let needsAuth = true;

let galleryPhotos = [];
let activeObjectUrls = [];
let pendingBlob = null;
let pendingPreviewUrl = '';
let activePhoto = null;
let polaroidLoaded = false;

// DOM refs
const driveAuthLoading = document.getElementById('driveAuthLoading');
const driveSignedOutBox = document.getElementById('driveSignedOutBox');
const driveSignedInArea = document.getElementById('driveSignedInArea');
const btnGoogleSignIn = document.getElementById('btnGoogleSignIn');
const btnGoogleSignOut = document.getElementById('btnGoogleSignOut');
const driveAuthNotice = document.getElementById('driveAuthNotice');
const driveUserEmail = document.getElementById('driveUserEmail');
const driveFolderLink = document.getElementById('driveFolderLink');
const btnRefreshDrive = document.getElementById('btnRefreshDrive');
const driveGalleryError = document.getElementById('driveGalleryError');
const driveGalleryLoading = document.getElementById('driveGalleryLoading');
const btnRetryDrive = document.getElementById('btnRetryDrive');

const galleryCountNum = document.getElementById('galleryCountNum');
const galleryCountLabel = document.getElementById('galleryCountLabel');
const polaroidEmptyState = document.getElementById('polaroidEmptyState');
const polaroidGrid = document.getElementById('polaroidGrid');

const polaroidIframe = document.getElementById('polaroidIframe');
const polaroidLoading = document.getElementById('polaroidLoading');
const btnOpenPolaroid = document.getElementById('btnOpenPolaroid');
const polaroidEmptyTrigger = document.getElementById('polaroidEmptyTrigger');
const btnReloadPolaroid = document.getElementById('btnReloadPolaroid');
const btnAddPhoto = document.getElementById('btnAddPhoto');
const btnTipUpload = document.getElementById('btnTipUpload');

const photoFileInput = document.getElementById('photoFileInput');
const photoPreviewImg = document.getElementById('photoPreviewImg');
const photoDropPlaceholder = document.getElementById('photoDropPlaceholder');
const photoUploadForm = document.getElementById('photoUploadForm');
const photoGuestNameInput = document.getElementById('photoGuestName');
const photoCaptionInput = document.getElementById('photoCaption');
const btnSavePhoto = document.getElementById('btnSavePhoto');
const uploadProgressText = document.getElementById('uploadProgressText');

const lightboxImg = document.getElementById('lightboxImg');
const lightboxCaption = document.getElementById('lightboxCaption');
const lightboxAuthor = document.getElementById('lightboxAuthor');
const lightboxFileName = document.getElementById('lightboxFileName');
const lightboxDriveLink = document.getElementById('lightboxDriveLink');
const btnDownloadPhoto = document.getElementById('btnDownloadPhoto');
const btnDeletePhoto = document.getElementById('btnDeletePhoto');

const confirmDeleteText = document.getElementById('confirmDeleteText');
const btnConfirmDeleteYes = document.getElementById('btnConfirmDeleteYes');
const btnConfirmDeleteCancel = document.getElementById('btnConfirmDeleteCancel');

function showToast(msg) {
  const t = document.getElementById('toastMsg');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3400);
}

function openSheet(id) {
  document.querySelectorAll('.sheet-backdrop.open').forEach((el) => {
    el.classList.remove('open');
  });
  const target = document.getElementById(id);
  if (target) target.classList.add('open');
}

function closeAllSheets() {
  document.querySelectorAll('.sheet-backdrop.open').forEach((el) => {
    el.classList.remove('open');
  });
}

function clearObjectUrls() {
  activeObjectUrls.forEach((u) => {
    try { URL.revokeObjectURL(u); } catch {}
  });
  activeObjectUrls = [];
}

function setAuthNotice(msg) {
  if (!driveAuthNotice) return;
  driveAuthNotice.textContent = msg || '';
  driveAuthNotice.style.display = msg ? '' : 'none';
}

function setGalleryError(msg) {
  if (!driveGalleryError) return;
  const textEl = document.getElementById('driveGalleryErrorText');
  if (textEl) textEl.textContent = msg || '';
  driveGalleryError.style.display = msg ? '' : 'none';
}

function setGalleryLoading(loading) {
  if (driveGalleryLoading) {
    driveGalleryLoading.style.display = loading ? '' : 'none';
  }
}

function updateAuthViews() {
  if (isCheckingAuth) {
    if (driveAuthLoading) driveAuthLoading.style.display = '';
    if (driveSignedOutBox) driveSignedOutBox.style.display = 'none';
    if (driveSignedInArea) driveSignedInArea.style.display = 'none';
    return;
  }
  if (driveAuthLoading) driveAuthLoading.style.display = 'none';

  if (needsAuth || !cachedAccessToken) {
    if (driveSignedOutBox) driveSignedOutBox.style.display = '';
    if (driveSignedInArea) driveSignedInArea.style.display = 'none';
    return;
  }

  if (driveSignedOutBox) driveSignedOutBox.style.display = 'none';
  if (driveSignedInArea) driveSignedInArea.style.display = '';
  if (driveUserEmail) {
    driveUserEmail.textContent = currentUser?.email || currentUser?.displayName || 'Akaun Google';
  }
  if (driveFolderLink) {
    driveFolderLink.href = driveFolderId && SAFE_DRIVE_ID.test(driveFolderId)
      ? `https://drive.google.com/drive/folders/${driveFolderId}`
      : TARGET_FOLDER_URL;
    driveFolderLink.style.display = '';
  }
}

function handleUnauthorized(msg) {
  cachedAccessToken = null;
  driveFolderId = TARGET_FOLDER_ID;
  galleryPhotos = [];
  clearObjectUrls();
  renderGallery();
  needsAuth = true;
  setGalleryLoading(false);
  setGalleryError('');
  setAuthNotice(msg || 'Sesi Google Drive telah tamat. Sila log masuk semula.');
  updateAuthViews();
}

function truncateUtf8(str, maxBytes) {
  if (!str) return '';
  const enc = new TextEncoder();
  if (enc.encode(str).length <= maxBytes) return str;
  let out = '';
  for (const ch of str) {
    if (enc.encode(out + ch).length > maxBytes) break;
    out += ch;
  }
  return out;
}

function formatTimestampForName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join('');
}

function buildSafeFileName() {
  return `${FILE_PREFIX}-${formatTimestampForName(new Date())}.jpg`;
}

function parseMetaFromFile(file) {
  const props = file.appProperties || {};
  let name = (props.guestName || '').trim();
  let caption = (props.caption || '').trim();
  if (!name && !caption && file.description) {
    const parts = file.description.split(' — Oleh ');
    if (parts.length >= 2) {
      caption = parts[0].trim();
      name = parts.slice(1).join(' — Oleh ').trim();
    } else {
      caption = file.description.trim();
    }
  }
  return { name, caption };
}

function isSafeDriveUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'drive.google.com';
  } catch {
    return false;
  }
}

async function driveFetch(url, options = {}) {
  if (!cachedAccessToken) {
    handleUnauthorized('Sila sambungkan Google Drive terlebih dahulu.');
    throw new Error('NO_TOKEN');
  }
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${cachedAccessToken}`);
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    handleUnauthorized('Sesi Google Drive telah tamat. Sila log masuk semula.');
    throw new Error('UNAUTHORIZED');
  }
  return res;
}

async function ensureGambarKawinFolder() {
  if (TARGET_FOLDER_ID && SAFE_DRIVE_ID.test(TARGET_FOLDER_ID)) {
    driveFolderId = TARGET_FOLDER_ID;
    updateAuthViews();
    return TARGET_FOLDER_ID;
  }
  if (driveFolderId && SAFE_DRIVE_ID.test(driveFolderId)) return driveFolderId;

  const query = `mimeType = 'application/vnd.google-apps.folder' and name = '${FOLDER_NAME}' and trashed = false`;
  const searchUrl = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=10&spaces=drive`;
  const searchRes = await driveFetch(searchUrl);
  if (!searchRes.ok) {
    throw new Error('Gagal menyemak folder Google Drive.');
  }
  const searchData = await searchRes.json();
  if (Array.isArray(searchData.files) && searchData.files.length > 0 && SAFE_DRIVE_ID.test(searchData.files[0].id)) {
    driveFolderId = searchData.files[0].id;
    updateAuthViews();
    return driveFolderId;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files?fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'Koleksi foto Polaroid Walimatul Urus Qilah & Syamim (01.05.2027)'
    })
  });
  if (!createRes.ok) {
    throw new Error(`Gagal mencipta folder ${FOLDER_NAME} di Google Drive.`);
  }
  const created = await createRes.json();
  if (!created?.id || !SAFE_DRIVE_ID.test(created.id)) {
    throw new Error('Respons folder Google Drive tidak sah.');
  }
  driveFolderId = created.id;
  updateAuthViews();
  return driveFolderId;
}

async function fetchDriveImageObjectUrl(fileId) {
  if (!SAFE_DRIVE_ID.test(fileId)) return '';
  const res = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`);
  if (!res.ok) return '';
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  activeObjectUrls.push(objUrl);
  return objUrl;
}

async function loadDrivePhotos() {
  if (!cachedAccessToken) return;
  setGalleryError('');
  setGalleryLoading(true);
  try {
    const folderId = await ensureGambarKawinFolder();
    const query = `'${folderId}' in parents and mimeType contains 'image/' and trashed = false`;
    const listUrl = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name,description,createdTime,mimeType,webViewLink,appProperties)&orderBy=createdTime%20desc&pageSize=40`;
    const res = await driveFetch(listUrl);
    if (!res.ok) {
      throw new Error(`Gagal memuatkan senarai gambar daripada folder ${FOLDER_NAME}.`);
    }
    const data = await res.json();
    const files = Array.isArray(data.files) ? data.files : [];

    clearObjectUrls();
    const nextPhotos = [];
    await Promise.all(
      files.map(async (file) => {
        if (!file?.id || !SAFE_DRIVE_ID.test(file.id)) return;
        const objectUrl = await fetchDriveImageObjectUrl(file.id).catch(() => '');
        if (!objectUrl) return;
        const meta = parseMetaFromFile(file);
        nextPhotos.push({
          id: file.id,
          fileName: file.name || `${FILE_PREFIX}.jpg`,
          objectUrl,
          name: meta.name,
          caption: meta.caption,
          createdTime: file.createdTime || '',
          webViewLink: isSafeDriveUrl(file.webViewLink) ? file.webViewLink : ''
        });
      })
    );

    nextPhotos.sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime)));
    galleryPhotos = nextPhotos;
    renderGallery();
  } catch (err) {
    if (err.message !== 'UNAUTHORIZED' && err.message !== 'NO_TOKEN') {
      setGalleryError(err.message || 'Gagal menyambung ke Google Drive.');
    }
  } finally {
    setGalleryLoading(false);
  }
}

function renderGallery() {
  const count = galleryPhotos.length;
  if (galleryCountNum) galleryCountNum.textContent = String(count);
  if (galleryCountLabel) {
    galleryCountLabel.textContent = count === 1 ? `Foto dalam ${FOLDER_NAME}` : `Foto dalam ${FOLDER_NAME}`;
  }
  if (!polaroidGrid) return;
  polaroidGrid.textContent = '';

  if (!count) {
    if (polaroidEmptyState) polaroidEmptyState.style.display = '';
    return;
  }
  if (polaroidEmptyState) polaroidEmptyState.style.display = 'none';

  galleryPhotos.forEach((item) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'polaroid-card';
    card.setAttribute('aria-label', item.caption || item.fileName);

    const imgWrap = document.createElement('div');
    imgWrap.className = 'polaroid-img-wrap';

    const img = document.createElement('img');
    img.src = item.objectUrl;
    img.alt = item.caption || item.fileName;
    img.loading = 'lazy';
    imgWrap.appendChild(img);

    const cap = document.createElement('p');
    cap.className = 'polaroid-caption';
    cap.textContent = item.caption || 'Qilah & Syamim';

    const meta = document.createElement('p');
    meta.className = 'polaroid-meta';
    meta.textContent = item.name || item.fileName;

    card.appendChild(imgWrap);
    card.appendChild(cap);
    card.appendChild(meta);

    card.addEventListener('click', () => openLightbox(item));
    polaroidGrid.appendChild(card);
  });
}

function openLightbox(item) {
  activePhoto = item;
  if (lightboxImg) lightboxImg.src = item.objectUrl;
  if (lightboxCaption) lightboxCaption.textContent = item.caption || 'Qilah & Syamim · 01.05.2027';
  if (lightboxAuthor) lightboxAuthor.textContent = item.name ? `Oleh ${item.name}` : 'Oleh Tetamu Majlis';
  if (lightboxFileName) lightboxFileName.textContent = item.fileName;
  if (lightboxDriveLink) {
    if (item.webViewLink && isSafeDriveUrl(item.webViewLink)) {
      lightboxDriveLink.href = item.webViewLink;
      lightboxDriveLink.style.display = '';
    } else {
      lightboxDriveLink.style.display = 'none';
    }
  }
  openSheet('sheetLightbox');
}

function openConfirmDeleteModal() {
  if (!activePhoto) return;
  if (confirmDeleteText) {
    confirmDeleteText.textContent = `Adakah anda pasti mahu memadam fail "${activePhoto.fileName}" daripada folder ${FOLDER_NAME} di Google Drive? Tindakan ini tidak boleh diundur.`;
  }
  openSheet('sheetConfirmDelete');
}

async function executeDeleteActivePhoto() {
  if (!activePhoto || !SAFE_DRIVE_ID.test(activePhoto.id)) return;
  const target = activePhoto;
  if (btnConfirmDeleteYes) btnConfirmDeleteYes.disabled = true;
  try {
    const res = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(target.id)}`, {
      method: 'DELETE'
    });
    if (!res.ok && res.status !== 204) {
      throw new Error('Gagal memadam gambar dari Google Drive.');
    }
    galleryPhotos = galleryPhotos.filter((p) => p.id !== target.id);
    activePhoto = null;
    renderGallery();
    closeAllSheets();
    showToast(`Fail "${target.fileName}" dipadam daripada Google Drive.`);
  } catch (err) {
    if (err.message !== 'UNAUTHORIZED' && err.message !== 'NO_TOKEN') {
      showToast(err.message || 'Gagal memadam gambar.');
    }
  } finally {
    if (btnConfirmDeleteYes) btnConfirmDeleteYes.disabled = false;
  }
}

function compressImageToBlob(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('Sila pilih fail gambar yang sah (JPG, PNG atau WebP).'));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('Saiz gambar terlalu besar (maksimum 10 MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca fail gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat diproses.'));
      img.onload = () => {
        const maxDim = 1280;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fffdf9';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) reject(new Error('Gagal memampatkan gambar.'));
            else resolve(blob);
          },
          'image/jpeg',
          0.86
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

async function uploadPhotoToDrive(blob, guestName, caption) {
  const folderId = await ensureGambarKawinFolder();
  const fileName = buildSafeFileName();
  const description = caption && guestName
    ? `${caption} — Oleh ${guestName}`
    : (caption || (guestName ? `Oleh ${guestName}` : 'Walimatul Urus Qilah & Syamim'));

  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'image/jpeg',
    description,
    appProperties: {
      app: 'kadkawindigital',
      guestName: truncateUtf8(guestName, 60),
      caption: truncateUtf8(caption, 60)
    }
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' }));
  form.append('file', blob, fileName);

  const res = await driveFetch(DRIVE_UPLOAD_API, {
    method: 'POST',
    body: form
  });
  if (!res.ok) {
    if (res.status === 403 || res.status === 404) {
      throw new Error(`Folder ${FOLDER_NAME} belum dapat diakses oleh aplikasi ini. Pastikan akaun Google yang sama digunakan atau aktifkan kebenaran baca/tulis folder Drive.`);
    }
    throw new Error('Gagal memuat naik gambar ke Google Drive.');
  }
  return res.json();
}

function resetPendingUpload() {
  pendingBlob = null;
  if (pendingPreviewUrl) {
    try { URL.revokeObjectURL(pendingPreviewUrl); } catch {}
    pendingPreviewUrl = '';
  }
  if (photoUploadForm) photoUploadForm.reset();
  if (photoPreviewImg) {
    photoPreviewImg.style.display = 'none';
    photoPreviewImg.removeAttribute('src');
  }
  if (photoDropPlaceholder) photoDropPlaceholder.style.display = '';
  if (uploadProgressText) uploadProgressText.textContent = '';
}

function openPolaroidCameraSheet() {
  openSheet('sheetPolaroid');
  if (!polaroidLoaded && polaroidIframe) {
    polaroidLoaded = true;
    if (polaroidLoading) polaroidLoading.classList.remove('hidden');
    polaroidIframe.src = POLAROID_APP_URL;
  }
}

async function handleGoogleSignIn() {
  if (!auth || !provider) {
    setAuthNotice('Perkhidmatan Google Sign-In belum sedia. Sila muat semula halaman.');
    return;
  }
  if (btnGoogleSignIn) btnGoogleSignIn.disabled = true;
  setAuthNotice('');
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token akses Google Drive tidak diterima.');
    }
    cachedAccessToken = credential.accessToken;
    currentUser = result.user;
    needsAuth = false;
    updateAuthViews();
    await loadDrivePhotos();
  } catch (err) {
    const code = err?.code || '';
    if (code === 'auth/popup-blocked') {
      setAuthNotice('Tetingkap log masuk disekat pelayar. Sila benarkan pop-up dan cuba lagi.');
    } else if (code === 'auth/popup-closed-by-user') {
      setAuthNotice('Log masuk dibatalkan. Tekan semula untuk menyambung Google Drive.');
    } else {
      setAuthNotice('Gagal log masuk ke Google Drive. Sila cuba lagi.');
    }
  } finally {
    isSigningIn = false;
    if (btnGoogleSignIn) btnGoogleSignIn.disabled = false;
  }
}

async function handleGoogleSignOut() {
  if (auth) {
    try { await signOut(auth); } catch {}
  }
  cachedAccessToken = null;
  currentUser = null;
  driveFolderId = TARGET_FOLDER_ID;
  galleryPhotos = [];
  clearObjectUrls();
  renderGallery();
  needsAuth = true;
  setGalleryError('');
  setAuthNotice('');
  updateAuthViews();
  showToast('Akaun Google Drive diputuskan.');
}

async function bootstrapDriveGallery() {
  updateAuthViews();
  try {
    const res = await fetch('/api/auth-config', { cache: 'no-store' });
    if (!res.ok) throw new Error('Gagal memuat konfigurasi Google.');
    const firebaseConfig = await res.json();
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    provider = new GoogleAuthProvider();
    SCOPES.forEach((scope) => provider.addScope(scope));

    onAuthStateChanged(auth, (user) => {
      if (user && cachedAccessToken) {
        currentUser = user;
        needsAuth = false;
        isCheckingAuth = false;
        updateAuthViews();
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        currentUser = null;
        driveFolderId = TARGET_FOLDER_ID;
        needsAuth = true;
        isCheckingAuth = false;
        clearObjectUrls();
        galleryPhotos = [];
        renderGallery();
        updateAuthViews();
      }
    });
  } catch {
    isCheckingAuth = false;
    needsAuth = true;
    setAuthNotice('Sambungan Google Drive tidak tersedia buat sementara waktu.');
    updateAuthViews();
  }
}

// Wire events
if (btnGoogleSignIn) btnGoogleSignIn.addEventListener('click', handleGoogleSignIn);
if (btnGoogleSignOut) btnGoogleSignOut.addEventListener('click', handleGoogleSignOut);
if (btnRefreshDrive) btnRefreshDrive.addEventListener('click', loadDrivePhotos);
if (btnRetryDrive) btnRetryDrive.addEventListener('click', loadDrivePhotos);

if (polaroidIframe) {
  polaroidIframe.addEventListener('load', () => {
    if (polaroidLoading) polaroidLoading.classList.add('hidden');
  });
}

if (btnOpenPolaroid) btnOpenPolaroid.addEventListener('click', openPolaroidCameraSheet);

if (polaroidEmptyTrigger) {
  polaroidEmptyTrigger.addEventListener('click', () => {
    if (needsAuth || !cachedAccessToken) openPolaroidCameraSheet();
    else openSheet('sheetUploadPhoto');
  });
  polaroidEmptyTrigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (needsAuth || !cachedAccessToken) openPolaroidCameraSheet();
      else openSheet('sheetUploadPhoto');
    }
  });
}

if (btnReloadPolaroid) {
  btnReloadPolaroid.addEventListener('click', () => {
    if (polaroidLoading) polaroidLoading.classList.remove('hidden');
    if (polaroidIframe) polaroidIframe.src = POLAROID_APP_URL;
  });
}

const openUploadIfReady = () => {
  if (needsAuth || !cachedAccessToken) {
    showToast('Sila log masuk dengan Google untuk memuat naik ke Drive.');
    const sec = document.getElementById('seksyenGaleri');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  resetPendingUpload();
  openSheet('sheetUploadPhoto');
};

if (btnAddPhoto) btnAddPhoto.addEventListener('click', openUploadIfReady);
if (btnTipUpload) btnTipUpload.addEventListener('click', openUploadIfReady);

if (photoFileInput) {
  photoFileInput.addEventListener('change', () => {
    const file = photoFileInput.files && photoFileInput.files[0];
    if (!file) return;
    compressImageToBlob(file)
      .then((blob) => {
        pendingBlob = blob;
        if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
        pendingPreviewUrl = URL.createObjectURL(blob);
        if (photoPreviewImg) {
          photoPreviewImg.src = pendingPreviewUrl;
          photoPreviewImg.style.display = 'block';
        }
        if (photoDropPlaceholder) photoDropPlaceholder.style.display = 'none';
      })
      .catch((err) => {
        resetPendingUpload();
        showToast(err.message || 'Gagal memuat gambar.');
      });
  });
}

if (photoUploadForm) {
  photoUploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pendingBlob) {
      showToast('Sila pilih gambar terlebih dahulu.');
      return;
    }
    if (btnSavePhoto) btnSavePhoto.disabled = true;
    if (uploadProgressText) uploadProgressText.textContent = `Memuat naik ke folder ${FOLDER_NAME} di Google Drive…`;
    try {
      const guestName = (photoGuestNameInput?.value || '').trim();
      const caption = (photoCaptionInput?.value || '').trim();
      const uploaded = await uploadPhotoToDrive(pendingBlob, guestName, caption);
      resetPendingUpload();
      closeAllSheets();
      showToast(`Gambar "${uploaded.name}" berjaya disimpan ke ${FOLDER_NAME}!`);
      await loadDrivePhotos();
    } catch (err) {
      if (err.message !== 'UNAUTHORIZED' && err.message !== 'NO_TOKEN') {
        if (uploadProgressText) uploadProgressText.textContent = err.message || 'Muat naik gagal.';
        showToast(err.message || 'Gagal memuat naik ke Google Drive.');
      }
    } finally {
      if (btnSavePhoto) btnSavePhoto.disabled = false;
    }
  });
}

if (btnDownloadPhoto) {
  btnDownloadPhoto.addEventListener('click', () => {
    if (!activePhoto) return;
    const a = document.createElement('a');
    a.href = activePhoto.objectUrl;
    a.download = activePhoto.fileName || `${FILE_PREFIX}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  });
}

if (btnDeletePhoto) btnDeletePhoto.addEventListener('click', openConfirmDeleteModal);
if (btnConfirmDeleteYes) btnConfirmDeleteYes.addEventListener('click', executeDeleteActivePhoto);
if (btnConfirmDeleteCancel) {
  btnConfirmDeleteCancel.addEventListener('click', () => {
    if (activePhoto) openSheet('sheetLightbox');
    else closeAllSheets();
  });
}

bootstrapDriveGallery();
