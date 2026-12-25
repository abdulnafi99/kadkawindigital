import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const LEGACY_STORAGE_KEY = 'ekad_qilah_syamim_v2';
const ADMIN_EMAIL = 'nafiqking@gmail.com';
const RSVP_COLLECTION = 'rsvps';
const MAX_RSVP_READ = 100;

const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
});

let auth = null;
let db = null;
let currentRsvps = [];
let wishes = [];
let currentWishIdx = 0;
let wishTimer = null;
let confirmDeleteAll = false;
let activeGuestFilter = 'semua';
let unsubscribeRsvps = null;

function clearLegacyAttendance() {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in restricted iframes.
  }
}

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

function showToast(msg) {
  if (window.ekadUi && typeof window.ekadUi.showToast === 'function') {
    window.ekadUi.showToast(msg);
    return;
  }
  const el = document.getElementById('toastMsg');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 3200);
}

function isVerifiedAdmin(user) {
  return Boolean(
    user &&
      user.emailVerified === true &&
      typeof user.email === 'string' &&
      user.email.toLowerCase() === ADMIN_EMAIL
  );
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client appears offline).');
    }
    // Permission denied from default-deny rules confirms server connectivity.
  }
}

function renderPublicGuestList() {
  const listEl = document.getElementById('publicGuestList');
  if (!listEl) return;

  const filtered = currentRsvps.filter((item) => {
    if (activeGuestFilter === 'hadir') return item.status === 'hadir';
    if (activeGuestFilter === 'tidak') return item.status === 'tidak';
    return true;
  });

  listEl.textContent = '';

  if (!filtered.length) {
    const empty = document.createElement('p');
    empty.className = 'guest-list-empty';
    if (activeGuestFilter === 'hadir') {
      empty.textContent = 'Belum ada tetamu mengesahkan kehadiran.';
    } else if (activeGuestFilter === 'tidak') {
      empty.textContent = 'Tiada rekod tetamu tidak dapat hadir.';
    } else {
      empty.textContent = 'Belum ada rekod pengesahan kehadiran buat masa ini.';
    }
    listEl.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'guest-list-item';

    const info = document.createElement('div');
    info.className = 'guest-list-info';

    const nameEl = document.createElement('div');
    nameEl.className = 'guest-list-name';
    nameEl.textContent = item.name;
    info.appendChild(nameEl);

    if (item.wish) {
      const wishEl = document.createElement('div');
      wishEl.className = 'guest-list-wish';
      wishEl.textContent = `\u201C${item.wish}\u201D`;
      info.appendChild(wishEl);
    }

    const badge = document.createElement('span');
    badge.className = `guest-status-badge ${item.status === 'hadir' ? 'hadir' : 'tidak'}`;
    badge.textContent = item.status === 'hadir' ? `Hadir \u2022 ${item.pax} org` : 'Tidak Hadir';

    row.appendChild(info);
    row.appendChild(badge);
    listEl.appendChild(row);
  });
}

function renderRsvpAndWishes() {
  const guestTotalNum = document.getElementById('guestTotalNum');
  const ucapanQuote = document.getElementById('ucapanQuote');
  const ucapanAuthor = document.getElementById('ucapanAuthor');
  const ucapanDots = document.getElementById('ucapanDots');

  let totalGuests = 0;
  let hadirResp = 0;
  let tidakResp = 0;
  currentRsvps.forEach((item) => {
    if (item.status === 'hadir') {
      hadirResp += 1;
      totalGuests += Number(item.pax) || 0;
    } else {
      tidakResp += 1;
    }
  });
  const totalResp = hadirResp + tidakResp;

  if (guestTotalNum) guestTotalNum.textContent = String(totalGuests);

  const statUpdates = [
    ['statHadirPax', String(totalGuests)],
    ['statHadirResp', `${hadirResp} respon`],
    ['statTidakCount', String(tidakResp)],
    ['statTotalResp', String(totalResp)],
    ['sheetStatHadirPax', String(totalGuests)],
    ['sheetStatHadirResp', `${hadirResp} respon`],
    ['sheetStatTidakCount', String(tidakResp)],
    ['sheetStatTotalResp', String(totalResp)]
  ];
  statUpdates.forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  });

  renderPublicGuestList();

  if (!ucapanQuote || !ucapanAuthor || !ucapanDots) return;
  ucapanDots.textContent = '';

  if (!wishes.length) {
    ucapanQuote.textContent = 'Jadilah yang pertama menitipkan ucapan & doa buat pengantin.';
    ucapanAuthor.textContent = '';
    return;
  }

  if (currentWishIdx >= wishes.length) {
    currentWishIdx = 0;
  }

  const activeWish = wishes[currentWishIdx];
  ucapanQuote.textContent = `\u201C${activeWish.wish}\u201D`;
  ucapanAuthor.textContent = activeWish.name;

  if (wishes.length > 1) {
    const dotLimit = Math.min(wishes.length, 10);
    for (let idx = 0; idx < dotLimit; idx += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ucapan-dot${idx === currentWishIdx % dotLimit ? ' active' : ''}`;
      btn.setAttribute('aria-label', `Ucapan ${idx + 1}`);
      btn.addEventListener('click', () => {
        switchToWish(idx);
        restartWishCarousel();
      });
      ucapanDots.appendChild(btn);
    }
  }
}

function switchToWish(nextIdx) {
  const ucapanCard = document.getElementById('ucapanCard');
  if (!ucapanCard) return;
  ucapanCard.classList.add('switching');
  setTimeout(() => {
    currentWishIdx = nextIdx;
    renderRsvpAndWishes();
    ucapanCard.classList.remove('switching');
  }, 220);
}

function restartWishCarousel() {
  if (wishTimer) {
    clearInterval(wishTimer);
    wishTimer = null;
  }
  if (wishes.length > 1) {
    wishTimer = setInterval(() => {
      const next = (currentWishIdx + 1) % wishes.length;
      switchToWish(next);
    }, 4800);
  }
}

function renderAdminPanel(user) {
  const statusEl = document.getElementById('adminStatusText');
  const signInBtn = document.getElementById('btnAdminSignIn');
  const signOutBtn = document.getElementById('btnAdminSignOut');
  const controlsWrap = document.getElementById('adminControls');
  const listEl = document.getElementById('adminRsvpList');
  const deleteAllBtn = document.getElementById('btnDeleteAllRsvps');
  const confirmBar = document.getElementById('adminConfirmBar');

  if (!statusEl || !signInBtn || !signOutBtn || !controlsWrap || !listEl) return;

  if (!user) {
    confirmDeleteAll = false;
    statusEl.textContent = 'Log masuk akaun Google penganjur untuk memadam atau mengurus senarai kehadiran.';
    signInBtn.style.display = '';
    signOutBtn.style.display = 'none';
    controlsWrap.style.display = 'none';
    if (confirmBar) confirmBar.style.display = 'none';
    return;
  }

  signInBtn.style.display = 'none';
  signOutBtn.style.display = '';

  if (!isVerifiedAdmin(user)) {
    confirmDeleteAll = false;
    statusEl.textContent = `Akaun (${user.email || 'tidak diketahui'}) tiada akses pentadbir untuk memadam kehadiran.`;
    controlsWrap.style.display = 'none';
    if (confirmBar) confirmBar.style.display = 'none';
    return;
  }

  const totalGuests = currentRsvps.reduce((sum, item) => {
    return item.status === 'hadir' ? sum + (Number(item.pax) || 0) : sum;
  }, 0);

  statusEl.textContent = `Log masuk sebagai pentadbir (${user.email}). Rekod: ${currentRsvps.length} • Jumlah hadir: ${totalGuests} tetamu.`;
  controlsWrap.style.display = '';

  if (deleteAllBtn) {
    deleteAllBtn.disabled = currentRsvps.length === 0;
  }
  if (confirmBar) {
    confirmBar.style.display = confirmDeleteAll && currentRsvps.length > 0 ? 'flex' : 'none';
  }

  listEl.textContent = '';

  if (!currentRsvps.length) {
    const empty = document.createElement('p');
    empty.className = 'admin-empty';
    empty.textContent = 'Tiada rekod kehadiran buat masa ini.';
    listEl.appendChild(empty);
    return;
  }

  currentRsvps.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'admin-rsvp-item';

    const meta = document.createElement('div');
    meta.className = 'admin-rsvp-meta';

    const nameEl = document.createElement('div');
    nameEl.className = 'admin-rsvp-name';
    nameEl.textContent = item.name;

    const subEl = document.createElement('div');
    subEl.className = 'admin-rsvp-sub';
    subEl.textContent =
      item.status === 'hadir' ? `Hadir • ${item.pax} org` : 'Tidak dapat hadir';

    meta.appendChild(nameEl);
    meta.appendChild(subEl);

    if (item.wish) {
      const wishEl = document.createElement('div');
      wishEl.className = 'admin-rsvp-wish';
      wishEl.textContent = `\u201C${item.wish}\u201D`;
      meta.appendChild(wishEl);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'admin-del-btn';
    delBtn.textContent = 'Padam';
    delBtn.addEventListener('click', async () => {
      delBtn.disabled = true;
      try {
        await deleteDoc(doc(db, RSVP_COLLECTION, item.id));
        showToast(`Rekod ${item.name} telah dipadam.`);
      } catch (err) {
        delBtn.disabled = false;
        handleFirestoreError(err, OperationType.DELETE, `${RSVP_COLLECTION}/${item.id}`);
        showToast('Gagal memadam rekod. Sila cuba semula.');
      }
    });

    row.appendChild(meta);
    row.appendChild(delBtn);
    listEl.appendChild(row);
  });
}

function subscribeToRsvps() {
  if (unsubscribeRsvps) {
    unsubscribeRsvps();
  }
  const rsvpQuery = query(
    collection(db, RSVP_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(MAX_RSVP_READ)
  );

  unsubscribeRsvps = onSnapshot(
    rsvpQuery,
    (snapshot) => {
      currentRsvps = snapshot.docs.map((snap) => {
        const data = snap.data();
        return {
          id: snap.id,
          name: typeof data.name === 'string' ? data.name : '',
          status: data.status === 'tidak' ? 'tidak' : 'hadir',
          pax: Number.isInteger(data.pax) ? data.pax : 0,
          wish: typeof data.wish === 'string' ? data.wish : ''
        };
      });
      wishes = currentRsvps.filter((item) => item.wish.trim().length > 0);
      renderRsvpAndWishes();
      restartWishCarousel();
      renderAdminPanel(auth.currentUser);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, RSVP_COLLECTION);
      showToast('Tidak dapat memuatkan data kehadiran buat masa ini.');
    }
  );
}

function bindRsvpForm() {
  const form = document.getElementById('rsvpForm');
  const submitBtn = document.getElementById('rsvpSubmitBtn');
  const nameInput = document.getElementById('guestName');
  const paxSelect = document.getElementById('guestPax');
  const wishInput = document.getElementById('guestWish');

  if (!form || !nameInput || !paxSelect || !wishInput) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!db) {
      showToast('Sambungan pangkalan data sedang disediakan.');
      return;
    }

    const nameVal = nameInput.value.trim().slice(0, 80);
    const attendStatus =
      window.ekadUi && typeof window.ekadUi.getAttendStatus === 'function'
        ? window.ekadUi.getAttendStatus()
        : 'hadir';
    const statusVal = attendStatus === 'tidak' ? 'tidak' : 'hadir';
    const rawPax = parseInt(paxSelect.value, 10);
    const paxVal = statusVal === 'hadir' ? Math.min(20, Math.max(1, Number.isNaN(rawPax) ? 1 : rawPax)) : 0;
    const wishVal = wishInput.value.trim().slice(0, 300);

    if (!nameVal) {
      showToast('Sila masukkan nama tetamu.');
      nameInput.focus();
      return;
    }

    const origLabel = submitBtn ? submitBtn.textContent : 'Hantar Pengesahan';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Menyimpan...';
    }

    try {
      await addDoc(collection(db, RSVP_COLLECTION), {
        name: nameVal,
        status: statusVal,
        pax: paxVal,
        wish: wishVal,
        createdAt: serverTimestamp()
      });

      currentWishIdx = 0;
      nameInput.value = '';
      wishInput.value = '';
      paxSelect.value = '1';
      if (window.ekadUi && typeof window.ekadUi.resetAttendStatus === 'function') {
        window.ekadUi.resetAttendStatus();
      }
      if (window.ekadUi && typeof window.ekadUi.closeAllSheets === 'function') {
        window.ekadUi.closeAllSheets();
      }
      showToast(`Terima kasih ${nameVal}! Kehadiran & ucapan disimpan.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, RSVP_COLLECTION);
      showToast('Gagal menyimpan pengesahan. Sila cuba sebentar lagi.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = origLabel;
      }
    }
  });
}

function bindAdminControls() {
  const openAdminBtn = document.getElementById('btnOpenAdmin');
  const signInBtn = document.getElementById('btnAdminSignIn');
  const signOutBtn = document.getElementById('btnAdminSignOut');
  const deleteAllBtn = document.getElementById('btnDeleteAllRsvps');
  const cancelDeleteAllBtn = document.getElementById('btnCancelDeleteAll');
  const confirmDeleteAllBtn = document.getElementById('btnConfirmDeleteAll');

  if (openAdminBtn) {
    openAdminBtn.addEventListener('click', () => {
      confirmDeleteAll = false;
      renderAdminPanel(auth ? auth.currentUser : null);
      if (window.ekadUi && typeof window.ekadUi.openSheet === 'function') {
        window.ekadUi.openSheet('sheetAdmin');
      }
    });
  }

  if (signInBtn) {
    signInBtn.addEventListener('click', async () => {
      if (!auth) return;
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        await signInWithPopup(auth, provider);
      } catch (err) {
        if (err?.code !== 'auth/popup-closed-by-user') {
          console.error('Admin sign-in error:', err);
          showToast('Log masuk Google dibatalkan atau gagal.');
        }
      }
    });
  }

  if (signOutBtn) {
    signOutBtn.addEventListener('click', async () => {
      if (!auth) return;
      await signOut(auth);
      confirmDeleteAll = false;
      showToast('Anda telah log keluar.');
    });
  }

  if (deleteAllBtn) {
    deleteAllBtn.addEventListener('click', () => {
      if (!currentRsvps.length) return;
      confirmDeleteAll = true;
      renderAdminPanel(auth.currentUser);
    });
  }

  if (cancelDeleteAllBtn) {
    cancelDeleteAllBtn.addEventListener('click', () => {
      confirmDeleteAll = false;
      renderAdminPanel(auth.currentUser);
    });
  }

  if (confirmDeleteAllBtn) {
    confirmDeleteAllBtn.addEventListener('click', async () => {
      if (!db || !isVerifiedAdmin(auth.currentUser)) return;
      confirmDeleteAllBtn.disabled = true;
      try {
        const batch = writeBatch(db);
        currentRsvps.forEach((item) => {
          batch.delete(doc(db, RSVP_COLLECTION, item.id));
        });
        await batch.commit();
        confirmDeleteAll = false;
        showToast('Semua rekod kehadiran telah dipadam.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, RSVP_COLLECTION);
        showToast('Gagal memadam semua rekod.');
      } finally {
        confirmDeleteAllBtn.disabled = false;
      }
    });
  }
}

function bindGuestListControls() {
  const openBtn = document.getElementById('btnOpenGuestList');
  const filterBtns = document.querySelectorAll('[data-guest-filter]');

  if (openBtn) {
    openBtn.addEventListener('click', () => {
      renderPublicGuestList();
      if (window.ekadUi && typeof window.ekadUi.openSheet === 'function') {
        window.ekadUi.openSheet('sheetGuestList');
      }
    });
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeGuestFilter = btn.getAttribute('data-guest-filter') || 'semua';
      filterBtns.forEach((other) => {
        other.classList.toggle('active', other === btn);
      });
      renderPublicGuestList();
    });
  });
}

async function init() {
  clearLegacyAttendance();
  renderRsvpAndWishes();
  bindRsvpForm();
  bindGuestListControls();
  bindAdminControls();

  try {
    const res = await fetch('/api/firebase-config', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const firebaseConfig = await res.json();
    if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId || !firebaseConfig?.firestoreDatabaseId) {
      throw new Error('Incomplete Firebase configuration');
    }

    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

    onAuthStateChanged(auth, (user) => {
      renderAdminPanel(user);
    });

    await testConnection();
    subscribeToRsvps();
  } catch (err) {
    console.error('Failed to initialize Firebase RSVP:', err);
    showToast('Sambungan Firebase belum tersedia.');
  }
}

init();
