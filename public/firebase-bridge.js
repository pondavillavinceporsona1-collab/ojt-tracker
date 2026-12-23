/**
 * OJT Tracker System — Firebase Auth & Cloud Firestore Bridge (v11 ES Modules)
 *
 * Collections:
 *   users/{uid}
 *   users/{uid}/dtr_logs/{logId}
 *   users/{uid}/audit_log/{auditId}
 *
 * Persists Firestore documents in IndexedDB via persistentLocalCache (multi-tab)
 * for offline resilience; Firebase Auth manages session tokens internally.
 * Drive OAuth tokens are kept strictly in memory (~55m TTL) and cleared on sign-out.
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  linkWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile as updateAuthProfile,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs,
  query,
  where,
  writeBatch,
  runTransaction,
  terminate,
  clearIndexedDbPersistence
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
const STALE_SHIFT_HOURS = 16;
const MAX_SHIFT_HOURS = 24;
const OFFLINE_WRITE_TIMEOUT_MS = 2500;
const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ID_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch (_fallback) {
  db = getFirestore(app);
}
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Lazy-loaded Sheets sync module (fetched only when Drive/Sheets is used)
let sheetsModulePromise = null;
function loadSheetsModule() {
  if (!sheetsModulePromise) {
    sheetsModulePromise = import('./sheets-sync.js?v=4').catch((err) => {
      sheetsModulePromise = null;
      throw err;
    });
  }
  return sheetsModulePromise;
}

// Suppress premature onAuthReady callbacks while interactive signup/signin is in flight
let authInFlight = false;

// In-tab mutex to avoid double-submit races on clockIn
let clockInInFlight = false;

// Short-lived in-memory Drive OAuth token (~55m TTL; never stored in localStorage)
let driveSession = { token: '', uid: '', expiresAtMs: 0 };

function setDriveToken(uid, accessToken) {
  if (!accessToken) return;
  driveSession = {
    token: accessToken,
    uid: uid || '',
    expiresAtMs: Date.now() + 55 * 60 * 1000
  };
}

function clearDriveToken() {
  driveSession = { token: '', uid: '', expiresAtMs: 0 };
}

export function hasActiveSheetToken() {
  const user = auth.currentUser;
  return Boolean(
    user &&
    driveSession.token &&
    driveSession.uid === user.uid &&
    Date.now() < driveSession.expiresAtMs
  );
}

async function revokeDriveTokenBestEffort(token) {
  if (!token) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `token=${encodeURIComponent(token)}`
    });
  } catch (_ignore) {
    // Non-blocking best-effort revocation
  } finally {
    clearTimeout(timer);
  }
}

async function authorizeGoogleDrive(forceConsent = false) {
  const user = requireUser();
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_FILE_SCOPE);

  const hasGoogleLinked = (user.providerData || []).some((p) => p.providerId === 'google.com');
  const params = { include_granted_scopes: 'true' };
  if (!hasGoogleLinked || forceConsent) {
    params.prompt = 'consent';
  }
  provider.setCustomParameters(params);

  let cred;
  try {
    cred = hasGoogleLinked
      ? await reauthenticateWithPopup(user, provider)
      : await linkWithPopup(user, provider);
  } catch (err) {
    const code = (err && err.code) || '';
    if (code === 'auth/credential-already-in-use') {
      throw new Error('This Google account is already linked to another OJT Tracker login. Sign out and use Continue with Google instead.');
    }
    if (code === 'auth/user-mismatch') {
      throw new Error('Select the same Google account you signed in with.');
    }
    throw new Error(mapFirebaseAuthError(err));
  }

  const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
  if (!oauthCred || !oauthCred.accessToken) {
    throw new Error('Google did not return a Drive access token. Please try again and approve file permission.');
  }
  setDriveToken(user.uid, oauthCred.accessToken);
  return oauthCred.accessToken;
}

async function tryAutoSyncSheet(dashboard) {
  if (!dashboard || !dashboard.trainee || !dashboard.trainee.sheet_id) {
    return { synced: false, warning: '' };
  }
  if (!hasActiveSheetToken()) {
    return {
      synced: false,
      warning: 'Google Sheet auto-sync is paused (Drive permission expired). Click Sync Sheet to resume.'
    };
  }
  const user = auth.currentUser;
  if (!user) return { synced: false, warning: '' };
  try {
    const sheets = await loadSheetsModule();
    const syncedAtUtc = await sheets.syncDashboardToSpreadsheet(
      driveSession.token,
      dashboard.trainee.sheet_id,
      dashboard
    );
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), {
      sheet_last_sync_utc: syncedAtUtc,
      updated_at_utc: syncedAtUtc
    });
    const auditRec = buildAuditRecord(
      dashboard.trainee.email,
      'SHEET_SYNC',
      dashboard.trainee.sheet_id,
      `Auto-synced ${dashboard.logs.length} shift logs to Google Sheet.`
    );
    batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
    await commitBatchOfflineSafe(batch, 1500);
    dashboard.trainee.sheet_last_sync_utc = syncedAtUtc;
    return { synced: true, warning: '' };
  } catch (err) {
    const msg = (err && err.message) ? err.message : 'Unable to sync Google Sheet.';
    if (msg.indexOf('SHEET_TOKEN_EXPIRED:') === 0) {
      clearDriveToken();
    }
    return {
      synced: false,
      warning: msg.replace(/^[A-Z_]+:\s*/, '')
    };
  }
}

export function isFirebaseEnvironment() {
  return Boolean(firebaseConfig && firebaseConfig.projectId);
}

/* =========================================================================
 * Timezone, Validation & Offline Write Helpers
 * ========================================================================= */

function numOr(val, fallback) {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function getPhtDateIso(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date || new Date());
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  return `${map.year}-${map.month}-${map.day}`;
}

function getPhtTime24(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date || new Date());
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  const hh = map.hour === '24' ? '00' : String(map.hour || '00').padStart(2, '0');
  const mm = String(map.minute || '00').padStart(2, '0');
  return `${hh}:${mm}`;
}

function isValidCalendarDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const [y, m, d] = isoDate.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function addDaysIso(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function phtToUtcIso(workDate, hhmm) {
  const dp = workDate.split('-').map(Number);
  const tp = hhmm.split(':').map(Number);
  return new Date(Date.UTC(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0) - PHT_OFFSET_MS).toISOString();
}

function parseHhmm(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function clampStr(val, maxLen) {
  return String(val == null ? '' : val).trim().slice(0, maxLen);
}

function randomCode(len = 8) {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return out;
}

function makeId(prefix, dateObj) {
  const datePart = getPhtDateIso(dateObj || new Date()).replace(/-/g, '');
  return `${prefix}-${datePart}-${randomCode(8)}`;
}

function formatTraineeId(uid) {
  const year = getPhtDateIso(new Date()).slice(0, 4);
  return `OJT-${year}-${String(uid || '').slice(0, 8).toUpperCase()}`;
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('AUTH_REQUIRED: Please sign in to continue.');
  }
  return user;
}

function isLikelyOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Commit a Firestore writeBatch without hanging when offline or on flaky links.
 * Under persistentLocalCache, local mutations apply immediately while server ACK
 * waits until connectivity returns.
 */
async function commitBatchOfflineSafe(batch, timeoutMs = OFFLINE_WRITE_TIMEOUT_MS) {
  const commitPromise = batch.commit();
  const waitMs = isLikelyOffline() ? 150 : timeoutMs;
  let timer;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), waitMs);
  });

  try {
    const winner = await Promise.race([
      commitPromise.then(() => ({ timedOut: false })),
      timeoutPromise
    ]);
    if (winner && winner.timedOut) {
      // Prevent unhandled rejection if the deferred server commit fails later
      commitPromise.catch((err) => {
        console.warn('[OJTBridge] Deferred offline batch commit failed:', err);
      });
      return { hasPendingWrites: true };
    }
    return { hasPendingWrites: false };
  } finally {
    clearTimeout(timer);
  }
}

function buildAuditRecord(email, action, targetLogId, details, customAuditId) {
  const auditId = clampStr(customAuditId || makeId('AUD'), 60);
  return {
    audit_id: auditId,
    timestamp_utc: new Date().toISOString(),
    actor_email: clampStr(email || 'unknown@local', 200),
    action: action,
    target_log_id: clampStr(targetLogId || 'SYSTEM', 120),
    details: clampStr(details, 600)
  };
}

async function ensureTraineeDoc(user, preferredName) {
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    return snap.data();
  }
  const nowIso = new Date().toISOString();
  const displayName = clampStr(
    preferredName || user.displayName || (user.email ? user.email.split('@')[0] : 'OJT Trainee'),
    120
  );
  const profile = {
    trainee_id: formatTraineeId(user.uid),
    email: clampStr(user.email || '', 200),
    full_name: displayName || 'OJT Trainee',
    school_program: 'Update in Placement settings',
    host_company: 'Update in Placement settings',
    department: '',
    supervisor_name: '',
    supervisor_contact: '',
    required_hours: 486,
    prior_verified_hours: 0,
    default_break_mins: 60,
    weekly_days: 5,
    default_shift: '09:00 - 18:00 PHT',
    status: 'Active',
    sheet_id: '',
    sheet_url: '',
    sheet_last_sync_utc: '',
    created_at_utc: nowIso,
    updated_at_utc: nowIso
  };
  const batch = writeBatch(db);
  batch.set(userRef, profile);
  const auditRec = buildAuditRecord(
    profile.email,
    'PROFILE_UPDATE',
    profile.trainee_id,
    'Initialized trainee placement profile.'
  );
  batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
  await commitBatchOfflineSafe(batch);
  return profile;
}

function mapFirebaseAuthError(err) {
  const code = (err && err.code) || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Try again or create an account.';
    case 'auth/email-already-in-use':
      return 'An account already exists for this email. Switch to Sign in.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Sign in with your original method (Email/Password or Google).';
    case 'auth/weak-password':
      return 'Use a password with at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Popup blocked by browser. Allow popups for this site and retry.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Firebase Console.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase Auth.';
    case 'auth/network-request-failed':
      return 'Network error reaching Firebase Auth. Check your connection and retry.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.';
    case 'auth/requires-recent-login':
      return 'For security, sign out and sign back in before retrying this action.';
    default:
      return (err && err.message) ? err.message : 'Unable to complete authentication.';
  }
}

/* =========================================================================
 * Auth API
 * ========================================================================= */

export function onAuthReady(callback) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearDriveToken();
    }
    if (authInFlight && user) {
      return;
    }
    callback(user);
  });
}

export async function signInWithGoogle() {
  authInFlight = true;
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureTraineeDoc(cred.user);
    const dashboard = await getDashboard();
    return { ok: true, dashboard };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  } finally {
    authInFlight = false;
  }
}

export async function signInEmailPassword(email, password) {
  authInFlight = true;
  try {
    const norm = String(email || '').trim().toLowerCase();
    if (!norm || !password) {
      return { ok: false, error: 'Enter both your email and password.' };
    }
    const cred = await signInWithEmailAndPassword(auth, norm, password);
    await ensureTraineeDoc(cred.user);
    const dashboard = await getDashboard();
    return { ok: true, dashboard };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  } finally {
    authInFlight = false;
  }
}

export async function signUpEmailPassword(fullName, email, password) {
  authInFlight = true;
  try {
    const name = clampStr(fullName, 120);
    const norm = String(email || '').trim().toLowerCase();
    if (name.length < 2) {
      return { ok: false, error: 'Enter your full name to create an account.' };
    }
    if (!norm || !password) {
      return { ok: false, error: 'Enter both your email and a password (6+ characters).' };
    }
    const cred = await createUserWithEmailAndPassword(auth, norm, password);
    try {
      await updateAuthProfile(cred.user, { displayName: name });
    } catch (_ignore) {
      // Non-blocking if displayName update fails
    }
    await ensureTraineeDoc(cred.user, name);
    const dashboard = await getDashboard();
    return { ok: true, dashboard };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  } finally {
    authInFlight = false;
  }
}

export async function sendPasswordReset(email) {
  try {
    const norm = String(email || '').trim().toLowerCase();
    if (!norm) {
      return { ok: false, error: 'Enter your email address to receive a password reset link.' };
    }
    await sendPasswordResetEmail(auth, norm);
    return { ok: true, message: 'Password reset link sent. Check your inbox and spam folder.' };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function sendVerificationEmail() {
  try {
    const user = requireUser();
    if (user.emailVerified) {
      return { ok: true, alreadyVerified: true, message: 'Your email address is already verified.' };
    }
    await sendEmailVerification(user);
    return { ok: true, message: 'Verification email sent. Check your inbox and spam folder.' };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function logout() {
  const tokenToRevoke = driveSession.token;
  clearDriveToken();
  await revokeDriveTokenBestEffort(tokenToRevoke);
  await signOut(auth);
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } catch (_ignore) {
    // Non-blocking if multi-tab or already terminated; caller should reload
  }
  return { ok: true, requiresReload: true };
}

/* =========================================================================
 * Google Drive / Google Sheets 1-Click Setup & Live Sync
 * ========================================================================= */

export async function connectGoogleSheet() {
  const user = requireUser();
  const token = await authorizeGoogleDrive(false);
  const currentDash = await getDashboard();
  const sheets = await loadSheetsModule();
  const created = await sheets.createOjtSpreadsheet(token, currentDash);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), {
      sheet_id: created.spreadsheetId,
      sheet_url: created.spreadsheetUrl,
      sheet_last_sync_utc: created.syncedAtUtc,
      updated_at_utc: created.syncedAtUtc
    });
    const auditRec = buildAuditRecord(
      currentDash.trainee.email,
      'SHEET_CONNECT',
      created.spreadsheetId,
      'Created and linked personal Google Sheet in Drive.'
    );
    batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
    await commitBatchOfflineSafe(batch);
  } catch (err) {
    await sheets.trashOjtSpreadsheet(token, created.spreadsheetId);
    throw err;
  }

  const dashboard = await getDashboard();
  return {
    ok: true,
    message: 'Google Sheet created in your Drive and synced.',
    sheetUrl: created.spreadsheetUrl,
    dashboard
  };
}

export async function syncGoogleSheet(interactive = true) {
  const user = requireUser();
  const currentDash = await getDashboard();
  const sheetId = currentDash.trainee && currentDash.trainee.sheet_id;
  if (!sheetId) {
    throw new Error('No Google Sheet is connected yet.');
  }

  const sheets = await loadSheetsModule();
  let token = hasActiveSheetToken() ? driveSession.token : '';
  if (!token) {
    if (!interactive) {
      throw new Error('SHEET_TOKEN_EXPIRED: Click Sync Sheet to re-authorize Drive access.');
    }
    token = await authorizeGoogleDrive(false);
  }

  let syncedAtUtc;
  try {
    syncedAtUtc = await sheets.syncDashboardToSpreadsheet(token, sheetId, currentDash);
  } catch (err) {
    const msg = (err && err.message) || '';
    if (msg.indexOf('SHEET_TOKEN_EXPIRED:') === 0 && interactive) {
      clearDriveToken();
      token = await authorizeGoogleDrive(true);
      syncedAtUtc = await sheets.syncDashboardToSpreadsheet(token, sheetId, currentDash);
    } else {
      throw err;
    }
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), {
    sheet_last_sync_utc: syncedAtUtc,
    updated_at_utc: syncedAtUtc
  });
  const auditRec = buildAuditRecord(
    currentDash.trainee.email,
    'SHEET_SYNC',
    sheetId,
    `Synced ${currentDash.logs.length} shift logs to Google Sheet.`
  );
  batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
  await commitBatchOfflineSafe(batch);

  return {
    ok: true,
    message: 'Google Sheet synced.',
    dashboard: await getDashboard()
  };
}

export async function disconnectGoogleSheet() {
  const user = requireUser();
  const current = await ensureTraineeDoc(user);
  const previousSheetId = current.sheet_id || 'SHEET';
  const nowIso = new Date().toISOString();

  const makeDisconnectBatch = (action, details) => {
    const b = writeBatch(db);
    b.update(doc(db, 'users', user.uid), {
      sheet_id: '',
      sheet_url: '',
      sheet_last_sync_utc: '',
      updated_at_utc: nowIso
    });
    const auditRec = buildAuditRecord(current.email, action, previousSheetId, details);
    b.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
    return b;
  };

  try {
    const batch = makeDisconnectBatch(
      'SHEET_DISCONNECT',
      'Disconnected linked Google Sheet. File stays in Google Drive.'
    );
    await commitBatchOfflineSafe(batch);
  } catch (err) {
    // Backwards-compatible fallback until firestore.rules adds 'SHEET_DISCONNECT'
    if (err && err.code === 'permission-denied') {
      const fallbackBatch = makeDisconnectBatch(
        'PROFILE_UPDATE',
        'SHEET_DISCONNECT: Disconnected linked Google Sheet. File stays in Google Drive.'
      );
      await commitBatchOfflineSafe(fallbackBatch);
    } else {
      throw err;
    }
  }

  return {
    ok: true,
    message: 'Google Sheet disconnected. Your file stays safely in Google Drive.',
    dashboard: await getDashboard()
  };
}

/* =========================================================================
 * Dashboard & DTR Data Operations
 * ========================================================================= */

export async function getDashboard() {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);
  const logsSnap = await getDocs(collection(db, 'users', user.uid, 'dtr_logs'));
  const auditSnap = await getDocs(collection(db, 'users', user.uid, 'audit_log'));

  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  const existingAuditIds = new Set();
  const auditLog = [];
  auditSnap.forEach((docSnap) => {
    existingAuditIds.add(docSnap.id);
    auditLog.push(Object.assign({}, docSnap.data()));
  });

  const openShifts = [];
  const logs = [];
  const staleBatch = writeBatch(db);
  let staleCount = 0;

  logsSnap.forEach((docSnap) => {
    const r = Object.assign({}, docSnap.data());
    if (r.log_status === 'Open') {
      const startMs = new Date(r.time_in_utc).getTime();
      const elapsedHrs = (nowMs - startMs) / 3600000;
      if (Number.isFinite(elapsedHrs) && elapsedHrs >= STALE_SHIFT_HOURS) {
        const hrsWhole = Math.floor(elapsedHrs);
        const minsRem = Math.floor((elapsedHrs - hrsWhole) * 60);
        const flagReason = clampStr(
          `Exceeded 16h safe threshold without clock-out (${hrsWhole}h ${minsRem}m elapsed). Enter actual end time.`,
          300
        );
        r.log_status = 'Flagged';
        r.flag_reason = flagReason;
        r.updated_at_utc = nowIso;

        staleBatch.update(doc(db, 'users', user.uid, 'dtr_logs', r.log_id), {
          log_status: 'Flagged',
          flag_reason: flagReason,
          updated_at_utc: nowIso
        });
        const deterministicAuditId = clampStr(`AUD-STALE-${r.log_id}`, 60);
        if (!existingAuditIds.has(deterministicAuditId)) {
          const auditRec = buildAuditRecord(
            trainee.email,
            'FLAG_STALE',
            r.log_id,
            flagReason,
            deterministicAuditId
          );
          staleBatch.set(doc(db, 'users', user.uid, 'audit_log', deterministicAuditId), auditRec);
          auditLog.push(auditRec);
          existingAuditIds.add(deterministicAuditId);
        }
        staleCount += 1;
        logs.push(r);
      } else {
        openShifts.push({
          log_id: r.log_id,
          work_date: r.work_date,
          time_in_pht: r.time_in_pht,
          time_in_utc: r.time_in_utc,
          started_at_ms: startMs,
          break_mins: Math.round(numOr(r.break_mins, numOr(trainee.default_break_mins, 60))),
          task_notes: r.task_notes || '',
          raw: r
        });
      }
    } else {
      logs.push(r);
    }
  });

  // Fire stale-flag batch in background so getDashboard() never blocks on network/ACK
  if (staleCount > 0) {
    staleBatch.commit().catch((err) => {
      console.warn('[OJTBridge] Deferred stale-shift flag commit failed:', err);
    });
  }

  // Sort open shifts newest-first; surface most recent as activeShift and keep any duplicates visible in logs
  openShifts.sort((a, b) => String(b.time_in_utc).localeCompare(String(a.time_in_utc)));
  let activeShift = null;
  const cleanedOpenShifts = openShifts.map((s) => {
    const { raw, ...pub } = s;
    return pub;
  });
  if (openShifts.length > 0) {
    activeShift = cleanedOpenShifts[0];
    for (let i = 1; i < openShifts.length; i += 1) {
      logs.push(openShifts[i].raw);
    }
  }

  logs.sort((a, b) => {
    if (b.work_date !== a.work_date) return String(b.work_date).localeCompare(String(a.work_date));
    return String(b.time_in_utc).localeCompare(String(a.time_in_utc));
  });

  auditLog.sort((a, b) => String(b.timestamp_utc).localeCompare(String(a.timestamp_utc)));

  const hasPendingWrites = Boolean(
    (logsSnap.metadata && logsSnap.metadata.hasPendingWrites) ||
    (auditSnap.metadata && auditSnap.metadata.hasPendingWrites) ||
    staleCount > 0
  );

  return {
    trainee: trainee,
    activeShift: activeShift,
    openShifts: cleanedOpenShifts,
    duplicateOpenShiftCount: Math.max(0, cleanedOpenShifts.length - 1),
    logs: logs,
    auditLog: auditLog,
    hasPendingWrites: hasPendingWrites,
    serverNowUtc: nowIso,
    appUrl: window.location.href
  };
}

export async function clockIn() {
  if (clockInInFlight) {
    throw new Error('Clock-in is already in progress. Please wait a moment.');
  }
  clockInInFlight = true;
  try {
    const user = requireUser();
    const trainee = await ensureTraineeDoc(user);
    const logsCol = collection(db, 'users', user.uid, 'dtr_logs');
    const openQuery = query(logsCol, where('log_status', '==', 'Open'));

    const now = new Date();
    const nowIso = now.toISOString();
    const logId = makeId('LOG', now);
    const workDate = getPhtDateIso(now);
    const timeInPht = getPhtTime24(now);

    const record = {
      log_id: logId,
      work_date: workDate,
      time_in_utc: nowIso,
      time_out_utc: '',
      time_in_pht: timeInPht,
      time_out_pht: '',
      break_mins: Math.min(240, Math.max(0, Math.round(numOr(trainee.default_break_mins, 60)))),
      gross_hours: 0,
      net_hours: 0,
      task_notes: '',
      log_status: 'Open',
      flag_reason: '',
      correction_reason: '',
      updated_at_utc: nowIso
    };
    const auditRec = buildAuditRecord(
      trainee.email,
      'CLOCK_IN',
      logId,
      `Opened shift at ${timeInPht} PHT (${nowIso}).`
    );

    let hasPendingWrites = false;

    if (isLikelyOffline()) {
      const openSnap = await getDocs(openQuery);
      if (!openSnap.empty) {
        const existingOpen = openSnap.docs[0].data();
        throw new Error(`Duplicate clock-in blocked: you already have an open shift (${existingOpen.log_id}).`);
      }
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', user.uid, 'dtr_logs', logId), record);
      batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
      const writeMeta = await commitBatchOfflineSafe(batch);
      hasPendingWrites = writeMeta.hasPendingWrites;
    } else {
      // Touch users/{uid}.updated_at_utc inside runTransaction to serialize concurrent clockIns
      const userRef = doc(db, 'users', user.uid);
      const logRef = doc(db, 'users', user.uid, 'dtr_logs', logId);
      const auditRef = doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id);

      try {
        await runTransaction(db, async (tx) => {
          const userSnap = await tx.get(userRef);
          if (!userSnap.exists()) {
            throw new Error('Trainee profile not initialized. Please reload and try again.');
          }
          const openSnap = await getDocs(openQuery);
          if (!openSnap.empty) {
            const existingOpen = openSnap.docs[0].data();
            throw new Error(`Duplicate clock-in blocked: you already have an open shift (${existingOpen.log_id}).`);
          }
          tx.update(userRef, { updated_at_utc: nowIso });
          tx.set(logRef, record);
          tx.set(auditRef, auditRec);
        });
      } catch (err) {
        const code = (err && err.code) || '';
        if (code === 'unavailable' || code === 'failed-precondition') {
          const openSnap = await getDocs(openQuery);
          if (!openSnap.empty) {
            const existingOpen = openSnap.docs[0].data();
            throw new Error(`Duplicate clock-in blocked: you already have an open shift (${existingOpen.log_id}).`);
          }
          const batch = writeBatch(db);
          batch.set(logRef, record);
          batch.set(auditRef, auditRec);
          const writeMeta = await commitBatchOfflineSafe(batch);
          hasPendingWrites = writeMeta.hasPendingWrites;
        } else {
          throw err;
        }
      }
    }

    const dashboard = await getDashboard();
    const syncRes = await tryAutoSyncSheet(dashboard);
    return {
      ok: true,
      message: hasPendingWrites
        ? `Clocked in (${logId}) at ${timeInPht} PHT (saved offline, pending sync).`
        : `Clocked in (${logId}) at ${timeInPht} PHT.`,
      hasPendingWrites: Boolean(hasPendingWrites || dashboard.hasPendingWrites),
      sheetSyncWarning: syncRes.warning,
      dashboard
    };
  } finally {
    clockInInFlight = false;
  }
}

export async function clockOut(breakMinsInput, taskNotesInput) {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);

  const openSnap = await getDocs(
    query(collection(db, 'users', user.uid, 'dtr_logs'), where('log_status', '==', 'Open'))
  );
  if (openSnap.empty) {
    throw new Error('No active open shift to close.');
  }
  // Pick the most recent open shift if legacy duplicates exist
  const openDocs = openSnap.docs.map((d) => d.data());
  openDocs.sort((a, b) => String(b.time_in_utc).localeCompare(String(a.time_in_utc)));
  const open = openDocs[0];

  const now = new Date();
  const nowIso = now.toISOString();
  const elapsedHrs = Math.max(0, (now.getTime() - new Date(open.time_in_utc).getTime()) / 3600000);

  if (elapsedHrs >= STALE_SHIFT_HOURS) {
    const hrsWhole = Math.floor(elapsedHrs);
    const minsRem = Math.floor((elapsedHrs - hrsWhole) * 60);
    throw new Error(
      `STALE_SHIFT: This shift has been open for ${hrsWhole}h ${minsRem}m (16h+ limit). Use Edit / Manual Entry to enter the actual clock-out time.`
    );
  }

  const brk = Number(breakMinsInput);
  if (!Number.isInteger(brk) || brk < 0 || brk > 240) {
    throw new Error('Break deduction must be a whole number between 0 and 240 minutes.');
  }
  if (brk > 0 && brk / 60 >= elapsedHrs) {
    throw new Error(`Validation blocked: ${brk}m break exceeds gross shift (${elapsedHrs.toFixed(2)}h). Reduce break minutes.`);
  }

  const grossHrs = Math.min(48, round2(elapsedHrs));
  const netHrs = Math.min(grossHrs, Math.max(0, round2(grossHrs - brk / 60)));
  const hasProvidedNotes = taskNotesInput !== undefined && taskNotesInput !== null && String(taskNotesInput).trim() !== '';
  const cleanNotes = hasProvidedNotes
    ? clampStr(taskNotesInput, 2000)
    : clampStr(open.task_notes || '', 2000);

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid, 'dtr_logs', open.log_id), {
    time_out_pht: getPhtTime24(now),
    time_out_utc: nowIso,
    break_mins: brk,
    gross_hours: grossHrs,
    net_hours: netHrs,
    task_notes: cleanNotes,
    log_status: 'Completed',
    flag_reason: '',
    updated_at_utc: nowIso
  });
  const auditRec = buildAuditRecord(
    trainee.email,
    'CLOCK_OUT',
    open.log_id,
    `Gross ${grossHrs.toFixed(2)}h minus ${brk}m break = ${netHrs.toFixed(2)}h net.`
  );
  batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
  const writeMeta = await commitBatchOfflineSafe(batch);

  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: writeMeta.hasPendingWrites
      ? `Shift ${open.log_id} saved locally (+${netHrs.toFixed(2)} net hrs, pending sync).`
      : `Shift ${open.log_id} saved (+${netHrs.toFixed(2)} net hrs).`,
    hasPendingWrites: Boolean(writeMeta.hasPendingWrites || dashboard.hasPendingWrites),
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function saveShift(payload) {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);

  const workDate = String(payload.work_date || '').trim();
  const timeInPht = String(payload.time_in_pht || '').trim();
  const timeOutPht = String(payload.time_out_pht || '').trim();
  const endsNextDay = Boolean(payload.ends_next_day);
  const brk = Number(payload.break_mins);
  const taskNotes = clampStr(payload.task_notes, 2000);
  const reason = clampStr(payload.reason, 500);

  if (!isValidCalendarDate(workDate)) {
    throw new Error('Work date must be a valid calendar date in YYYY-MM-DD format.');
  }
  const todayIso = getPhtDateIso(new Date());
  if (workDate > todayIso) {
    throw new Error('Future dates cannot be logged. Choose today or an earlier date.');
  }
  const inM = parseHhmm(timeInPht);
  const outM = parseHhmm(timeOutPht);
  if (inM === null || outM === null) {
    throw new Error('Valid 24-hour Time in and Time out are required.');
  }

  let outDate = workDate;
  let grossMins;
  if (outM <= inM) {
    if (!endsNextDay) {
      throw new Error('Duration rejected: Time out must be later than Time in (enable overnight shift if it ends the next day).');
    }
    outDate = addDaysIso(workDate, 1);
    grossMins = (1440 - inM) + outM;
    if (grossMins > STALE_SHIFT_HOURS * 60) {
      throw new Error(`Duration rejected: overnight shift cannot exceed ${STALE_SHIFT_HOURS} hours.`);
    }
  } else {
    grossMins = outM - inM;
  }
  if (grossMins > MAX_SHIFT_HOURS * 60) {
    throw new Error(`Duration rejected: shift cannot exceed ${MAX_SHIFT_HOURS} hours.`);
  }

  if (!Number.isInteger(brk) || brk < 0 || brk > 240) {
    throw new Error('Break deduction must be a whole number between 0 and 240 minutes.');
  }
  if (brk >= grossMins) {
    throw new Error(`Duration rejected: ${brk}m break must be less than gross shift (${grossMins}m).`);
  }
  if (reason.length < 8) {
    throw new Error('Mandatory audit reason required (at least 8 characters).');
  }

  const timeInUtc = phtToUtcIso(workDate, timeInPht);
  const timeOutUtc = phtToUtcIso(outDate, timeOutPht);
  const newStartMs = new Date(timeInUtc).getTime();
  const newEndMs = new Date(timeOutUtc).getTime();
  if (newEndMs > Date.now() + 60000) {
    throw new Error('Time out cannot be in the future.');
  }

  const targetId = String(payload.log_id || '').trim();

  // Detect overlapping intervals against all other non-Voided shifts
  const allLogsSnap = await getDocs(collection(db, 'users', user.uid, 'dtr_logs'));
  let existingDoc = null;
  allLogsSnap.forEach((docSnap) => {
    const ex = docSnap.data();
    if (targetId && ex.log_id === targetId) {
      existingDoc = ex;
      return;
    }
    if (ex.log_status === 'Voided') return;
    const exStartMs = new Date(ex.time_in_utc).getTime();
    if (!Number.isFinite(exStartMs)) return;
    let exEndMs;
    if (ex.log_status === 'Open') {
      exEndMs = Math.max(exStartMs, Date.now());
    } else if (ex.time_out_utc) {
      exEndMs = new Date(ex.time_out_utc).getTime();
    } else {
      return;
    }
    if (!Number.isFinite(exEndMs) || exEndMs <= exStartMs) return;
    if (newStartMs < exEndMs && exStartMs < newEndMs) {
      const endLabel = ex.log_status === 'Open' ? 'Open' : (ex.time_out_pht || '—');
      throw new Error(
        `Overlapping shift rejected: conflicts with ${ex.log_id} (${ex.work_date} ${ex.time_in_pht}–${endLabel}).`
      );
    }
  });

  const grossHrs = round2(grossMins / 60);
  const netHrs = Math.min(grossHrs, Math.max(0, round2(grossHrs - brk / 60)));
  const nowIso = new Date().toISOString();
  const overnightTag = outDate !== workDate ? ` (+1d to ${outDate})` : '';

  if (targetId) {
    if (!existingDoc) {
      const ref = doc(db, 'users', user.uid, 'dtr_logs', targetId);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        throw new Error('Shift record not found.');
      }
      existingDoc = snap.data();
    }
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid, 'dtr_logs', targetId), {
      work_date: workDate,
      time_in_pht: timeInPht,
      time_out_pht: timeOutPht,
      time_in_utc: timeInUtc,
      time_out_utc: timeOutUtc,
      break_mins: brk,
      gross_hours: grossHrs,
      net_hours: netHrs,
      task_notes: taskNotes || existingDoc.task_notes || 'Manual DTR shift entry.',
      log_status: 'Corrected',
      flag_reason: '',
      correction_reason: reason,
      updated_at_utc: nowIso
    });
    const auditRec = buildAuditRecord(
      trainee.email,
      'MANUAL_EDIT',
      targetId,
      `${workDate} ${timeInPht}-${timeOutPht}${overnightTag} (${netHrs.toFixed(2)}h net) Reason: ${reason}`
    );
    batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
    const writeMeta = await commitBatchOfflineSafe(batch);

    const dashboard = await getDashboard();
    const syncRes = await tryAutoSyncSheet(dashboard);
    return {
      ok: true,
      message: writeMeta.hasPendingWrites
        ? `${targetId} updated locally (${netHrs.toFixed(2)}h net, pending sync).`
        : `${targetId} updated (${netHrs.toFixed(2)}h net).`,
      hasPendingWrites: Boolean(writeMeta.hasPendingWrites || dashboard.hasPendingWrites),
      sheetSyncWarning: syncRes.warning,
      dashboard
    };
  }

  const newId = makeId('LOG', new Date(timeInUtc));
  const record = {
    log_id: newId,
    work_date: workDate,
    time_in_utc: timeInUtc,
    time_out_utc: timeOutUtc,
    time_in_pht: timeInPht,
    time_out_pht: timeOutPht,
    break_mins: brk,
    gross_hours: grossHrs,
    net_hours: netHrs,
    task_notes: taskNotes || 'Manual DTR shift entry.',
    log_status: 'Corrected',
    flag_reason: '',
    correction_reason: reason,
    updated_at_utc: nowIso
  };
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', user.uid, 'dtr_logs', newId), record);
  const auditRec = buildAuditRecord(
    trainee.email,
    'MANUAL_EDIT',
    newId,
    `Added manual shift ${workDate} ${timeInPht}-${timeOutPht}${overnightTag} (${netHrs.toFixed(2)}h net) Reason: ${reason}`
  );
  batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
  const writeMeta = await commitBatchOfflineSafe(batch);

  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: writeMeta.hasPendingWrites
      ? `Added ${newId} locally (${netHrs.toFixed(2)}h net, pending sync).`
      : `Added ${newId} (${netHrs.toFixed(2)}h net).`,
    hasPendingWrites: Boolean(writeMeta.hasPendingWrites || dashboard.hasPendingWrites),
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function voidShift(logId, reason) {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);
  const targetId = String(logId || '').trim();
  const cleanReason = clampStr(reason, 500);

  if (!targetId) {
    throw new Error('Shift record ID is required.');
  }
  if (cleanReason.length < 8) {
    throw new Error('Mandatory audit reason required to void a shift (at least 8 characters).');
  }

  const ref = doc(db, 'users', user.uid, 'dtr_logs', targetId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('Shift record not found.');
  }
  const existing = snap.data();
  if (existing.log_status === 'Voided') {
    throw new Error(`Shift ${targetId} is already voided.`);
  }

  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(ref, {
    gross_hours: 0,
    net_hours: 0,
    log_status: 'Voided',
    flag_reason: '',
    correction_reason: cleanReason,
    updated_at_utc: nowIso
  });
  const auditRec = buildAuditRecord(
    trainee.email,
    'MANUAL_EDIT',
    targetId,
    `VOID_SHIFT: Voided shift ${targetId} (${existing.work_date} ${existing.time_in_pht}-${existing.time_out_pht || 'Open'}). Reason: ${cleanReason}`
  );
  batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
  const writeMeta = await commitBatchOfflineSafe(batch);

  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: writeMeta.hasPendingWrites
      ? `Shift ${targetId} voided locally (pending sync).`
      : `Shift ${targetId} voided.`,
    hasPendingWrites: Boolean(writeMeta.hasPendingWrites || dashboard.hasPendingWrites),
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function updateProfile(patch) {
  const user = requireUser();
  const current = await ensureTraineeDoc(user);

  const reqHrs = Number(patch.required_hours);
  const defBrk = Number(patch.default_break_mins);
  const wkDays = Number(patch.weekly_days);
  const priorHrs = Number(patch.prior_verified_hours);

  if (!Number.isFinite(reqHrs) || reqHrs < 1 || reqHrs > 2000) {
    throw new Error('Required hours must be between 1 and 2000.');
  }
  if (!Number.isInteger(defBrk) || defBrk < 0 || defBrk > 240) {
    throw new Error('Default break must be a whole number between 0 and 240 minutes.');
  }
  if (!Number.isInteger(wkDays) || wkDays < 1 || wkDays > 7) {
    throw new Error('Weekly days must be a whole number between 1 and 7.');
  }
  if (!Number.isFinite(priorHrs) || priorHrs < 0 || priorHrs > 2000) {
    throw new Error('Prior verified hours must be between 0 and 2000.');
  }

  const nowIso = new Date().toISOString();
  const updated = {
    full_name: clampStr(patch.full_name || current.full_name, 120) || current.full_name,
    school_program: clampStr(patch.school_program, 160),
    host_company: clampStr(patch.host_company, 160),
    department: clampStr(patch.department, 120),
    supervisor_name: clampStr(patch.supervisor_name, 120),
    supervisor_contact: clampStr(patch.supervisor_contact, 160),
    required_hours: round2(reqHrs),
    prior_verified_hours: round2(priorHrs),
    default_break_mins: defBrk,
    weekly_days: wkDays,
    default_shift: clampStr(patch.default_shift, 80),
    updated_at_utc: nowIso
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), updated);
  const auditRec = buildAuditRecord(
    current.email,
    'PROFILE_UPDATE',
    current.trainee_id,
    `Updated placement profile (${updated.required_hours}h target, ${updated.weekly_days}d/wk).`
  );
  batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
  const writeMeta = await commitBatchOfflineSafe(batch);

  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: writeMeta.hasPendingWrites
      ? 'Placement settings saved locally (pending sync).'
      : 'Placement settings saved.',
    hasPendingWrites: Boolean(writeMeta.hasPendingWrites || dashboard.hasPendingWrites),
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function recordExport(rangeLabel, rowCount) {
  const user = requireUser();
  const current = await ensureTraineeDoc(user);
  const batch = writeBatch(db);
  const auditRec = buildAuditRecord(
    current.email,
    'EXPORT',
    String(rangeLabel || 'ALL').toUpperCase(),
    `Exported ${numOr(rowCount, 0)} shift rows (Asia/Manila).`
  );
  batch.set(doc(db, 'users', user.uid, 'audit_log', auditRec.audit_id), auditRec);
  const writeMeta = await commitBatchOfflineSafe(batch);
  return { ok: true, hasPendingWrites: writeMeta.hasPendingWrites };
}
